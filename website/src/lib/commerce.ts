/**
 * Client for the booking, checkout, events, offers and free-resource endpoints.
 * Errors carry the server's message so it can be shown to the visitor as-is.
 */
import { strapiApiUrl, strapiFetchUrl } from './strapi';
import type { StrapiEvent, StrapiLeadMagnet, StrapiOffer, StrapiProgramme, StrapiService } from '@/types/strapi';

async function call<T>(path: string, init: RequestInit = {}): Promise<T> {
  const res = await fetch(strapiFetchUrl(path), {
    ...init,
    headers: { 'Content-Type': 'application/json', ...(init.headers ?? {}) },
  });
  let body: any = null;
  try {
    body = await res.json();
  } catch {
    /* empty body */
  }
  if (!res.ok) {
    const msg = body?.error?.message || `Request failed (${res.status})`;
    const err = new Error(msg) as Error & { status?: number; details?: unknown };
    err.status = res.status;
    err.details = body?.error?.details;
    throw err;
  }
  return body as T;
}

const post = <T,>(path: string, data: unknown) => call<T>(path, { method: 'POST', body: JSON.stringify(data) });

export const formatNaira = (amount: number | null | undefined) =>
  `₦${Number(amount || 0).toLocaleString('en-NG', { maximumFractionDigits: 2 })}`;

export interface CustomerDetails {
  name: string;
  email: string;
  phone?: string;
}

/* ── Booking ─────────────────────────────────────────── */

export interface Slot {
  start: string;
  end: string;
  label: string;
}
export interface Availability {
  timezone: string;
  durationMinutes: number;
  maxDaysAhead: number;
  holdMinutes: number;
  days: Array<{ date: string; slots: Slot[] }>;
}

export const getAvailability = (service: string, from?: string, to?: string, credit?: string) =>
  call<Availability>(
    `/booking/availability?service=${encodeURIComponent(service)}${from ? `&from=${from}` : ''}${to ? `&to=${to}` : ''}${
      credit ? `&credit=${encodeURIComponent(credit)}` : ''
    }`
  );

export interface CreditInfo {
  status: 'unused' | 'used' | 'expired';
  expired: boolean;
  service: string | null;
  serviceTitle: string | null;
  name?: string;
  email?: string;
  phone?: string;
}
export const getCredit = (token: string) => call<CreditInfo>(`/booking/credit?token=${encodeURIComponent(token)}`);

export type ReserveResult =
  | { status: 'confirmed'; reference: string; start: string; end: string; timezone: string; service: string }
  | ({ status: 'payment_required'; holdMinutes: number } & CheckoutResult);

export const reserveBooking = (data: {
  service?: string;
  credit?: string;
  start: string;
  customer: CustomerDetails;
  goals?: string;
  notes?: string;
  captchaToken: string | null;
}) => post<ReserveResult>('/booking/reserve', data);

export async function getBookableServices(): Promise<StrapiService[]> {
  const res = await call<{ data: StrapiService[] }>(
    '/services?filters[bookable][$eq]=true&sort=order:asc&pagination[pageSize]=50'
  );
  return res.data;
}

/* ── Checkout ────────────────────────────────────────── */

export interface CheckoutResult {
  order: string;
  token: string;
  amount: number;
  authorizationUrl: string | null;
}

export const checkoutProducts = (
  items: Array<{ productId: string; quantity: number }>,
  customer: CustomerDetails,
  confirmRepurchase = false
) => post<CheckoutResult>('/checkout', { type: 'product', items, customer, confirmRepurchase });

/** Products the server says this email already owns (409 ALREADY_OWNED), else null. */
export function alreadyOwned(err: unknown): Array<{ productId: string; slug: string; title: string }> | null {
  const e = err as { details?: { code?: string; products?: Array<{ productId: string; slug: string; title: string }> } };
  return e?.details?.code === 'ALREADY_OWNED' ? e.details.products ?? [] : null;
}

export const checkoutEvent = (event: string, customer: CustomerDetails) =>
  post<CheckoutResult>('/checkout', { type: 'event', event, customer });

export const checkoutOffer = (offer: string, parent: { order: string; token: string } | null, customer?: CustomerDetails) =>
  post<CheckoutResult>(
    '/checkout',
    parent ? { type: 'offer', offer, parentOrder: parent.order, parentToken: parent.token } : { type: 'offer', offer, customer }
  );

/** Send the browser to Paystack, or straight to the success page when nothing is due. */
export function goToPayment(result: CheckoutResult) {
  window.location.href =
    result.authorizationUrl ?? `/checkout/success?order=${encodeURIComponent(result.order)}&token=${result.token}`;
}

export interface OrderView {
  order: string;
  status: 'pending' | 'paid' | 'failed' | 'refunded' | 'cancelled';
  type: 'product' | 'event-ticket' | 'offer' | 'booking' | 'booking-deposit';
  total: number;
  customerName: string;
  customerEmail: string;
  items: Array<{ title: string; quantity: number; unitPrice: number; download: string | null; accessUrl: string | null }>;
  credits: Array<{ service: string; status: string; url: string | null }>;
  event: null | {
    programme?: { slug: string; title: string } | null;
    title: string;
    slug: string;
    date: string;
    time: string;
    location?: string;
    joinInstructions: string | null;
    communityUrl: string | null;
  };
  booking: null | { status: string; details: Array<[string, string]> };
  offer: null | { title: string; download: string | null; accessUrl: string | null };
  nextOffer: null | { slug: string };
  libraryUrl: string;
}

