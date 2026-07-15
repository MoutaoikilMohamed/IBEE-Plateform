from __future__ import annotations

import asyncio
import logging
import smtplib
from email.message import EmailMessage
from html import escape

from app.core.settings import Settings, settings

logger = logging.getLogger(__name__)


class EmailDeliveryError(RuntimeError):
    pass


class EmailService:
    def __init__(self, config: Settings = settings) -> None:
        self._config = config

    async def send_password_reset(self, recipient: str, reset_url: str) -> None:
        message = self._build_password_reset_message(recipient, reset_url)
        await self._deliver(recipient, message, reset_url)

    async def send_support_acknowledgement(
        self,
        recipient: str,
        requester_name: str,
    ) -> None:
        message = EmailMessage()
        message["From"] = self._config.email_from
        message["To"] = recipient
        message["Subject"] = "Votre demande a été transmise au support I-BEE"
        message.set_content(
            f"Bonjour {requester_name},\n\n"
            "Votre demande a bien été transmise à l'équipe support I-BEE. "
            "Une réponse vous sera envoyée à cette adresse.\n\n"
            "L'équipe I-BEE"
        )
        await self._deliver(recipient, message, "support acknowledgement")

    async def send_support_response(
        self,
        recipient: str,
        requester_name: str,
        ticket_title: str,
        response: str,
    ) -> None:
        message = EmailMessage()
        message["From"] = self._config.email_from
        message["To"] = recipient
        message["Subject"] = f"Réponse du support I-BEE : {ticket_title}"
        message.set_content(
            f"Bonjour {requester_name},\n\n"
            f"{response}\n\n"
            "L'équipe support I-BEE"
        )
        await self._deliver(recipient, message, "support response")

    async def _deliver(
        self,
        recipient: str,
        message: EmailMessage,
        console_detail: str,
    ) -> None:
        if self._config.email_delivery_mode == "console":
            logger.warning("Email for %s: %s", recipient, console_detail)
            return
        if self._config.email_delivery_mode != "smtp":
            raise EmailDeliveryError(
                f"Unsupported email delivery mode: {self._config.email_delivery_mode}"
            )

        try:
            await asyncio.to_thread(self._send_smtp, message)
        except (OSError, smtplib.SMTPException) as exc:
            raise EmailDeliveryError("Unable to deliver password reset email") from exc

    def _build_password_reset_message(
        self,
        recipient: str,
        reset_url: str,
    ) -> EmailMessage:
        safe_url = escape(reset_url, quote=True)
        message = EmailMessage()
        message["From"] = self._config.email_from
        message["To"] = recipient
        message["Subject"] = "Réinitialisation de votre mot de passe I-BEE"
        message.set_content(
            "Une réinitialisation de mot de passe a été demandée pour votre compte "
            f"I-BEE. Ouvrez ce lien : {reset_url}\n\n"
            "Si vous n'êtes pas à l'origine de cette demande, ignorez ce message."
        )
        message.add_alternative(
            f"""
            <html>
              <body style="font-family:Arial,sans-serif;color:#172033;line-height:1.5">
                <h2>Réinitialisation du mot de passe I-BEE</h2>
                <p>Une demande de réinitialisation a été reçue pour votre compte.</p>
                <p>
                  <a href="{safe_url}" style="background:#f5a623;color:#fff;display:inline-block;
                     padding:12px 20px;text-decoration:none;border-radius:6px">
                    Choisir un nouveau mot de passe
                  </a>
                </p>
                <p>Ce lien expirera automatiquement.</p>
                <p>Si vous n'êtes pas à l'origine de cette demande, ignorez ce message.</p>
              </body>
            </html>
            """,
            subtype="html",
        )
        return message

    def _send_smtp(self, message: EmailMessage) -> None:
        with smtplib.SMTP(
            self._config.smtp_host,
            self._config.smtp_port,
            timeout=10,
        ) as client:
            if self._config.smtp_use_tls:
                client.starttls()
            if self._config.smtp_username:
                client.login(
                    self._config.smtp_username,
                    self._config.smtp_password,
                )
            client.send_message(message)


def get_email_service() -> EmailService:
    return EmailService()
