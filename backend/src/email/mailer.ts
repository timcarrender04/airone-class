import nodemailer from "nodemailer";
import type { Env } from "../env.js";

export interface OutboundMessage {
  to: string;
  subject: string;
  text: string;
  html: string;
}

/** Returns false when nothing was sent and the row should stay queued. */
export interface Mailer {
  send(message: OutboundMessage): Promise<boolean>;
}

/** Records messages in tests. Never opens a socket. */
export function capturingMailer(sent: OutboundMessage[]): Mailer {
  return {
    async send(message) {
      sent.push(message);
      return true;
    },
  };
}

/**
 * Brevo SMTP only. The from address is ORDER_FROM_EMAIL, or BREVO_FROM_EMAIL when that is unset.
 * Missing from-address or login leaves the message queued.
 */
export function mailerFromEnv(env: Env): Mailer {
  const fromEmail = env.ORDER_FROM_EMAIL ?? env.BREVO_FROM_EMAIL;
  if (!fromEmail || !env.BREVO_SMTP_USER || !env.BREVO_SMTP_API_KEY) {
    return { async send() { return false; } };
  }
  const transport = nodemailer.createTransport({
    host: env.BREVO_SMTP_SERVER,
    port: env.BREVO_SMTP_PORT ?? 587,
    secure: false,
    auth: { user: env.BREVO_SMTP_USER, pass: env.BREVO_SMTP_API_KEY },
  });
  const from = `${env.ORDER_FROM_NAME} <${fromEmail}>`;
  return {
    async send(message) {
      await transport.sendMail({ from, to: message.to, subject: message.subject, text: message.text, html: message.html });
      return true;
    },
  };
}
