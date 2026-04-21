import Link from "next/link";
import { db, schema } from "@/lib/db";
import { Button } from "@/components/ui/button";
import { StylizedComposer, type ComposerAccount } from "./stylized-composer";

async function getAccounts(): Promise<ComposerAccount[]> {
  return db
    .select()
    .from(schema.accounts)
    .all()
    .map((a) => ({
      id: a.id,
      handle: a.handle,
      platform: a.platform,
      active: a.active,
    }));
}

export default async function ComposeStylizedPage() {
  const accounts = await getAccounts();

  return (
    <main className="mx-auto w-full max-w-5xl px-6 py-10 space-y-6">
      <header className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">New stylized carousel</h1>
          <p className="text-sm text-muted-foreground">
            Auto-scraped college data → Playfair/Inter templates. No manual data entry.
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
          first — stylized posts don&apos;t need folders attached.
        </div>
      ) : (
        <StylizedComposer accounts={accounts} />
      )}
    </main>
  );
}
