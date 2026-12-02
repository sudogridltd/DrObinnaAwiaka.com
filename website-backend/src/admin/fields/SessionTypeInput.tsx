import { forwardRef, useMemo, useState } from 'react';
import { useField } from '@strapi/strapi/admin';
import { Combobox, ComboboxOption, Field } from '@strapi/design-system';
import { naira, useBookingOptions } from './options';

/**
 * Booking "Session type": pick one of the services (as on the website) or a
 * session type used before, or type a new one. Picking a service links it to
 * the booking on save (see services/admin-booking.ts).
 */
const SessionTypeInput = forwardRef<HTMLInputElement, any>((props, ref) => {
  const { name, label, hint, required, disabled } = props;
  const field = useField<string>(name);
  const { data, error } = useBookingOptions();
  const [created, setCreated] = useState<string[]>([]);
  const value = field.value ?? '';

  const options = useMemo(() => {
    const list: Array<{ value: string; label: string }> = [];
    for (const s of data?.services ?? []) {
      list.push({
        value: s.title,
        label: `${s.title} · ${s.durationMinutes} min · ${s.price ? naira(s.price) : 'Free'}${s.bookable ? '' : ' · not bookable online'}`,
      });
    }
    for (const t of [...(data?.sessionTypes ?? []), ...created]) {
      if (!list.some((o) => o.value.toLowerCase() === t.toLowerCase())) list.push({ value: t, label: `${t} (custom)` });
    }
    // keep an existing value that is no longer in the lists selectable
    if (value && !list.some((o) => o.value === value)) list.push({ value, label: `${value} (custom)` });
    return list;
  }, [data, created, value]);

  const set = (v?: string) => field.onChange(name, v ?? '');

  return (
    <Field.Root name={name} id={name} error={field.error} hint={hint} required={required}>
      <Field.Label>{label}</Field.Label>
      <Combobox
        ref={ref}
        value={value || undefined}
        onChange={(v: string | undefined) => set(v)}
        onClear={() => set('')}
        creatable
        createMessage={(v: string) => `Use "${v}" as a new session type`}
        onCreateOption={(v?: string) => {
          const t = (v ?? '').trim();
          if (!t) return;
          setCreated((c) => (c.includes(t) ? c : [...c, t]));
          set(t);
        }}
        placeholder="Choose a session or type a new one"
        loading={!data && !error}
        disabled={disabled}
      >
        {options.map((o) => (
          <ComboboxOption key={o.value} value={o.value}>
            {o.label}
          </ComboboxOption>
        ))}
      </Combobox>
      <Field.Hint />
      <Field.Error />
    </Field.Root>
  );
});

export default SessionTypeInput;
