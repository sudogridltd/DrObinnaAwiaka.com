import { useRef, useState } from "react";
import { CheckCircle, Download, ExternalLink, Gift, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import HCaptcha, { type HCaptchaRef } from "@/components/ui/h-captcha";
import { useTheme } from "@/components/ThemeProvider";
import { claimLeadMagnet } from "@/lib/commerce";
import { getStrapiMediaUrl } from "@/lib/strapi";
import type { StrapiLeadMagnet } from "@/types/strapi";

export default function FreeResourcePage({ magnet }: { magnet: StrapiLeadMagnet }) {
  const [form, setForm] = useState({ name: "", email: "" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<{ download: string | null; access: string | null; message: string | null } | null>(null);
  const captchaRef = useRef<HCaptchaRef>(null);
  const theme = useTheme();
  const img = getStrapiMediaUrl(magnet.image?.url);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const token = captchaRef.current?.getToken() ?? null;
    if (!token) {
      setError("Please complete the captcha.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      setResult(await claimLeadMagnet(magnet.slug, { name: form.name.trim(), email: form.email.trim() }, token));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong. Please try again.");
      captchaRef.current?.reset();
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="py-14 md:py-24 bg-gradient-to-b from-primary/5 to-background">
      <div className="max-w-5xl mx-auto px-6 grid md:grid-cols-2 gap-10 items-center">
        <div className="space-y-5">
          <div className="inline-flex items-center gap-2 bg-primary/10 rounded-full px-4 py-1.5">
            <Gift className="w-3.5 h-3.5 text-primary" />
            <span className="text-xs font-medium text-primary uppercase tracking-wider">Free resource</span>
          </div>
          <h1 className="text-3xl md:text-5xl font-bold leading-tight">{magnet.headline || magnet.title}</h1>
          {magnet.description && <p className="text-lg text-muted-foreground">{magnet.description}</p>}
          {!!magnet.bullets?.length && (
            <ul className="space-y-2">
              {magnet.bullets.map((b, i) => (
                <li key={i} className="flex gap-2"><CheckCircle className="h-5 w-5 text-primary shrink-0" /> {b.text}</li>
              ))}
            </ul>
          )}
          {img && <img src={img} alt="" className="rounded-2xl w-full max-w-sm" />}
        </div>

        <Card className="bg-card border-primary/30">
          <CardContent className="p-8">
            {result ? (
              <div className="text-center space-y-4">
                <CheckCircle className="h-10 w-10 text-primary mx-auto" />
                <p className="font-semibold text-lg">{result.message || "It's on its way to your inbox."}</p>
                {result.download && (
                  <Button asChild className="w-full"><a href={result.download}><Download className="h-4 w-4 mr-2" /> Download now</a></Button>
                )}
                {result.access && (
                  <Button asChild variant="outline" className="w-full">
                    <a href={result.access} target="_blank" rel="noopener noreferrer"><ExternalLink className="h-4 w-4 mr-2" /> Open it</a>
                  </Button>
                )}
              </div>
            ) : (
              <form onSubmit={submit} className="space-y-4">
                <h2 className="text-xl font-bold">Get it free</h2>
                <div className="space-y-1.5">
                  <Label htmlFor="lm-name">First name *</Label>
                  <Input id="lm-name" required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} autoComplete="given-name" />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="lm-email">Email *</Label>
                  <Input id="lm-email" type="email" required value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} autoComplete="email" />
                </div>
                <HCaptcha ref={captchaRef} theme={theme.theme === "dark" ? "dark" : "light"} />
                <Button type="submit" size="lg" className="w-full" disabled={busy}>
                  {busy && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
                  {magnet.ctaLabel || "Send it to me"}
                </Button>
                {error && <p className="text-destructive text-sm">{error}</p>}
                <p className="text-xs text-muted-foreground text-center">We'll also send you occasional insights. Unsubscribe any time.</p>
              </form>
            )}
          </CardContent>
        </Card>
      </div>
    </section>
  );
}
