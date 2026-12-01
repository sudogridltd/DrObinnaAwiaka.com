/**
 * Shareable "scan to register" card for a programme (e.g. Xhale for Singles):
 * a 1080×1350 portrait graphic with the programme name, tagline, current batch
 * and a QR code linking to its registration page. Served as PNG (for
 * WhatsApp/Instagram/Facebook) or SVG.
 */
import QRCode from 'qrcode';
import sharp from 'sharp';

const W = 1080;
const H = 1350;

const esc = (s: unknown) =>
  String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

/** Greedy word wrap by character budget (good enough for a bold sans-serif). */
function wrap(text: string, maxChars: number, maxLines: number): string[] {
  const words = String(text || '').split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let line = '';
  for (const w of words) {
    const next = line ? `${line} ${w}` : w;
    if (next.length > maxChars && line) {
      lines.push(line);
      line = w;
    } else {
      line = next;
    }
  }
  if (line) lines.push(line);
  if (lines.length > maxLines) {
    const kept = lines.slice(0, maxLines);
    kept[maxLines - 1] = kept[maxLines - 1].replace(/\s*\S*$/, '') + '…';
    return kept;
  }
  return lines;
}

/** QR code as one SVG path of unit squares, scaled into a box. */
function qrPath(url: string, x: number, y: number, size: number, color: string): string {
  const qr = QRCode.create(url, { errorCorrectionLevel: 'M' });
  const n = qr.modules.size;
  const data = qr.modules.data;
  const cell = size / n;
  let d = '';
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      if (data[r * n + c]) d += `M${(x + c * cell).toFixed(2)} ${(y + r * cell).toFixed(2)}h${cell.toFixed(2)}v${cell.toFixed(2)}h-${cell.toFixed(2)}z`;
    }
  }
  return `<path d="${d}" fill="${color}"/>`;
}

export interface CardInput {
  brand: string; // "Xhale"
  group: string; // "Singles"
  tagline?: string | null; // "Scan to get married"
  accent?: string | null; // "#2BB3A3"
  url: string; // registration page
  batchLine?: string | null; // "Batch 3 · Sat 14 March 2027"
  venueLine?: string | null; // "Lagos"
  statusLine?: string | null; // "Registration open" / "Join the waitlist"
  host?: string; // "Dr Obinna Awiaka"
}

export function cardSvg(input: CardInput): string {
  const accent = /^#[0-9a-fA-F]{6}$/.test(String(input.accent)) ? String(input.accent) : '#2BB3A3';
  const groupLines = wrap(`for ${input.group}`, 14, 2);
  const tagLines = input.tagline ? wrap(input.tagline, 22, 2) : [];
  const qrSize = 400;
  const qrBox = qrSize + 64;
  const qrX = (W - qrBox) / 2;
  const displayUrl = input.url.replace(/^https?:\/\//, '');

  let y = 230;
  const groupText = groupLines
    .map((l, i) => `<text x="${W / 2}" y="${y + i * 104}" text-anchor="middle" font-size="96" font-weight="800" fill="#FFFFFF">${esc(l)}</text>`)
    .join('');
  y += groupLines.length * 104 + 10;
  const tagText = tagLines
    .map((l, i) => `<text x="${W / 2}" y="${y + i * 64}" text-anchor="middle" font-size="56" font-weight="700" fill="${accent}">${esc(l)}</text>`)
    .join('');
  y += tagLines.length * 64 + 20;
  const meta = [input.batchLine, input.venueLine]
    .filter(Boolean)
    .map((l, i) => `<text x="${W / 2}" y="${y + i * 46}" text-anchor="middle" font-size="34" fill="#C9D4D2">${esc(l)}</text>`)
    .join('');
  y += [input.batchLine, input.venueLine].filter(Boolean).length * 46;
  // QR sits under the text, never so low that the caption hits the footer
  const qrY = Math.min(Math.max(y + 30, 520), H - qrBox - 230);

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" font-family="Inter, 'Helvetica Neue', Arial, sans-serif">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="0.4" y2="1">
      <stop offset="0" stop-color="#0B1514"/>
      <stop offset="1" stop-color="#05201D"/>
    </linearGradient>
    <radialGradient id="glow" cx="0.5" cy="0.62" r="0.55">
      <stop offset="0" stop-color="${accent}" stop-opacity="0.35"/>
      <stop offset="1" stop-color="${accent}" stop-opacity="0"/>
    </radialGradient>
  </defs>
  <rect width="${W}" height="${H}" fill="url(#bg)"/>
  <rect width="${W}" height="${H}" fill="url(#glow)"/>
  <rect x="24" y="24" width="${W - 48}" height="${H - 48}" rx="36" fill="none" stroke="${accent}" stroke-opacity="0.45" stroke-width="3"/>
  <text x="${W / 2}" y="120" text-anchor="middle" font-size="44" font-weight="800" letter-spacing="18" fill="${accent}">${esc(String(input.brand || 'Xhale').toUpperCase())}</text>
  ${groupText}${tagText}${meta}
  <rect x="${qrX}" y="${qrY}" width="${qrBox}" height="${qrBox}" rx="28" fill="#FFFFFF"/>
  ${qrPath(input.url, qrX + 32, qrY + 32, qrSize, '#0B1514')}
  <text x="${W / 2}" y="${qrY + qrBox + 64}" text-anchor="middle" font-size="40" font-weight="700" fill="#FFFFFF">${esc(input.statusLine || 'Scan to register')}</text>
  <text x="${W / 2}" y="${qrY + qrBox + 112}" text-anchor="middle" font-size="30" fill="#C9D4D2">${esc(displayUrl)}</text>
  <text x="${W / 2}" y="${H - 64}" text-anchor="middle" font-size="28" font-weight="600" letter-spacing="4" fill="#8FA3A0">${esc(String(input.host || 'Dr Obinna Awiaka').toUpperCase())}</text>
</svg>`;
}

export async function cardPng(input: CardInput): Promise<Buffer> {
  return sharp(Buffer.from(cardSvg(input))).png({ compressionLevel: 9 }).toBuffer();
}
