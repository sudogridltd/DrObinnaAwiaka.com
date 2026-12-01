import { useEffect, useState } from "react";
import { ArrowRight, QrCode } from "lucide-react";
import { Button } from "@/components/ui/button";
import { getProgrammes, programmeShare } from "@/lib/commerce";
import type { StrapiProgramme } from "@/types/strapi";

/** Xhale retreats strip with each group's QR card. Renders nothing if none are published. */
export default function XhalePromo({ className = "" }: { className?: string }) {
  const [programmes, setProgrammes] = useState<StrapiProgramme[]>([]);

  useEffect(() => {
    getProgrammes().then(setProgrammes).catch(() => setProgrammes([]));
  }, []);

  if (!programmes.length) return null;
  const featured = programmes.slice(0, 3);

  return (
    <section className={`py-16 bg-secondary/50 ${className}`}>
      <div className="max-w-7xl mx-auto px-6">
        <div className="flex flex-wrap items-end justify-between gap-4 mb-8">
          <div>
            <p className="text-xs font-medium text-primary uppercase tracking-wider mb-2 flex items-center gap-2">
              <QrCode className="h-4 w-4" /> Xhale retreats
            </p>
            <h2 className="text-3xl font-bold">Come away. Breathe. Connect.</h2>
            <p className="text-muted-foreground mt-2">In-person retreats for every season of life. Scan a card or tap to register.</p>
          </div>
          <Button asChild variant="outline">
            <a href="/xhale">
              All Xhale groups <ArrowRight className="h-4 w-4 ml-2" />
            </a>
          </Button>
        </div>
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-6">
          {featured.map((p) => (
            <a key={p.slug} href={`/xhale/${p.slug}`} className="group">
              <img
                src={programmeShare(p).cardUrl}
                alt={`${p.title} — ${p.tagline ?? "register"}`}
                className="w-full rounded-2xl border border-border group-hover:border-primary/50 transition-colors"
                loading="lazy"
                width={1080}
                height={1350}
              />
            </a>
          ))}
        </div>
      </div>
    </section>
  );
}
