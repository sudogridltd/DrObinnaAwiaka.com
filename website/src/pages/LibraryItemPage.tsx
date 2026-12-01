import { useEffect, useMemo, useState } from "react";
import { ArrowLeft, BookOpen, Check, CheckCircle, Circle, Download, ExternalLink, FileText, Headphones, Loader2, Package, PlayCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { account, notesToHtml, type Lesson, type LibraryItem } from "@/lib/account";

export default function LibraryItemPage({ slug }: { slug: string }) {
  const [item, setItem] = useState<LibraryItem | null>(null);
  const [error, setError] = useState<{ status?: number; message: string } | null>(null);

  useEffect(() => {
    account
      .item(slug)
      .then(setItem)
      .catch((e) => setError({ status: e.status, message: e.message }));
  }, [slug]);

  if (error) {
    return (
      <section className="py-24">
        <div className="max-w-md mx-auto px-6 text-center space-y-4">
          <p className="text-lg font-semibold">{error.status === 401 ? "Please sign in to open your library." : error.message}</p>
          <Button asChild><a href="/account">{error.status === 401 ? "Sign in" : "Back to my library"}</a></Button>
        </div>
      </section>
    );
  }
  if (!item) {
    return <section className="py-24 text-center"><Loader2 className="h-8 w-8 animate-spin text-primary mx-auto" /></section>;
  }

  return (
    <section className="py-10 md:py-14">
      <div className="max-w-6xl mx-auto px-6 space-y-6">
        <a href="/account" className="text-sm text-muted-foreground hover:text-foreground inline-flex items-center gap-1"><ArrowLeft className="h-4 w-4" /> My library</a>
        <div>
          <h1 className="text-3xl md:text-4xl font-bold">{item.title}</h1>
          {item.note && <p className="text-muted-foreground mt-2 max-w-3xl">{item.note}</p>}
        </div>
        {item.kind === "course" && <CoursePlayer item={item} onChange={setItem} />}
        {item.kind === "ebook" && <EbookView item={item} />}
        {item.kind === "resource" && <ResourceView item={item} />}
        {item.kind === "bundle" && <BundleView item={item} />}
        {item.accessUrl && (
          <Button asChild variant="outline"><a href={item.accessUrl} target="_blank" rel="noopener noreferrer"><ExternalLink className="h-4 w-4 mr-2" /> Open external access</a></Button>
        )}
      </div>
    </section>
  );
}

function VideoBlock({ video, title }: { video: NonNullable<Lesson["video"]>; title: string }) {
  if (video.type === "embed")
    return <div className="aspect-video rounded-xl overflow-hidden bg-black"><iframe src={video.src} title={title} className="w-full h-full" allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowFullScreen /></div>;
  if (video.type === "file")
    return <video key={video.src} src={video.src} controls controlsList="nodownload" playsInline preload="metadata" className="w-full rounded-xl bg-black aspect-video" />;
  return <Button asChild variant="outline"><a href={video.src} target="_blank" rel="noopener noreferrer"><PlayCircle className="h-4 w-4 mr-2" /> Watch the video</a></Button>;
}

function CoursePlayer({ item, onChange }: { item: LibraryItem; onChange: (i: LibraryItem) => void }) {
  const lessons = useMemo(() => item.modules.flatMap((m) => m.lessons), [item.modules]);
  // open at the first unfinished lesson; if all are done, where they last were
  const [current, setCurrent] = useState<string>(
    () => lessons.find((l) => !l.done)?.key ?? item.progress?.last ?? lessons[0]?.key
  );
  const [saving, setSaving] = useState(false);
  const idx = lessons.findIndex((l) => l.key === current);
  const lesson = lessons[idx];
  const done = lessons.filter((l) => l.done).length;

  const toggle = async (l: Lesson, value: boolean, advance = false) => {
    setSaving(true);
    try {
      const progress = await account.setDone(item.slug, l.key, value);
      onChange({
        ...item,
        modules: item.modules.map((m) => ({ ...m, lessons: m.lessons.map((x) => ({ ...x, done: progress.completed.includes(x.key) })) })),
        progress: item.progress ? { ...item.progress, done: progress.completed.length, last: progress.last } : null,
      });
      if (advance && lessons[idx + 1]) setCurrent(lessons[idx + 1].key);
    } finally {
      setSaving(false);
    }
  };

  if (!lesson) return <p className="text-muted-foreground">Lessons are being added. Check back soon.</p>;

  return (
    <div className="grid lg:grid-cols-[1fr_320px] gap-6 items-start">
      <div className="space-y-5">
        {lesson.video && <VideoBlock video={lesson.video} title={lesson.title} />}
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-xs uppercase tracking-wider text-primary">Lesson {idx + 1} of {lessons.length}{lesson.durationMinutes ? ` · ${lesson.durationMinutes} min` : ""}</p>
            <h2 className="text-2xl font-bold">{lesson.title}</h2>
          </div>
          {lesson.done ? (
            <Button variant="outline" onClick={() => toggle(lesson, false)} disabled={saving}><CheckCircle className="h-4 w-4 mr-2 text-primary" /> Completed</Button>
          ) : (
            <Button onClick={() => toggle(lesson, true, true)} disabled={saving}>{saving ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <Check className="h-4 w-4 mr-2" />} Mark complete{lessons[idx + 1] ? " & next" : ""}</Button>
          )}
        </div>
        {lesson.notes && <div className="prose prose-neutral dark:prose-invert max-w-none [&_p]:mb-3 [&_ul]:list-disc [&_ul]:pl-5" dangerouslySetInnerHTML={{ __html: notesToHtml(lesson.notes) }} />}
        {lesson.attachment && (
          <Button asChild variant="outline"><a href={lesson.attachment.url}><Download className="h-4 w-4 mr-2" /> {lesson.attachment.name}</a></Button>
        )}
        <div className="flex justify-between pt-2">
          <Button variant="ghost" disabled={idx === 0} onClick={() => setCurrent(lessons[idx - 1].key)}>← Previous</Button>
          <Button variant="ghost" disabled={idx === lessons.length - 1} onClick={() => setCurrent(lessons[idx + 1].key)}>Next →</Button>
        </div>
      </div>

      <Card className="bg-card lg:sticky lg:top-24">
        <CardContent className="p-4 space-y-4">
          <div>
            <div className="h-2 rounded-full bg-secondary overflow-hidden"><div className="h-full bg-primary transition-all" style={{ width: `${Math.round((done / lessons.length) * 100)}%` }} /></div>
            <p className="text-xs text-muted-foreground mt-1">{done} of {lessons.length} lessons complete</p>
          </div>
          {item.modules.map((m) => (
            <div key={m.title}>
              <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground mb-1">{m.title}</p>
              <ul>
                {m.lessons.map((l) => (
                  <li key={l.key}>
                    <button
                      type="button"
                      onClick={() => setCurrent(l.key)}
                      aria-current={l.key === current}
                      className={`w-full text-left flex items-start gap-2 rounded-lg px-2 py-2 text-sm ${l.key === current ? "bg-primary/10 text-primary" : "hover:bg-secondary"}`}
                    >
                      {l.done ? <CheckCircle className="h-4 w-4 mt-0.5 text-primary shrink-0" /> : <Circle className="h-4 w-4 mt-0.5 text-muted-foreground shrink-0" />}
                      <span>{l.title}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </CardContent>
      </Card>
    </div>
  );
}

function EbookView({ item }: { item: LibraryItem }) {
  const [reading, setReading] = useState(false);
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-3">
        {item.readOnline && <Button onClick={() => setReading((r) => !r)}><BookOpen className="h-4 w-4 mr-2" /> {reading ? "Close reader" : "Read online"}</Button>}
        {item.download && <Button asChild variant="outline"><a href={item.download}><Download className="h-4 w-4 mr-2" /> Download PDF</a></Button>}
      </div>
      {reading && item.readOnline && (
        <iframe src={item.readOnline} title={item.title} className="w-full h-[80vh] rounded-xl border border-border bg-white" />
      )}
      {!item.download && !item.accessUrl && <p className="text-muted-foreground">The file is being prepared. Check back soon.</p>}
    </div>
  );
}

function ResourceView({ item }: { item: LibraryItem }) {
  const icon = (kind: string) => (kind === "audio" ? Headphones : kind === "video" ? PlayCircle : kind === "link" ? ExternalLink : FileText);
  return (
    <div className="space-y-3">
      {item.download && <Button asChild><a href={item.download}><Download className="h-4 w-4 mr-2" /> Download</a></Button>}
      {item.assets.map((a, i) => {
        const Icon = icon(a.kind);
        return (
          <Card key={i} className="bg-card">
            <CardContent className="p-5 space-y-3">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="flex gap-3">
                  <div className="w-10 h-10 rounded-lg bg-primary/10 flex items-center justify-center shrink-0"><Icon className="h-5 w-5 text-primary" /></div>
                  <div>
                    <p className="font-semibold">{a.title}</p>
                    {a.description && <p className="text-sm text-muted-foreground">{a.description}</p>}
                    {a.durationMinutes ? <p className="text-xs text-muted-foreground">{a.durationMinutes} min</p> : null}
                  </div>
                </div>
                {a.external && a.url ? (
                  <Button asChild size="sm" variant="outline"><a href={a.url} target="_blank" rel="noopener noreferrer"><ExternalLink className="h-4 w-4 mr-1" /> Open</a></Button>
                ) : a.kind === "pdf" && a.url ? (
                  <div className="flex gap-2">
                    <Button asChild size="sm" variant="outline"><a href={a.url} target="_blank" rel="noopener noreferrer">Read</a></Button>
                    {a.downloadUrl && <Button asChild size="sm"><a href={a.downloadUrl}><Download className="h-4 w-4 mr-1" /> PDF</a></Button>}
                  </div>
                ) : a.downloadUrl && a.kind !== "audio" && a.kind !== "video" ? (
                  <Button asChild size="sm"><a href={a.downloadUrl}><Download className="h-4 w-4 mr-1" /> Download</a></Button>
                ) : null}
              </div>
              {a.kind === "audio" && a.url && !a.external && <audio src={a.url} controls preload="none" className="w-full" />}
              {a.kind === "video" && a.url && !a.external && <video src={a.url} controls preload="metadata" className="w-full rounded-lg bg-black" />}
            </CardContent>
          </Card>
        );
      })}
    </div>
  );
}

function BundleView({ item }: { item: LibraryItem }) {
  return (
    <div className="space-y-3">
      <p className="text-muted-foreground">Everything in this bundle is unlocked in your library:</p>
      <div className="grid sm:grid-cols-2 gap-4">
        {item.bundleItems.map((b) => (
          <a key={b.slug} href={`/account/${b.slug}`}>
            <Card className="bg-card hover:border-primary/40 transition-colors">
              <CardContent className="p-5 flex items-center gap-3">
                <Package className="h-5 w-5 text-primary shrink-0" />
                <div>
                  <p className="font-semibold">{b.title}</p>
                  <p className="text-xs uppercase tracking-wider text-muted-foreground">{b.category}</p>
                </div>
              </CardContent>
            </Card>
          </a>
        ))}
      </div>
    </div>
  );
}
