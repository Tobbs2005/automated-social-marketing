"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { Badge } from "@/components/ui/badge";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Separator } from "@/components/ui/separator";
import { submitStylized } from "./actions";

export interface ComposerAccount {
  id: number;
  handle: string;
  platform: "tiktok" | "instagram";
  active: boolean;
}

interface SchoolSearchItem {
  id: string;
  name: string;
  city: string | null;
  state: string | null;
}

interface SchoolDetail {
  slug: string;
  name: string;
  heroImageUrl: string | null;
  logoUrl: string | null;
  acceptanceRate: number | null;
  satMid50Low: number | null;
  satMid50High: number | null;
  enrollment: number | null;
  avgNetPrice: number | null;
}

type SlideSpec =
  | { kind: "hook"; title: string; subtitle: string }
  | { kind: "list"; title: string; items: string[] }
  | { kind: "stat_card"; scorecardId: string; schoolName: string; subline: string }
  | { kind: "image_text"; scorecardId: string; schoolName: string; heading: string; lines: string[] };

type SlideKind = SlideSpec["kind"];

const LABEL: Record<SlideKind, string> = {
  hook: "Hook",
  list: "List",
  stat_card: "Stat card",
  image_text: "Image + text",
};

function emptySlide(kind: SlideKind): SlideSpec {
  switch (kind) {
    case "hook":
      return { kind, title: "", subtitle: "Swipe to see your chances →" };
    case "list":
      return { kind, title: "", items: ["", "", ""] };
    case "stat_card":
      return { kind, scorecardId: "", schoolName: "", subline: "" };
    case "image_text":
      return { kind, scorecardId: "", schoolName: "", heading: "", lines: ["", "", ""] };
  }
}

function datetimeLocalNow(): string {
  const d = new Date();
  d.setSeconds(0, 0);
  const off = d.getTimezoneOffset() * 60_000;
  return new Date(d.getTime() - off).toISOString().slice(0, 16);
}

