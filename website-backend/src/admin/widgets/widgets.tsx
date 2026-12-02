import { Box, Flex, Grid, Typography } from '@strapi/design-system';
import { Bars, Kpi, Meter, Row, State, naira, nairaShort, useStats } from './shared';

const TYPE_LABEL: Record<string, string> = {
  product: 'Shop',
  booking: 'Sessions',
  'event-ticket': 'Events & Xhale',
  offer: 'One-time offers',
};

export function RevenueWidget() {
  const { data, error } = useStats();
  return (
    <State data={data} error={error}>
      {() => {
        const r = data.revenue;
        const change = r.lastMonth ? Math.round(((r.thisMonth - r.lastMonth) / r.lastMonth) * 100) : null;
        return (
          <Flex direction="column" alignItems="stretch" gap={3}>
            <Grid.Root gap={4}>
              <Grid.Item col={6} direction="column" alignItems="start">
                <Kpi label="This month" value={naira(r.thisMonth)} hint={`${r.ordersThisMonth} paid order${r.ordersThisMonth === 1 ? '' : 's'}`} />
              </Grid.Item>
              <Grid.Item col={6} direction="column" alignItems="start">
                <Kpi label="Last month" value={naira(r.lastMonth)} hint={change === null ? '—' : `${change >= 0 ? '▲' : '▼'} ${Math.abs(change)}% vs last month`} />
              </Grid.Item>
            </Grid.Root>
            <Bars items={r.last12Months} format={naira} />
            <Flex gap={4} wrap="wrap">
              {r.byType.map((t: any) => (
                <Typography key={t.type} variant="pi" textColor="neutral600">
                  {TYPE_LABEL[t.type] ?? t.type}: <strong>{nairaShort(t.value)}</strong>
                </Typography>
              ))}
            </Flex>
          </Flex>
        );
      }}
    </State>
  );
}

export function SalesWidget() {
  const { data, error } = useStats();
  return (
    <State data={data} error={error}>
      {() => {
        const s = data.sales;
        const rate = s.offers.shown ? Math.round((s.offers.taken / s.offers.shown) * 100) : null;
        return (
          <Flex direction="column" alignItems="stretch" gap={3}>
            <Typography variant="sigma" textColor="neutral600">Best sellers · last 90 days</Typography>
            {s.topProducts.length ? (
              s.topProducts.map((p: any) => <Row key={p.title} left={`${p.title} (${p.count})`} right={naira(p.revenue)} />)
            ) : (
              <Typography textColor="neutral600">No shop sales in the last 90 days.</Typography>
            )}
            <Box paddingTop={2}>
              <Kpi
                label="One-time offer take-up"
                value={rate === null ? '—' : `${rate}%`}
                hint={`${s.offers.taken} accepted after ${s.offers.shown} eligible purchase${s.offers.shown === 1 ? '' : 's'} (12 months)`}
              />
            </Box>
          </Flex>
        );
      }}
    </State>
  );
}

export function BookingsWidget() {
  const { data, error } = useStats();
  return (
    <State data={data} error={error}>
      {() => {
        const b = data.bookings;
        return (
          <Flex direction="column" alignItems="stretch" gap={3}>
            <Typography variant="sigma" textColor="neutral600">Next 7 days ({b.next7Days.length})</Typography>
            {b.next7Days.length ? (
              b.next7Days.slice(0, 5).map((s: any, i: number) => (
                <Row key={i} left={`${s.name} · ${s.session}`} right={`${s.when}${s.status === 'pending' ? ' (pending)' : ''}`} />
              ))
            ) : (
              <Typography textColor="neutral600">No sessions booked this week.</Typography>
            )}
            <Typography variant="sigma" textColor="neutral600">Sessions per week</Typography>
            <Bars items={b.perWeek} height={70} />
            <Typography variant="pi" textColor="neutral600">
              Last 90 days: {b.last90Days.completed} completed · {b.last90Days.cancelled} cancelled · {b.last90Days.noShow} no-show
            </Typography>
          </Flex>
        );
      }}
    </State>
  );
}

export function EventsWidget() {
  const { data, error } = useStats();
  return (
    <State data={data} error={error}>
      {() => {
        const e = data.events;
        return (
          <Flex direction="column" alignItems="stretch" gap={2}>
            <Typography variant="sigma" textColor="neutral600">Xhale groups</Typography>
            {e.programmes.map((p: any) => (
              <Meter
                key={p.title}
                label={`${p.title}${p.batch ? ` · ${p.batch}` : ''}`}
                value={p.sold}
                max={p.capacity}
                text={`${p.batch ? `${p.sold}${p.capacity ? `/${p.capacity}` : ''} seats` : 'no batch'}${p.open ? '' : ' · closed'}${p.waiting ? ` · ${p.waiting} waiting` : ''}`}
              />
            ))}
            <Box paddingTop={2}>
              <Typography variant="sigma" textColor="neutral600">Upcoming events</Typography>
            </Box>
            {e.upcoming.length ? (
              e.upcoming.slice(0, 4).map((ev: any) => (
                <Meter key={ev.title + ev.date} label={`${ev.title} · ${ev.date}`} value={ev.sold} max={ev.capacity} text={`${ev.sold}${ev.capacity ? `/${ev.capacity}` : ''} seats`} />
              ))
            ) : (
              <Typography textColor="neutral600">No upcoming events.</Typography>
            )}
          </Flex>
        );
      }}
    </State>
  );
}

export function AudienceWidget() {
  const { data, error } = useStats();
  return (
    <State data={data} error={error}>
      {() => {
        const a = data.audience;
        const lastWeek = a.perWeek[a.perWeek.length - 1]?.value ?? 0;
        return (
          <Flex direction="column" alignItems="stretch" gap={3}>
            <Grid.Root gap={4}>
              <Grid.Item col={6} direction="column" alignItems="start">
                <Kpi label="Subscribers" value={a.totalSubscribers.toLocaleString()} />
              </Grid.Item>
              <Grid.Item col={6} direction="column" alignItems="start">
                <Kpi label="New this week" value={lastWeek} />
              </Grid.Item>
            </Grid.Root>
            <Bars items={a.perWeek} height={70} />
            {a.topLeadMagnets.length > 0 && (
              <Box>
                <Typography variant="sigma" textColor="neutral600">Top free resources (8 weeks)</Typography>
                {a.topLeadMagnets.map((m: any) => <Row key={m.slug} left={m.slug} right={`${m.count} sign-ups`} />)}
              </Box>
            )}
          </Flex>
        );
      }}
    </State>
  );
}

export function LibraryWidget() {
  const { data, error } = useStats();
  return (
    <State data={data} error={error}>
      {() => {
        const l = data.library;
        return (
          <Flex direction="column" alignItems="stretch" gap={3}>
            <Grid.Root gap={4}>
              <Grid.Item col={6} direction="column" alignItems="start">
                <Kpi label="Buyers with a library" value={l.owners} />
              </Grid.Item>
              <Grid.Item col={6} direction="column" alignItems="start">
                <Kpi label="Active (30 days)" value={l.activeLearners30d} />
              </Grid.Item>
            </Grid.Root>
            <Typography variant="sigma" textColor="neutral600">Course progress</Typography>
            {l.courses.length ? (
              l.courses.map((c: any) => (
                <Meter key={c.title} label={c.title} value={c.avgProgress} max={100} text={`${c.avgProgress}% avg · ${c.finished}/${c.learners} finished`} />
              ))
            ) : (
              <Typography textColor="neutral600">No course learners yet.</Typography>
            )}
          </Flex>
        );
      }}
    </State>
  );
}
