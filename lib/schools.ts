import { eq } from "drizzle-orm";
import { db, schema } from "./db";
import { env } from "./env";

const CACHE_TTL_MS = 7 * 24 * 60 * 60 * 1000;

export interface SchoolSearchResult {
  id: string; // Scorecard UNITID (persistent)
  name: string;
  city: string | null;
  state: string | null;
  domain: string | null;
  enrollment: number | null;
}

export interface FullSchool {
  slug: string;
  name: string;
  domain: string | null;
  city: string | null;
  state: string | null;
  heroImageUrl: string | null;
  logoUrl: string | null;
  wikipediaUrl: string | null;
  acceptanceRate: number | null; // basis points (0-10000)
  satMid50Low: number | null;
  satMid50High: number | null;
  actMid50Low: number | null;
  actMid50High: number | null;
  enrollment: number | null;
  avgNetPrice: number | null;
}

/**
 * Autocomplete search via College Scorecard. Returns up to `limit` schools.
 */
export async function searchSchools(query: string, limit = 8): Promise<SchoolSearchResult[]> {
  if (query.trim().length < 2) return [];
  const params = new URLSearchParams({
    api_key: env.COLLEGE_SCORECARD_API_KEY,
    "school.name": query,
    "school.operating": "1",
    "school.main_campus": "1",
    fields: [
      "id",
      "school.name",
      "school.city",
      "school.state",
      "school.school_url",
      "latest.student.size",
    ].join(","),
    per_page: String(limit),
  });
  const res = await fetch(`https://api.data.gov/ed/collegescorecard/v1/schools?${params}`);
  if (!res.ok) {
    throw new Error(`Scorecard search failed: ${res.status} ${await res.text()}`);
  }
  const data = (await res.json()) as { results: Record<string, unknown>[] };
  return (data.results ?? []).map((r) => ({
    id: String(r.id),
    name: String(r["school.name"] ?? ""),
    city: (r["school.city"] as string | null) ?? null,
    state: (r["school.state"] as string | null) ?? null,
    domain: normalizeDomain((r["school.school_url"] as string | null) ?? null),
    enrollment: coerceInt(r["latest.student.size"]),
  }));
}

/**
 * Get full school data, scraping on a miss or cache-expired hit.
 * `ref` is a Scorecard ID (preferred), a cached slug, or a school name.
 */
