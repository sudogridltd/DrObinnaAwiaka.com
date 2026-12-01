import { ChevronRight } from "lucide-react";

export interface Crumb {
  label: string;
  href?: string; // omit for the current page
}

const SITE = "https://drobinnaawiaka.com";

/** Breadcrumb trail + schema.org BreadcrumbList for search results. */
export default function Breadcrumb({ items, className = "" }: { items: Crumb[]; className?: string }) {
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: items.map((c, i) => ({
      "@type": "ListItem",
      position: i + 1,
      name: c.label,
      ...(c.href ? { item: `${SITE}${c.href}` } : {}),
    })),
  };
  return (
    <nav aria-label="Breadcrumb" className={className}>
      <ol className="flex flex-wrap items-center gap-1.5 text-sm text-muted-foreground">
        {items.map((c, i) => (
          <li key={i} className="flex items-center gap-1.5">
            {i > 0 && <ChevronRight className="h-3.5 w-3.5 opacity-60" aria-hidden="true" />}
            {c.href ? (
              <a href={c.href} className="hover:text-foreground transition-colors">
                {c.label}
              </a>
            ) : (
              <span aria-current="page" className="text-foreground font-medium">
                {c.label}
              </span>
            )}
          </li>
        ))}
      </ol>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c") }} />
    </nav>
  );
}
