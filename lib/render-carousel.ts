import { mkdir, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { createCanvas, loadImage, Canvas, type SKRSContext2D } from "@napi-rs/canvas";
import sharp from "sharp";
import { downloadFile } from "./drive";

// Vertical 9:16 — TikTok photo post spec.
const SLIDE_W = 1080;
const SLIDE_H = 1920;
const DEFAULT_BRAND = "#111827"; // slate-900 — fine until a real brand color lands
const DEFAULT_CTA = "Try CollegePilot";

export interface CarouselSlideInput {
  kind: "image" | "cta";
  imageRef?: string; // Drive file ID (only for kind=image)
  headline?: string; // hook or body text
  accent?: string; // small label above the headline
}

export interface RenderCarouselInput {
  slides: CarouselSlideInput[];
  brandColor?: string | null;
  ctaText?: string | null;
  outDir: string; // directory to write PNGs into
  mediaCacheDir: string; // where to stash Drive downloads
}

export interface RenderCarouselOutput {
  slidePaths: string[]; // absolute paths to rendered PNGs, in order
}

export async function renderCarousel(input: RenderCarouselInput): Promise<RenderCarouselOutput> {
  const outDir = resolve(input.outDir);
  const cacheDir = resolve(input.mediaCacheDir);
  await mkdir(outDir, { recursive: true });
  await mkdir(cacheDir, { recursive: true });

  const brand = input.brandColor?.trim() || DEFAULT_BRAND;
  const cta = input.ctaText?.trim() || DEFAULT_CTA;
  const results: string[] = [];

  for (let i = 0; i < input.slides.length; i++) {
    const slide = input.slides[i];
    const outPath = resolve(outDir, `slide-${String(i + 1).padStart(2, "0")}.png`);
    if (slide.kind === "cta") {
      await renderCtaSlide({ outPath, brand, cta, subheadline: slide.headline });
    } else {
      const imagePath = await ensureDriveImage(slide.imageRef!, cacheDir);
      await renderImageSlide({ outPath, imagePath, headline: slide.headline, accent: slide.accent, brand });
    }
    results.push(outPath);
  }

  return { slidePaths: results };
}

async function ensureDriveImage(fileId: string, cacheDir: string): Promise<string> {
  const cachePath = resolve(cacheDir, `${fileId}.bin`);
  if (!existsSync(cachePath)) {
    await mkdir(dirname(cachePath), { recursive: true });
    await downloadFile(fileId, cachePath);
  }
  // Normalize to a known format canvas can consume cleanly, and cap to slide size.
  const jpgPath = resolve(cacheDir, `${fileId}.jpg`);
  if (!existsSync(jpgPath)) {
    await sharp(cachePath)
      .resize(SLIDE_W, SLIDE_H, { fit: "cover", position: "attention" })
      .jpeg({ quality: 92 })
      .toFile(jpgPath);
  }
  return jpgPath;
}

async function renderImageSlide(opts: {
  outPath: string;
  imagePath: string;
  headline?: string;
  accent?: string;
  brand: string;
}) {
  const canvas: Canvas = createCanvas(SLIDE_W, SLIDE_H);
  const ctx = canvas.getContext("2d");

  const img = await loadImage(opts.imagePath);
  ctx.drawImage(img, 0, 0, SLIDE_W, SLIDE_H);

  // Dark gradient at the bottom so light text stays readable on any photo.
  const grad = ctx.createLinearGradient(0, SLIDE_H * 0.4, 0, SLIDE_H);
  grad.addColorStop(0, "rgba(0,0,0,0)");
  grad.addColorStop(1, "rgba(0,0,0,0.78)");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, SLIDE_W, SLIDE_H);

  if (opts.accent) {
    ctx.font = "600 44px system-ui, -apple-system, Helvetica, Arial";
    ctx.fillStyle = opts.brand;
    roundedBox(ctx, 80, SLIDE_H - 520, Math.min(540, 40 + ctx.measureText(opts.accent).width + 40), 76, 18);
    ctx.fillStyle = "#fff";
    ctx.fillText(opts.accent, 120, SLIDE_H - 468);
  }

  if (opts.headline) {
    wrapText(ctx, {
      text: opts.headline,
      x: 80,
      y: SLIDE_H - 380,
      maxWidth: SLIDE_W - 160,
      lineHeight: 88,
      font: "800 78px system-ui, -apple-system, Helvetica, Arial",
      fillStyle: "#fff",
      shadow: { color: "rgba(0,0,0,0.55)", blur: 8, offsetY: 2 },
    });
  }

  await writePng(canvas, opts.outPath);
}