export async function getOrScrapeSchool(ref: {
  scorecardId?: string;
  name?: string;
  slug?: string;
}): Promise<FullSchool> {
  const name = ref.name?.trim();
  const scorecardId = ref.scorecardId?.trim();
  const slugArg = ref.slug?.trim();
  if (!name && !scorecardId && !slugArg)
    throw new Error("must provide scorecardId, slug, or name");

  const slug = slugArg ?? (scorecardId ? `scorecard-${scorecardId}` : slugify(name!));

  const [cached] = db.select().from(schema.schools).where(eq(schema.schools.slug, slug)).all();
  if (cached && cached.cacheExpiresAt.getTime() > Date.now()) {
    return rowToFull(cached);
  }
  // If caller only gave us a slug and we have any cached row (even expired), prefer re-using it
  // rather than re-scraping blind — slug alone isn't enough to re-query Scorecard.
  if (slugArg && cached) return rowToFull(cached);

  // Scorecard = source of truth for stats.
  const scorecard = await fetchScorecardById(scorecardId ?? (await resolveIdByName(name!)));

  const resolvedName = scorecard.name ?? name ?? "Unknown";
  const domain = scorecard.domain ?? null;

  // Hero: Unsplash (best quality) -> Wikipedia media-list -> Wikipedia summary.
  const [unsplashHero, wiki] = await Promise.all([
    fetchUnsplashHero(resolvedName).catch(() => null),
    fetchWikipediaAssets(resolvedName).catch(() => null),
  ]);
  const heroImageUrl = unsplashHero ?? wiki?.hero ?? null;

  // Logo: Clearbit by domain (most reliable) -> Wikipedia seal/logo.
  const logoUrl = (domain ? logoUrlForDomain(domain) : null) ?? wiki?.logo ?? null;

  const full: FullSchool = {
    slug,
    name: resolvedName,
    domain,
    city: scorecard.city,
    state: scorecard.state,
    heroImageUrl,
    logoUrl,
    wikipediaUrl: wiki?.contentUrl ?? null,
    acceptanceRate: scorecard.acceptanceRateBps,
    satMid50Low: scorecard.satMid50Low,
    satMid50High: scorecard.satMid50High,
    actMid50Low: scorecard.actMid50Low,
    actMid50High: scorecard.actMid50High,
    enrollment: scorecard.enrollment,
    avgNetPrice: scorecard.avgNetPrice,
  };

  const expiresAt = new Date(Date.now() + CACHE_TTL_MS);
  if (cached) {
    db.update(schema.schools)
      .set({
        name: full.name,
        domain: full.domain,
        city: full.city,
        state: full.state,
        heroImageUrl: full.heroImageUrl,
        logoUrl: full.logoUrl,
        wikipediaUrl: full.wikipediaUrl,
        acceptanceRate: full.acceptanceRate,
        satMid50Low: full.satMid50Low,
        satMid50High: full.satMid50High,
        actMid50Low: full.actMid50Low,
        actMid50High: full.actMid50High,
        enrollment: full.enrollment,
        avgNetPrice: full.avgNetPrice,
        scorecardJson: JSON.stringify(scorecard.raw),
        cacheExpiresAt: expiresAt,
        updatedAt: new Date(),
      })
      .where(eq(schema.schools.id, cached.id))
      .run();
  } else {
    db.insert(schema.schools)
      .values({
        slug: full.slug,
        name: full.name,
        domain: full.domain,
        city: full.city,
        state: full.state,
        heroImageUrl: full.heroImageUrl,
        logoUrl: full.logoUrl,
        wikipediaUrl: full.wikipediaUrl,
        acceptanceRate: full.acceptanceRate,
        satMid50Low: full.satMid50Low,
        satMid50High: full.satMid50High,
        actMid50Low: full.actMid50Low,
        actMid50High: full.actMid50High,
        enrollment: full.enrollment,
        avgNetPrice: full.avgNetPrice,
        scorecardJson: JSON.stringify(scorecard.raw),
        cacheExpiresAt: expiresAt,
      })
      .run();
  }

  return full;
}

export async function randomSchoolFromPool(pool: "top50" | "any"): Promise<FullSchool> {
  // Scorecard filter varies by pool. Keep it simple for now.
  const params = new URLSearchParams({
    api_key: env.COLLEGE_SCORECARD_API_KEY,
    "school.operating": "1",
    "school.main_campus": "1",
    fields: ["id", "school.name"].join(","),
    per_page: "100",
  });
  if (pool === "top50") {
    // "Most selective + high enrollment" as a rough proxy — Scorecard has no
    // ranking field, so we order by admission rate ascending.
    params.set("sort", "latest.admissions.admission_rate.overall:asc");
  }
  const res = await fetch(`https://api.data.gov/ed/collegescorecard/v1/schools?${params}`);
  if (!res.ok) throw new Error(`Scorecard pool fetch failed: ${res.status}`);
  const data = (await res.json()) as { results: { id: number }[] };
  const pick = data.results[Math.floor(Math.random() * Math.min(data.results.length, 50))];
  if (!pick) throw new Error("empty pool");
  return getOrScrapeSchool({ scorecardId: String(pick.id) });
}

// ---- helpers ----

interface ScorecardRow {
  id: number;
  name: string;
  city: string | null;
  state: string | null;
  domain: string | null;
  acceptanceRateBps: number | null;
  satMid50Low: number | null;
  satMid50High: number | null;
  actMid50Low: number | null;
  actMid50High: number | null;
  enrollment: number | null;
  avgNetPrice: number | null;
  raw: Record<string, unknown>;
}

