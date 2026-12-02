import { forwardRef, useEffect, useState } from 'react';
import { getFetchClient, useField, useForm, unstable_useContentManagerContext as useContentManagerContext } from '@strapi/strapi/admin';
import { Box, Button, DatePicker, DateTimePicker, Field, Flex, Loader, Typography } from '@strapi/design-system';
import { dateInZone, findService, formatInZone, useBookingOptions } from './options';

interface Slot {
  start: string;
  end: string;
  label: string;
}

// The design-system DatePicker reads its value as a UTC date and returns the
// chosen day as local midnight; convert both ways so the day never shifts.
const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const fromYmd = (s: string) => {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d, 12));
};

/**
 * Booking "Session time": choose a day, then one of its open slots — the same
 * slots the website offers for the chosen session type (working hours,
 * blocked dates, buffer and other bookings all applied). "Other time" allows
 * any date and time when you need to book outside the open slots.
 */
const SessionTimeInput = forwardRef<HTMLInputElement, any>((props, ref) => {
  const { name, label, hint, required, disabled } = props;
  const field = useField<string | null>(name);
  const sessionType = useForm('SessionTimeInput', (s: any) => s.values?.sessionType as string | undefined);
  const cm: any = useContentManagerContext();
  const documentId = cm?.id && cm.id !== 'create' ? String(cm.id) : '';
  const { data: options } = useBookingOptions();
  const tz = options?.timezone ?? 'Africa/Lagos';
  const service = findService(options, sessionType);
  const duration = service?.durationMinutes ?? 60;

  const value = field.value || null;
  const [day, setDay] = useState<string>('');
  const [slots, setSlots] = useState<Slot[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [manual, setManual] = useState(false);

  // Start on the booked day, or today
  useEffect(() => {
    if (!options || day) return;
    setDay(value ? dateInZone(value, tz) : dateInZone(Date.now(), tz));
  }, [options, value, tz, day]);

  useEffect(() => {
    if (!day) return;
    let live = true;
    setLoading(true);
    const q = new URLSearchParams({ date: day, duration: String(duration) });
    if (documentId) q.set('exclude', documentId);
    getFetchClient()
      .get(`/drob-dashboard/booking-slots?${q}`)
      .then((r: any) => live && setSlots(r.data?.date === day ? r.data.slots : []))
      .catch(() => live && setSlots([]))
      .finally(() => live && setLoading(false));
    return () => {
      live = false;
    };
  }, [day, duration, documentId]);

  const set = (iso: string | null) => field.onChange(name, iso);
  const selectedInSlots = !!value && !!slots?.some((s) => new Date(s.start).getTime() === new Date(value).getTime());

  return (
    <Field.Root name={name} id={name} error={field.error} hint={hint} required={required}>
      <Field.Label>{label}</Field.Label>
      <Box padding={4} hasRadius borderColor="neutral200" background="neutral0">
        <Flex direction="column" alignItems="stretch" gap={3}>
          <Typography variant="omega">
            {value ? (
              <>
                <strong>{formatInZone(value, tz)}</strong> ({tz}) · {duration} min
                {slots && !loading && !selectedInSlots && !manual ? ' · outside the open slots' : ''}
              </>
            ) : (
              'No time chosen yet.'
            )}
          </Typography>

          {!manual && (
            <>
              <Box style={{ maxWidth: 260 }}>
                <DatePicker
                  ref={ref}
                  aria-label="Day"
                  value={day ? fromYmd(day) : undefined}
                  onChange={(d: Date | undefined) => {
                    if (!d || ymd(d) === day) return;
                    setDay(ymd(d));
                    setSlots(null);
                  }}
                  disabled={disabled}
                />
              </Box>
              {loading || !slots ? (
                <Loader small>Loading open slots</Loader>
              ) : slots.length ? (
                <Flex gap={2} wrap="wrap">
                  {slots.map((s) => {
                    const on = !!value && new Date(s.start).getTime() === new Date(value).getTime();
                    return (
                      <Button key={s.start} size="S" variant={on ? 'default' : 'tertiary'} disabled={disabled} onClick={() => set(s.start)}>
                        {s.label}
                      </Button>
                    );
                  })}
                </Flex>
              ) : (
                <Typography variant="pi" textColor="neutral600">
                  No open slots on this day for a {duration}-minute session (closed, blocked, fully booked, past, or beyond how far ahead clients can book).
                </Typography>
              )}
              <Typography variant="pi" textColor="neutral600">
                Times are in {tz}. {service ? `Using ${service.title}'s length.` : 'Choose the session type first to use its length.'}
              </Typography>
            </>
          )}

          {manual && (
            <DateTimePicker
              aria-label="Other time"
              value={value ? new Date(value) : null}
              onChange={(d: Date | undefined) => set(d ? d.toISOString() : null)}
              step={15}
              disabled={disabled}
            />
          )}

          <Flex gap={2}>
            <Button size="S" variant="ghost" onClick={() => setManual((m) => !m)} disabled={disabled}>
              {manual ? 'Back to open slots' : 'Other time…'}
            </Button>
            {value && (
              <Button size="S" variant="ghost" onClick={() => set(null)} disabled={disabled}>
                Clear
              </Button>
            )}
          </Flex>
        </Flex>
      </Box>
      <Field.Hint />
      <Field.Error />
    </Field.Root>
  );
});

export default SessionTimeInput;
