/**
 * Passwordless sign-in for the customer library: email → 6-digit code → session.
 *
 * - Codes: 6 digits, valid 10 minutes, 5 attempts, at most 5 requested per
 *   email per hour. Only a keyed hash is stored.
 * - Sessions: random 32-byte token in an httpOnly cookie (api domain, SameSite
 *   Lax — the site and the API are the same site), valid 30 days. Only a hash
 *   is stored. A Bearer header is accepted too (non-browser clients, tests).
 */
import crypto from 'crypto';
import { firstName, sendMail } from './mailer';

export const SESSION_COOKIE = 'drob_session';
const CODE_TTL_MIN = 10;
const MAX_ATTEMPTS = 5;
const MAX_CODES_PER_HOUR = 5;
const SESSION_DAYS = 30;

const key = () => (process.env.APP_KEYS || 'dev-key').split(',')[0];
const hash = (value: string) => crypto.createHmac('sha256', key()).update(value).digest('hex');
const sameHash = (a: string, b: string) => a.length === b.length && crypto.timingSafeEqual(Buffer.from(a), Buffer.from(b));

export const normaliseEmail = (email: unknown) => String(email ?? '').trim().toLowerCase().slice(0, 160);
export const isEmail = (email: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);

/** Send a sign-in code. Always "succeeds" so the response never reveals who has an account. */
export async function requestCode(strapi: any, rawEmail: string): Promise<void> {
  const email = normaliseEmail(rawEmail);
  if (!isEmail(email)) return;
  const since = new Date(Date.now() - 3_600_000).toISOString();
  const recent = await strapi.documents('api::login-code.login-code').count({
    filters: { email, createdAt: { $gt: since } },
  });
  if (recent >= MAX_CODES_PER_HOUR) return;

  const code = String(crypto.randomInt(0, 1_000_000)).padStart(6, '0');
  await strapi.documents('api::login-code.login-code').create({
    data: {
      email,
      codeHash: hash(`${email}:${code}`),
      expiresAt: new Date(Date.now() + CODE_TTL_MIN * 60_000).toISOString(),
      attempts: 0,
    },
  });
  const customer = await strapi.documents('api::customer.customer').findFirst({ filters: { email } });
  await sendMail(email, `Your sign-in code: ${code}`, `Hi ${firstName(customer?.firstName)},`, [
    {
      paragraphs: [
        `Your code to open your library is:`,
        code,
        `It expires in ${CODE_TTL_MIN} minutes. If you didn't ask for it, you can ignore this email.`,
      ],
    },
  ]);
}

/** Check a code; on success create a session and return its token. */
export async function verifyCode(strapi: any, rawEmail: string, rawCode: string): Promise<string | null> {
  const email = normaliseEmail(rawEmail);
  const code = String(rawCode ?? '').replace(/\D/g, '');
  if (!isEmail(email) || code.length !== 6) return null;

  const latest = (await strapi.documents('api::login-code.login-code').findFirst({
    filters: { email, usedAt: { $null: true }, expiresAt: { $gt: new Date().toISOString() } },
    sort: 'createdAt:desc',
  })) as any;
  if (!latest || (latest.attempts ?? 0) >= MAX_ATTEMPTS) return null;

  if (!sameHash(latest.codeHash, hash(`${email}:${code}`))) {
    await strapi.documents('api::login-code.login-code').update({
      documentId: latest.documentId,
      data: { attempts: (latest.attempts ?? 0) + 1 },
    });
    return null;
  }
  await strapi.documents('api::login-code.login-code').update({
    documentId: latest.documentId,
    data: { usedAt: new Date().toISOString() },
  });

  const token = crypto.randomBytes(32).toString('hex');
  await strapi.documents('api::account-session.account-session').create({
    data: {
      tokenHash: hash(`session:${token}`),
      email,
      expiresAt: new Date(Date.now() + SESSION_DAYS * 86_400_000).toISOString(),
      lastSeenAt: new Date().toISOString(),
    },
  });
  return token;
}

function tokenFrom(ctx: any): string | null {
  const auth = String(ctx.request.headers?.authorization ?? '');
  if (auth.startsWith('Bearer ')) return auth.slice(7).trim() || null;
  return ctx.cookies.get(SESSION_COOKIE) || null;
}

/** The signed-in email for this request, or null. */
export async function sessionEmail(strapi: any, ctx: any): Promise<string | null> {
  const token = tokenFrom(ctx);
  if (!token || !/^[a-f0-9]{64}$/.test(token)) return null;
  const session = (await strapi.documents('api::account-session.account-session').findFirst({
    filters: { tokenHash: hash(`session:${token}`), expiresAt: { $gt: new Date().toISOString() } },
  })) as any;
  if (!session) return null;
  // touch at most once an hour
  if (!session.lastSeenAt || Date.now() - new Date(session.lastSeenAt).getTime() > 3_600_000) {
    await strapi.documents('api::account-session.account-session').update({
      documentId: session.documentId,
      data: { lastSeenAt: new Date().toISOString() },
    });
  }
  return session.email;
}

export function setSessionCookie(ctx: any, token: string) {
  ctx.cookies.set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: !!ctx.request.secure,
    maxAge: SESSION_DAYS * 86_400_000,
    path: '/',
    overwrite: true,
  });
}

export async function endSession(strapi: any, ctx: any) {
  const token = tokenFrom(ctx);
  if (token && /^[a-f0-9]{64}$/.test(token)) {
    const s = (await strapi.documents('api::account-session.account-session').findFirst({
      filters: { tokenHash: hash(`session:${token}`) },
    })) as any;
    if (s) await strapi.documents('api::account-session.account-session').delete({ documentId: s.documentId });
  }
  ctx.cookies.set(SESSION_COOKIE, '', { httpOnly: true, sameSite: 'lax', secure: !!ctx.request.secure, maxAge: 0, path: '/', overwrite: true });
}
