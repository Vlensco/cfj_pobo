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
  if (!message.to) return false;
  if (!isMailConfigured()) {
    if (process.env.NODE_ENV === "development") await saveMailPreview(message);
    return false;
  }
  try {
    await getTransporter().sendMail({ from: ENV.mailFrom, ...message });
    return true;
  } catch (error) {
    console.warn("[Mail] Could not send:", message.subject, error instanceof Error ? error.message : error);
    return false;
  }
}

/**
 * Local development without SMTP: keeps each email as an HTML file in .mail-preview/ (git-ignored)
 * so it can be opened in a browser instead of being dropped.
 */
async function saveMailPreview(message: { to: string; subject: string; text: string; html?: string }) {
  try {
    const { mkdir, writeFile } = await import("node:fs/promises");
    const path = await import("node:path");
    const dir = path.resolve(process.cwd(), ".mail-preview");
    await mkdir(dir, { recursive: true });
    const slug = message.subject.replace(/[^a-z0-9]+/gi, "-").replace(/^-|-$/g, "").slice(0, 60);
    const file = path.join(dir, `${new Date().toISOString().replace(/[:.]/g, "-")}_${slug}.html`);
    const header = `<p style="font:12px monospace;background:#ffd;padding:8px;margin:0">To: ${message.to}<br>Subject: ${message.subject}</p>`;
    await writeFile(file, header + (message.html ?? `<pre>${message.text}</pre>`), "utf8");
    console.log(`[Mail] SMTP not configured; preview saved to ${file}`);
  } catch (error) {
    console.warn("[Mail] Could not save the email preview:", error);
  }
}