export const getOrder = (order: string, token: string) =>
  call<OrderView>(`/checkout/order?order=${encodeURIComponent(order)}&token=${encodeURIComponent(token)}`);

/* ── Events, offers, free resources ──────────────────── */

export async function getUpcomingEvents(): Promise<StrapiEvent[]> {
  const now = new Date().toISOString();
  const res = await call<{ data: StrapiEvent[] }>(
    `/events?filters[endAt][$gt]=${now}&sort=startAt:asc&populate=image&pagination[pageSize]=50`
  );
  return res.data;
}

export async function getEvent(slug: string): Promise<StrapiEvent | null> {
  const res = await call<{ data: StrapiEvent[] }>(
    `/events?filters[slug][$eq]=${encodeURIComponent(slug)}&populate[image]=true&populate[highlights]=true&populate[seo]=true&populate[programme][fields][0]=slug&populate[programme][fields][1]=title`
  );
  return res.data[0] ?? null;
}

export async function getOffer(slug: string): Promise<StrapiOffer | null> {
  const res = await call<{ data: StrapiOffer[] }>(
    `/offers?filters[slug][$eq]=${encodeURIComponent(slug)}&populate=steps&populate=deliverables`
  );
  return res.data[0] ?? null;
}

export async function getLeadMagnet(slug: string): Promise<StrapiLeadMagnet | null> {
  const res = await call<{ data: StrapiLeadMagnet[] }>(
    `/lead-magnets?filters[slug][$eq]=${encodeURIComponent(slug)}&populate=image&populate=bullets&populate=seo`
  );
  return res.data[0] ?? null;
}

export async function getLeadMagnets(): Promise<StrapiLeadMagnet[]> {
  const res = await call<{ data: StrapiLeadMagnet[] }>('/lead-magnets?populate=image&pagination[pageSize]=50');
  return res.data;
}

export const claimLeadMagnet = (slug: string, customer: CustomerDetails, captchaToken: string | null) =>
  post<{ download: string | null; access: string | null; message: string | null }>('/free-resources/claim', {
    slug,
    customer,
    captchaToken,
  });

/* ── Programmes (Xhale) ──────────────────────────────── */

export type ProgrammeState = 'open' | 'full' | 'closed' | 'no-batch' | 'concluded';

export interface ProgrammeStatus {
  state: ProgrammeState;
  seatsLeft: number | null;
  batch: null | {
    title: string;
    label: string | null;
    startAt: string;
    endAt: string;
    timeNote: string | null;
    location: string | null;
    price: number;
    originalPrice: number | null;
    capacity: number | null;
  };
  questions: Array<{ id: number; label: string; type: 'short-text' | 'long-text' | 'choice'; required: boolean; options: string[] }>;
}

export async function getProgrammes(): Promise<StrapiProgramme[]> {
  const res = await call<{ data: StrapiProgramme[] }>('/programmes?sort=order:asc&populate=image&pagination[pageSize]=50');
  return res.data;
}

export async function getProgramme(slug: string): Promise<StrapiProgramme | null> {
  const res = await call<{ data: StrapiProgramme[] }>(
    `/programmes?filters[slug][$eq]=${encodeURIComponent(slug)}&populate=image&populate=seo`
  );
  return res.data[0] ?? null;
}

export const getProgrammeStatus = (slug: string) => call<ProgrammeStatus>(`/programmes/${encodeURIComponent(slug)}/status`);

export const registerForProgramme = (
  slug: string,
  customer: CustomerDetails,
  answers: Record<number, string>,
  captchaToken: string | null
) => post<CheckoutResult>(`/programmes/${encodeURIComponent(slug)}/register`, { customer, answers, captchaToken });

export const joinWaitlist = (slug: string, customer: CustomerDetails, captchaToken: string | null) =>
  post<{ ok: boolean }>(`/programmes/${encodeURIComponent(slug)}/waitlist`, { customer, captchaToken });

/** Share card image + the public page it points to. */
export function programmeShare(p: Pick<StrapiProgramme, 'slug' | 'title' | 'tagline' | 'updatedAt'>) {
  const v = encodeURIComponent(String(p.updatedAt ?? '').slice(0, 19));
  const pageUrl = `${typeof window !== 'undefined' ? window.location.origin : 'https://drobinnaawiaka.com'}/xhale/${p.slug}`;
  return {
    pageUrl,
    cardUrl: strapiApiUrl(`/programmes/${p.slug}/card.png?v=${v}`),
    downloadUrl: strapiApiUrl(`/programmes/${p.slug}/card.png?v=${v}&download=1`),
    text: `${p.title}${p.tagline ? ` — ${p.tagline}` : ''}. Register here:`,
  };
}
