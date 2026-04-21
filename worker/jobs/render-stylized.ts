import { resolve } from "node:path";
import { eq } from "drizzle-orm";
import { db, schema } from "../../lib/db";
import {
  renderStylized,
  type StylizedTemplate,
  type SchoolContext,
} from "../../lib/render-stylized";
import { getOrScrapeSchool } from "../../lib/schools";

interface Payload {
  postId: number;
}

// bodySlidesJson stores the per-slide spec. Each entry is one of:
//   { kind: 'hook', title, subtitle? }
//   { kind: 'list', title, items }
//   { kind: 'stat_card', scorecardId, headline?, subline? }
//   { kind: 'image_text', scorecardId, heading, lines }
//
// We resolve scorecardId -> school at render time (cache honored).
type StoredSlide =
  | { kind: "hook"; title: string; subtitle?: string }
  | { kind: "list"; title: string; items: string[] }
  | { kind: "stat_card"; scorecardId: string; headline?: string; subline?: string }
  | { kind: "image_text"; scorecardId: string; heading: string; lines: string[] };

export async function renderStylizedJob(payload: Payload) {
  const { postId } = payload;
  const [post] = db.select().from(schema.posts).where(eq(schema.posts.id, postId)).all();
  if (!post) throw new Error(`post ${postId} not found`);
  if (post.type !== "stylized") throw new Error(`post ${postId} is not stylized`);

  db.update(schema.posts).set({ status: "rendering" }).where(eq(schema.posts.id, postId)).run();

  const stored: StoredSlide[] = JSON.parse(post.bodySlidesJson ?? "[]");
  if (!stored.length) throw new Error(`post ${postId} has no slides`);

  const slides: StylizedTemplate[] = [];
  for (const s of stored) {
    if (s.kind === "hook") {
      slides.push({ kind: "hook", title: s.title, subtitle: s.subtitle });
    } else if (s.kind === "list") {
      slides.push({ kind: "list", title: s.title, items: s.items });
    } else if (s.kind === "stat_card") {
      const school = await getOrScrapeSchool({ scorecardId: s.scorecardId });
      slides.push({
        kind: "stat_card",
        school: schoolToContext(school),
        headline: s.headline,
        subline: s.subline,
      });
    } else if (s.kind === "image_text") {
      const school = await getOrScrapeSchool({ scorecardId: s.scorecardId });
      slides.push({
        kind: "image_text",
        school: schoolToContext(school),
        heading: s.heading,
        lines: s.lines,
      });
    }
  }

  const outDir = resolve(process.cwd(), "media-cache", "renders", `post-${postId}`);
  const mediaCacheDir = resolve(process.cwd(), "media-cache", "stylized");
  const { slidePaths } = await renderStylized({ slides, outDir, mediaCacheDir });

  db.update(schema.posts)
    .set({ status: "ready", renderOutputPath: outDir, updatedAt: new Date() })
    .where(eq(schema.posts.id, postId))
    .run();

  console.log(`[render-stylized] post ${postId} rendered ${slidePaths.length} slides -> ${outDir}`);
}

function schoolToContext(school: Awaited<ReturnType<typeof getOrScrapeSchool>>): SchoolContext {
  return {
    name: school.name,
    city: school.city,
    state: school.state,
    heroImageUrl: school.heroImageUrl,
    logoUrl: school.logoUrl,
    acceptanceRate: school.acceptanceRate,
    satMid50Low: school.satMid50Low,
    satMid50High: school.satMid50High,
    actMid50Low: school.actMid50Low,
    actMid50High: school.actMid50High,
    enrollment: school.enrollment,
    avgNetPrice: school.avgNetPrice,
  };
}
