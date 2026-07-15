import pytest
from pydantic import ValidationError

from app.api.schemas import PublicSupportContactIn


def test_public_support_contact_normalizes_valid_input() -> None:
    payload = PublicSupportContactIn(
        name="Mohamed",
        email="mohamed@example.com",
        message="Je ne peux plus accéder à mon compte I-BEE.",
    )

    assert str(payload.email) == "mohamed@example.com"
    assert payload.website == ""


@pytest.mark.parametrize(
    "field,value",
    [
        ("name", "M"),
        ("email", "adresse-invalide"),
        ("message", "Court"),
    ],
)
def test_public_support_contact_rejects_invalid_input(field: str, value: str) -> None:
    data = {
        "name": "Mohamed",
        "email": "mohamed@example.com",
        "message": "Une description suffisamment précise.",
    }
    data[field] = value

    with pytest.raises(ValidationError):
        PublicSupportContactIn(**data)
