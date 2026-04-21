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
import { submitCarousel } from "./actions";

export interface ComposerAccount {
  id: number;
  handle: string;
  platform: "tiktok" | "instagram";
  active: boolean;
  brandColor: string | null;
  ctaText: string | null;
  carouselFolders: { id: number; name: string; driveFolderId: string }[];
}

interface DriveImage {
  id: string;
  name: string;
  mimeType: string;
  thumbnailUrl: string | null;
}

interface DriveListResponse {
  configured: boolean;
  serviceAccountEmail: string | null;
  error?: string;
  files?: DriveImage[];
}

const MAX_SLIDES = 5;

function datetimeLocalNow(): string {
  const d = new Date();
  d.setSeconds(0, 0);
  const off = d.getTimezoneOffset() * 60_000;
  return new Date(d.getTime() - off).toISOString().slice(0, 16);
}

export function CarouselComposer({ accounts }: { accounts: ComposerAccount[] }) {
  const activeAccounts = useMemo(() => accounts.filter((a) => a.active), [accounts]);
  const [primaryAccountId, setPrimaryAccountId] = useState<number | null>(
    activeAccounts[0]?.id ?? null,
  );
  const primaryAccount = useMemo(
    () => activeAccounts.find((a) => a.id === primaryAccountId) ?? null,
    [activeAccounts, primaryAccountId],
  );

  const [folderId, setFolderId] = useState<number | null>(null);
  useEffect(() => {
    const first = primaryAccount?.carouselFolders[0]?.id ?? null;
    setFolderId(first);
  }, [primaryAccount]);

  const selectedFolder = primaryAccount?.carouselFolders.find((f) => f.id === folderId) ?? null;

  const [images, setImages] = useState<DriveImage[]>([]);
  const [driveStatus, setDriveStatus] = useState<{ loading: boolean; error: string | null }>({
    loading: false,
    error: null,
  });
  const [selectedIds, setSelectedIds] = useState<string[]>([]);

  const [hook, setHook] = useState("");
  const [slideTextsRaw, setSlideTextsRaw] = useState<string[]>([]);
  const [cta, setCta] = useState("");
  const [caption, setCaption] = useState("");
  const [hashtagsRaw, setHashtagsRaw] = useState("");
  const [scheduledAtLocal, setScheduledAtLocal] = useState(datetimeLocalNow());
  const [staggerMinutes, setStaggerMinutes] = useState(15);
  const [crossPost, setCrossPost] = useState(false);
  const [crossPostAccountIds, setCrossPostAccountIds] = useState<number[]>([]);

  const [submitting, startSubmit] = useTransition();

  // Fetch images whenever the folder changes.
  useEffect(() => {
    if (!selectedFolder) {
      setImages([]);
      return;
    }
    setDriveStatus({ loading: true, error: null });
    const ctrl = new AbortController();
    fetch(`/api/drive/list?folderId=${encodeURIComponent(selectedFolder.driveFolderId)}`, {
      signal: ctrl.signal,
    })
      .then((r) => r.json() as Promise<DriveListResponse>)
      .then((data) => {
        if (!data.configured) {
          setDriveStatus({ loading: false, error: data.error ?? "Drive not configured" });
          setImages([]);
          return;
        }
        if (data.error) {
          setDriveStatus({ loading: false, error: data.error });
          setImages([]);
          return;
        }
        setImages(data.files ?? []);
        setDriveStatus({ loading: false, error: null });
      })
      .catch((err) => {
        if (ctrl.signal.aborted) return;
        setDriveStatus({ loading: false, error: err.message });
      });
    return () => ctrl.abort();
  }, [selectedFolder]);

  function toggleImage(id: string) {
    setSelectedIds((prev) => {
      if (prev.includes(id)) return prev.filter((p) => p !== id);
      if (prev.length >= MAX_SLIDES) {
        toast.warning(`Max ${MAX_SLIDES} slides.`);
        return prev;
      }
      return [...prev, id];
    });
  }

  // Keep per-slide text array length in sync with selection count.
  useEffect(() => {
    setSlideTextsRaw((prev) => {
      const next = [...prev];
      while (next.length < selectedIds.length) next.push("");
      while (next.length > selectedIds.length) next.pop();
      return next;
    });
  }, [selectedIds.length]);

  function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!primaryAccount || !selectedFolder) {
      toast.error("Pick an account and a folder.");
      return;
    }
    if (selectedIds.length === 0) {
      toast.error("Pick at least one image.");
      return;
    }
    if (!hook.trim()) {
      toast.error("Hook is required.");
      return;
    }

    startSubmit(async () => {
      try {
        const hashtags = hashtagsRaw
          .split(/[,\s]+/)
          .map((t) => t.trim().replace(/^#/, ""))
          .filter(Boolean);
        const scheduledAtMs = new Date(scheduledAtLocal).getTime();

        await submitCarousel({
          primaryAccountId: primaryAccount.id,
          folderId: selectedFolder.id,
          assetIds: selectedIds,
          hook,
          slideTexts: slideTextsRaw,
          cta: cta || null,
          caption: caption || hook,
          hashtags,
          scheduledAtMs,
          staggerMinutes,
          crossPostAccountIds: crossPost ? crossPostAccountIds : [],
        });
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
          <CardTitle>1. Account &amp; folder</CardTitle>
          <CardDescription>Choose which account posts this, and which folder to pull images from.</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1">
            <Label>Primary account</Label>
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
          </div>
          <div className="space-y-1">
            <Label>Folder</Label>
            <Select
              value={folderId ? String(folderId) : ""}
              onValueChange={(v) => setFolderId(Number(v))}
              disabled={!primaryAccount?.carouselFolders.length}
            >
              <SelectTrigger>
                <SelectValue
                  placeholder={
                    primaryAccount?.carouselFolders.length
                      ? "Pick a folder..."
                      : "No carousel folders attached"
                  }
                />
              </SelectTrigger>
              <SelectContent>
                {primaryAccount?.carouselFolders.map((f) => (
                  <SelectItem key={f.id} value={String(f.id)}>
                    {f.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>2. Pick images</CardTitle>
          <CardDescription>
            Tap up to {MAX_SLIDES} images. The order you tap is the order they appear. The CTA slide is appended automatically.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {driveStatus.loading ? (
            <p className="text-sm text-muted-foreground">Loading from Drive...</p>
          ) : driveStatus.error ? (
            <p className="text-sm text-destructive">{driveStatus.error}</p>
          ) : images.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              {selectedFolder ? "No images in this folder." : "Pick a folder above."}
            </p>
          ) : (
            <div className="grid grid-cols-3 gap-3 sm:grid-cols-4 md:grid-cols-5">
              {images.map((img) => {
                const idx = selectedIds.indexOf(img.id);
                const selected = idx !== -1;
                return (
                  <button
                    type="button"
                    key={img.id}
                    onClick={() => toggleImage(img.id)}
                    className={`group relative aspect-[9/16] overflow-hidden rounded-md border ${
                      selected ? "ring-2 ring-primary" : "hover:opacity-90"
                    }`}
                    title={img.name}
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={`/api/drive/thumbnail/${img.id}`}
                      alt={img.name}
                      className="h-full w-full object-cover"
                      loading="lazy"
                    />
                    {selected ? (
                      <span className="absolute right-1 top-1 rounded-full bg-primary text-primary-foreground text-xs font-bold px-2 py-1">
                        {idx + 1}
                      </span>
                    ) : null}
                  </button>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>3. Words</CardTitle>
          <CardDescription>Hook appears on slide 1. Slide texts are optional overlays for each image.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-1">
            <Label htmlFor="hook">Hook (slide 1)</Label>
            <Textarea
              id="hook"
              value={hook}
              onChange={(e) => setHook(e.target.value)}
              placeholder="The mistake 90% of applicants make..."
              required
              rows={2}
            />
          </div>

          {selectedIds.length > 1 ? (
            <div className="space-y-2">
              <Label>Per-slide text (optional)</Label>
              {selectedIds.slice(1).map((_, i) => (
                <Input
                  key={i}
                  value={slideTextsRaw[i + 1] ?? ""}
                  onChange={(e) =>
                    setSlideTextsRaw((prev) => {
                      const next = [...prev];
                      next[i + 1] = e.target.value;
                      return next;
                    })
                  }
                  placeholder={`Slide ${i + 2} text`}
                />
              ))}
            </div>
          ) : null}

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1">
              <Label htmlFor="cta">CTA text (override)</Label>
              <Input
                id="cta"
                value={cta}
                onChange={(e) => setCta(e.target.value)}
                placeholder={primaryAccount?.ctaText ?? "Try CollegePilot"}
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="caption">Caption (under the post)</Label>
              <Input
                id="caption"
                value={caption}
                onChange={(e) => setCaption(e.target.value)}
                placeholder="Defaults to the hook"
              />
            </div>
          </div>

          <div className="space-y-1">
            <Label htmlFor="tags">Hashtags</Label>
            <Input
              id="tags"
              value={hashtagsRaw}
              onChange={(e) => setHashtagsRaw(e.target.value)}
              placeholder="collegeadmissions essays collegepilot"
            />
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>4. Schedule</CardTitle>
          <CardDescription>Default: post now. Stagger applies when cross-posting.</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1">
            <Label htmlFor="sched">Publish at</Label>
            <Input
              id="sched"
              type="datetime-local"
              value={scheduledAtLocal}
              onChange={(e) => setScheduledAtLocal(e.target.value)}
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="stagger">Stagger (minutes)</Label>
            <Input
              id="stagger"
              type="number"
              min={0}
              max={240}
              value={staggerMinutes}
              onChange={(e) => setStaggerMinutes(Number(e.target.value))}
            />
          </div>
        </CardContent>
      </Card>

      {otherAccounts.length > 0 ? (
        <Card>
          <CardHeader>
            <CardTitle>5. Cross-post (optional)</CardTitle>
            <CardDescription>
              Post the same words on other accounts using each account&apos;s own source folder. Images are sampled per account.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <label className="flex items-center gap-2 text-sm">
              <Checkbox
                checked={crossPost}
                onCheckedChange={(v) => setCrossPost(Boolean(v))}
              />
              Also post to other accounts
            </label>
            {crossPost ? (
              <>
                <Separator />
                <div className="grid gap-2 sm:grid-cols-2">
                  {otherAccounts.map((a) => {
                    const checked = crossPostAccountIds.includes(a.id);
                    const hasFolder = a.carouselFolders.length > 0;
                    return (
                      <label
                        key={a.id}
                        className={`flex items-center justify-between rounded-md border p-3 text-sm ${
                          hasFolder ? "cursor-pointer" : "opacity-50 cursor-not-allowed"
                        }`}
                      >
                        <span className="flex items-center gap-2">
                          <Checkbox
                            disabled={!hasFolder}
                            checked={checked}
                            onCheckedChange={(v) => {
                              setCrossPostAccountIds((prev) =>
                                v ? [...prev, a.id] : prev.filter((id) => id !== a.id),
                              );
                            }}
                          />
                          <span>{a.handle}</span>
                          <Badge variant="outline" className="uppercase text-[10px]">
                            {a.platform}
                          </Badge>
                        </span>
                        {!hasFolder ? (
                          <span className="text-xs text-muted-foreground">no folder</span>
                        ) : (
                          <span className="text-xs text-muted-foreground">
                            {a.carouselFolders[0]?.name}
                          </span>
                        )}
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
        <Button type="submit" disabled={submitting || !primaryAccount}>
          {submitting ? "Queueing..." : "Queue post"}
        </Button>
      </div>
    </form>
  );
}