export function StylizedComposer({ accounts }: { accounts: ComposerAccount[] }) {
  const activeAccounts = useMemo(() => accounts.filter((a) => a.active), [accounts]);
  const [primaryAccountId, setPrimaryAccountId] = useState<number | null>(
    activeAccounts[0]?.id ?? null,
  );
  const [crossPost, setCrossPost] = useState(false);
  const [crossPostAccountIds, setCrossPostAccountIds] = useState<number[]>([]);

  const [slides, setSlides] = useState<SlideSpec[]>([
    { kind: "hook", title: "Will You Get Off These **Waitlists**?", subtitle: "Swipe to see your chances →" },
  ]);

  const [caption, setCaption] = useState("");
  const [hashtagsRaw, setHashtagsRaw] = useState("");
  const [scheduledAtLocal, setScheduledAtLocal] = useState(datetimeLocalNow());
  const [staggerMinutes, setStaggerMinutes] = useState(15);
  const [submitting, startSubmit] = useTransition();

  function addSlide(kind: SlideKind) {
    setSlides((prev) => (prev.length >= 8 ? prev : [...prev, emptySlide(kind)]));
  }

  function removeSlide(i: number) {
    setSlides((prev) => prev.filter((_, idx) => idx !== i));
  }

  function updateSlide(i: number, patch: Partial<SlideSpec>) {
    setSlides((prev) =>
      prev.map((s, idx) => (idx === i ? ({ ...s, ...patch } as SlideSpec) : s)),
    );
  }

  function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!primaryAccountId) {
      toast.error("Pick an account.");
      return;
    }

    // Normalize + validate
    const cleaned = slides.map((s) => {
      if (s.kind === "list") return { ...s, items: s.items.map((t) => t.trim()).filter(Boolean) };
      if (s.kind === "image_text")
        return { ...s, lines: s.lines.map((t) => t.trim()).filter(Boolean) };
      return s;
    });

    for (const [i, s] of cleaned.entries()) {
      if (s.kind === "hook" && !s.title.trim()) return toast.error(`Slide ${i + 1}: hook title required.`);
      if (s.kind === "list" && (!s.title.trim() || s.items.length === 0))
        return toast.error(`Slide ${i + 1}: list title + at least 1 item required.`);
      if (s.kind === "stat_card" && !s.scorecardId)
        return toast.error(`Slide ${i + 1}: pick a school.`);
      if (s.kind === "image_text" && (!s.scorecardId || !s.heading.trim()))
        return toast.error(`Slide ${i + 1}: pick a school + heading.`);
    }

    const payload = {
      primaryAccountId,
      slides: cleaned.map((s) => {
        if (s.kind === "hook")
          return { kind: "hook" as const, title: s.title, subtitle: s.subtitle || null };
        if (s.kind === "list") return { kind: "list" as const, title: s.title, items: s.items };
        if (s.kind === "stat_card")
          return {
            kind: "stat_card" as const,
            scorecardId: s.scorecardId,
            subline: s.subline || null,
          };
        return {
          kind: "image_text" as const,
          scorecardId: s.scorecardId,
          heading: s.heading,
          lines: s.lines,
        };
      }),
      caption: caption || null,
      hashtags: hashtagsRaw
        .split(/[,\s]+/)
        .map((t) => t.trim().replace(/^#/, ""))
        .filter(Boolean),
      scheduledAtMs: new Date(scheduledAtLocal).getTime(),
      staggerMinutes,
      crossPostAccountIds: crossPost ? crossPostAccountIds : [],
    };

    startSubmit(async () => {
      try {
        await submitStylized(payload);
      } catch (err) {
        const m = err instanceof Error ? err.message : String(err);
        toast.error(`Submit failed: ${m}`);
      }
    });
  }

  const otherAccounts = activeAccounts.filter((a) => a.id !== primaryAccountId);

  return (
    <form onSubmit={onSubmit} className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle>1. Account</CardTitle>
          <CardDescription>Who&apos;s posting this?</CardDescription>
        </CardHeader>
        <CardContent>
          <Select
            value={primaryAccountId ? String(primaryAccountId) : ""}
            onValueChange={(v) => setPrimaryAccountId(Number(v))}
          >
            <SelectTrigger>
              <SelectValue placeholder="Pick an account..." />
            </SelectTrigger>
            <SelectContent>
              {activeAccounts.map((a) => (
                <SelectItem key={a.id} value={String(a.id)}>
                  {a.handle} ({a.platform})
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <div className="flex items-center justify-between">
            <div>
              <CardTitle>2. Slides</CardTitle>
              <CardDescription>
                Use <code>**word**</code> in a title to highlight a word in brand blue.
              </CardDescription>
            </div>
            <div className="flex gap-1 flex-wrap">
              {(["hook", "list", "stat_card", "image_text"] as const).map((k) => (
                <Button
                  key={k}
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => addSlide(k)}
                  disabled={slides.length >= 8}
                >
                  + {LABEL[k]}
                </Button>
              ))}
            </div>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          {slides.map((slide, i) => (
            <div key={i} className="rounded-md border p-4 space-y-3">
              <div className="flex items-center justify-between">
                <Badge variant="secondary">
                  {i + 1}. {LABEL[slide.kind]}
                </Badge>
                {slides.length > 1 ? (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => removeSlide(i)}
                  >
                    Remove
                  </Button>
                ) : null}
              </div>

              {slide.kind === "hook" ? (
                <>
                  <div className="space-y-1">
                    <Label>Title</Label>
                    <Textarea
                      value={slide.title}
                      onChange={(e) => updateSlide(i, { title: e.target.value })}
                      placeholder="Will You Get Off These **Waitlists**?"
                      rows={2}
                    />
                  </div>
                  <div className="space-y-1">
                    <Label>Subtitle</Label>
                    <Input
                      value={slide.subtitle}
                      onChange={(e) => updateSlide(i, { subtitle: e.target.value })}
                    />
                  </div>
                </>
              ) : null}

              {slide.kind === "list" ? (
                <>
                  <div className="space-y-1">
                    <Label>Title</Label>
                    <Input
                      value={slide.title}
                      onChange={(e) => updateSlide(i, { title: e.target.value })}
                      placeholder="Scholarships for High School Students"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label>Items (up to 5)</Label>
                    {slide.items.map((item, idx) => (
                      <Input
                        key={idx}
                        value={item}
                        onChange={(e) => {
                          const next = [...slide.items];
                          next[idx] = e.target.value;
                          updateSlide(i, { items: next });
                        }}
                        placeholder={`Item ${idx + 1}`}
                      />
                    ))}
                    <div className="flex gap-2">
                      {slide.items.length < 5 ? (
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() => updateSlide(i, { items: [...slide.items, ""] })}
                        >
                          + Item
                        </Button>
                      ) : null}
                      {slide.items.length > 1 ? (
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          onClick={() =>
                            updateSlide(i, { items: slide.items.slice(0, -1) })
                          }
                        >
                          − Item
                        </Button>
                      ) : null}
                    </div>
                  </div>
                </>
              ) : null}

              {slide.kind === "stat_card" || slide.kind === "image_text" ? (
                <SchoolPicker
                  value={
                    slide.scorecardId
                      ? { id: slide.scorecardId, name: slide.schoolName }
                      : null
                  }
                  onChange={(s) =>
                    updateSlide(i, { scorecardId: s?.id ?? "", schoolName: s?.name ?? "" })
                  }
                />
              ) : null}

              {slide.kind === "stat_card" ? (
                <div className="space-y-1">
                  <Label>Subline (optional)</Label>
                  <Input
                    value={slide.subline}
                    onChange={(e) => updateSlide(i, { subline: e.target.value })}
                    placeholder="*Stats do not reflect the current admissions cycle*"
                  />
                </div>
              ) : null}

              {slide.kind === "image_text" ? (
                <>
                  <div className="space-y-1">
                    <Label>Heading</Label>
                    <Input
                      value={slide.heading}
                      onChange={(e) => updateSlide(i, { heading: e.target.value })}
                      placeholder="Arizona State **University**"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label>Lines (up to 4)</Label>
                    {slide.lines.map((line, idx) => (
                      <Input
                        key={idx}
                        value={line}
                        onChange={(e) => {
                          const next = [...slide.lines];
                          next[idx] = e.target.value;
                          updateSlide(i, { lines: next });
                        }}
                        placeholder={`Line ${idx + 1}`}
                      />
                    ))}
                    <div className="flex gap-2">
                      {slide.lines.length < 4 ? (
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() => updateSlide(i, { lines: [...slide.lines, ""] })}
                        >
                          + Line
                        </Button>
                      ) : null}
                      {slide.lines.length > 1 ? (
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          onClick={() =>
                            updateSlide(i, { lines: slide.lines.slice(0, -1) })
                          }
                        >
                          − Line
                        </Button>
                      ) : null}
                    </div>
                  </div>
                </>
              ) : null}
            </div>
          ))}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>3. Caption &amp; schedule</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="space-y-1">
            <Label>Caption</Label>
            <Input
              value={caption}
              onChange={(e) => setCaption(e.target.value)}
              placeholder="Defaults to the hook slide title"
            />
          </div>
          <div className="space-y-1">
            <Label>Hashtags</Label>
            <Input
              value={hashtagsRaw}
              onChange={(e) => setHashtagsRaw(e.target.value)}
              placeholder="collegeadmissions essays collegepilot"
            />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1">
              <Label>Publish at</Label>
              <Input
                type="datetime-local"
                value={scheduledAtLocal}
                onChange={(e) => setScheduledAtLocal(e.target.value)}
              />
            </div>
            <div className="space-y-1">
              <Label>Cross-post stagger (min)</Label>
              <Input
                type="number"
                min={0}
                max={240}
                value={staggerMinutes}
                onChange={(e) => setStaggerMinutes(Number(e.target.value))}
              />
            </div>
          </div>
        </CardContent>
      </Card>

      {otherAccounts.length > 0 ? (
        <Card>
          <CardHeader>
            <CardTitle>4. Cross-post (optional)</CardTitle>
            <CardDescription>Same slides, other accounts, staggered.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <label className="flex items-center gap-2 text-sm">
              <Checkbox checked={crossPost} onCheckedChange={(v) => setCrossPost(Boolean(v))} />
              Also post to other accounts
            </label>
            {crossPost ? (
              <>
                <Separator />
                <div className="grid gap-2 sm:grid-cols-2">
                  {otherAccounts.map((a) => {
                    const checked = crossPostAccountIds.includes(a.id);
                    return (
                      <label key={a.id} className="flex items-center gap-2 rounded-md border p-3 text-sm">
                        <Checkbox
                          checked={checked}
                          onCheckedChange={(v) =>
                            setCrossPostAccountIds((prev) =>
                              v ? [...prev, a.id] : prev.filter((id) => id !== a.id),
                            )
                          }
                        />
                        <span>{a.handle}</span>
                        <Badge variant="outline" className="uppercase text-[10px]">
                          {a.platform}
                        </Badge>
                      </label>
                    );
                  })}
                </div>
              </>
            ) : null}
          </CardContent>
        </Card>
      ) : null}

      <div className="flex justify-end">
        <Button type="submit" disabled={submitting || !primaryAccountId}>
          {submitting ? "Queueing..." : "Queue post"}
        </Button>
      </div>
    </form>
  );
}

