import { useState } from "react";
import { Check, Copy, Download, Share2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { programmeShare } from "@/lib/commerce";
import type { StrapiProgramme } from "@/types/strapi";

/**
 * The programme's QR share card with share actions. Used before, during and
 * after registration and in promos around the site.
 */
export default function ShareCard({
  programme,
  heading = "Share the invite",
  compact = false,
}: {
  programme: Pick<StrapiProgramme, "slug" | "title" | "tagline" | "updatedAt">;
  heading?: string;
  compact?: boolean;
}) {
  const share = programmeShare(programme);
  const [copied, setCopied] = useState(false);
  const message = `${share.text} ${share.pageUrl}`;
  const enc = encodeURIComponent;

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(message);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      window.prompt("Copy this:", message);
    }
  };

  const nativeShare = async () => {
    try {
      // Share the image itself where the phone supports it (WhatsApp/Instagram stories)
      const res = await fetch(share.cardUrl);
      const blob = await res.blob();
      const file = new File([blob], `${programme.slug}-invite.png`, { type: "image/png" });
      const data: ShareData = { title: programme.title, text: share.text, url: share.pageUrl };
      if (navigator.canShare?.({ ...data, files: [file] })) await navigator.share({ ...data, files: [file] });
      else if (navigator.share) await navigator.share(data);
      else await copy();
    } catch {
      /* cancelled */
    }
  };

  return (
    <div className={compact ? "space-y-3" : "space-y-4"}>
      {heading && <h3 className="font-semibold text-lg">{heading}</h3>}
      <a href={share.pageUrl} className="block">
        <img
          src={share.cardUrl}
          alt={`${programme.title} invite card with QR code`}
          className="w-full rounded-2xl border border-border shadow-lg"
          loading="lazy"
          width={1080}
          height={1350}
        />
      </a>
      <div className="grid grid-cols-2 gap-2">
        <Button variant="default" onClick={nativeShare}>
          <Share2 className="h-4 w-4 mr-2" /> Share
        </Button>
        <Button asChild variant="outline">
          <a href={share.downloadUrl} download>
            <Download className="h-4 w-4 mr-2" /> Download
          </a>
        </Button>
        <Button variant="outline" onClick={copy}>
          {copied ? <Check className="h-4 w-4 mr-2" /> : <Copy className="h-4 w-4 mr-2" />}
          {copied ? "Copied" : "Copy link"}
        </Button>
        <Button asChild variant="outline">
          <a href={`https://wa.me/?text=${enc(message)}`} target="_blank" rel="noopener noreferrer">
            WhatsApp
          </a>
        </Button>
      </div>
      <div className="flex justify-center gap-4 text-sm text-muted-foreground">
        <a className="hover:text-foreground" href={`https://www.facebook.com/sharer/sharer.php?u=${enc(share.pageUrl)}`} target="_blank" rel="noopener noreferrer">
          Facebook
        </a>
        <a className="hover:text-foreground" href={`https://twitter.com/intent/tweet?text=${enc(share.text)}&url=${enc(share.pageUrl)}`} target="_blank" rel="noopener noreferrer">
          X / Twitter
        </a>
        <a className="hover:text-foreground" href={`https://www.linkedin.com/sharing/share-offsite/?url=${enc(share.pageUrl)}`} target="_blank" rel="noopener noreferrer">
          LinkedIn
        </a>
      </div>
    </div>
  );
}
