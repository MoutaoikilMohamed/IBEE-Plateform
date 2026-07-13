from __future__ import annotations

import sys
import unittest
from datetime import datetime, timezone
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))

from app.infrastructure.iot.adapters.chirpstack import ChirpStackAdapter
from app.infrastructure.iot.adapters.mqtt import MqttAdapter
from app.infrastructure.iot.adapters.simulator import SimulatorAdapter
from app.infrastructure.iot.contracts import RawIoTEnvelope


class IoTAdapterTests(unittest.TestCase):
    def setUp(self) -> None:
        self.received_at = datetime(2026, 7, 13, 10, 0, tzinfo=timezone.utc)

    def test_chirpstack_adapter_normalizes_an_uplink_object(self) -> None:
        command = ChirpStackAdapter().to_measurement_command(
            RawIoTEnvelope(
                source="chirpstack",
                received_at=self.received_at,
                correlation_id="chirpstack-test",
                payload={
                    "deviceInfo": {"devEui": "70B3D57ED0061234"},
                    "time": "2026-07-13T10:00:00Z",
                    "deduplicationId": "uplink-789",
                    "object": {
                        "temperature": 27.4,
                        "humidity": 61.2,
                        "micAnalog": 2048,
                        "door": "OUVERTE",
                        "weightKg": 20.1,
                    },
                },
            )
        )

        self.assertEqual(command.device_eui, "70b3d57ed0061234")
        self.assertEqual(command.source_event_id, "uplink-789")
        self.assertEqual(command.temperature_c, 27.4)
        self.assertEqual(command.humidity_pct, 61.2)
        self.assertTrue(command.door_open)
        self.assertEqual(command.weight_kg, 20.1)

    def test_mqtt_adapter_maps_a_custom_payload(self) -> None:
        command = MqttAdapter().to_measurement_command(
            RawIoTEnvelope(
                source="mqtt",
                received_at=self.received_at,
                correlation_id="mqtt-test",
                payload={
                    "device_eui": "70B3D57ED0061234",
                    "message_id": "mqtt-1",
                    "measurements": {"temperature_c": 28.0},
                },
            )
        )

        self.assertEqual(command.source, "mqtt")
        self.assertEqual(command.source_event_id, "mqtt-1")
        self.assertEqual(command.temperature_c, 28.0)

    def test_simulator_adapter_maps_normalized_measurements(self) -> None:
        command = SimulatorAdapter().to_measurement_command(
            RawIoTEnvelope(
                source="simulator",
                received_at=self.received_at,
                correlation_id="simulator-test",
                payload={
                    "device_eui": "70B3D57ED0061234",
                    "event_id": "simulation-1",
                    "measurements": {"humidity_pct": 55.0},
                },
            )
        )

        self.assertEqual(command.source, "simulator")
        self.assertEqual(command.source_event_id, "simulation-1")
        self.assertEqual(command.humidity_pct, 55.0)
