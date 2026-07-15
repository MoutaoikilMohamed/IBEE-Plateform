from __future__ import annotations

import pytest
from pydantic import ValidationError

from app.api.routes_technician import CandidateReviewRequest


def test_review_reason_must_match_the_selected_action() -> None:
    with pytest.raises(ValidationError):
        CandidateReviewRequest(
            action="confirm",
            reason_code="sensor_fault",
        )


def test_other_reason_requires_a_written_note() -> None:
    with pytest.raises(ValidationError):
        CandidateReviewRequest(
            action="quarantine",
            reason_code="other",
            note="  ",
        )


def test_structured_reason_is_sufficient_for_a_review() -> None:
    request = CandidateReviewRequest(
        action="confirm",
        reason_code="sensor_verified",
    )

    assert request.reason_code == "sensor_verified"
