import Link from "next/link";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { db, schema } from "@/lib/db";
import { sql } from "drizzle-orm";

async function getSummary() {
  const [postCount] = db
    .select({ count: sql<number>`count(*)` })
    .from(schema.posts)
    .all();
  const [accountCount] = db
    .select({ count: sql<number>`count(*)` })
    .from(schema.accounts)
    .all();
  const [pendingJobs] = db
    .select({ count: sql<number>`count(*)` })
    .from(schema.jobs)
    .where(sql`state = 'pending'`)
    .all();
  return {
    posts: postCount?.count ?? 0,
    accounts: accountCount?.count ?? 0,
    pendingJobs: pendingJobs?.count ?? 0,
  };
}

const COMPOSERS = [
  { href: "/compose/carousel", label: "Carousel", desc: "1–5 images, hook + answer + CTA" },
  { href: "/compose/stylized", label: "Stylized college", desc: "Auto-scraped data + Playfair/Inter templates" },
  { href: "/compose/broll", label: "B-roll video", desc: "Selfie clip + overlay text" },
  { href: "/compose/audio", label: "Audio video", desc: "Bg clip + AI voice + captions" },
];

export default async function DashboardPage() {
  const summary = await getSummary();

  return (
    <main className="mx-auto w-full max-w-5xl px-6 py-10 space-y-8">
      <header className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">social-media-automation</h1>
          <p className="text-sm text-muted-foreground">Dashboard</p>
        </div>
        <div className="flex items-center gap-4">
          <Link href="/queue" className="text-sm underline underline-offset-4">
            Queue
          </Link>
          <Link href="/schedules" className="text-sm underline underline-offset-4">
            Schedules
          </Link>
          <Link href="/accounts" className="text-sm underline underline-offset-4">
            Accounts
          </Link>
          <Badge variant="secondary">local</Badge>
        </div>
      </header>

      <section className="grid gap-4 sm:grid-cols-3">
        <Card>
          <CardHeader>
            <CardDescription>Posts</CardDescription>
            <CardTitle className="text-3xl">{summary.posts}</CardTitle>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader>
            <CardDescription>Accounts</CardDescription>
            <CardTitle className="text-3xl">{summary.accounts}</CardTitle>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader>
            <CardDescription>Pending jobs</CardDescription>
            <CardTitle className="text-3xl">{summary.pendingJobs}</CardTitle>
          </CardHeader>
        </Card>
      </section>

      <section className="space-y-3">
        <h2 className="text-lg font-semibold tracking-tight">Compose</h2>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {COMPOSERS.map((c) => (
            <Link key={c.href} href={c.href} className="block">
              <Card className="h-full transition-colors hover:bg-accent/40">
                <CardHeader>
                  <CardTitle>{c.label}</CardTitle>
                  <CardDescription>{c.desc}</CardDescription>
                </CardHeader>
                <CardContent>
                  <span className="text-sm text-muted-foreground">coming in Phase 1–4</span>
                </CardContent>
              </Card>
            </Link>
          ))}
        </div>
      </section>
    </main>
  );
}
