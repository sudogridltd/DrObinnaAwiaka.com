import { useEffect, useMemo, useRef, useState } from "react";
import { usePageContext } from "vike-react/usePageContext";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Card, CardContent } from "@/components/ui/card";
import { Calendar } from "@/components/ui/calendar";
import { CheckCircle, CalendarIcon, Loader2, Clock, Sparkles, Lock, Globe } from "lucide-react";
import type { StrapiBookingPage, StrapiService } from "@/types/strapi";
import type { HCaptchaRef } from "@/components/ui/h-captcha";
import HCaptcha from "@/components/ui/h-captcha";
import { useTheme } from "@/components/ThemeProvider";
import {
  type Availability,
  type CreditInfo,
  type ReserveResult,
  formatNaira,
  getAvailability,
  getCredit,
  goToPayment,
  reserveBooking,
} from "@/lib/commerce";

const pad = (n: number) => String(n).padStart(2, "0");
const ymd = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const monthStart = (d: Date) => new Date(d.getFullYear(), d.getMonth(), 1);
const monthEnd = (d: Date) => new Date(d.getFullYear(), d.getMonth() + 1, 0);

const priceText = (s: StrapiService) => (Number(s.price) > 0 ? formatNaira(s.price) : "Free");
const minutesText = (s: StrapiService) => `${s.durationMinutes || 60} min`;

function localTimeHint(iso: string, tz: string): string | null {
  const viewer = Intl.DateTimeFormat().resolvedOptions().timeZone;
  if (!viewer || viewer === tz) return null;
  const fmt = (zone: string) => new Intl.DateTimeFormat("en-US", { timeZone: zone, hour: "numeric", minute: "2-digit" }).format(new Date(iso));
  return fmt(viewer) === fmt(tz) ? null : `${fmt(viewer)} your time`;
}

function formatWhen(iso: string, tz: string) {
  const d = new Date(iso);
  const date = new Intl.DateTimeFormat("en-GB", { timeZone: tz, weekday: "long", day: "numeric", month: "long", year: "numeric" }).format(d);
  const time = new Intl.DateTimeFormat("en-US", { timeZone: tz, hour: "numeric", minute: "2-digit" }).format(d);
  return `${date} at ${time}`;
}

