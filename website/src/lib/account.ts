/**
 * Customer library client. The session is an httpOnly cookie on the API domain,
 * so every call is made with credentials: 'include'.
 */
import { strapiFetchUrl } from './strapi';

async function call<T>(path: string, init: RequestInit = {}): Promise<T> {
  const res = await fetch(strapiFetchUrl(path), {
    ...init,
    credentials: 'include',
    headers: { 'Content-Type': 'application/json', ...(init.headers ?? {}) },
  });
  let body: any = null;
  try {
    body = await res.json();
  } catch {
    /* empty */
  }
  if (!res.ok) {
    const err = new Error(body?.error?.message || `Request failed (${res.status})`) as Error & { status?: number };
    err.status = res.status;
    throw err;
  }
  return body as T;
}
const post = <T,>(path: string, data: unknown) => call<T>(path, { method: 'POST', body: JSON.stringify(data) });

export type ItemKind = 'course' | 'ebook' | 'resource' | 'bundle';

export interface Library {
  email: string;
  items: Array<{ slug: string; title: string; kind: ItemKind; image: string | null; source: string; progress: { done: number; total: number } | null }>;
  orders: Array<{ order: string; date: string; total: number; type: string; summary: string; url: string }>;
  events: Array<{ title: string; date: string; time: string; location?: string; joinInstructions: string | null; communityUrl: string | null }>;
  bookings: Array<{ service: string; date: string; time: string; status: string }>;
  credits: Array<{ service: string; url: string }>;
}

export interface Lesson {
  key: string;
  title: string;
  durationMinutes: number | null;
  notes: string | null;
  video: null | { type: 'embed' | 'file' | 'link'; src: string };
  attachment: null | { name: string; url: string };
  done: boolean;
}

export interface LibraryItem {
  slug: string;
  title: string;
  kind: ItemKind;
  image: string | null;
  description: string | null;
  note: string | null;
  download: string | null;
  readOnline: string | null;
  accessUrl: string | null;
  modules: Array<{ title: string; lessons: Lesson[] }>;
  assets: Array<{ title: string; kind: string; description: string | null; durationMinutes: number | null; url: string | null; downloadUrl: string | null; external: boolean }>;
  bundleItems: Array<{ slug: string; title: string; category: string; image: string | null }>;
  progress: { done: number; total: number; last: string | null } | null;
}

export interface Outline {
  kind: ItemKind;
  modules: Array<{ title: string; lessons: Array<{ title: string; durationMinutes: number | null; preview: boolean }> }>;
  assets: Array<{ title: string; kind: string; durationMinutes: number | null }>;
  bundleItems: Array<{ slug: string; title: string; category: string }>;
  hasDownload: boolean;
  readOnline: boolean;
}

export const account = {
  requestCode: (email: string) => post<{ ok: true }>('/account/code', { email }),
  verify: (email: string, code: string) => post<{ ok: true; email: string }>('/account/verify', { email, code }),
  logout: () => post<{ ok: true }>('/account/logout', {}),
  me: () => call<{ email: string | null }>('/account/me'),
  owned: () => call<{ email: string | null; slugs: string[] }>('/account/owned'),
  library: () => call<Library>('/account/library'),
  item: (slug: string) => call<LibraryItem>(`/account/items/${encodeURIComponent(slug)}`),
  setDone: (product: string, lesson: string, done: boolean) =>
    post<{ completed: string[]; last: string }>('/account/progress', { product, lesson, done }),
  outline: (slug: string) => call<Outline>(`/catalog/${encodeURIComponent(slug)}`),
};

/** Very small markdown → HTML for lesson notes (escaped; bold, italic, links, paragraphs, lists). */
export function notesToHtml(md: string): string {
  const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const inline = (s: string) =>
    esc(s)
      .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
      .replace(/\*(.+?)\*/g, '<em>$1</em>')
      .replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>');
  return md
    .split(/\n{2,}/)
    .map((block) => {
      const lines = block.split('\n');
      if (lines.every((l) => /^\s*[-*]\s+/.test(l))) return `<ul>${lines.map((l) => `<li>${inline(l.replace(/^\s*[-*]\s+/, ''))}</li>`).join('')}</ul>`;
      return `<p>${lines.map(inline).join('<br>')}</p>`;
    })
    .join('');
}
