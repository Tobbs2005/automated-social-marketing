"use client";

import { useMemo, useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Checkbox } from "@/components/ui/checkbox";
import { createRule } from "./actions";

interface Folder {
  id: number;
  name: string;
  driveFolderId: string;
  contentType: "carousel" | "broll" | "audio_bg";
}

export interface FormAccount {
  id: number;
  handle: string;
  platform: "tiktok" | "instagram";
  folders: Folder[];
}

type ContentType = "carousel" | "stylized";

const CONTENT_TYPE_LABELS: Record<ContentType, string> = {
  carousel: "Carousel (images from Drive)",
  stylized: "Stylized college (auto-scraped)",
};

export function ScheduleForm({ accounts }: { accounts: FormAccount[] }) {
  const [contentType, setContentType] = useState<ContentType>("stylized");
  const [accountId, setAccountId] = useState<number | null>(accounts[0]?.id ?? null);
  const [name, setName] = useState("Daily stylized drop");
  const [everyDays, setEveryDays] = useState(1);
  const [runAt, setRunAt] = useState("09:00");

  // stylized
  const [templates, setTemplates] = useState<string[]>(["hook", "stat_card", "image_text"]);
  const [hookTitle, setHookTitle] = useState("Will You **Love** This School?");
  const [hookSubtitle, setHookSubtitle] = useState("Swipe for the stats →");
  const [schoolPool, setSchoolPool] = useState<"top50" | "any">("top50");

  // carousel
  const [folderId, setFolderId] = useState<number | null>(null);
  const [imageCount, setImageCount] = useState(3);
  const [carouselHook, setCarouselHook] = useState("");
  const [carouselCta, setCarouselCta] = useState("");

  const [pending, startSubmit] = useTransition();

  const selectedAccount = useMemo(
    () => accounts.find((a) => a.id === accountId) ?? null,
    [accounts, accountId],
  );
  const carouselFolders = selectedAccount?.folders.filter((f) => f.contentType === "carousel") ?? [];

  function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!accountId) return toast.error("Pick an account.");

    let spec: Record<string, unknown> = {};
    if (contentType === "stylized") {
      spec = {
        kind: "stylized",
        templates,
        hookTitle,
        hookSubtitle,
        schoolPool,
        listItems: [],
        imageTextLines: [],
        listTitle: "Things to know",
        imageTextHeading: "**Quick** facts",
      };
    } else {
      if (!folderId) return toast.error("Pick a carousel folder.");
      if (!carouselHook.trim()) return toast.error("Hook required for carousel.");
      spec = {
        kind: "carousel",
        folderId,
        imageCount,
        hook: carouselHook,
        bodyText: [],
        cta: carouselCta || null,
      };
    }

    const fd = new FormData();
    fd.set("name", name);
    fd.set("accountId", String(accountId));
    fd.set("everyDays", String(everyDays));
    fd.set("runAtLocalHHMM", runAt);
    fd.set("active", "true");
    fd.set("specJson", JSON.stringify(spec));

    startSubmit(async () => {
      try {
        await createRule(fd);
        toast.success("Rule created");
      } catch (err) {
        const m = err instanceof Error ? err.message : String(err);
        toast.error(m);
      }
    });
  }

  return (
    <form onSubmit={onSubmit} className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1">
          <Label>Name</Label>
          <Input value={name} onChange={(e) => setName(e.target.value)} required />
        </div>
        <div className="space-y-1">
          <Label>Content type</Label>
          <Select value={contentType} onValueChange={(v) => setContentType(v as ContentType)}>
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {(Object.keys(CONTENT_TYPE_LABELS) as ContentType[]).map((k) => (
                <SelectItem key={k} value={k}>
                  {CONTENT_TYPE_LABELS[k]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-1">
          <Label>Account</Label>
          <Select
            value={accountId ? String(accountId) : ""}
            onValueChange={(v) => setAccountId(Number(v))}
          >
            <SelectTrigger>
              <SelectValue placeholder="Pick an account..." />
            </SelectTrigger>
            <SelectContent>
              {accounts.map((a) => (
                <SelectItem key={a.id} value={String(a.id)}>
                  {a.handle} ({a.platform})
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="grid grid-cols-2 gap-2">
          <div className="space-y-1">
            <Label>Every N days</Label>
            <Input
              type="number"
              min={1}
              max={365}
              value={everyDays}
              onChange={(e) => setEveryDays(Number(e.target.value))}
            />
          </div>
          <div className="space-y-1">
            <Label>Local time</Label>
            <Input
              type="time"
              value={runAt}
              onChange={(e) => setRunAt(e.target.value)}
              required
            />
          </div>
        </div>
      </div>

      {contentType === "stylized" ? (
        <div className="space-y-3 rounded-md border p-4">
          <div className="space-y-1">
            <Label>Templates to include (in order)</Label>
            <div className="flex gap-2 flex-wrap">
              {(["hook", "list", "stat_card", "image_text"] as const).map((t) => {
                const checked = templates.includes(t);
                return (
                  <label
                    key={t}
                    className={`flex items-center gap-2 rounded-md border px-3 py-1.5 text-sm ${
                      checked ? "bg-accent" : ""
                    }`}
                  >
                    <Checkbox
                      checked={checked}
                      onCheckedChange={(v) =>
                        setTemplates((prev) =>
                          v ? [...prev, t] : prev.filter((x) => x !== t),
                        )
                      }
                    />
                    {t}
                  </label>
                );
              })}
            </div>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1">
              <Label>Hook title</Label>
              <Input value={hookTitle} onChange={(e) => setHookTitle(e.target.value)} />
            </div>
            <div className="space-y-1">
              <Label>Hook subtitle</Label>
              <Input value={hookSubtitle} onChange={(e) => setHookSubtitle(e.target.value)} />
            </div>
            <div className="space-y-1">
              <Label>School pool</Label>
              <Select
                value={schoolPool}
                onValueChange={(v) => setSchoolPool(v as "top50" | "any")}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="top50">Top 50 (most selective)</SelectItem>
                  <SelectItem value="any">Any US 4-year school</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
        </div>
      ) : (
        <div className="space-y-3 rounded-md border p-4">
          {carouselFolders.length === 0 ? (
            <p className="text-sm text-destructive">
              This account has no carousel folders attached. Attach one on the Accounts page first.
            </p>
          ) : (
            <>
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1">
                  <Label>Source folder</Label>
                  <Select
                    value={folderId ? String(folderId) : ""}
                    onValueChange={(v) => setFolderId(Number(v))}
                  >
                    <SelectTrigger>
                      <SelectValue placeholder="Pick a folder..." />
                    </SelectTrigger>
                    <SelectContent>
                      {carouselFolders.map((f) => (
                        <SelectItem key={f.id} value={String(f.id)}>
                          {f.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1">
                  <Label>Images per post</Label>
                  <Input
                    type="number"
                    min={1}
                    max={5}
                    value={imageCount}
                    onChange={(e) => setImageCount(Number(e.target.value))}
                  />
                </div>
              </div>
              <div className="space-y-1">
                <Label>Hook (text on slide 1)</Label>
                <Input
                  value={carouselHook}
                  onChange={(e) => setCarouselHook(e.target.value)}
                  required
                />
              </div>
              <div className="space-y-1">
                <Label>CTA override (optional)</Label>
                <Input
                  value={carouselCta}
                  onChange={(e) => setCarouselCta(e.target.value)}
                  placeholder="Leave blank to use account default"
                />
              </div>
            </>
          )}
        </div>
      )}

      <div className="flex justify-end">
        <Button type="submit" disabled={pending}>
          {pending ? "Creating..." : "Create rule"}
        </Button>
      </div>
    </form>
  );
}
