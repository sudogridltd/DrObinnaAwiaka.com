import { useEffect, useState } from "react";
import { usePageContext } from "vike-react/usePageContext";
import { CheckCircle, Download, ExternalLink, CalendarCheck, Loader2, Users, AlertCircle, CalendarDays, BookOpen } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { useCart } from "@/lib/cart";
import { formatNaira, getOrder, type OrderView } from "@/lib/commerce";
import ShareCard from "@/components/xhale/ShareCard";

export default function CheckoutSuccessPage() {
  const { urlParsed } = usePageContext();
  const orderNumber = urlParsed?.search?.order ?? "";
  const token = urlParsed?.search?.token ?? "";
  const skipOffer = urlParsed?.search?.offer === "skip";
  const cart = useCart();
  const [view, setView] = useState<OrderView | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!orderNumber || !token) {
      setError("This page needs the link from your payment or confirmation email.");
      return;
    }
    let cancelled = false;
    let tries = 0;
    const load = async () => {
      try {
        const v = await getOrder(orderNumber, token);
        if (cancelled) return;
        if (v.status === "pending" && tries < 8) {
          tries += 1;
          setTimeout(load, 2500); // Paystack can take a moment to confirm
          return;
        }
        if (v.status === "paid" && v.nextOffer && !skipOffer) {
          // One-time offer straight after purchase, then back here
          window.location.replace(`/offer/${v.nextOffer.slug}?order=${encodeURIComponent(orderNumber)}&token=${token}`);
          return;
        }
        setView(v);
      } catch (e) {
        if (!cancelled) setError(e instanceof Error ? e.message : "We could not load your order.");
      }
    };
    load();
    return () => {
      cancelled = true;
    };
  }, [orderNumber, token, skipOffer]);

  useEffect(() => {
    if (view?.status === "paid" && view.type === "product") cart.clear();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view?.status, view?.type]);

  if (error) {
    return (
      <Shell>
        <AlertCircle className="h-10 w-10 text-destructive mx-auto mb-4" />
        <h1 className="text-2xl font-bold mb-2">Something is not right</h1>
        <p className="text-muted-foreground">{error}</p>
      </Shell>
    );
  }

  if (!view) {
    return (
      <Shell>
        <Loader2 className="h-10 w-10 animate-spin text-primary mx-auto mb-4" />
        <p className="text-muted-foreground">Confirming your payment…</p>
      </Shell>
    );
  }

  if (view.status !== "paid") {
    return (
      <Shell>
        <AlertCircle className="h-10 w-10 text-muted-foreground mx-auto mb-4" />
        <h1 className="text-2xl font-bold mb-2">Payment not confirmed yet</h1>
        <p className="text-muted-foreground mb-6">
          We haven't received confirmation for order {view.order}. If you completed the payment, refresh this page in a minute — your
          confirmation email will also arrive once it's through.
        </p>
        <Button onClick={() => window.location.reload()}>Refresh</Button>
      </Shell>
    );
  }

  const heading =
    view.type === "event-ticket"
      ? "Congratulations! Your seat is confirmed."
      : view.type === "booking"
        ? view.booking?.status === "confirmed"
          ? "Your session is booked!"
          : "Payment received"
        : "Thank you for your purchase!";

  return (
    <section className="py-16 md:py-24">
      <div className="max-w-2xl mx-auto px-6 space-y-6">
        <div className="text-center">
          <div className="w-16 h-16 rounded-full bg-primary/10 flex items-center justify-center mx-auto mb-5">
            <CheckCircle className="h-8 w-8 text-primary" />
          </div>
          <h1 className="text-3xl font-bold mb-2">{heading}</h1>
          <p className="text-muted-foreground">
            Order {view.order} · {formatNaira(view.total)} · a copy is on its way to {view.customerEmail}
          </p>
        </div>

        {view.event && (
          <Card className="bg-card">
            <CardContent className="p-6 space-y-3">
              <h2 className="font-semibold text-lg flex items-center gap-2">
                <CalendarDays className="h-5 w-5 text-primary" /> {view.event.title}
              </h2>
              <p className="text-sm">
                <strong>When:</strong> {view.event.date}, {view.event.time}
              </p>
              {view.event.location && (
                <p className="text-sm">
                  <strong>Where:</strong> {view.event.location}
                </p>
              )}
              {view.event.joinInstructions && <p className="text-sm whitespace-pre-line text-muted-foreground">{view.event.joinInstructions}</p>}
              {view.event.communityUrl && (
                <Button asChild className="w-full">
                  <a href={view.event.communityUrl} target="_blank" rel="noopener noreferrer">
                    <Users className="h-4 w-4 mr-2" /> Join the community
                  </a>
                </Button>
              )}
            </CardContent>
          </Card>
        )}

        {view.event?.programme && (
          <Card className="bg-card">
            <CardContent className="p-6">
              <ShareCard
                programme={{ slug: view.event.programme.slug, title: view.event.programme.title, tagline: null }}
                heading="Invite friends — share your card"
              />
            </CardContent>
          </Card>
        )}

        {view.booking && (
          <Card className="bg-card">
            <CardContent className="p-6 space-y-2">
              {view.booking.status !== "confirmed" && (
                <p className="text-sm text-muted-foreground mb-2">
                  Your payment went through, but that time was taken while payment was open. We'll contact you shortly to agree a new
                  time — nothing more to pay.
                </p>
              )}
              {view.booking.details.map(([k, v]) => (
                <p key={k} className="text-sm">
                  <strong>{k}:</strong> {v}
                </p>
              ))}
            </CardContent>
          </Card>
        )}

        {view.items.some((i) => i.download || i.accessUrl) && (
          <Card className="bg-card">
            <CardContent className="p-6 space-y-3">
              <h2 className="font-semibold text-lg">Your downloads</h2>
              {view.items.map((item, i) => (
                <div key={i} className="flex flex-wrap items-center justify-between gap-2 border-b border-border last:border-0 pb-3 last:pb-0">
                  <span className="text-sm font-medium">{item.title}</span>
                  <div className="flex gap-2">
                    {item.download && (
                      <Button asChild size="sm">
                        <a href={item.download}>
                          <Download className="h-4 w-4 mr-1" /> Download
                        </a>
                      </Button>
                    )}
                    {item.accessUrl && (
                      <Button asChild size="sm" variant="outline">
                        <a href={item.accessUrl} target="_blank" rel="noopener noreferrer">
                          <ExternalLink className="h-4 w-4 mr-1" /> Open
                        </a>
                      </Button>
                    )}
                  </div>
                </div>
              ))}
            </CardContent>
          </Card>
        )}

        {view.offer && (view.offer.download || view.offer.accessUrl) && (
          <Card className="bg-card">
            <CardContent className="p-6 flex flex-wrap gap-2 items-center justify-between">
              <span className="font-medium">{view.offer.title}</span>
              {view.offer.download && (
                <Button asChild size="sm">
                  <a href={view.offer.download}>
                    <Download className="h-4 w-4 mr-1" /> Download
                  </a>
                </Button>
              )}
              {view.offer.accessUrl && (
                <Button asChild size="sm" variant="outline">
                  <a href={view.offer.accessUrl} target="_blank" rel="noopener noreferrer">
                    <ExternalLink className="h-4 w-4 mr-1" /> Open
                  </a>
                </Button>
              )}
            </CardContent>
          </Card>
        )}

        {view.credits.length > 0 && (
          <Card className="bg-card border-primary/30">
            <CardContent className="p-6 space-y-3">
              <h2 className="font-semibold text-lg flex items-center gap-2">
                <CalendarCheck className="h-5 w-5 text-primary" /> Choose your session time
              </h2>
              <p className="text-sm text-muted-foreground">You've paid — now pick any open time that suits you. The link is also in your email.</p>
              {view.credits.map((c, i) =>
                c.url ? (
                  <Button asChild key={i} className="w-full">
                    <a href={c.url}>Book: {c.service}</a>
                  </Button>
                ) : (
                  <p key={i} className="text-sm text-muted-foreground">
                    {c.service}: already booked
                  </p>
                )
              )}
            </CardContent>
          </Card>
        )}

        {(view.type === "product" || view.offer?.download || view.offer?.accessUrl) && (
          <Card className="bg-card border-primary/30">
            <CardContent className="p-6 text-center space-y-3">
              <BookOpen className="h-8 w-8 text-primary mx-auto" />
              <h2 className="font-semibold text-lg">It's all in your library</h2>
              <p className="text-sm text-muted-foreground">
                Courses, ebooks and resources live in your library. Come back any time — sign in with {view.customerEmail} and a one-time code.
              </p>
              <Button asChild size="lg"><a href={view.libraryUrl}>Open my library</a></Button>
            </CardContent>
          </Card>
        )}

        <div className="text-center">
          <Button asChild variant="ghost">
            <a href="/">Back to the homepage</a>
          </Button>
        </div>
      </div>
    </section>
  );
}

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <section className="py-24">
      <div className="max-w-lg mx-auto px-6 text-center">{children}</div>
    </section>
  );
}
