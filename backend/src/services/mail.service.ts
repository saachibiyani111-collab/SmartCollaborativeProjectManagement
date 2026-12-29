/**
 * Outgoing e-mail (invitations, password reset).
 * Every message is recorded in `email_outbox`. With SMTP_* configured it is sent through
 * nodemailer and its text is then removed from the table. Without SMTP nothing is sent: the
 * message stays in `email_outbox` (readable only with database access), so local development
 * works without a mail server.
 */
import nodemailer, { type Transporter } from 'nodemailer';
import { db } from '../config/db';
import { env } from '../config/env';
import { logger } from '../utils/logger';

let transporter: Transporter | null = null;

function getTransporter(): Transporter | null {
  if (!env.smtpConfigured) return null;
  if (!transporter) {
    transporter = nodemailer.createTransport({
      host: env.SMTP_HOST,
      port: env.SMTP_PORT,
      secure: env.SMTP_SECURE,
      auth: env.SMTP_USER ? { user: env.SMTP_USER, pass: env.SMTP_PASSWORD ?? '' } : undefined,
    });
  }
  return transporter;
}

export async function sendMail(message: { to: string; subject: string; text: string }): Promise<{ delivered: boolean }> {
  const record = await db.execute('INSERT INTO email_outbox (to_email, subject, body) VALUES (?, ?, ?)', [message.to, message.subject.slice(0, 255), message.text]);
  const transport = getTransporter();
  if (!transport) {
    logger.info('E-mail not sent (SMTP is not configured); stored in email_outbox', { to: message.to, subject: message.subject });
    return { delivered: false };
  }
  try {
    await transport.sendMail({ from: env.SMTP_FROM, to: message.to, subject: message.subject, text: message.text });
    // The text can contain a one-time link (invitation, password reset). Once it has been delivered
    // there is no reason to keep that link in the database, so only the fact of sending remains.
    await db.execute("UPDATE email_outbox SET status = 'SENT', body = '(sent; the text is not kept)' WHERE email_id = ?", [record.insertId]);
    return { delivered: true };
  } catch (err) {
    const reason = (err as Error).message.slice(0, 500);
    await db.execute("UPDATE email_outbox SET status = 'FAILED', error = ? WHERE email_id = ?", [reason, record.insertId]);
    logger.error('E-mail delivery failed', { to: message.to, reason });
    return { delivered: false };
  }
}
