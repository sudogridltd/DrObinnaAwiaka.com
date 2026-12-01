import { useEffect, useState } from "react";
import { usePageContext } from "vike-react/usePageContext";
import { BookOpen, CalendarCheck, CalendarDays, Headphones, Loader2, LogOut, Mail, Package, PlayCircle, Receipt, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { account, type ItemKind, type Library } from "@/lib/account";
import { formatNaira } from "@/lib/commerce";
import { getStrapiMediaUrl } from "@/lib/strapi";

const KIND: Record<ItemKind, { label: string; icon: React.ElementType; action: string }> = {
  course: { label: "Course", icon: PlayCircle, action: "Continue" },
  ebook: { label: "Ebook", icon: BookOpen, action: "Read" },
  resource: { label: "Resource", icon: Headphones, action: "Open" },
  bundle: { label: "Bundle", icon: Package, action: "View" },
};

export default function AccountPage() {
  const { urlParsed } = usePageContext();
  const [state, setState] = useState<"loading" | "signed-out" | "signed-in">("loading");
  const [library, setLibrary] = useState<Library | null>(null);

  const load = async () => {
    try {
      setLibrary(await account.library());
      setState("signed-in");
    } catch {
      setState("signed-out");
    }
  };
  useEffect(() => {
    load();
  }, []);

  if (state === "loading") {
    return (
      <section className="py-24 text-center">
        <Loader2 className="h-8 w-8 animate-spin text-primary mx-auto" />
      </section>
    );
  }
  if (state === "signed-out" || !library) return <SignIn initialEmail={urlParsed?.search?.email ?? ""} onSignedIn={load} />;

  const signOut = async () => {
    await account.logout().catch(() => {});
    setLibrary(null);
    setState("signed-out");
  };

  return (
    <section className="py-12 md:py-16">
      <div className="max-w-6xl mx-auto px-6 space-y-10">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="text-3xl md:text-4xl font-bold">My Library</h1>
            <p className="text-muted-foreground">Signed in as {library.email}</p>
          </div>
          <Button variant="outline" onClick={signOut}>
            <LogOut className="h-4 w-4 mr-2" /> Sign out
          </Button>
        </div>

        {library.credits.length > 0 && (
          <Card className="bg-card border-primary/40">
            <CardContent className="p-6 space-y-3">
              <h2 className="font-semibold text-lg flex items-center gap-2"><CalendarCheck className="h-5 w-5 text-primary" /> Sessions to book</h2>
              <div className="flex flex-wrap gap-2">
                {library.credits.map((c, i) => (
                  <Button asChild key={i}><a href={c.url}>Choose a time: {c.service}</a></Button>
                ))}
              </div>
            </CardContent>
          </Card>
        )}

        <div>
          <h2 className="text-xl font-bold mb-4">Courses, ebooks & resources</h2>
          {library.items.length === 0 ? (
            <Card className="bg-card"><CardContent className="p-8 text-center space-y-3">
              <p className="text-muted-foreground">Nothing here yet. Items you buy with {library.email} appear here.</p>
              <Button asChild variant="outline"><a href="/shop">Browse the shop</a></Button>
            </CardContent></Card>
          ) : (
            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-5">
              {library.items.map((item) => {
                const k = KIND[item.kind];
                const pct = item.progress ? Math.round((item.progress.done / Math.max(1, item.progress.total)) * 100) : null;
                return (
                  <a key={item.slug} href={`/account/${item.slug}`} className="group">
                    <Card className="bg-card h-full overflow-hidden py-0 gap-0 group-hover:border-primary/40 transition-colors">
                      <CardContent className="p-0">
                        {item.image ? (
                          <img src={getStrapiMediaUrl(item.image)} alt="" className="w-full aspect-[16/9] object-cover" />
                        ) : (
                          <div className="w-full aspect-[16/9] bg-primary/10 flex items-center justify-center"><k.icon className="h-10 w-10 text-primary" /></div>
                        )}
                        <div className="p-5 space-y-2">
                          <p className="text-xs uppercase tracking-wider text-primary flex items-center gap-1.5"><k.icon className="h-3.5 w-3.5" /> {k.label}{item.source === "bundle" ? " · from your bundle" : ""}</p>
                          <h3 className="font-semibold">{item.title}</h3>
                          {pct !== null && (
                            <div>
                              <div className="h-1.5 rounded-full bg-secondary overflow-hidden"><div className="h-full bg-primary" style={{ width: `${pct}%` }} /></div>
                              <p className="text-xs text-muted-foreground mt-1">{item.progress!.done} of {item.progress!.total} lessons done</p>
                            </div>
                          )}
                          <p className="text-sm font-medium text-primary pt-1">{k.action} →</p>
                        </div>
                      </CardContent>
                    </Card>
                  </a>
                );
              })}
            </div>
          )}
        </div>

        {(library.bookings.length > 0 || library.events.length > 0) && (
          <div className="grid md:grid-cols-2 gap-6">
            {library.bookings.length > 0 && (
              <Card className="bg-card"><CardContent className="p-6 space-y-3">
                <h2 className="font-semibold text-lg flex items-center gap-2"><CalendarCheck className="h-5 w-5 text-primary" /> Upcoming sessions</h2>
                {library.bookings.map((b, i) => (
                  <div key={i} className="text-sm border-b border-border last:border-0 pb-2 last:pb-0">
                    <p className="font-medium">{b.service}</p>
                    <p className="text-muted-foreground">{b.date}, {b.time}{b.status !== "confirmed" ? ` · ${b.status}` : ""}</p>
                  </div>
                ))}
              </CardContent></Card>
            )}
            {library.events.length > 0 && (
              <Card className="bg-card"><CardContent className="p-6 space-y-3">
                <h2 className="font-semibold text-lg flex items-center gap-2"><CalendarDays className="h-5 w-5 text-primary" /> Your events</h2>
                {library.events.map((e, i) => (
                  <div key={i} className="text-sm border-b border-border last:border-0 pb-3 last:pb-0 space-y-1">
                    <p className="font-medium">{e.title}</p>
                    <p className="text-muted-foreground">{e.date}, {e.time}{e.location ? ` · ${e.location}` : ""}</p>
                    {e.joinInstructions && <p className="text-muted-foreground whitespace-pre-line">{e.joinInstructions}</p>}
                    {e.communityUrl && <a className="text-primary inline-flex items-center gap-1" href={e.communityUrl} target="_blank" rel="noopener noreferrer"><Users className="h-3.5 w-3.5" /> Community</a>}
                  </div>
                ))}
              </CardContent></Card>
            )}
          </div>
        )}

        {library.orders.length > 0 && (
          <div>
            <h2 className="text-xl font-bold mb-4 flex items-center gap-2"><Receipt className="h-5 w-5 text-primary" /> Orders</h2>
            <Card className="bg-card"><CardContent className="p-0 divide-y divide-border">
              {library.orders.map((o) => (
                <a key={o.order} href={o.url} className="flex flex-wrap items-center justify-between gap-2 p-4 hover:bg-secondary/50 transition-colors">
                  <div>
                    <p className="font-medium text-sm">{o.summary}</p>
                    <p className="text-xs text-muted-foreground">{o.order} · {new Date(o.date).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}</p>
                  </div>
                  <span className="font-semibold text-sm">{formatNaira(o.total)}</span>
                </a>
              ))}
            </CardContent></Card>
          </div>
        )}
      </div>
    </section>
  );
}

function SignIn({ initialEmail, onSignedIn }: { initialEmail: string; onSignedIn: () => void }) {
  const [email, setEmail] = useState(initialEmail);
  const [code, setCode] = useState("");
  const [step, setStep] = useState<"email" | "code">("email");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const sendCode = async (e?: React.FormEvent) => {
    e?.preventDefault();
    setBusy(true);
    setError("");
    try {
      await account.requestCode(email.trim());
      setStep("code");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not send the code.");
    }
    setBusy(false);
  };

  const verify = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      await account.verify(email.trim(), code.trim());
      onSignedIn();
    } catch (err) {
      setError(err instanceof Error ? err.message : "That code didn't work.");
      setBusy(false);
    }
  };

  return (
    <section className="py-16 md:py-24 bg-gradient-to-b from-primary/5 to-background">
      <div className="max-w-md mx-auto px-6">
        <Card className="bg-card">
          <CardContent className="p-8 space-y-5">
            <div className="text-center space-y-2">
              <div className="w-12 h-12 rounded-full bg-primary/10 flex items-center justify-center mx-auto"><BookOpen className="h-6 w-6 text-primary" /></div>
              <h1 className="text-2xl font-bold">My Library</h1>
              <p className="text-sm text-muted-foreground">Your courses, ebooks, resources, sessions and orders — any time, on any device. No password: we email you a one-time code.</p>
            </div>
            {step === "email" ? (
              <form onSubmit={sendCode} className="space-y-4">
                <div className="space-y-1.5">
                  <Label htmlFor="acc-email">Email you used to buy</Label>
                  <Input id="acc-email" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" />
                </div>
                <Button type="submit" className="w-full" size="lg" disabled={busy}>
                  {busy ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <Mail className="h-4 w-4 mr-2" />} Email me a code
                </Button>
              </form>
            ) : (
              <form onSubmit={verify} className="space-y-4">
                <p className="text-sm text-center">We sent a 6-digit code to <strong>{email}</strong>. It expires in 10 minutes.</p>
                <div className="space-y-1.5">
                  <Label htmlFor="acc-code">Code</Label>
                  <Input id="acc-code" inputMode="numeric" autoComplete="one-time-code" maxLength={6} required value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))} className="text-center text-2xl tracking-[0.5em]" />
                </div>
                <Button type="submit" className="w-full" size="lg" disabled={busy || code.length !== 6}>
                  {busy && <Loader2 className="h-4 w-4 mr-2 animate-spin" />} Open my library
                </Button>
                <div className="flex justify-between text-sm">
                  <button type="button" className="text-muted-foreground hover:text-foreground" onClick={() => { setStep("email"); setCode(""); }}>Change email</button>
                  <button type="button" className="text-primary" onClick={() => sendCode()} disabled={busy}>Send a new code</button>
                </div>
              </form>
            )}
            {error && <p className="text-destructive text-sm text-center">{error}</p>}
          </CardContent>
        </Card>
      </div>
    </section>
  );
}
