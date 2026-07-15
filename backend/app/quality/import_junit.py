from __future__ import annotations

import argparse
import asyncio
import os
import sys

from app.db.engine import AsyncSessionLocal, create_db_and_tables
from app.quality.junit_importer import JUnitCampaignImporter, JUnitImportMetadata


async def _run(args: argparse.Namespace) -> None:
    await create_db_and_tables()
    metadata = JUnitImportMetadata(
        trigger_source=args.source,
        branch=args.branch or os.getenv("GITHUB_REF_NAME"),
        commit_sha=args.commit or os.getenv("GITHUB_SHA"),
        environment_label=args.environment,
    )
    async with AsyncSessionLocal() as session:
        async with session.begin():
            campaign = await JUnitCampaignImporter(session).import_file(
                args.report,
                metadata,
            )
    print(campaign.public_id)


def main() -> None:
    parser = argparse.ArgumentParser(description="Import a pytest JUnit campaign")
    parser.add_argument("report")
    parser.add_argument("--source", default="local")
    parser.add_argument("--branch")
    parser.add_argument("--commit")
    parser.add_argument("--environment", default="local-docker")
    if sys.platform == "win32":
        asyncio.set_event_loop_policy(asyncio.WindowsSelectorEventLoopPolicy())
    asyncio.run(_run(parser.parse_args()))


if __name__ == "__main__":
    main()
