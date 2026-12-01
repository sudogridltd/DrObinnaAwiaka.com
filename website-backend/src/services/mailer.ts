/**
 * Transactional emails — always sent to ONE recipient (the client, or the
 * site owner). Never use the newsletter notification service for these: that
 * one sends to every subscriber.
 */
import { emailService } from './email';

const SITE_NAME = 'Dr Obinna Awiaka';

export const frontendUrl = (path = '') =>
  `${(process.env.FRONTEND_URL || 'https://drobinnaawiaka.com').replace(/\/$/, '')}${path}`;

export const formatNaira = (amount: number | string | null | undefined) =>
  `₦${Number(amount || 0).toLocaleString('en-NG', { maximumFractionDigits: 2 })}`;

const esc = (s: unknown) =>
  String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

export interface MailBlock {
  /** rows of label/value pairs */
  details?: Array<[string, string]>;
  /** call-to-action buttons */
  buttons?: Array<{ label: string; url: string }>;
  /** plain paragraphs (escaped) */
  paragraphs?: string[];
}

function layout(title: string, greeting: string, blocks: MailBlock[]): string {
  const body = blocks
    .map((b) => {
      const parts: string[] = [];
      for (const p of b.paragraphs ?? []) parts.push(`<p style="margin:0 0 14px">${esc(p).replace(/\n/g, '<br>')}</p>`);
      if (b.details?.length) {
        parts.push(
          `<table role="presentation" style="width:100%;border-collapse:collapse;background:#fff;border:1px solid #eee;border-radius:8px;margin:0 0 16px">${b.details
            .map(
              ([k, v]) =>
                `<tr><td style="padding:10px 14px;color:#666;font-weight:600;width:40%;border-bottom:1px solid #f0f0f0">${esc(k)}</td><td style="padding:10px 14px;border-bottom:1px solid #f0f0f0">${esc(v)}</td></tr>`
            )
            .join('')}</table>`
        );
      }
      for (const btn of b.buttons ?? []) {
        parts.push(
          `<p style="margin:0 0 12px"><a href="${esc(btn.url)}" style="display:inline-block;background:#b8862f;color:#fff;padding:12px 22px;border-radius:6px;text-decoration:none;font-weight:600">${esc(btn.label)}</a></p>`
        );
      }
      return parts.join('');
    })
    .join('');
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)}</title></head>
<body style="margin:0;background:#f6f4ef;font-family:Arial,Helvetica,sans-serif;color:#222;line-height:1.6">
<div style="max-width:600px;margin:0 auto;padding:24px">
<div style="background:#111;color:#fff;padding:22px 26px;border-radius:10px 10px 0 0"><div style="font-size:13px;letter-spacing:.08em;text-transform:uppercase;color:#d4a94e">${SITE_NAME}</div><h1 style="margin:6px 0 0;font-size:22px">${esc(title)}</h1></div>
<div style="background:#fbfaf7;padding:26px;border-radius:0 0 10px 10px">
<p style="margin:0 0 14px">${esc(greeting)}</p>${body}
<p style="margin:22px 0 0;color:#888;font-size:12px">Questions? Just reply to this email.<br>${SITE_NAME} · <a href="${esc(frontendUrl())}" style="color:#888">${esc(frontendUrl().replace(/^https?:\/\//, ''))}</a></p>
</div></div></body></html>`;
}

export async function sendMail(to: string, subject: string, greeting: string, blocks: MailBlock[]) {
  if (!to) return { success: false, error: 'no recipient' };
  const result = await emailService.sendEmail({
    to,
    subject,
    html: layout(subject, greeting, blocks),
    replyTo: process.env.SMTP_REPLY_TO || undefined,
  });
  if (!result.success) {
    (globalThis as any).strapi?.log?.warn?.(`[mail] "${subject}" to ${to} not sent: ${result.error}`);
  }
  return result;
}

/** Copy for the site owner (ADMIN_NOTIFY_EMAIL). Silently skipped when unset. */
export async function notifyOwner(subject: string, blocks: MailBlock[]) {
  const to = process.env.ADMIN_NOTIFY_EMAIL;
  if (!to) return;
  await sendMail(to, subject, 'Hello,', blocks);
}

export const firstName = (name?: string | null) => String(name || '').trim().split(/\s+/)[0] || 'there';