async function fetchScorecardById(id: string): Promise<ScorecardRow> {
  const params = new URLSearchParams({
    api_key: env.COLLEGE_SCORECARD_API_KEY,
    id,
    fields: [
      "id",
      "school.name",
      "school.city",
      "school.state",
      "school.school_url",
      "latest.student.size",
      "latest.admissions.admission_rate.overall",
      "latest.admissions.sat_scores.25th_percentile.critical_reading",
      "latest.admissions.sat_scores.75th_percentile.critical_reading",
      "latest.admissions.sat_scores.25th_percentile.math",
      "latest.admissions.sat_scores.75th_percentile.math",
      "latest.admissions.act_scores.25th_percentile.cumulative",
      "latest.admissions.act_scores.75th_percentile.cumulative",
      "latest.cost.avg_net_price.overall",
    ].join(","),
    per_page: "1",
  });
  const res = await fetch(`https://api.data.gov/ed/collegescorecard/v1/schools?${params}`);
  if (!res.ok) throw new Error(`Scorecard fetch failed: ${res.status} ${await res.text()}`);
  const data = (await res.json()) as { results: Record<string, unknown>[] };
  const row = data.results?.[0];
  if (!row) throw new Error(`Scorecard: no school for id ${id}`);

  const rate = coerceNum(row["latest.admissions.admission_rate.overall"]);
  const satRLo = coerceInt(row["latest.admissions.sat_scores.25th_percentile.critical_reading"]);
  const satRHi = coerceInt(row["latest.admissions.sat_scores.75th_percentile.critical_reading"]);
  const satMLo = coerceInt(row["latest.admissions.sat_scores.25th_percentile.math"]);
  const satMHi = coerceInt(row["latest.admissions.sat_scores.75th_percentile.math"]);
  return {
    id: Number(row.id ?? 0),
    name: String(row["school.name"] ?? ""),
    city: (row["school.city"] as string | null) ?? null,
    state: (row["school.state"] as string | null) ?? null,
    domain: normalizeDomain((row["school.school_url"] as string | null) ?? null),
    acceptanceRateBps: rate != null ? Math.round(rate * 10000) : null,
    satMid50Low: satRLo != null && satMLo != null ? satRLo + satMLo : null,
    satMid50High: satRHi != null && satMHi != null ? satRHi + satMHi : null,
    actMid50Low: coerceInt(row["latest.admissions.act_scores.25th_percentile.cumulative"]),
    actMid50High: coerceInt(row["latest.admissions.act_scores.75th_percentile.cumulative"]),
    enrollment: coerceInt(row["latest.student.size"]),
    avgNetPrice: coerceInt(row["latest.cost.avg_net_price.overall"]),
    raw: row,
  };
}

async function resolveIdByName(name: string): Promise<string> {
  const results = await searchSchools(name, 1);
  if (!results.length) throw new Error(`Scorecard: no school matched "${name}"`);
  return results[0].id;
}

interface WikiAssets {
  hero: string | null;
  logo: string | null;
  contentUrl: string | null;
}

const WIKI_UA = "social-media-automation/0.1 (internal CollegePilot tool)";

// Titles that indicate a logo/seal/map/diagram — we want a real campus photo
// for the hero, and prefer a logo-ish match when picking the logo slot.
const LOGO_TITLE_RE =
  /seal|logo|coat.?of.?arms|crest|emblem|shield|wordmark|flag|monogram/i;
const BAD_TITLE_RE = /map|location|diagram|plan|chart|graph|svg/i;

