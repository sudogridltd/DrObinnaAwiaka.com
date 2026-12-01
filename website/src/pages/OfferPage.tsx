import { useState } from "react";
import { usePageContext } from "vike-react/usePageContext";
import { CheckCircle, Loader2, Lock } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { renderBlocks } from "@/lib/blocks";
import { checkoutOffer, formatNaira, goToPayment } from "@/lib/commerce";
import type { StrapiOffer } from "@/types/strapi";

/** YouTube / Vimeo page link → embeddable URL (others are linked, not embedded). */
function embedUrl(url?: string | null): string | null {
  if (!url) return null;
  const yt = url.match(/(?:youtube\.com\/watch\?v=|youtu\.be\/|youtube\.com\/shorts\/)([\w-]{6,})/);
  if (yt) return `https://www.youtube-nocookie.com/embed/${yt[1]}`;
  const vm = url.match(/vimeo\.com\/(\d+)/);
  if (vm) return `https://player.vimeo.com/video/${vm[1]}`;
  return null;
}

export default function OfferPage({ offer }: { offer: StrapiOffer }) {
  const { urlParsed } = usePageContext();
  const order = urlParsed?.search?.order;
  const token = urlParsed?.search?.token;
  const parent = order && token ? { order, token } : null;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [form, setForm] = useState({ name: "", email: "", phone: "" });

  const video = embedUrl(offer.videoUrl);
  const saving = offer.originalPrice && offer.originalPrice > offer.price ? offer.originalPrice : null;
  const declineUrl = parent ? `/checkout/success?order=${encodeURIComponent(parent.order)}&token=${parent.token}&offer=skip` : "/";

  const accept = async (e?: React.FormEvent) => {
    e?.preventDefault();
    setBusy(true);
    setError("");
    try {
      const result = await checkoutOffer(
        offer.slug,
        parent,
        parent ? undefined : { name: form.name.trim(), email: form.email.trim(), phone: form.phone.trim() || undefined }
      );
      goToPayment(result);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong. Please try again.");
      setBusy(false);
    }
  };

  return (
    <section className="py-14 md:py-20">
      <div className="max-w-3xl mx-auto px-6 space-y-8">
        {parent && (
          <div className="rounded-xl bg-primary/10 text-primary text-sm font-medium px-4 py-3 flex items-center gap-2">
            <CheckCircle className="h-4 w-4 shrink-0" /> Your order is confirmed. One more thing before you go…
          </div>
        )}

        <div className="text-center space-y-4">
          <h1 className="text-3xl md:text-5xl font-bold leading-tight">{offer.headline}</h1>
          {offer.subheadline && <p className="text-lg text-muted-foreground">{offer.subheadline}</p>}
        </div>

        {video && (
          <div className="aspect-video rounded-2xl overflow-hidden border border-border">
            <iframe src={video} title={offer.title} className="w-full h-full" allow="autoplay; encrypted-media; picture-in-picture" allowFullScreen />
          </div>
        )}

        {offer.body && <div className="prose prose-neutral dark:prose-invert max-w-none">{renderBlocks(offer.body)}</div>}

        {!!offer.steps?.length && (
          <div>
            <h2 className="text-xl font-bold mb-4">How it works</h2>
            <ol className="space-y-3">
              {offer.steps.map((s, i) => (
                <li key={i} className="flex gap-3">
                  <span className="w-7 h-7 rounded-full bg-primary text-primary-foreground text-sm font-bold flex items-center justify-center shrink-0">{i + 1}</span>
                  <span className="pt-0.5">{s.text}</span>
                </li>
              ))}
            </ol>
          </div>
        )}

        {!!offer.deliverables?.length && (
          <div>
            <h2 className="text-xl font-bold mb-4">You'll leave with</h2>
            <ul className="grid sm:grid-cols-2 gap-2">
              {offer.deliverables.map((d, i) => (
                <li key={i} className="flex gap-2 text-sm">
                  <CheckCircle className="h-4 w-4 text-primary shrink-0 mt-0.5" /> {d.text}
                </li>
              ))}
            </ul>
          </div>
        )}

        <Card className="bg-card border-primary/40">
          <CardContent className="p-8 text-center space-y-5">
            <div className="flex items-baseline justify-center gap-3">
              <span className="text-4xl font-bold text-primary">{formatNaira(offer.price)}</span>
              {saving && <span className="text-xl text-muted-foreground line-through">{formatNaira(saving)}</span>}
            </div>
            {offer.limit && <p className="text-sm font-medium">Only {offer.limit} places available.</p>}

            {parent ? (
              <Button size="lg" className="w-full text-base" onClick={() => accept()} disabled={busy}>
                {busy ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <Lock className="h-4 w-4 mr-2" />}
                {offer.yesLabel || "Yes, add this to my order"}
              </Button>
            ) : (
              <form onSubmit={accept} className="space-y-3 text-left">
                <div className="space-y-1.5">
                  <Label htmlFor="of-name">Full name *</Label>
                  <Input id="of-name" required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} autoComplete="name" />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="of-email">Email *</Label>
                  <Input id="of-email" type="email" required value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} autoComplete="email" />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="of-phone">Phone / WhatsApp</Label>
                  <Input id="of-phone" type="tel" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} autoComplete="tel" />
                </div>
                <Button type="submit" size="lg" className="w-full text-base" disabled={busy}>
                  {busy ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <Lock className="h-4 w-4 mr-2" />}
                  {offer.yesLabel || "Yes, I want this"}
                </Button>
              </form>
            )}
            {error && <p className="text-destructive text-sm">{error}</p>}
            <a href={declineUrl} className="block text-sm text-muted-foreground underline underline-offset-4 hover:text-foreground">
              {offer.noLabel || "No thanks"}
            </a>
            <p className="text-xs text-muted-foreground">Secure payment by Paystack</p>
          </CardContent>
        </Card>
      </div>
    </section>
  );
}