function SchoolPicker({
  value,
  onChange,
}: {
  value: { id: string; name: string } | null;
  onChange: (v: { id: string; name: string } | null) => void;
}) {
  const [query, setQuery] = useState(value?.name ?? "");
  const [results, setResults] = useState<SchoolSearchItem[]>([]);
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [preview, setPreview] = useState<SchoolDetail | null>(null);

  // Keep local query in sync with external value.
  useEffect(() => {
    setQuery(value?.name ?? "");
  }, [value?.name]);

  useEffect(() => {
    if (!value?.id) {
      setPreview(null);
      return;
    }
    let aborted = false;
    fetch(`/api/schools/${value.id}`)
      .then((r) => r.json())
      .then((d) => {
        if (!aborted) setPreview(d);
      })
      .catch(() => void 0);
    return () => {
      aborted = true;
    };
  }, [value?.id]);

  useEffect(() => {
    if (query.trim().length < 2 || query === value?.name) {
      setResults([]);
      return;
    }
    setLoading(true);
    const ctrl = new AbortController();
    const t = setTimeout(() => {
      fetch(`/api/schools/search?q=${encodeURIComponent(query)}`, { signal: ctrl.signal })
        .then((r) => r.json())
        .then((d) => {
          setResults(d.results ?? []);
          setLoading(false);
        })
        .catch(() => setLoading(false));
    }, 250);
    return () => {
      clearTimeout(t);
      ctrl.abort();
    };
  }, [query, value?.name]);

  return (
    <div className="space-y-2">
      <Label>School</Label>
      <div className="relative">
        <Input
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          placeholder="Start typing a school name..."
        />
        {open && results.length > 0 ? (
          <div className="absolute z-10 mt-1 w-full rounded-md border bg-background shadow">
            {results.map((r) => (
              <button
                key={r.id}
                type="button"
                className="block w-full text-left px-3 py-2 text-sm hover:bg-accent"
                onClick={() => {
                  onChange({ id: r.id, name: r.name });
                  setQuery(r.name);
                  setOpen(false);
                }}
              >
                <div>{r.name}</div>
                {r.city && r.state ? (
                  <div className="text-xs text-muted-foreground">
                    {r.city}, {r.state}
                  </div>
                ) : null}
              </button>
            ))}
          </div>
        ) : null}
      </div>
      {value?.id && preview ? (
        <div className="flex items-center gap-3 rounded-md border bg-muted/20 p-3 text-xs">
          {preview.heroImageUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={preview.heroImageUrl}
              alt="campus"
              className="h-16 w-24 rounded object-cover"
            />
          ) : null}
          <div className="flex-1 space-y-1">
            <div className="font-medium text-sm">{preview.name}</div>
            <div className="text-muted-foreground">
              {preview.acceptanceRate != null
                ? `Admit ${(preview.acceptanceRate / 100).toFixed(1)}% · `
                : ""}
              {preview.enrollment != null ? `${preview.enrollment.toLocaleString()} enrolled` : ""}
            </div>
          </div>
          {preview.logoUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={preview.logoUrl} alt="logo" className="h-10 w-10 rounded object-contain" />
          ) : null}
        </div>
      ) : loading ? (
        <p className="text-xs text-muted-foreground">Searching…</p>
      ) : null}
    </div>
  );
}