async function renderCtaSlide(opts: {
  outPath: string;
  brand: string;
  cta: string;
  subheadline?: string;
}) {
  const canvas: Canvas = createCanvas(SLIDE_W, SLIDE_H);
  const ctx = canvas.getContext("2d");

  // Brand-color background with a subtle diagonal gradient.
  const grad = ctx.createLinearGradient(0, 0, SLIDE_W, SLIDE_H);
  grad.addColorStop(0, opts.brand);
  grad.addColorStop(1, shade(opts.brand, -18));
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, SLIDE_W, SLIDE_H);

  const centerY = SLIDE_H / 2;

  wrapText(ctx, {
    text: opts.cta,
    x: 80,
    y: centerY - 60,
    maxWidth: SLIDE_W - 160,
    lineHeight: 110,
    font: "900 96px system-ui, -apple-system, Helvetica, Arial",
    fillStyle: "#fff",
    align: "center",
  });

  if (opts.subheadline) {
    wrapText(ctx, {
      text: opts.subheadline,
      x: 80,
      y: centerY + 140,
      maxWidth: SLIDE_W - 160,
      lineHeight: 60,
      font: "500 44px system-ui, -apple-system, Helvetica, Arial",
      fillStyle: "rgba(255,255,255,0.85)",
      align: "center",
    });
  }

  // Small brand mark at the bottom — swap for real logo drawImage once we have the asset.
  ctx.font = "700 36px system-ui, -apple-system, Helvetica, Arial";
  ctx.fillStyle = "rgba(255,255,255,0.75)";
  const mark = "CollegePilot";
  const mw = ctx.measureText(mark).width;
  ctx.fillText(mark, (SLIDE_W - mw) / 2, SLIDE_H - 120);

  await writePng(canvas, opts.outPath);
}

function wrapText(
  ctx: SKRSContext2D,
  opts: {
    text: string;
    x: number;
    y: number;
    maxWidth: number;
    lineHeight: number;
    font: string;
    fillStyle: string;
    align?: "left" | "center";
    shadow?: { color: string; blur: number; offsetY: number };
  },
) {
  ctx.font = opts.font;
  ctx.fillStyle = opts.fillStyle;
  if (opts.shadow) {
    ctx.shadowColor = opts.shadow.color;
    ctx.shadowBlur = opts.shadow.blur;
    ctx.shadowOffsetY = opts.shadow.offsetY;
  }
  const words = opts.text.split(/\s+/);
  const lines: string[] = [];
  let line = "";
  for (const word of words) {
    const candidate = line ? `${line} ${word}` : word;
    if (ctx.measureText(candidate).width > opts.maxWidth && line) {
      lines.push(line);
      line = word;
    } else {
      line = candidate;
    }
  }
  if (line) lines.push(line);

  for (let i = 0; i < lines.length; i++) {
    const w = ctx.measureText(lines[i]).width;
    const x = opts.align === "center" ? opts.x + (opts.maxWidth - w) / 2 : opts.x;
    ctx.fillText(lines[i], x, opts.y + i * opts.lineHeight);
  }
  ctx.shadowColor = "transparent";
  ctx.shadowBlur = 0;
  ctx.shadowOffsetY = 0;
}

function roundedBox(ctx: SKRSContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
  ctx.fill();
}

function shade(hex: string, percent: number): string {
  const m = hex.replace("#", "").match(/^([0-9a-f]{6})$/i);
  if (!m) return hex;
  const num = parseInt(m[1], 16);
  let r = (num >> 16) & 0xff;
  let g = (num >> 8) & 0xff;
  let b = num & 0xff;
  const t = percent < 0 ? 0 : 255;
  const p = Math.abs(percent) / 100;
  r = Math.round((t - r) * p + r);
  g = Math.round((t - g) * p + g);
  b = Math.round((t - b) * p + b);
  return `#${[r, g, b].map((n) => n.toString(16).padStart(2, "0")).join("")}`;
}

async function writePng(canvas: Canvas, outPath: string) {
  const buf = await canvas.encode("png");
  await mkdir(dirname(outPath), { recursive: true });
  await writeFile(outPath, buf);
}
