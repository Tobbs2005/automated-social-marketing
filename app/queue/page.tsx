import Link from "next/link";
import { desc, inArray } from "drizzle-orm";
import { db, schema } from "@/lib/db";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { cancelPublish, deletePost, retryPublish } from "./actions";

const STATUS_BADGE: Record<string, "default" | "secondary" | "destructive" | "outline"> = {
  pending: "outline",
  publishing: "secondary",
  published: "default",
  failed: "destructive",
  missed: "destructive",
};

async function getData() {
  const publishes = db
    .select()
    .from(schema.publishes)
    .orderBy(desc(schema.publishes.scheduledAt))
    .limit(200)
    .all();
  const postIds = [...new Set(publishes.map((p) => p.postId))];
  const accountIds = [...new Set(publishes.map((p) => p.accountId))];
  const posts = postIds.length
    ? db.select().from(schema.posts).where(inArray(schema.posts.id, postIds)).all()
    : [];
  const accounts = accountIds.length
    ? db.select().from(schema.accounts).where(inArray(schema.accounts.id, accountIds)).all()
    : [];
  return { publishes, posts, accounts };
}

export default async function QueuePage() {
  const { publishes, posts, accounts } = await getData();

  const groups: Record<string, typeof publishes> = {
    upcoming: [],
    published: [],
    failed: [],
  };
  const now = Date.now();
  for (const p of publishes) {
    if (p.status === "published") groups.published.push(p);
    else if (p.status === "failed" || p.status === "missed") groups.failed.push(p);
    else if (p.scheduledAt.getTime() >= now - 5 * 60_000) groups.upcoming.push(p);
    else groups.upcoming.push(p); // still pending but in the past — show in upcoming so user sees stalls
  }

  return (
    <main className="mx-auto w-full max-w-6xl px-6 py-10 space-y-6">
      <header className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Queue</h1>
          <p className="text-sm text-muted-foreground">
            Scheduled, pending, published, and failed posts.
          </p>
        </div>
        <div className="flex gap-2">
          <Link href="/schedules">
            <Button variant="ghost">Schedules</Button>
          </Link>
          <Link href="/">
            <Button variant="ghost">← Dashboard</Button>
          </Link>
        </div>
      </header>

      {(
        [
          ["Upcoming / pending", groups.upcoming],
          ["Failed", groups.failed],
          ["Published", groups.published],
        ] as const
      ).map(([title, rows]) => (
        <section key={title} className="space-y-3">
          <h2 className="text-lg font-semibold tracking-tight">
            {title}{" "}
            <span className="ml-1 text-sm font-normal text-muted-foreground">({rows.length})</span>
          </h2>
          {rows.length === 0 ? (
            <p className="text-sm text-muted-foreground">Nothing here.</p>
          ) : (
            <div className="space-y-2">
              {rows.slice(0, 25).map((p) => {
                const post = posts.find((x) => x.id === p.postId);
                const account = accounts.find((x) => x.id === p.accountId);
                return (
                  <Card key={p.id}>
                    <CardHeader className="pb-2">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <CardTitle className="text-sm flex items-center gap-2">
                            <Badge variant={STATUS_BADGE[p.status] ?? "outline"}>
                              {p.status}
                            </Badge>
                            <span>{account?.handle ?? "?"}</span>
                            <Badge variant="outline" className="uppercase text-[10px]">
                              {post?.type ?? "?"}
                            </Badge>
                          </CardTitle>
                          <CardDescription className="truncate max-w-xl">
                            {post?.hook ?? "(no hook)"}
                          </CardDescription>
                        </div>
                        <div className="text-xs text-muted-foreground text-right">
                          <div>{new Date(p.scheduledAt).toLocaleString()}</div>
                          {p.publishedAt ? (
                            <div>published {new Date(p.publishedAt).toLocaleTimeString()}</div>
                          ) : null}
                          {p.platformUrl ? (
                            <a
                              className="underline underline-offset-4"
                              href={p.platformUrl}
                              target="_blank"
                              rel="noreferrer"
                            >
                              view
                            </a>
                          ) : null}
                        </div>
                      </div>
                    </CardHeader>
                    {p.error || ["pending", "failed", "missed"].includes(p.status) ? (
                      <CardContent className="pt-0 flex items-center gap-2">
                        {p.error ? (
                          <code className="text-xs text-destructive truncate max-w-xl">
                            {p.error}
                          </code>
                        ) : null}
                        <div className="flex-1" />
                        {p.status === "failed" || p.status === "missed" ? (
                          <form action={retryPublish}>
                            <input type="hidden" name="id" value={p.id} />
                            <Button type="submit" size="sm" variant="secondary">
                              Retry
                            </Button>
                          </form>
                        ) : null}
                        {p.status === "pending" ? (
                          <form action={cancelPublish}>
                            <input type="hidden" name="id" value={p.id} />
                            <Button type="submit" size="sm" variant="ghost">
                              Cancel
                            </Button>
                          </form>
                        ) : null}
                        {post ? (
                          <form action={deletePost}>
                            <input type="hidden" name="id" value={post.id} />
                            <Button type="submit" size="sm" variant="ghost">
                              Delete post
                            </Button>
                          </form>
                        ) : null}
                      </CardContent>
                    ) : null}
                  </Card>
                );
              })}
            </div>
          )}
        </section>
      ))}
    </main>
  );
}