async function fetchWikipediaAssets(name: string): Promise<WikiAssets | null> {
  const title = encodeURIComponent(name.replace(/\s+/g, "_"));
  const summaryRes = await fetch(
    `https://en.wikipedia.org/api/rest_v1/page/summary/${title}`,
    { headers: { "User-Agent": WIKI_UA, accept: "application/json" } },
  );
  if (!summaryRes.ok) return null;
  const summary = (await summaryRes.json()) as {
    type?: string;
    content_urls?: { desktop?: { page?: string } };
    thumbnail?: { source?: string };
  };
  if (summary.type === "disambiguation") return null;
  const contentUrl = summary.content_urls?.desktop?.page ?? null;
  const summaryThumb = summary.thumbnail?.source ?? null;

  // media-list returns every image used on the page.
  const mediaRes = await fetch(
    `https://en.wikipedia.org/api/rest_v1/page/media-list/${title}`,
    { headers: { "User-Agent": WIKI_UA, accept: "application/json" } },
  );
  let hero: string | null = null;
  let logo: string | null = null;
  if (mediaRes.ok) {
    const media = (await mediaRes.json()) as {
      items?: Array<{
        type?: string;
        title?: string;
        srcset?: Array<{ src?: string; scale?: string }>;
      }>;
    };
    const items = media.items ?? [];

    const pickLargest = (entry: { srcset?: Array<{ src?: string }> } | undefined) => {
      if (!entry?.srcset?.length) return null;
      const last = entry.srcset[entry.srcset.length - 1];
      if (!last?.src) return null;
      return last.src.startsWith("//") ? `https:${last.src}` : last.src;
    };

    // Score each image as a hero candidate. Positive = likely campus photo.
    const scoreHero = (title: string): number => {
      let score = 0;
      const t = title.toLowerCase();
      if (/campus|aerial|quad|library|hall|tower|gate|stadium|clocktower/.test(t)) score += 20;
      if (/building|view|exterior|arch|plaza/.test(t)) score += 10;
      if (LOGO_TITLE_RE.test(t)) score -= 40;
      if (BAD_TITLE_RE.test(t)) score -= 30;
      if (/catalog|document|paper|letter|portrait|president|poster|yearbook/.test(t)) score -= 25;
      if (t.endsWith(".svg")) score -= 50;
      return score;
    };

    const heroCandidates = items
      .filter((it) => it.type === "image" && it.title)
      .map((it) => ({ it, score: scoreHero(it.title ?? "") }));

    // Take highest-scoring positive candidate, fall back to first non-negative.
    heroCandidates.sort((a, b) => b.score - a.score);
    const bestHero = heroCandidates.find((c) => c.score > 0) ?? heroCandidates.find((c) => c.score >= 0);
    hero = bestHero ? pickLargest(bestHero.it) : null;

    // Logo = an SVG or a logo-titled raster (and not a map/diagram).
    const logoItem = items.find((it) => {
      if (it.type !== "image") return false;
      const t = it.title ?? "";
      if (!t) return false;
      if (BAD_TITLE_RE.test(t)) return false;
      if (LOGO_TITLE_RE.test(t)) return true;
      if (t.toLowerCase().endsWith(".svg")) return true;
      return false;
    });
    logo = pickLargest(logoItem);
  }

  // If we couldn't find a clean campus photo in media-list, fall back to the
  // summary thumbnail — better than nothing, even if it's the seal.
  if (!hero && summaryThumb) hero = summaryThumb;

  return { hero, logo, contentUrl };
}

function logoUrlForDomain(domain: string): string {
  return `https://logo.clearbit.com/${domain}`;
}

async function fetchUnsplashHero(schoolName: string): Promise<string | null> {
  if (!env.UNSPLASH_ACCESS_KEY) return null;
  const query = encodeURIComponent(`${schoolName} campus`);
  const res = await fetch(
    `https://api.unsplash.com/search/photos?query=${query}&per_page=5&orientation=landscape&content_filter=high`,
    { headers: { Authorization: `Client-ID ${env.UNSPLASH_ACCESS_KEY}` } },
  );
  if (!res.ok) return null;
  const data = (await res.json()) as {
    results?: Array<{ urls?: { regular?: string; full?: string } }>;
  };
  const first = data.results?.[0];
  return first?.urls?.regular ?? first?.urls?.full ?? null;
}

function normalizeDomain(raw: string | null): string | null {
  if (!raw) return null;
  try {
    const withProto = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
    const u = new URL(withProto);
    return u.hostname.replace(/^www\./, "");
  } catch {
    return null;
  }
}

function slugify(s: string): string {
  return s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

function coerceNum(v: unknown): number | null {
  if (v == null) return null;
  const n = typeof v === "number" ? v : Number(v);
  return Number.isFinite(n) ? n : null;
}

function coerceInt(v: unknown): number | null {
  const n = coerceNum(v);
  return n == null ? null : Math.round(n);
}

function rowToFull(row: schema.School): FullSchool {
  return {
    slug: row.slug,
    name: row.name,
    domain: row.domain,
    city: row.city,
    state: row.state,
    heroImageUrl: row.heroImageUrl,
    logoUrl: row.logoUrl,
    wikipediaUrl: row.wikipediaUrl,
    acceptanceRate: row.acceptanceRate,
    satMid50Low: row.satMid50Low,
    satMid50High: row.satMid50High,
    actMid50Low: row.actMid50Low,
    actMid50High: row.actMid50High,
    enrollment: row.enrollment,
    avgNetPrice: row.avgNetPrice,
  };
}
