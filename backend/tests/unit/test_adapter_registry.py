from __future__ import annotations

import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))

from app.infrastructure.iot.adapter_registry import SourceAdapterRegistry
from app.infrastructure.iot.adapters.base import AdapterMappingError
from app.infrastructure.iot.adapters.chirpstack import ChirpStackAdapter
from app.infrastructure.iot.adapters.simulator import SimulatorAdapter
from app.infrastructure.iot.contracts import RawIoTEnvelope


class SourceAdapterRegistryTests(unittest.TestCase):
    def test_selects_the_adapter_for_the_envelope_source(self) -> None:
        registry = SourceAdapterRegistry([ChirpStackAdapter(), SimulatorAdapter()])
        adapter = registry.get_adapter(
            RawIoTEnvelope(source="simulator", payload={})
        )

        self.assertIsInstance(adapter, SimulatorAdapter)

    def test_rejects_an_envelope_without_a_matching_adapter(self) -> None:
        registry = SourceAdapterRegistry([ChirpStackAdapter()])

        with self.assertRaises(AdapterMappingError) as context:
            registry.get_adapter(RawIoTEnvelope(source="simulator", payload={}))

        self.assertEqual(context.exception.code, "UNSUPPORTED_SOURCE")
