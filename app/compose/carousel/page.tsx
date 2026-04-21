import Link from "next/link";
import { inArray } from "drizzle-orm";
import { db, schema } from "@/lib/db";
import { Button } from "@/components/ui/button";
import { CarouselComposer, type ComposerAccount } from "./carousel-composer";

async function getAccountsWithCarouselFolders(): Promise<ComposerAccount[]> {
  const accounts = db.select().from(schema.accounts).all();
  if (accounts.length === 0) return [];

  const links = db.select().from(schema.accountFolders).all();
  const folderIds = [...new Set(links.map((l) => l.folderId))];
  const folders = folderIds.length
    ? db.select().from(schema.folders).where(inArray(schema.folders.id, folderIds)).all()
    : [];

  return accounts.map((account) => {
    const linkedFolderIds = links
      .filter((l) => l.accountId === account.id)
      .map((l) => l.folderId);
    const carouselFolders = folders
      .filter((f) => linkedFolderIds.includes(f.id) && f.contentType === "carousel")
      .map((f) => ({
        id: f.id,
        name: f.name,
        driveFolderId: f.driveFolderId,
      }));
    return {
      id: account.id,
      handle: account.handle,
      platform: account.platform,
      active: account.active,
      brandColor: account.brandColor ?? null,
      ctaText: account.ctaText ?? null,
      carouselFolders,
    };
  });
}

export default async function ComposeCarouselPage() {
  const accounts = await getAccountsWithCarouselFolders();

  return (
    <main className="mx-auto w-full max-w-5xl px-6 py-10 space-y-6">
      <header className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">New carousel</h1>
          <p className="text-sm text-muted-foreground">
            Pick 1–5 images, write the hook, and queue it.
          </p>
        </div>
        <div className="flex gap-2">
          <Link href="/accounts">
            <Button variant="ghost">Accounts</Button>
          </Link>
          <Link href="/">
            <Button variant="ghost">← Dashboard</Button>
          </Link>
        </div>
      </header>

      {accounts.length === 0 ? (
        <div className="rounded-lg border bg-muted/30 p-6 text-sm">
          No accounts yet.{" "}
          <Link href="/accounts" className="underline underline-offset-4">
            Add one
          </Link>{" "}
          and attach a carousel folder.
        </div>
      ) : (
        <CarouselComposer accounts={accounts} />
      )}
    </main>
  );
}
