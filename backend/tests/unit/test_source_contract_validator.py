from __future__ import annotations

import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))

from app.infrastructure.iot.adapters.base import AdapterMappingError
from app.infrastructure.iot.contracts import RawIoTEnvelope
from app.infrastructure.iot.source_contract_validator import SourceContractValidator


class SourceContractValidatorTests(unittest.TestCase):
    def setUp(self) -> None:
        self.validator = SourceContractValidator()

    def test_accepts_a_valid_chirpstack_uplink(self) -> None:
        envelope = RawIoTEnvelope(
            source="chirpstack",
            payload={
                "deviceInfo": {"devEui": "70B3D57ED0061234"},
                "object": {"temperature": 27.4},
            },
        )

        self.assertIs(self.validator.validate(envelope), envelope)

    def test_rejects_a_chirpstack_uplink_without_device_identity(self) -> None:
        envelope = RawIoTEnvelope(
            source="chirpstack",
            payload={"object": {"temperature": 27.4}},
        )

        with self.assertRaises(AdapterMappingError) as context:
            self.validator.validate(envelope)

        self.assertEqual(context.exception.code, "INVALID_PAYLOAD_TECHNICAL_STRUCTURE")

    def test_rejects_an_unregistered_contract_version(self) -> None:
        envelope = RawIoTEnvelope(
            source="chirpstack",
            schema_version="v5",
            payload={
                "deviceInfo": {"devEui": "70B3D57ED0061234"},
                "object": {"temperature": 27.4},
            },
        )

        with self.assertRaises(AdapterMappingError) as context:
            self.validator.validate(envelope)

        self.assertEqual(context.exception.code, "UNSUPPORTED_CONTRACT")