export default function BookingPage({
  bookingPage,
  services,
}: {
  bookingPage: StrapiBookingPage | null;
  services: StrapiService[];
}) {
  const { urlParsed } = usePageContext();
  const requestedService = urlParsed?.search?.service;
  const creditToken = urlParsed?.search?.credit;

  const [credit, setCredit] = useState<CreditInfo | null>(null);
  const [creditError, setCreditError] = useState("");
  const [serviceSlug, setServiceSlug] = useState<string>(() => {
    const wanted = services.find((s) => s.slug === requestedService);
    return wanted?.slug ?? services[0]?.slug ?? "free-discovery-call";
  });
  const [month, setMonth] = useState<Date>(() => monthStart(new Date()));
  const [availability, setAvailability] = useState<Availability | null>(null);
  const [loadingSlots, setLoadingSlots] = useState(false);
  const [slotsError, setSlotsError] = useState("");
  const [selectedDate, setSelectedDate] = useState<Date | undefined>();
  const [selectedSlot, setSelectedSlot] = useState<string>("");
  const [form, setForm] = useState({ name: "", email: "", phone: "", goals: "", notes: "" });
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState<Extract<ReserveResult, { status: "confirmed" }> | null>(null);
  const [refresh, setRefresh] = useState(0);

  const captchaRef = useRef<HCaptchaRef>(null);
  const theme = useTheme();
  const themeValue = theme.theme === "dark" ? "dark" : "light";

  const heroTitle = bookingPage?.hero?.title ?? "Schedule Your Coaching Session";
  const heroSubtitle =
    bookingPage?.hero?.subtitle ??
    "Choose your session, pick an open date and time, and take the first step toward meaningful transformation.";
  const confirmationTitle = bookingPage?.confirmationTitle ?? "You're booked!";
  const confirmationMessage =
    bookingPage?.confirmationMessage ?? "Your session is confirmed and the details are on their way to your inbox.";

  // Prepaid session link (?credit=…): fixed service, details prefilled, nothing to pay
  useEffect(() => {
    if (!creditToken) return;
    getCredit(creditToken)
      .then((c) => {
        if (c.status !== "unused" || c.expired) {
          setCreditError(c.status === "used" ? "This booking link has already been used." : "This booking link has expired.");
          return;
        }
        setCredit(c);
        if (c.service) setServiceSlug(c.service);
        setForm((f) => ({ ...f, name: c.name ?? f.name, email: c.email ?? f.email, phone: c.phone ?? f.phone }));
      })
      .catch(() => setCreditError("This booking link is not valid."));
  }, [creditToken]);

  // Openings for the visible month
  useEffect(() => {
    if (!serviceSlug) return;
    let cancelled = false;
    setLoadingSlots(true);
    setSlotsError("");
    const today = new Date();
    const from = month < monthStart(today) ? today : month < today ? today : month;
    getAvailability(serviceSlug, ymd(from), ymd(monthEnd(month)), credit ? creditToken : undefined)
      .then((a) => !cancelled && setAvailability(a))
      .catch((e) => !cancelled && setSlotsError(e instanceof Error ? e.message : "Could not load available times."))
      .finally(() => !cancelled && setLoadingSlots(false));
    return () => {
      cancelled = true;
    };
  }, [serviceSlug, month, refresh, credit, creditToken]);

  const slotsByDate = useMemo(() => {
    const map = new Map<string, Availability["days"][number]["slots"]>();
    for (const d of availability?.days ?? []) if (d.slots.length) map.set(d.date, d.slots);
    return map;
  }, [availability]);

  const tz = availability?.timezone ?? bookingPage?.timezone ?? "Africa/Lagos";
  const service = services.find((s) => s.slug === serviceSlug) ?? null;
  const daySlots = selectedDate ? slotsByDate.get(ymd(selectedDate)) ?? [] : [];
  const lastBookable = availability ? new Date(Date.now() + availability.maxDaysAhead * 86_400_000) : undefined;
  const isPaid = !credit && Number(service?.price) > 0;

  const chooseService = (slug: string) => {
    if (credit) return;
    setServiceSlug(slug);
    setSelectedDate(undefined);
    setSelectedSlot("");
  };

  const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
    setForm({ ...form, [e.target.name]: e.target.value });

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const token = captchaRef.current?.getToken() ?? null;
    if (!token) {
      setError("Please complete the captcha.");
      return;
    }
    setSubmitting(true);
    setError("");
    try {
      const result = await reserveBooking({
        service: credit ? undefined : serviceSlug,
        credit: credit ? creditToken : undefined,
        start: selectedSlot,
        customer: { name: form.name.trim(), email: form.email.trim(), phone: form.phone.trim() || undefined },
        goals: form.goals,
        notes: form.notes,
        captchaToken: token,
      });
      if (result.status === "payment_required") {
        goToPayment(result);
        return;
      }
      setDone(result);
    } catch (err) {
      const status = (err as { status?: number }).status;
      setError(err instanceof Error ? err.message : "Something went wrong.");
      if (status === 409) {
        // slot gone: reload openings and let them pick again
        setSelectedSlot("");
        setRefresh((n) => n + 1);
      }
      captchaRef.current?.reset();
      setSubmitting(false);
    }
  };

  return (
    <>
      {/* Hero */}
      <section className="relative py-20 md:py-28 bg-gradient-to-b from-primary/5 to-background overflow-hidden">
        <div className="max-w-7xl mx-auto px-6 text-center relative z-10">
          <div className="inline-flex items-center gap-2 bg-primary/10 rounded-full px-4 py-1.5 mb-6 animate-fade-in">
            <CalendarIcon className="w-3.5 h-3.5 text-primary" />
            <span className="text-xs font-medium text-primary uppercase tracking-wider">Book a Session</span>
          </div>
          <h1 className="text-4xl md:text-6xl font-bold mb-6 animate-slide-in-up">
            {heroTitle.includes("Coaching Session") ? (
              <>
                Schedule Your <span className="text-primary">Coaching Session</span>
              </>
            ) : (
              heroTitle
            )}
          </h1>
          <p className="text-muted-foreground max-w-2xl mx-auto text-lg">{heroSubtitle}</p>
        </div>
      </section>

      <section id="booking-form" className="py-12 scroll-mt-24">
        <div className="max-w-5xl mx-auto px-6 space-y-10">
          {done ? (
            <Card className="bg-card border-primary/30">
              <CardContent className="p-10 text-center">
                <div className="w-16 h-16 rounded-full bg-primary/10 flex items-center justify-center mx-auto mb-6">
                  <CheckCircle className="h-8 w-8 text-primary" />
                </div>
                <h2 className="text-2xl font-bold mb-3">{confirmationTitle}</h2>
                <p className="text-lg font-medium mb-1">{done.service}</p>
                <p className="text-primary font-semibold mb-4">{formatWhen(done.start, done.timezone)} ({done.timezone.replace("_", " ")} time)</p>
                <p className="text-muted-foreground max-w-md mx-auto">{confirmationMessage}</p>
                <p className="text-xs text-muted-foreground mt-4">Reference: {done.reference}</p>
              </CardContent>
            </Card>
          ) : creditError ? (
            <Card className="bg-card">
              <CardContent className="p-10 text-center space-y-4">
                <p className="text-lg font-semibold">{creditError}</p>
                <p className="text-muted-foreground">If you think this is a mistake, reply to your purchase email and we'll sort it out.</p>
              </CardContent>
            </Card>
          ) : (
            <>
              {/* 1. Session */}
              <div>
                <h2 className="text-xl font-bold mb-4">
                  <span className="text-primary">1.</span> {credit ? "Your prepaid session" : "Choose your session"}
                </h2>
                {credit && (
                  <p className="text-sm text-muted-foreground mb-4 flex items-center gap-2">
                    <Lock className="h-4 w-4 text-primary" /> Already paid — just pick a time for your {credit.serviceTitle}.
                  </p>
                )}
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                  {credit && !services.some((s) => s.slug === serviceSlug) && (
                    <div className="bg-card border border-primary bg-primary/5 ring-2 ring-primary/20 rounded-2xl p-5">
                      <h3 className="font-semibold mb-1">{credit.serviceTitle}</h3>
                      <p className="text-sm text-primary font-bold">Prepaid</p>
                    </div>
                  )}
                  {(credit ? services.filter((s) => s.slug === serviceSlug) : services).map((s) => {
                    const active = s.slug === serviceSlug;
                    return (
                      <button
                        key={s.slug}
                        type="button"
                        onClick={() => chooseService(s.slug)}
                        aria-pressed={active}
                        className={`text-left bg-card border rounded-2xl p-5 transition-all ${
                          active ? "border-primary bg-primary/5 ring-2 ring-primary/20" : "border-border hover:border-primary/40"
                        }`}
                      >
                        <div className="w-10 h-10 rounded-xl bg-primary/10 flex items-center justify-center mb-3">
                          {Number(s.price) > 0 ? <Clock className="h-5 w-5 text-primary" /> : <Sparkles className="h-5 w-5 text-primary" />}
                        </div>
                        <h3 className="font-semibold mb-1">{s.title}</h3>
                        <p className="text-sm">
                          <span className="text-primary font-bold">{credit ? "Prepaid" : priceText(s)}</span>
                          <span className="text-muted-foreground"> / {minutesText(s)}</span>
                        </p>
                        {s.shortDescription && <p className="text-xs text-muted-foreground mt-2 line-clamp-3">{s.shortDescription}</p>}
                      </button>
                    );
                  })}
                </div>
                {services.length === 0 && (
                  <p className="text-muted-foreground">Online booking is not available right now. Please use the contact page.</p>
                )}
              </div>

              {/* 2. Date and time */}
              <div>
                <h2 className="text-xl font-bold mb-1">
                  <span className="text-primary">2.</span> Pick a date and time
                </h2>
                <p className="text-sm text-muted-foreground mb-4 flex items-center gap-1.5">
                  <Globe className="h-3.5 w-3.5" /> Only open times are shown, in {tz.replace("_", " ")} time.
                </p>
                <div className="grid grid-cols-1 md:grid-cols-[auto_1fr] gap-6 items-start">
                  <Card className="bg-card w-fit">
                    <CardContent className="p-2">
                      <Calendar
                        mode="single"
                        month={month}
                        onMonthChange={(m) => setMonth(monthStart(m))}
                        startMonth={monthStart(new Date())}
                        endMonth={lastBookable}
                        selected={selectedDate}
                        onSelect={(d) => {
                          setSelectedDate(d);
                          setSelectedSlot("");
                        }}
                        disabled={(date) => !slotsByDate.has(ymd(date))}
                      />
                    </CardContent>
                  </Card>
                  <div>
                    {loadingSlots ? (
                      <p className="text-muted-foreground flex items-center gap-2">
                        <Loader2 className="h-4 w-4 animate-spin" /> Checking openings…
                      </p>
                    ) : slotsError ? (
                      <p className="text-destructive text-sm">{slotsError}</p>
                    ) : !selectedDate ? (
                      <p className="text-muted-foreground">
                        {slotsByDate.size
                          ? "Choose a highlighted date to see open times."
                          : "No openings this month — try the next month."}
                      </p>
                    ) : (
                      <>
                        <p className="font-medium mb-3">
                          {selectedDate.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" })}
                        </p>
                        <div className="grid grid-cols-3 sm:grid-cols-4 gap-2">
                          {daySlots.map((slot) => {
                            const hint = localTimeHint(slot.start, tz);
                            const active = selectedSlot === slot.start;
                            return (
                              <button
                                key={slot.start}
                                type="button"
                                onClick={() => setSelectedSlot(slot.start)}
                                aria-pressed={active}
                                className={`py-2 px-1 rounded-lg text-sm font-medium transition-all border ${
                                  active
                                    ? "bg-primary text-primary-foreground border-primary"
                                    : "bg-secondary border-border hover:border-primary/40"
                                }`}
                              >
                                {slot.label}
                                {hint && <span className="block text-[10px] font-normal opacity-75">{hint}</span>}
                              </button>
                            );
                          })}
                        </div>
                      </>
                    )}
                  </div>
                </div>
              </div>

              {/* 3. Details */}
              {selectedSlot && (
                <Card className="bg-card border-border">
                  <CardContent className="p-8">
                    <h2 className="text-xl font-bold mb-1">
                      <span className="text-primary">3.</span> Your details
                    </h2>
                    <p className="text-muted-foreground text-sm mb-6">
                      {service?.title ?? credit?.serviceTitle} · {formatWhen(selectedSlot, tz)}
                    </p>
                    <form onSubmit={handleSubmit} className="space-y-5">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div className="space-y-2">
                          <Label htmlFor="name">Full name *</Label>
                          <Input id="name" name="name" required value={form.name} onChange={handleChange} autoComplete="name" />
                        </div>
                        <div className="space-y-2">
                          <Label htmlFor="email">Email *</Label>
                          <Input id="email" name="email" type="email" required value={form.email} onChange={handleChange} autoComplete="email" />
                        </div>
                        <div className="space-y-2">
                          <Label htmlFor="phone">Phone / WhatsApp *</Label>
                          <Input id="phone" name="phone" type="tel" required value={form.phone} onChange={handleChange} autoComplete="tel" />
                        </div>
                      </div>
                      <div className="space-y-2">
                        <Label htmlFor="goals">What would you like to work on? *</Label>
                        <Textarea id="goals" name="goals" required value={form.goals} onChange={handleChange} className="min-h-[90px]" />
                      </div>
                      <div className="space-y-2">
                        <Label htmlFor="notes">Anything else we should know?</Label>
                        <Textarea id="notes" name="notes" value={form.notes} onChange={handleChange} />
                      </div>
                      <HCaptcha ref={captchaRef} theme={themeValue} />
                      <Button type="submit" size="lg" className="w-full text-base" disabled={submitting}>
                        {submitting ? (
                          <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                        ) : isPaid ? (
                          <Lock className="h-4 w-4 mr-2" />
                        ) : (
                          <CalendarIcon className="h-4 w-4 mr-2" />
                        )}
                        {isPaid ? `Continue to payment — ${formatNaira(service?.price)}` : "Confirm booking"}
                      </Button>
                      {isPaid && (
                        <p className="text-xs text-center text-muted-foreground">
                          We hold this time for {availability?.holdMinutes ?? 20} minutes while you pay securely with Paystack.
                        </p>
                      )}
                      {error && <p className="text-destructive text-sm text-center">{error}</p>}
                    </form>
                  </CardContent>
                </Card>
              )}
            </>
          )}
        </div>
      </section>

      {/* FAQ */}
      <section className="py-20 bg-secondary/50">
        <div className="max-w-3xl mx-auto px-6">
          <h2 className="text-3xl font-bold text-center mb-10">
            Frequently Asked <span className="text-primary">Questions</span>
          </h2>
          <div className="space-y-5">
            {[
              { q: "What happens during a discovery call?", a: "We'll spend 30 minutes discussing your current situation, goals, and challenges — a no-pressure conversation to see if coaching is right for you." },
              { q: "Are sessions virtual or in-person?", a: "Both are possible. Most clients prefer virtual sessions for convenience; in-person sessions can be arranged depending on location." },
              { q: "How do I pay for a session?", a: "Paid sessions are paid in full when you book, securely through Paystack. Your time is confirmed as soon as payment goes through." },
              { q: "What's your cancellation policy?", a: "Sessions can be rescheduled or cancelled up to 24 hours in advance. Just reply to your confirmation email." },
            ].map((faq) => (
              <Card key={faq.q} className="bg-card border-border">
                <CardContent className="p-6">
                  <h3 className="font-semibold mb-2">{faq.q}</h3>
                  <p className="text-sm text-muted-foreground leading-relaxed">{faq.a}</p>
                </CardContent>
              </Card>
            ))}
          </div>
        </div>
      </section>
    </>
  );
}
