# Send an Aironé project email

Use this when asked to email Jay about this project: status, a decision, a question, or something he needs to see. Send one message, then report the subject and that Brevo accepted it.

## Who

- **To:** Jay Burgos, `jay.burgos@thedinkhousepb.com`. This address is for project mail only. Do not send customer, order, or marketing mail here, and do not add other recipients unless the user names them.
- **From:** Tim Carrender, `BREVO_FROM_EMAIL` in the root `.env` (`tim.carrender@thedinkhousepb.com`). Set the display name to `Tim Carrender`. Jay should be able to reply to that address.
- **Voice:** Tim writing to Jay. Short, plain, and specific. Say what changed, what you need from him, and by when if there is a deadline. No newsletter layout, no banner, no tracking pitch.

## What the project is

Aironé is a fragrance company (also diffusers). The live site is [aironecollection.com](https://aironecollection.com). The build in this repo is a custom storefront plus an operations API (Next.js, Fastify, Postgres, Stripe). `Airone-Proposal.md` still recommends Shopify; the build does not. Read that proposal and the current code before you describe status, so the email matches what is actually true.

Oil is tracked in millilitres per fragrance. Public pages never show internal references or raw oil volumes. Money is integer cents.

## What may go in the email

- What is done, in progress, or blocked.
- A decision or asset you need from Jay (logo, fragrance notes, oil on hand, supplier lead times, the open questions in the proposal).
- A link he can open (local URLs only if he is on the same machine; otherwise say it is local).

Leave out secrets and internals, even if they are in `.env` or the database: API keys, SMTP keys, database URLs, passwords, Stripe keys, webhook secrets, owner login, `internalRef`, and raw oil volumes.

## How to send

Credentials live only in the repository root `.env`. Never print them.

| Variable | Use |
| --- | --- |
| `BREVO_SMTP_USER` | SMTP login |
| `BREVO_SMTP_API_KEY` | SMTP password. It starts with `xsmtpsib-`. It is not a REST API key. |
| `BREVO_FROM_EMAIL` | Sender address |

Do not call `https://api.brevo.com`. That route expects an `xkeysib-` key and returns `401 Key not found` for this one.

Do not `source` the `.env` file. Another value in it contains `|` and breaks bash. Read the three `BREVO_` lines only.

Send with SMTP: host `smtp-relay.brevo.com`, port `587`, STARTTLS. Include both a plain-text body and a simple HTML body (paragraphs only).

```python
import smtplib
from email.message import EmailMessage

env = {}
for line in open("/home/ert/projects/Airone/.env"):
    line = line.strip()
    if not line or line.startswith("#") or "=" not in line:
        continue
    key, value = line.split("=", 1)
    if key.startswith("BREVO_"):
        env[key] = value

msg = EmailMessage()
msg["Subject"] = "Aironé — <specific subject>"
msg["From"] = f"Tim Carrender <{env['BREVO_FROM_EMAIL']}>"
msg["To"] = "jay.burgos@thedinkhousepb.com"
msg.set_content("Plain text of the note.")
msg.add_alternative("<p>Same note as HTML.</p>", subtype="html")

with smtplib.SMTP("smtp-relay.brevo.com", 587, timeout=30) as smtp:
    smtp.ehlo()
    smtp.starttls()
    smtp.ehlo()
    smtp.login(env["BREVO_SMTP_USER"], env["BREVO_SMTP_API_KEY"])
    smtp.send_message(msg)
```

Replace the subject and both bodies. A subject starts with `Aironé —` and names the point of the note (`Aironé — homepage is ready for a look`).

If SMTP login or send fails, stop and report the error text. Do not retry with the REST API, and do not invent another sender.

After a successful send, tell the user the subject, the recipient, and that Brevo accepted the message. Do not paste the key, the full `.env`, or the SMTP transcript.
