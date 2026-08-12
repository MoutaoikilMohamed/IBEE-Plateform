from app.core.settings import Settings
from app.services.email_service import EmailService


def test_password_reset_email_contains_the_recipient_and_link() -> None:
    config = Settings(
        email_from="I-BEE <no-reply@ibee.local>",
        email_delivery_mode="smtp",
    )
    service = EmailService(config)

    message = service._build_password_reset_message(
        "user@example.com",
        "http://localhost:5173/reset-password?token=secret",
    )

    assert message["To"] == "user@example.com"
    assert "Réinitialisation" in message["Subject"]
    assert "token=secret" in message.get_body(preferencelist=("plain",)).get_content()


def test_support_response_email_contains_the_response() -> None:
    config = Settings(
        email_from="I-BEE <no-reply@ibee.local>",
        email_delivery_mode="smtp",
    )
    service = EmailService(config)
    captured = {}

    async def capture(recipient, message, detail):
        captured["recipient"] = recipient
        captured["message"] = message
        captured["detail"] = detail

    service._deliver = capture

    import asyncio
    asyncio.run(service.send_support_response(
        "visitor@example.com",
        "Visitor",
        "Contact de Visitor",
        "Votre demande est résolue.",
    ))

    assert captured["recipient"] == "visitor@example.com"
    assert captured["detail"] == "support response"
    assert "Votre demande est résolue" in captured["message"].get_content()
