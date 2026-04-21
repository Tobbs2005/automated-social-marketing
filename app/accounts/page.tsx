import { eq } from "drizzle-orm";
import Link from "next/link";
import { db, schema } from "@/lib/db";
import { serviceAccountEmail, isDriveConfigured } from "@/lib/drive";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  createAccount,
  updateAccount,
  deleteAccount,
  createFolder,
  deleteFolder,
  attachFolder,
  detachFolder,
} from "./actions";

const CONTENT_TYPE_LABELS: Record<string, string> = {
  carousel: "Carousel",
  broll: "B-roll",
  audio_bg: "Audio video bg",
};

async function getData() {
  const accounts = db.select().from(schema.accounts).all();
  const folders = db.select().from(schema.folders).all();
  const links = db.select().from(schema.accountFolders).all();

  const foldersByAccount = new Map<number, schema.Folder[]>();
  for (const link of links) {
    const folder = folders.find((f) => f.id === link.folderId);
    if (!folder) continue;
    const arr = foldersByAccount.get(link.accountId) ?? [];
    arr.push(folder);
    foldersByAccount.set(link.accountId, arr);
  }

  return { accounts, folders, foldersByAccount };
}

export default async function AccountsPage() {
  const { accounts, folders, foldersByAccount } = await getData();
  const driveEmail = serviceAccountEmail();
  const driveConfigured = isDriveConfigured();

  return (
    <main className="mx-auto w-full max-w-5xl px-6 py-10 space-y-8">
      <header className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Accounts &amp; folders</h1>
          <p className="text-sm text-muted-foreground">
            Connect social accounts and link Google Drive folders to each one.
          </p>
        </div>
        <Link href="/">
          <Button variant="ghost">← Dashboard</Button>
        </Link>
      </header>

      <Card>
        <CardHeader>
          <CardTitle>Google Drive</CardTitle>
          <CardDescription>
            {driveConfigured
              ? "Share your Drive folders with the service account email, then paste each folder's ID below."
              : "Drop secrets/drive-sa.json into the project root to activate Drive access."}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-2">
          <div className="flex items-center gap-2 text-sm">
            <span className="text-muted-foreground">Service account:</span>
            <code className="rounded bg-muted px-2 py-1 text-xs">
              {driveEmail ?? "not configured"}
            </code>
          </div>
        </CardContent>
      </Card>

      <Separator />

      <section className="space-y-4">
        <h2 className="text-lg font-semibold tracking-tight">Folders</h2>

        <Card>
          <CardHeader>
            <CardTitle>Add a folder</CardTitle>
            <CardDescription>
              Paste the Drive folder ID (from the folder's URL) and give it a friendly name.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form action={createFolder} className="grid gap-3 sm:grid-cols-4 items-end">
              <div className="space-y-1">
                <Label htmlFor="f-name">Name</Label>
                <Input id="f-name" name="name" placeholder="Guy A b-roll" required />
              </div>
              <div className="space-y-1 sm:col-span-2">
                <Label htmlFor="f-id">Drive folder ID</Label>
                <Input id="f-id" name="driveFolderId" placeholder="1AbC..." required />
              </div>
              <div className="space-y-1">
                <Label htmlFor="f-type">Type</Label>
                <Select name="contentType" defaultValue="carousel">
                  <SelectTrigger id="f-type">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="carousel">Carousel</SelectItem>
                    <SelectItem value="broll">B-roll</SelectItem>
                    <SelectItem value="audio_bg">Audio video bg</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="sm:col-span-4 flex justify-end">
                <Button type="submit">Add folder</Button>
              </div>
            </form>
          </CardContent>
        </Card>

        {folders.length === 0 ? (
          <p className="text-sm text-muted-foreground">No folders yet.</p>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2">
            {folders.map((f) => (
              <Card key={f.id}>
                <CardHeader>
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <CardTitle className="text-base">{f.name}</CardTitle>
                      <CardDescription className="font-mono text-xs break-all">
                        {f.driveFolderId}
                      </CardDescription>
                    </div>
                    <Badge variant="secondary">{CONTENT_TYPE_LABELS[f.contentType]}</Badge>
                  </div>
                </CardHeader>
                <CardContent className="flex justify-end">
                  <form action={deleteFolder}>
                    <input type="hidden" name="id" value={f.id} />
                    <Button type="submit" variant="ghost" size="sm">
                      Delete
                    </Button>
                  </form>
                </CardContent>
              </Card>
            ))}
          </div>
        )}
      </section>

      <Separator />

      <section className="space-y-4">
        <h2 className="text-lg font-semibold tracking-tight">Accounts</h2>

        <Card>
          <CardHeader>
            <CardTitle>Add an account</CardTitle>
            <CardDescription>
              Paste the Upload-Post profile ID for each connected TikTok / Instagram account.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form action={createAccount} className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <Label htmlFor="a-platform">Platform</Label>
                <Select name="platform" defaultValue="tiktok">
                  <SelectTrigger id="a-platform">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="tiktok">TikTok</SelectItem>
                    <SelectItem value="instagram">Instagram</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label htmlFor="a-handle">Handle</Label>
                <Input id="a-handle" name="handle" placeholder="@collegepilot" required />
              </div>
              <div className="space-y-1 sm:col-span-2">
                <Label htmlFor="a-profile">Upload-Post profile ID</Label>
                <Input id="a-profile" name="uploadPostProfileId" placeholder="prof_..." required />
              </div>
              <div className="space-y-1">
                <Label htmlFor="a-color">Brand color (hex, optional)</Label>
                <Input id="a-color" name="brandColor" placeholder="#111827" />
              </div>
              <div className="space-y-1">
                <Label htmlFor="a-cta">CTA text (optional)</Label>
                <Input id="a-cta" name="ctaText" placeholder="Try CollegePilot — link in bio" />
              </div>
              <div className="sm:col-span-2 flex justify-end">
                <Button type="submit">Add account</Button>
              </div>
            </form>
          </CardContent>
        </Card>

        {accounts.length === 0 ? (
          <p className="text-sm text-muted-foreground">No accounts yet.</p>
        ) : (
          <div className="space-y-3">
            {accounts.map((a) => {
              const attached = foldersByAccount.get(a.id) ?? [];
              const unattached = folders.filter((f) => !attached.some((af) => af.id === f.id));
              return (
                <Card key={a.id}>
                  <CardHeader>
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <CardTitle className="text-base">
                          {a.handle}{" "}
                          <Badge variant="outline" className="ml-2 uppercase text-[10px]">
                            {a.platform}
                          </Badge>
                          {!a.active ? (
                            <Badge variant="destructive" className="ml-2">
                              inactive
                            </Badge>
                          ) : null}
                        </CardTitle>
                        <CardDescription className="font-mono text-xs">
                          profile: {a.uploadPostProfileId}
                        </CardDescription>
                      </div>
                      <form action={deleteAccount}>
                        <input type="hidden" name="id" value={a.id} />
                        <Button type="submit" variant="ghost" size="sm">
                          Delete
                        </Button>
                      </form>
                    </div>
                  </CardHeader>
                  <CardContent className="space-y-3">
                    <form action={updateAccount} className="grid gap-3 sm:grid-cols-2">
                      <input type="hidden" name="id" value={a.id} />
                      <div className="space-y-1">
                        <Label>Brand color</Label>
                        <Input name="brandColor" defaultValue={a.brandColor ?? ""} placeholder="#111827" />
                      </div>
                      <div className="space-y-1">
                        <Label>CTA text</Label>
                        <Input name="ctaText" defaultValue={a.ctaText ?? ""} placeholder="Try CollegePilot" />
                      </div>
                      <div className="sm:col-span-2 flex justify-end">
                        <Button type="submit" variant="secondary" size="sm">
                          Save
                        </Button>
                      </div>
                    </form>

                    <Separator />

                    <div>
                      <div className="text-xs font-medium mb-2">Attached folders</div>
                      {attached.length === 0 ? (
                        <p className="text-sm text-muted-foreground">None.</p>
                      ) : (
                        <div className="flex flex-wrap gap-2">
                          {attached.map((f) => (
                            <form key={f.id} action={detachFolder} className="inline-flex">
                              <input type="hidden" name="accountId" value={a.id} />
                              <input type="hidden" name="folderId" value={f.id} />
                              <button
                                type="submit"
                                className="group inline-flex items-center gap-2 rounded-full bg-muted px-3 py-1 text-xs hover:bg-destructive/15"
                                title="Click to detach"
                              >
                                <span>{f.name}</span>
                                <span className="text-muted-foreground">
                                  {CONTENT_TYPE_LABELS[f.contentType]}
                                </span>
                                <span className="text-muted-foreground group-hover:text-destructive">
                                  ✕
                                </span>
                              </button>
                            </form>
                          ))}
                        </div>
                      )}
                    </div>

                    {unattached.length > 0 ? (
                      <form action={attachFolder} className="flex items-end gap-2">
                        <input type="hidden" name="accountId" value={a.id} />
                        <div className="flex-1 space-y-1">
                          <Label>Attach folder</Label>
                          <Select name="folderId">
                            <SelectTrigger>
                              <SelectValue placeholder="Pick a folder..." />
                            </SelectTrigger>
                            <SelectContent>
                              {unattached.map((f) => (
                                <SelectItem key={f.id} value={String(f.id)}>
                                  {f.name} — {CONTENT_TYPE_LABELS[f.contentType]}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </div>
                        <Button type="submit" size="sm">
                          Attach
                        </Button>
                      </form>
                    ) : null}
                  </CardContent>
                </Card>
              );
            })}
          </div>
        )}
      </section>
    </main>
  );
}
