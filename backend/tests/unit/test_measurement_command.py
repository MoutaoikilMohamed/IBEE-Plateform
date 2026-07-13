from __future__ import annotations

import sys
import unittest
from datetime import datetime, timezone
from pathlib import Path

from pydantic import ValidationError

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))

from app.domain.measurement_command import MeasurementCommand


class MeasurementCommandTests(unittest.TestCase):
    def test_accepts_at_least_one_sensor_value(self) -> None:
        command = MeasurementCommand(
            device_eui="70b3d57ed0061234",
            source="chirpstack",
            observed_at=datetime(2026, 7, 13, 10, 0, tzinfo=timezone.utc),
            received_at=datetime(2026, 7, 13, 10, 0, tzinfo=timezone.utc),
            correlation_id="test-correlation-id",
            temperature_c=27.4,
        )

        self.assertEqual(command.temperature_c, 27.4)

    def test_rejects_a_command_without_sensor_values(self) -> None:
        with self.assertRaises(ValidationError):
            MeasurementCommand(
                device_eui="70b3d57ed0061234",
                source="chirpstack",
                observed_at=datetime(2026, 7, 13, 10, 0, tzinfo=timezone.utc),
                received_at=datetime(2026, 7, 13, 10, 0, tzinfo=timezone.utc),
                correlation_id="test-correlation-id",
            )
