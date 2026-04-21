import { existsSync, readFileSync, createWriteStream } from "node:fs";
import { resolve } from "node:path";
import { pipeline } from "node:stream/promises";
import { Readable } from "node:stream";
import { google, type drive_v3 } from "googleapis";
import { env } from "./env";

export interface DriveImage {
  id: string;
  name: string;
  mimeType: string;
  thumbnailUrl: string | null;
  // Full URL we can proxy through when needed (requires auth).
  size?: number | null;
  createdTime?: string | null;
}

let cachedClient: drive_v3.Drive | null = null;
let cachedServiceAccountEmail: string | null = null;

export class DriveConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "DriveConfigError";
  }
}

/**
 * Lazy-initialized Drive client. Throws DriveConfigError when the service
 * account JSON is missing — callers can surface a friendly setup message.
 */
export function driveClient(): drive_v3.Drive {
  if (cachedClient) return cachedClient;

  const keyPath = resolve(env.GOOGLE_SERVICE_ACCOUNT_JSON_PATH);
  if (!existsSync(keyPath)) {
    throw new DriveConfigError(
      `Google service account JSON not found at ${keyPath}. Download it from Google Cloud Console and save it there.`,
    );
  }

  const keyJson = JSON.parse(readFileSync(keyPath, "utf8")) as {
    client_email?: string;
    private_key?: string;
  };

  if (!keyJson.client_email || !keyJson.private_key) {
    throw new DriveConfigError(`Service account JSON at ${keyPath} is missing client_email or private_key.`);
  }
  cachedServiceAccountEmail = keyJson.client_email;

  const auth = new google.auth.JWT({
    email: keyJson.client_email,
    key: keyJson.private_key,
    scopes: ["https://www.googleapis.com/auth/drive.readonly"],
  });

  cachedClient = google.drive({ version: "v3", auth });
  return cachedClient;
}

export function serviceAccountEmail(): string | null {
  if (cachedServiceAccountEmail) return cachedServiceAccountEmail;
  try {
    driveClient();
    return cachedServiceAccountEmail;
  } catch {
    return null;
  }
}

export function isDriveConfigured(): boolean {
  try {
    driveClient();
    return true;
  } catch {
    return false;
  }
}

export async function listImages(folderId: string, pageSize = 100): Promise<DriveImage[]> {
  const drive = driveClient();
  const res = await drive.files.list({
    q: `'${folderId}' in parents and mimeType contains 'image/' and trashed = false`,
    fields: "files(id, name, mimeType, thumbnailLink, size, createdTime)",
    pageSize,
    orderBy: "createdTime desc",
    supportsAllDrives: true,
    includeItemsFromAllDrives: true,
  });
  const files = res.data.files ?? [];
  return files.map(
    (f): DriveImage => ({
      id: f.id ?? "",
      name: f.name ?? "unnamed",
      mimeType: f.mimeType ?? "",
      thumbnailUrl: f.thumbnailLink ?? null,
      size: typeof f.size === "string" ? Number(f.size) : null,
      createdTime: f.createdTime ?? null,
    }),
  );
}

export async function listVideos(folderId: string, pageSize = 100): Promise<DriveImage[]> {
  const drive = driveClient();
  const res = await drive.files.list({
    q: `'${folderId}' in parents and mimeType contains 'video/' and trashed = false`,
    fields: "files(id, name, mimeType, thumbnailLink, size, createdTime)",
    pageSize,
    orderBy: "createdTime desc",
    supportsAllDrives: true,
    includeItemsFromAllDrives: true,
  });
  const files = res.data.files ?? [];
  return files.map(
    (f): DriveImage => ({
      id: f.id ?? "",
      name: f.name ?? "unnamed",
      mimeType: f.mimeType ?? "",
      thumbnailUrl: f.thumbnailLink ?? null,
      size: typeof f.size === "string" ? Number(f.size) : null,
      createdTime: f.createdTime ?? null,
    }),
  );
}

/**
 * Download a Drive file to the given path. Creates an authenticated stream
 * so assets never leave the local machine in plain URL form.
 */
export async function downloadFile(fileId: string, destPath: string): Promise<void> {
  const drive = driveClient();
  const res = await drive.files.get(
    { fileId, alt: "media", supportsAllDrives: true },
    { responseType: "stream" },
  );
  await pipeline(res.data as Readable, createWriteStream(destPath));
}

export async function streamFile(fileId: string): Promise<{ stream: Readable; mimeType: string }> {
  const drive = driveClient();
  const meta = await drive.files.get({
    fileId,
    fields: "mimeType",
    supportsAllDrives: true,
  });
  const media = await drive.files.get(
    { fileId, alt: "media", supportsAllDrives: true },
    { responseType: "stream" },
  );
  return {
    stream: media.data as Readable,
    mimeType: meta.data.mimeType ?? "application/octet-stream",
  };
}

/**
 * Pick N distinct random items. Stable for a given seed so cross-posting
 * can make reproducible selections per account if we want.
 */
export function pickRandom<T>(items: T[], n: number, seed?: string): T[] {
  if (n >= items.length) return [...items];
  const copy = [...items];
  const rand = seed ? mulberry32(hashString(seed)) : Math.random;
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy.slice(0, n);
}

function hashString(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function mulberry32(a: number) {
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
