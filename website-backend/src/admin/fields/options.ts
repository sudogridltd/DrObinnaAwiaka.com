import { useEffect, useState } from 'react';
import { getFetchClient } from '@strapi/strapi/admin';

export interface ServiceOption {
  title: string;
  slug: string;
  durationMinutes: number;
  price: number;
  bookable: boolean;
}

export interface BookingOptions {
  timezone: string;
  services: ServiceOption[];
  sessionTypes: string[];
}

/** Shared by both pickers on the booking form: one request per page load. */
let pending: Promise<BookingOptions> | null = null;

export function useBookingOptions() {
  const [data, setData] = useState<BookingOptions | null>(null);
  const [error, setError] = useState(false);
  useEffect(() => {
    // getFetchClient, not useFetchClient: the hook aborts requests on re-render
    pending ??= getFetchClient().get('/drob-dashboard/booking-options').then((r: any) => r.data as BookingOptions);
    pending.then(setData).catch(() => {
      pending = null;
      setError(true);
    });
  }, []);
  return { data, error };
}

export const findService = (options: BookingOptions | null, title?: string | null) =>
  title ? options?.services.find((s) => s.title.toLowerCase() === String(title).trim().toLowerCase()) : undefined;

export const naira = (n: number) => `₦${Math.round(n || 0).toLocaleString('en-NG')}`;

/** "Tue 9 Dec 2026, 10:00 AM" in the booking timezone. */
export const formatInZone = (iso: string, timeZone: string) =>
  new Date(iso).toLocaleString('en-GB', {
    timeZone,
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  });

/** YYYY-MM-DD of an instant in a timezone. */
export const dateInZone = (iso: string | number, timeZone: string) =>
  new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(iso));
