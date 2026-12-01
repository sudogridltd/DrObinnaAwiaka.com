import { useEffect, useState } from 'react';
import favicon from './extensions/favicon.png';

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
  },
  bootstrap(app: any) {
    app.getPlugin('content-manager')?.apis?.addEditViewSidePanel([SharePanel]);
  },
};
