import os
import smtplib
import ssl
from dataclasses import dataclass
from email.message import EmailMessage


@dataclass(frozen=True)
class SMTPSettings:
    host: str
    port: int
    sender: str
    username: str
    password: str
    use_ssl: bool
    use_starttls: bool


def smtp_settings() -> SMTPSettings | None:
    names = (
        "SMTP_HOST",
        "SMTP_FROM",
        "SMTP_USERNAME",
        "SMTP_PASSWORD",
        "SMTP_PORT",
        "SMTP_USE_SSL",
        "SMTP_USE_TLS",
    )
    if not any(os.getenv(name) for name in names):
        return None

    host = os.getenv("SMTP_HOST", "").strip()
    sender = os.getenv("SMTP_FROM", "").strip()
    username = os.getenv("SMTP_USERNAME", "").strip()
    password = os.getenv("SMTP_PASSWORD", "")
    if not host or not sender:
        raise ValueError("SMTP_HOST and SMTP_FROM are required for email delivery")
    if bool(username) != bool(password):
        raise ValueError("Set both SMTP_USERNAME and SMTP_PASSWORD, or neither")

    try:
        port = int(os.getenv("SMTP_PORT", "587"))
    except ValueError as error:
        raise ValueError("SMTP_PORT must be a valid port number") from error
    if not 1 <= port <= 65535:
        raise ValueError("SMTP_PORT must be between 1 and 65535")

    use_ssl = os.getenv("SMTP_USE_SSL", "false").lower() in {"1", "true", "yes"}
    use_starttls = os.getenv("SMTP_USE_TLS", "true").lower() in {
        "1",
        "true",
        "yes",
    }
    if use_ssl and use_starttls:
        raise ValueError("Use either SMTP_USE_SSL or SMTP_USE_TLS, not both")

    return SMTPSettings(
        host=host,
        port=port,
        sender=sender,
        username=username,
        password=password,
        use_ssl=use_ssl,
        use_starttls=use_starttls,
    )


def send_otp_email(settings: SMTPSettings, recipient: str, code: str) -> None:
    message = EmailMessage()
    message["Subject"] = "Your Give U Forward verification code"
    message["From"] = settings.sender
    message["To"] = recipient
    message.set_content(
        f"Your Give U Forward verification code is {code}.\n\n"
        "It expires in 10 minutes. If you did not request this code, you can "
        "ignore this email."
    )

    if settings.use_ssl:
        connection = smtplib.SMTP_SSL(
            settings.host,
            settings.port,
            timeout=15,
            context=ssl.create_default_context(),
        )
    else:
        connection = smtplib.SMTP(settings.host, settings.port, timeout=15)

    with connection as client:
        if settings.use_starttls:
            client.starttls(context=ssl.create_default_context())
        if settings.username:
            client.login(settings.username, settings.password)
        client.send_message(message)
