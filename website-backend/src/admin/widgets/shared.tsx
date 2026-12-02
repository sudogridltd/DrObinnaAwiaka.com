import { useEffect, useState } from 'react';
import { useFetchClient } from '@strapi/strapi/admin';
import { Box, Flex, Loader, Typography } from '@strapi/design-system';

/** One request for all widgets on the home screen (the server caches for a minute). */
let pending: Promise<any> | null = null;

export function useStats() {
  const { get } = useFetchClient();
  const [data, setData] = useState<any>(null);
  const [error, setError] = useState(false);
  useEffect(() => {
    pending ??= get('/drob-dashboard/stats').then((r: any) => r.data);
    pending
      .then(setData)
      .catch(() => {
        pending = null;
        setError(true);
      });
  }, [get]);
  return { data, error };
}

export const naira = (n: number) => `₦${Math.round(n || 0).toLocaleString('en-NG')}`;
export const nairaShort = (n: number) =>
  n >= 1_000_000 ? `₦${(n / 1_000_000).toFixed(1)}m` : n >= 1_000 ? `₦${Math.round(n / 1_000)}k` : `₦${Math.round(n)}`;

const ACCENT = '#2BB3A3';

export function State({ data, error, children }: { data: any; error: boolean; children: () => React.ReactNode }) {
  if (error)
    return (
      <Flex height="100%" justifyContent="center" alignItems="center">
        <Typography textColor="danger600">Could not load stats.</Typography>
      </Flex>
    );
  if (!data)
    return (
      <Flex height="100%" justifyContent="center" alignItems="center">
        <Loader small>Loading</Loader>
      </Flex>
    );
  return <>{children()}</>;
}

/** Big number with a small caption. */
export function Kpi({ label, value, hint }: { label: string; value: React.ReactNode; hint?: React.ReactNode }) {
  return (
    <Box>
      <Typography variant="sigma" textColor="neutral600">{label}</Typography>
      <Box>
        <Typography variant="alpha" fontWeight="bold">{value}</Typography>
      </Box>
      {hint && <Typography variant="pi" textColor="neutral600">{hint}</Typography>}
    </Box>
  );
}

/** Compact vertical bar chart (SVG) with labels under each bar. */
export function Bars({ items, format = (n: number) => String(n), height = 110 }: { items: Array<{ label: string; value: number }>; format?: (n: number) => string; height?: number }) {
  const max = Math.max(1, ...items.map((i) => i.value));
  const w = 100 / Math.max(1, items.length);
  return (
    <Box>
      <svg viewBox={`0 0 100 ${height}`} preserveAspectRatio="none" width="100%" height={height} role="img" aria-label="bar chart">
        {items.map((it, i) => {
          const h = Math.max(it.value > 0 ? 2 : 0, (it.value / max) * (height - 4));
          return (
            <rect key={i} x={i * w + w * 0.15} y={height - h} width={w * 0.7} height={h} rx={0.8} fill={ACCENT}>
              <title>{`${it.label}: ${format(it.value)}`}</title>
            </rect>
          );
        })}
      </svg>
      <Flex justifyContent="space-between" paddingTop={1}>
        {items.map((it, i) => (
          <Typography key={i} variant="pi" textColor="neutral500" style={{ width: `${w}%`, textAlign: 'center', fontSize: 10 }}>
            {i % Math.ceil(items.length / 6) === 0 || i === items.length - 1 ? it.label : ''}
          </Typography>
        ))}
      </Flex>
    </Box>
  );
}

/** Horizontal progress bar with label and value text. */
export function Meter({ label, value, max, text }: { label: string; value: number; max: number | null; text: string }) {
  const pct = max ? Math.min(100, Math.round((value / max) * 100)) : 0;
  return (
    <Box paddingBottom={2}>
      <Flex justifyContent="space-between">
        <Typography variant="omega" ellipsis>{label}</Typography>
        <Typography variant="pi" textColor="neutral600">{text}</Typography>
      </Flex>
      <Box background="neutral150" hasRadius style={{ height: 6, marginTop: 4, overflow: 'hidden' }}>
        <div style={{ width: `${max ? pct : 0}%`, height: '100%', background: ACCENT }} />
      </Box>
    </Box>
  );
}

export function Row({ left, right }: { left: React.ReactNode; right: React.ReactNode }) {
  return (
    <Flex justifyContent="space-between" gap={2} paddingBottom={1}>
      <Typography variant="omega" ellipsis>{left}</Typography>
      <Typography variant="omega" fontWeight="semiBold">{right}</Typography>
    </Flex>
  );
}
