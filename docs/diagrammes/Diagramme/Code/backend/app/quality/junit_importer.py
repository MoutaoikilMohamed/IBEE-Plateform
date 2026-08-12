from __future__ import annotations

import platform
import sys
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Iterable
from uuid import uuid4
from xml.etree import ElementTree

from sqlalchemy.ext.asyncio import AsyncSession

from app.models.models import TestCampaign, TestCaseResult


@dataclass(frozen=True)
class JUnitImportMetadata:
    trigger_source: str = "local"
    branch: str | None = None
    commit_sha: str | None = None
    environment_label: str = "local-docker"


class JUnitCampaignImporter:
    """Converts a JUnit artifact into immutable, queryable quality evidence."""

    def __init__(self, session: AsyncSession) -> None:
        self._session = session

    async def import_file(
        self,
        report_path: str | Path,
        metadata: JUnitImportMetadata | None = None,
    ) -> TestCampaign:
        path = Path(report_path)
        root = ElementTree.parse(path).getroot()
        return await self._import_root(root, path.name, metadata)

    async def import_xml(
        self,
        xml: str,
        filename: str = "junit.xml",
        metadata: JUnitImportMetadata | None = None,
    ) -> TestCampaign:
        return await self._import_root(
            ElementTree.fromstring(xml),
            filename,
            metadata,
        )

    async def _import_root(
        self,
        root: ElementTree.Element,
        filename: str,
        metadata: JUnitImportMetadata | None,
    ) -> TestCampaign:
        suites = list(self._suites(root))
        cases = [case for suite in suites for case in suite.findall("testcase")]
        meta = metadata or JUnitImportMetadata()

        started_at = self._started_at(suites)
        duration = sum(self._float(case.get("time")) for case in cases)
        parsed_cases = [self._parse_case(case) for case in cases]
        failed = sum(case["status"] == "failed" for case in parsed_cases)
        errors = sum(case["status"] == "error" for case in parsed_cases)
        skipped = sum(case["status"] == "skipped" for case in parsed_cases)
        passed = len(parsed_cases) - failed - errors - skipped

        campaign = TestCampaign(
            public_id=f"TEST-{started_at:%Y%m%d-%H%M%S}-{uuid4().hex[:6].upper()}",
            status="passed" if failed == 0 and errors == 0 else "failed",
            trigger_source=meta.trigger_source,
            branch=meta.branch,
            commit_sha=meta.commit_sha,
            environment_label=meta.environment_label,
            started_at=started_at,
            finished_at=started_at + timedelta(seconds=duration),
            duration_seconds=duration,
            tests_total=len(parsed_cases),
            tests_passed=passed,
            tests_failed=failed,
            tests_errors=errors,
            tests_skipped=skipped,
            junit_filename=filename,
            environment_payload={
                "python": platform.python_version(),
                "platform": platform.platform(),
                "pytest_runtime": f"Python {sys.version_info.major}.{sys.version_info.minor}",
            },
        )
        self._session.add(campaign)
        await self._session.flush()

        self._session.add_all([
            TestCaseResult(campaign_id=campaign.id, **case) for case in parsed_cases
        ])
        await self._session.flush()
        return campaign

    @staticmethod
    def _suites(root: ElementTree.Element) -> Iterable[ElementTree.Element]:
        if root.tag == "testsuite":
            return [root]
        return root.findall("testsuite")

    @staticmethod
    def _started_at(suites: list[ElementTree.Element]) -> datetime:
        raw = next((suite.get("timestamp") for suite in suites if suite.get("timestamp")), None)
        if raw:
            parsed = datetime.fromisoformat(raw.replace("Z", "+00:00"))
            return parsed if parsed.tzinfo else parsed.replace(tzinfo=timezone.utc)
        return datetime.now(timezone.utc)

    @staticmethod
    def _parse_case(case: ElementTree.Element) -> dict:
        classname = case.get("classname")
        name = case.get("name") or "unnamed"
        file_path = case.get("file")
        source_hint = " ".join(filter(None, [classname, file_path, name])).lower()
        status = "passed"
        failure_message = None
        for tag, outcome in (("failure", "failed"), ("error", "error"), ("skipped", "skipped")):
            node = case.find(tag)
            if node is not None:
                status = outcome
                failure_message = "\n".join(filter(None, [node.get("message"), node.text])).strip() or None
                break

        properties = {
            node.get("name"): node.get("value")
            for node in case.findall("./properties/property")
            if node.get("name")
        }
        output = "\n".join(filter(None, [
            case.findtext("system-out"),
            case.findtext("system-err"),
        ])).strip() or None
        node_id = "::".join(filter(None, [classname or file_path, name]))
        return {
            "node_id": node_id,
            "suite_name": classname.rsplit(".", 1)[0] if classname and "." in classname else classname or "pytest",
            "name": name,
            "classname": classname,
            "file_path": file_path,
            "category": JUnitCampaignImporter._category(source_hint),
            "pillar": JUnitCampaignImporter._pillar(source_hint),
            "status": status,
            "duration_seconds": JUnitCampaignImporter._float(case.get("time")),
            "failure_message": failure_message,
            "captured_output": output,
            "properties_payload": properties,
        }

    @staticmethod
    def _category(source_hint: str) -> str:
        if "integration" in source_hint:
            return "integration"
        if "functional" in source_hint:
            return "functional"
        if "contract" in source_hint or "adapter" in source_hint:
            return "contract"
        return "unit"

    @staticmethod
    def _pillar(source_hint: str) -> str:
        if any(token in source_hint for token in ("twin", "projection", "scenario_simulation")):
            return "pillar_3"
        if any(token in source_hint for token in (
            "idempotency", "validation", "decision", "candidate", "ruleset", "trace",
        )):
            return "pillar_2"
        if any(token in source_hint for token in (
            "adapter", "mapping", "contract", "measurement_command", "iot_ingestion",
        )):
            return "pillar_1"
        return "transverse"

    @staticmethod
    def _float(value: str | None) -> float:
        try:
            return float(value or 0)
        except ValueError:
            return 0.0
