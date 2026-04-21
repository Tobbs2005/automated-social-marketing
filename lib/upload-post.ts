import { readFile } from "node:fs/promises";
import { basename } from "node:path";
import { env } from "./env";

// Upload-Post API details need to be verified against their live docs once the
// account is set up. Kept behind one client so swapping the endpoint / request
// shape later touches only this file.
const API_BASE = "https://api.upload-post.com";

export class UploadPostConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "UploadPostConfigError";
  }
}

export class UploadPostError extends Error {
  constructor(
    message: string,
    public status: number,
    public responseBody: string,
  ) {
    super(message);
    this.name = "UploadPostError";
  }
}

export interface PublishCarouselInput {
  profileId: string;
  slidePaths: string[];
  caption: string;
  platforms?: ("tiktok" | "instagram")[];
}

export interface PublishCarouselResult {
  jobId: string;
  raw: unknown;
}

export function isUploadPostConfigured(): boolean {
  return Boolean(env.UPLOAD_POST_API_KEY);
}

function requireApiKey(): string {
  if (!env.UPLOAD_POST_API_KEY) {
    throw new UploadPostConfigError(
      "UPLOAD_POST_API_KEY is not set in .env.local. Sign up at upload-post.com and paste the key.",
    );
  }
  return env.UPLOAD_POST_API_KEY;
}

export async function publishCarousel(input: PublishCarouselInput): Promise<PublishCarouselResult> {
  const apiKey = requireApiKey();

  const form = new FormData();
  form.set("user", input.profileId);
  form.set("title", input.caption);
  form.set("caption", input.caption);
  for (const p of input.platforms ?? ["tiktok"]) form.append("platform[]", p);
  for (const p of input.slidePaths) {
    const buf = await readFile(p);
    form.append("photos[]", new Blob([buf as unknown as ArrayBuffer], { type: "image/png" }), basename(p));
  }

  const res = await fetch(`${API_BASE}/api/upload_photos`, {
    method: "POST",
    headers: { Authorization: `Apikey ${apiKey}` },
    body: form,
  });

  const text = await res.text();
  if (!res.ok) {
    throw new UploadPostError(
      `Upload-Post publish failed (${res.status})`,
      res.status,
      text,
    );
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    parsed = text;
  }

  const jobId =
    typeof parsed === "object" && parsed !== null && "job_id" in parsed
      ? String((parsed as { job_id?: unknown }).job_id ?? "")
      : "";

  return { jobId, raw: parsed };
}

export async function fetchAnalytics(profileId: string, platformPostId: string) {
  const apiKey = requireApiKey();
  const res = await fetch(
    `${API_BASE}/api/analytics?user=${encodeURIComponent(profileId)}&post_id=${encodeURIComponent(platformPostId)}`,
    { headers: { Authorization: `Apikey ${apiKey}` } },
  );
  if (!res.ok) {
    const body = await res.text();
    throw new UploadPostError(`Upload-Post analytics failed (${res.status})`, res.status, body);
  }
  return res.json();
}
