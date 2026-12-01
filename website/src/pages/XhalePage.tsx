import { useEffect, useRef, useState } from "react";
import { ArrowRight, CalendarDays, CheckCircle, Loader2, Lock, MapPin, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import HCaptcha, { type HCaptchaRef } from "@/components/ui/h-captcha";
import { useTheme } from "@/components/ThemeProvider";
import ShareCard from "@/components/xhale/ShareCard";
import Breadcrumb from "@/components/ui/breadcrumb";
import { renderBlocks } from "@/lib/blocks";
import {
  formatNaira,
  getProgrammeStatus,
  goToPayment,
  joinWaitlist,
  programmeShare,
  registerForProgramme,
  type ProgrammeStatus,
} from "@/lib/commerce";
import type { StrapiProgramme } from "@/types/strapi";

const TZ = "Africa/Lagos";
const longDate = (iso: string) =>
  new Intl.DateTimeFormat("en-GB", { timeZone: TZ, weekday: "long", day: "numeric", month: "long", year: "numeric" }).format(new Date(iso));

export function XhaleListPage({ programmes }: { programmes: StrapiProgramme[] }) {
  return (
    <>
      <section className="py-20 md:py-28 bg-gradient-to-b from-primary/5 to-background">
        <div className="max-w-7xl mx-auto px-6 text-center">
          <p className="text-sm font-bold tracking-[0.4em] text-primary mb-4">XHALE</p>
          <h1 className="text-4xl md:text-6xl font-bold mb-6">
            Come away. <span className="text-primary">Breathe.</span> Connect.
          </h1>
          <p className="text-muted-foreground max-w-2xl mx-auto text-lg">
            In-person coaching retreats for every season of life. Each group runs in small batches — register for the next one or join its
            waitlist.
          </p>
        </div>
      </section>
      <section className="py-14">
        <div className="max-w-7xl mx-auto px-6">
          {programmes.length === 0 ? (
            <p className="text-center text-muted-foreground">New retreats are being prepared. Check back soon.</p>
          ) : (
            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-8">
              {programmes.map((p) => (
                <a key={p.slug} href={`/xhale/${p.slug}`} className="group space-y-3">
                  <img
                    src={programmeShare(p).cardUrl}
                    alt={`${p.title} invite card`}
                    className="w-full rounded-2xl border border-border group-hover:border-primary/50 transition-colors"
                    loading="lazy"
                    width={1080}
                    height={1350}
                  />
                  <div>
                    <h2 className="text-xl font-semibold group-hover:text-primary transition-colors">{p.title}</h2>
                    {p.summary && <p className="text-sm text-muted-foreground line-clamp-2">{p.summary}</p>}
                  </div>
                </a>
              ))}
            </div>
          )}
        </div>
      </section>
    </>
  );
}

export function ProgrammePage({ programme, others = [] }: { programme: StrapiProgramme; others?: StrapiProgramme[] }) {
  const [status, setStatus] = useState<ProgrammeStatus | null>(null);
  const [loadError, setLoadError] = useState("");
  const [form, setForm] = useState({ name: "", email: "", phone: "" });
  const [answers, setAnswers] = useState<Record<number, string>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [waitlisted, setWaitlisted] = useState(false);
  const captchaRef = useRef<HCaptchaRef>(null);
  const theme = useTheme();

  useEffect(() => {
    getProgrammeStatus(programme.slug)
      .then(setStatus)
      .catch(() => setLoadError("Could not load registration details. Please refresh the page."));
  }, [programme.slug]);

  const open = status?.state === "open";
  const batch = status?.batch;
  const brand = programme.brand || "Xhale";

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const token = captchaRef.current?.getToken() ?? null;
    if (!token) {
      setError("Please complete the captcha.");
      return;
    }
    setBusy(true);
    setError("");
    const customer = { name: form.name.trim(), email: form.email.trim(), phone: form.phone.trim() || undefined };
    try {
      if (open) {
        goToPayment(await registerForProgramme(programme.slug, customer, answers, token));
        return;
      }
      await joinWaitlist(programme.slug, customer, token);
      setWaitlisted(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong. Please try again.");
      captchaRef.current?.reset();
      // the batch may have just filled up — refresh what we show
      getProgrammeStatus(programme.slug).then(setStatus).catch(() => {});
    }
    setBusy(false);
  };

  const closedMessage: Record<string, string> = {
    full: "This batch is full. Join the waitlist and we'll email you the moment the next batch opens.",
    closed: "Registration is closed right now. Join the waitlist to be first to know when the next batch opens.",
    "no-batch": "The next batch is being planned. Join the waitlist to be first to know when registration opens.",
    concluded: "The last batch has just ended. Join the waitlist to hear about the next one.",
  };

  return (
    <>
      <section className="pt-6 pb-16 md:pb-24 bg-gradient-to-b from-primary/5 to-background">
        <div className="max-w-6xl mx-auto px-6">
          <Breadcrumb
            className="mb-10 md:mb-14"
            items={[{ label: "Home", href: "/" }, { label: brand, href: "/xhale" }, { label: `for ${programme.group}` }]}
          />
        </div>
        <div className="max-w-6xl mx-auto px-6 text-center">
          <p className="text-sm font-bold tracking-[0.4em] text-primary mb-3">{brand.toUpperCase()}</p>
          <h1 className="text-4xl md:text-6xl font-bold mb-4">for {programme.group}</h1>
          {programme.tagline && <p className="text-2xl md:text-3xl font-semibold text-primary mb-4">{programme.tagline}</p>}
          {programme.summary && <p className="text-muted-foreground max-w-2xl mx-auto text-lg">{programme.summary}</p>}
        </div>
      </section>

      <section className="py-12">
        <div className="max-w-6xl mx-auto px-6 grid lg:grid-cols-[1fr_380px] gap-10 items-start">
          <div className="space-y-8">
            {batch && (
              <Card className="bg-card border-primary/30">
                <CardContent className="p-6 grid sm:grid-cols-2 gap-4">
                  <div>
                    <p className="text-xs uppercase tracking-wider text-muted-foreground">Next batch</p>
                    <p className="font-semibold text-lg">{batch.label || batch.title}</p>
                  </div>
                  <div>
                    <p className="text-xs uppercase tracking-wider text-muted-foreground">Fee</p>
                    <p className="font-semibold text-lg text-primary">
                      {batch.price > 0 ? formatNaira(batch.price) : "Free"}
                      {batch.originalPrice && batch.originalPrice > batch.price && (
                        <span className="text-sm text-muted-foreground line-through ml-2">{formatNaira(batch.originalPrice)}</span>
                      )}
                    </p>
                  </div>
                  <p className="flex items-center gap-2 text-sm">
                    <CalendarDays className="h-4 w-4 text-primary" /> {longDate(batch.startAt)}
                    {batch.timeNote ? `, ${batch.timeNote}` : ""}
                  </p>
                  {batch.location && (
                    <p className="flex items-center gap-2 text-sm">
                      <MapPin className="h-4 w-4 text-primary" /> {batch.location}
                    </p>
                  )}
                  {open && status?.seatsLeft != null && (
                    <p className="flex items-center gap-2 text-sm font-medium sm:col-span-2">
                      <Users className="h-4 w-4 text-primary" /> {status.seatsLeft} of {batch.capacity} places left
                    </p>
                  )}
                </CardContent>
              </Card>
            )}

            {programme.description && <div className="prose prose-neutral dark:prose-invert max-w-none">{renderBlocks(programme.description)}</div>}

            <Card className="bg-card" id="register">
              <CardContent className="p-8">
                {loadError ? (
                  <p className="text-destructive">{loadError}</p>
                ) : !status ? (
                  <p className="text-muted-foreground flex items-center gap-2">
                    <Loader2 className="h-4 w-4 animate-spin" /> Checking availability…
                  </p>
                ) : waitlisted ? (
                  <div className="text-center space-y-3">
                    <CheckCircle className="h-10 w-10 text-primary mx-auto" />
                    <p className="font-semibold text-lg">You're on the waitlist.</p>
                    <p className="text-muted-foreground">We'll email you as soon as the next batch opens. Share the card so your friends can join too.</p>
                  </div>
                ) : (
                  <form onSubmit={submit} className="space-y-5">
                    <div>
                      <h2 className="text-2xl font-bold">{open ? "Register for this batch" : "Join the waitlist"}</h2>
                      {!open && <p className="text-muted-foreground mt-1">{closedMessage[status.state]}</p>}
                    </div>
                    <div className="grid sm:grid-cols-2 gap-4">
                      <div className="space-y-1.5">
                        <Label htmlFor="xh-name">Full name *</Label>
                        <Input id="xh-name" required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} autoComplete="name" />
                      </div>
                      <div className="space-y-1.5">
                        <Label htmlFor="xh-email">Email *</Label>
                        <Input id="xh-email" type="email" required value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} autoComplete="email" />
                      </div>
                      <div className="space-y-1.5">
                        <Label htmlFor="xh-phone">Phone / WhatsApp{open ? " *" : ""}</Label>
                        <Input id="xh-phone" type="tel" required={open} value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} autoComplete="tel" />
                      </div>
                    </div>

                    {open &&
                      status.questions.map((q) => (
                        <div key={q.id} className="space-y-1.5">
                          <Label htmlFor={`xh-q${q.id}`}>
                            {q.label}
                            {q.required ? " *" : ""}
                          </Label>
                          {q.type === "choice" ? (
                            <div className="flex flex-wrap gap-2" role="radiogroup" aria-labelledby={`xh-q${q.id}`}>
                              {q.options.map((o) => (
                                <button
                                  type="button"
                                  key={o}
                                  role="radio"
                                  aria-checked={answers[q.id] === o}
                                  onClick={() => setAnswers({ ...answers, [q.id]: o })}
                                  className={`px-4 py-2 rounded-full border text-sm transition-colors ${
                                    answers[q.id] === o ? "bg-primary text-primary-foreground border-primary" : "bg-secondary border-border hover:border-primary/40"
                                  }`}
                                >
                                  {o}
                                </button>
                              ))}
                            </div>
                          ) : q.type === "long-text" ? (
                            <Textarea id={`xh-q${q.id}`} required={q.required} value={answers[q.id] ?? ""} onChange={(e) => setAnswers({ ...answers, [q.id]: e.target.value })} />
                          ) : (
                            <Input id={`xh-q${q.id}`} required={q.required} value={answers[q.id] ?? ""} onChange={(e) => setAnswers({ ...answers, [q.id]: e.target.value })} />
                          )}
                        </div>
                      ))}

                    <HCaptcha ref={captchaRef} theme={theme.theme === "dark" ? "dark" : "light"} />
                    <Button type="submit" size="lg" className="w-full text-base" disabled={busy}>
                      {busy ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : open && batch && batch.price > 0 ? <Lock className="h-4 w-4 mr-2" /> : <ArrowRight className="h-4 w-4 mr-2" />}
                      {open ? (batch && batch.price > 0 ? `Register and pay ${formatNaira(batch.price)}` : "Register") : "Join the waitlist"}
                    </Button>
                    {error && <p className="text-destructive text-sm text-center">{error}</p>}
                    {open && batch && batch.price > 0 && <p className="text-xs text-center text-muted-foreground">Secure payment by Paystack</p>}
                  </form>
                )}
              </CardContent>
            </Card>
          </div>

          <aside className="lg:sticky lg:top-24">
            <ShareCard programme={programme} heading="Invite a friend" compact />
          </aside>
        </div>
      </section>
      {others.length > 0 && (
        <section className="py-16 bg-secondary/50">
          <div className="max-w-6xl mx-auto px-6">
            <div className="flex flex-wrap items-end justify-between gap-4 mb-8">
              <div>
                <p className="text-xs font-medium text-primary uppercase tracking-wider mb-2">{brand}</p>
                <h2 className="text-2xl md:text-3xl font-bold">Other {brand} retreats</h2>
                <p className="text-muted-foreground mt-1">Know someone in a different season of life? Share their card.</p>
              </div>
              <Button asChild variant="outline"><a href="/xhale">All groups <ArrowRight className="h-4 w-4 ml-2" /></a></Button>
            </div>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-5">
              {others.slice(0, 4).map((p) => (
                <a key={p.slug} href={`/xhale/${p.slug}`} className="group space-y-2">
                  <img
                    src={programmeShare(p).cardUrl}
                    alt={`${p.title} invite card`}
                    className="w-full rounded-xl border border-border group-hover:border-primary/50 transition-colors"
                    loading="lazy"
                    width={1080}
                    height={1350}
                  />
                  <p className="font-semibold group-hover:text-primary transition-colors">{p.title}</p>
                  {p.tagline && <p className="text-sm text-muted-foreground">{p.tagline}</p>}
                </a>
              ))}
            </div>
          </div>
        </section>
      )}
    </>
  );
}
