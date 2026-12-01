import { useState } from "react";
import { CalendarDays, CheckCircle, Clock, Loader2, Lock, MapPin } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { renderBlocks } from "@/lib/blocks";
import { checkoutEvent, formatNaira, goToPayment } from "@/lib/commerce";
import { getStrapiMediaUrl } from "@/lib/strapi";
import type { StrapiEvent } from "@/types/strapi";
import XhalePromo from "@/components/xhale/XhalePromo";

const TZ = "Africa/Lagos";
const eventDate = (iso: string) =>
  new Intl.DateTimeFormat("en-GB", { timeZone: TZ, weekday: "long", day: "numeric", month: "long", year: "numeric" }).format(new Date(iso));
const eventTime = (ev: StrapiEvent) =>
  ev.timeNote ||
  `${new Intl.DateTimeFormat("en-US", { timeZone: TZ, hour: "numeric", minute: "2-digit" }).format(new Date(ev.startAt))} WAT`;
const priceLabel = (ev: StrapiEvent) => (Number(ev.price) > 0 ? formatNaira(ev.price) : "Free");

export function EventsListPage({ events }: { events: StrapiEvent[] }) {
  return (
    <>
      <section className="py-20 md:py-28 bg-gradient-to-b from-primary/5 to-background">
        <div className="max-w-7xl mx-auto px-6 text-center">
          <div className="inline-flex items-center gap-2 bg-primary/10 rounded-full px-4 py-1.5 mb-6">
            <CalendarDays className="w-3.5 h-3.5 text-primary" />
            <span className="text-xs font-medium text-primary uppercase tracking-wider">Live Events</span>
          </div>
          <h1 className="text-4xl md:text-6xl font-bold mb-6">
            Workshops & <span className="text-primary">Events</span>
          </h1>
          <p className="text-muted-foreground max-w-2xl mx-auto text-lg">Join a live workshop or masterclass and reserve your seat online.</p>
        </div>
      </section>
      <section className="py-14">
        <div className="max-w-5xl mx-auto px-6">
          {events.length === 0 ? (
            <Card className="bg-card">
              <CardContent className="p-10 text-center space-y-3">
                <p className="text-lg font-semibold">No upcoming events right now.</p>
                <p className="text-muted-foreground">Join the newsletter on the homepage to hear about the next one first.</p>
              </CardContent>
            </Card>
          ) : (
            <div className="grid md:grid-cols-2 gap-6">
              {events.map((ev) => {
                const img = getStrapiMediaUrl(ev.image?.url);
                return (
                  <a key={ev.slug} href={`/events/${ev.slug}`} className="group">
                    <Card className="bg-card border-border group-hover:border-primary/40 transition-all overflow-hidden py-0 gap-0 h-full">
                      <CardContent className="p-0">
                        {img && <img src={img} alt="" className="w-full aspect-[16/9] object-cover" />}
                        <div className="p-6 space-y-2">
                          <p className="text-sm text-primary font-medium">{eventDate(ev.startAt)}</p>
                          <h2 className="text-xl font-semibold">{ev.title}</h2>
                          {ev.summary && <p className="text-sm text-muted-foreground line-clamp-3">{ev.summary}</p>}
                          <p className="text-sm font-semibold pt-2">{priceLabel(ev)}</p>
                        </div>
                      </CardContent>
                    </Card>
                  </a>
                );
              })}
            </div>
          )}
        </div>
      </section>
      <XhalePromo />
    </>
  );
}

export function EventDetailPage({ event }: { event: StrapiEvent }) {
  const [form, setForm] = useState({ name: "", email: "", phone: "" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const img = getStrapiMediaUrl(event.image?.url);
  const past = new Date(event.endAt).getTime() < Date.now();

  const reserve = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      goToPayment(await checkoutEvent(event.slug, { name: form.name.trim(), email: form.email.trim(), phone: form.phone.trim() || undefined }));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong. Please try again.");
      setBusy(false);
    }
  };

  return (
    <section className="py-12 md:py-20">
      <div className="max-w-6xl mx-auto px-6 grid lg:grid-cols-[1fr_380px] gap-10 items-start">
        <div className="space-y-6">
          {img && <img src={img} alt="" className="w-full rounded-2xl aspect-[16/9] object-cover" />}
          <h1 className="text-3xl md:text-5xl font-bold">{event.title}</h1>
          {event.summary && <p className="text-lg text-muted-foreground">{event.summary}</p>}
          <div className="flex flex-wrap gap-x-6 gap-y-2 text-sm">
            <span className="flex items-center gap-2"><CalendarDays className="h-4 w-4 text-primary" /> {eventDate(event.startAt)}</span>
            <span className="flex items-center gap-2"><Clock className="h-4 w-4 text-primary" /> {eventTime(event)}</span>
            {event.location && <span className="flex items-center gap-2"><MapPin className="h-4 w-4 text-primary" /> {event.location}</span>}
          </div>
          {!!event.highlights?.length && (
            <ul className="grid sm:grid-cols-2 gap-2">
              {event.highlights.map((h, i) => (
                <li key={i} className="flex gap-2 text-sm"><CheckCircle className="h-4 w-4 text-primary shrink-0 mt-0.5" /> {h.text}</li>
              ))}
            </ul>
          )}
          {event.description && <div className="prose prose-neutral dark:prose-invert max-w-none">{renderBlocks(event.description)}</div>}
        </div>

        <Card className="bg-card border-primary/30 lg:sticky lg:top-24">
          <CardContent className="p-6 space-y-4">
            <div className="flex items-baseline gap-2">
              <span className="text-3xl font-bold text-primary">{priceLabel(event)}</span>
              {event.originalPrice && event.originalPrice > event.price && (
                <span className="text-muted-foreground line-through">{formatNaira(event.originalPrice)}</span>
              )}
            </div>
            {event.capacity && <p className="text-sm text-muted-foreground">Limited to {event.capacity} seats.</p>}
            {past ? (
              <p className="font-medium">This event has already taken place.</p>
            ) : event.programme ? (
              <div className="space-y-3">
                <p className="text-sm text-muted-foreground">This is a batch of {event.programme.title}. Registration (and the waitlist) is on the programme page.</p>
                <Button asChild size="lg" className="w-full">
                  <a href={`/xhale/${event.programme.slug}`}>Register for {event.programme.title}</a>
                </Button>
              </div>
            ) : (
              <form onSubmit={reserve} className="space-y-3">
                <div className="space-y-1.5">
                  <Label htmlFor="ev-name">Full name *</Label>
                  <Input id="ev-name" required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} autoComplete="name" />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="ev-email">Email *</Label>
                  <Input id="ev-email" type="email" required value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} autoComplete="email" />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="ev-phone">Phone / WhatsApp</Label>
                  <Input id="ev-phone" type="tel" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} autoComplete="tel" />
                </div>
                <Button type="submit" size="lg" className="w-full" disabled={busy}>
                  {busy ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <Lock className="h-4 w-4 mr-2" />}
                  {Number(event.price) > 0 ? `Reserve my seat — ${formatNaira(event.price)}` : "Reserve my free seat"}
                </Button>
                {error && <p className="text-destructive text-sm">{error}</p>}
                {Number(event.price) > 0 && <p className="text-xs text-center text-muted-foreground">Secure payment by Paystack</p>}
              </form>
            )}
          </CardContent>
        </Card>
      </div>
    </section>
  );
}
