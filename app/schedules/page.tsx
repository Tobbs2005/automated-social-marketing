import Link from "next/link";
import { inArray } from "drizzle-orm";
import { db, schema } from "@/lib/db";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { ScheduleForm } from "./schedule-form";
import { deleteRule, runRuleNow, toggleRule } from "./actions";

async function getData() {
  const rules = db.select().from(schema.scheduleRules).all();
  const accounts = db.select().from(schema.accounts).all();
  const links = db.select().from(schema.accountFolders).all();
  const folderIds = [...new Set(links.map((l) => l.folderId))];
  const folders = folderIds.length
    ? db.select().from(schema.folders).where(inArray(schema.folders.id, folderIds)).all()
    : [];
  return { rules, accounts, links, folders };
}

export default async function SchedulesPage() {
  const { rules, accounts, links, folders } = await getData();

  const accountsWithFolders = accounts.map((a) => {
    const linkedFolderIds = links.filter((l) => l.accountId === a.id).map((l) => l.folderId);
    const acctFolders = folders.filter((f) => linkedFolderIds.includes(f.id));
    return { ...a, folders: acctFolders };
  });

  return (
    <main className="mx-auto w-full max-w-5xl px-6 py-10 space-y-6">
      <header className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Recurring schedules</h1>
          <p className="text-sm text-muted-foreground">
            Auto-generate + post on a recurring cadence. Worker must be running for these to fire.
          </p>
        </div>
        <div className="flex gap-2">
          <Link href="/queue">
            <Button variant="ghost">Queue</Button>
          </Link>
          <Link href="/">
            <Button variant="ghost">← Dashboard</Button>
          </Link>
        </div>
      </header>

      <Card>
        <CardHeader>
          <CardTitle>Add a rule</CardTitle>
          <CardDescription>
            Each rule generates one post per run. Schools + images are re-scraped per run, so
            content stays fresh without manual input.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <ScheduleForm accounts={accountsWithFolders} />
        </CardContent>
      </Card>

      {rules.length === 0 ? (
        <p className="text-sm text-muted-foreground">No rules yet.</p>
      ) : (
        <div className="space-y-3">
          {rules.map((rule) => {
            const account = accounts.find((a) => a.id === rule.accountId);
            return (
              <Card key={rule.id}>
                <CardHeader>
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <CardTitle className="text-base">
                        {rule.name}
                        <Badge variant="outline" className="ml-2 uppercase text-[10px]">
                          {rule.contentType}
                        </Badge>
                        {!rule.active ? (
                          <Badge variant="destructive" className="ml-2">
                            paused
                          </Badge>
                        ) : null}
                      </CardTitle>
                      <CardDescription>
                        {account?.handle ?? "?"} · every {rule.everyDays}d at{" "}
                        {rule.runAtLocalHHMM} · next run{" "}
                        {new Date(rule.nextRunAt).toLocaleString()}
                        {rule.lastRunAt ? (
                          <>
                            {" "}
                            · last fired {new Date(rule.lastRunAt).toLocaleString()}
                          </>
                        ) : null}
                      </CardDescription>
                    </div>
                    <div className="flex gap-1">
                      <form action={runRuleNow}>
                        <input type="hidden" name="id" value={rule.id} />
                        <Button type="submit" size="sm" variant="secondary">
                          Run now
                        </Button>
                      </form>
                      <form action={toggleRule}>
                        <input type="hidden" name="id" value={rule.id} />
                        <Button type="submit" size="sm" variant="ghost">
                          {rule.active ? "Pause" : "Resume"}
                        </Button>
                      </form>
                      <form action={deleteRule}>
                        <input type="hidden" name="id" value={rule.id} />
                        <Button type="submit" size="sm" variant="ghost">
                          Delete
                        </Button>
                      </form>
                    </div>
                  </div>
                </CardHeader>
                <CardContent>
                  <pre className="overflow-x-auto rounded bg-muted p-3 text-xs">
                    {JSON.stringify(JSON.parse(rule.specJson || "{}"), null, 2)}
                  </pre>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}
    </main>
  );
}
