import nodemailer, { type Transporter } from "nodemailer";
import { ENV } from "./env";

let transporter: Transporter | null = null;

export function isMailConfigured(): boolean {
  return Boolean(ENV.smtpHost && ENV.smtpUser && ENV.smtpPass && ENV.mailFrom);
}

function getTransporter(): Transporter {
  transporter ??= nodemailer.createTransport({
    host: ENV.smtpHost,
    port: ENV.smtpPort,
    secure: ENV.smtpPort === 465,
    auth: { user: ENV.smtpUser, pass: ENV.smtpPass },
  });
  return transporter;
}

/** Sends an email (plain text, plus HTML when given). Returns false (and logs) instead of throwing, so callers never fail on mail. */
export async function sendMail(message: { to: string; subject: string; text: string; html?: string }): Promise<boolean> {
  if (!isMailConfigured() || !message.to) return false;
  try {
    await getTransporter().sendMail({ from: ENV.mailFrom, ...message });
    return true;
  } catch (error) {
    console.warn("[Mail] Could not send:", message.subject, error instanceof Error ? error.message : error);
    return false;
  }
}
