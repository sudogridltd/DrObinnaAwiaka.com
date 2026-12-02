import { useEffect, useState } from 'react';
import favicon from './extensions/favicon.png';
import { Book, Calendar, ChartBubble, Mail, ShoppingCart, TrendUp } from '@strapi/icons';

const backend = () => ((window as any).strapi?.backendURL as string | undefined) ?? '';

interface ShareInfo {
  state: string;
  pageUrl: string;
  cardUrl: string;
  shareText: string;
  title: string;
}

const STATE_LABEL: Record<string, string> = {
  open: 'Registration open',
  full: 'Batch full — registration closed',
  closed: 'Registration switched off',
  'no-batch': 'No current batch set',
  concluded: 'Current batch has ended — set the next batch',
};

/** Programme edit view: preview + copy/download the shareable QR card. */
function ShareCardPanel({ slug }: { slug: string }) {
  const [info, setInfo] = useState<ShareInfo | null>(null);
  const [error, setError] = useState('');
  const [copied, setCopied] = useState('');

  useEffect(() => {
    setError('');
    fetch(`${backend()}/api/programmes/${encodeURIComponent(slug)}/share`)
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`HTTP ${r.status}`))))
      .then(setInfo)
      .catch(() => setError('Save the programme first to see its share card.'));
  }, [slug]);

  const copy = async (label: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(label);
      setTimeout(() => setCopied(''), 2000);
    } catch {
      window.prompt('Copy this:', text);
    }
  };

  const btn: React.CSSProperties = {
    display: 'block',
    width: '100%',
    padding: '8px 12px',
    marginTop: 8,
    borderRadius: 4,
    border: '1px solid #4945ff',
    background: '#4945ff',
    color: '#fff',
    fontWeight: 600,
    fontSize: 12,
    cursor: 'pointer',
    textAlign: 'center',
    textDecoration: 'none',
  };
  const ghost: React.CSSProperties = { ...btn, background: 'transparent', color: '#4945ff' };

  if (error) return <p style={{ fontSize: 12, color: '#666687' }}>{error}</p>;
  if (!info) return <p style={{ fontSize: 12, color: '#666687' }}>Loading…</p>;

  return (
    <div style={{ width: '100%' }}>
      <p style={{ fontSize: 12, fontWeight: 600, margin: '0 0 8px' }}>{STATE_LABEL[info.state] ?? info.state}</p>
      <img src={info.cardUrl} alt="Share card" style={{ width: '100%', borderRadius: 6, border: '1px solid #dcdce4' }} />
      <button type="button" style={btn} onClick={() => copy('link', info.pageUrl)}>
        {copied === 'link' ? 'Copied!' : 'Copy registration link'}
      </button>
      <button type="button" style={ghost} onClick={() => copy('text', info.shareText)}>
        {copied === 'text' ? 'Copied!' : 'Copy share message'}
      </button>
      <a style={ghost} href={`${info.cardUrl}&download=1`} download>
        Download card (PNG)
      </a>
      <a style={ghost} href={info.pageUrl} target="_blank" rel="noreferrer">
        Open registration page
      </a>
    </div>
  );
}

const SharePanel = ({ model, document }: { model: string; document?: Record<string, any> }) => {
  if (model !== 'api::programme.programme' || !document?.slug) return null;
  return { title: 'Share card (QR)', content: <ShareCardPanel slug={String(document.slug)} /> };
};
SharePanel.type = 'share-card';

export default {
  config: {
    head: {
      favicon,
    },
    // the site's DO badge instead of the Strapi logo
    auth: { logo: favicon },
    menu: { logo: favicon },
  },
  register(app: any) {
    // Booking form pickers (server side: src/index.ts + services/admin-booking.ts)
    app.customFields.register([
      {
        name: 'session-type',
        type: 'string',
        intlLabel: { id: 'drob.field.session-type', defaultMessage: 'Session type' },
        intlDescription: { id: 'drob.field.session-type.desc', defaultMessage: 'Choose a service or type a new session type' },
        icon: Calendar,
        components: { Input: async () => import('./fields/SessionTypeInput') },
      },
      {
        name: 'session-time',
        type: 'datetime',
        intlLabel: { id: 'drob.field.session-time', defaultMessage: 'Session time' },
        intlDescription: { id: 'drob.field.session-time.desc', defaultMessage: 'Pick an open slot (same rules as the website)' },
        icon: Calendar,
        components: { Input: async () => import('./fields/SessionTimeInput') },
      },
    ]);

    // Business dashboard on the admin home screen (data: GET /drob-dashboard/stats)
    const w = (id: string, title: string, icon: any, name: string, link?: { label: string; href: string }) => ({
      id,
      title: { id: `drob.widget.${id}`, defaultMessage: title },
      icon,
      component: async () => (await import('./widgets/widgets'))[name as 'RevenueWidget'],
      ...(link ? { link: { label: { id: `drob.widget.${id}.link`, defaultMessage: link.label }, href: link.href } } : {}),
    });
    app.widgets?.register([
      w('revenue', 'Revenue', TrendUp, 'RevenueWidget', { label: 'Orders', href: '/content-manager/collection-types/api::order.order' }),
      w('sales', 'Best sellers', ShoppingCart, 'SalesWidget', { label: 'Products', href: '/content-manager/collection-types/api::product.product' }),
      w('bookings', 'Sessions', Calendar, 'BookingsWidget', { label: 'Bookings', href: '/content-manager/collection-types/api::booking-submission.booking-submission' }),
      w('events', 'Events & Xhale', ChartBubble, 'EventsWidget', { label: 'Programmes', href: '/content-manager/collection-types/api::programme.programme' }),
      w('audience', 'Audience', Mail, 'AudienceWidget', { label: 'Subscribers', href: '/content-manager/collection-types/api::newsletter-subscriber.newsletter-subscriber' }),
      w('library', 'Library & courses', Book, 'LibraryWidget'),
    ]);
  },
  bootstrap(app: any) {
    // Strapi 5's admin page has no <link rel="icon"> (config.head.favicon is
    // ignored), so the browser falls back to /favicon.ico. Set the badge here.
    try {
      document.querySelectorAll('link[rel~="icon"]').forEach((l) => l.remove());
      const link = document.createElement('link');
      link.rel = 'icon';
      link.type = 'image/png';
      link.href = favicon;
      document.head.appendChild(link);
    } catch {
      /* not in a browser */
    }
    app.getPlugin('content-manager')?.apis?.addEditViewSidePanel([SharePanel]);
  },
};
