from datetime import datetime, timezone

from app.domain.measurement_command import MeasurementCommand
from app.services.twin_projection_service import TwinProjectionService


def test_projection_selects_only_metrics_present_in_the_command() -> None:
    command = MeasurementCommand(
        device_eui="70b3d57ed0061234",
        source="simulator",
        source_event_id="twin-unit-1",
        correlation_id="twin-unit-1",
        observed_at=datetime(2026, 7, 13, 10, 0, tzinfo=timezone.utc),
        received_at=datetime(2026, 7, 13, 10, 0, tzinfo=timezone.utc),
        temperature_c=31.2,
        door_open=True,
    )

    metrics = TwinProjectionService._present_metrics(command)

    assert metrics == {
        "temperature_c": (31.2, "°C"),
        "door_open": (1.0, "boolean"),
    }

