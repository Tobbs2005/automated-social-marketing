import { mkdir, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { dirname, resolve } from "node:path";
import {
  createCanvas,
  loadImage,
  GlobalFonts,
  Canvas,
  type Image,
  type SKRSContext2D,
} from "@napi-rs/canvas";

// ---- brand ----
const BRAND_URL = "collegepilot.app";
const BRAND_BLUE = "#1D4ED8"; // primary
const BRAND_BLUE_LIGHT = "#60A5FA";
const BRAND_BLUE_DEEP = "#1E3A8A";
const BRAND_TEXT = "#0F172A";
const BRAND_SUBTEXT = "#334155";
const BRAND_BG = "#FFFFFF";
const SLIDE_W = 1080;
const SLIDE_H = 1350; // Instagram-friendly 4:5; works on TikTok photo posts too
const STRIP_H = 14;

// ---- fonts ----
const SERIF = '"Playfair Display", "Times New Roman", serif';
const SANS = '"Inter", system-ui, -apple-system, Helvetica, Arial, sans-serif';

let fontsRegistered = false;
function registerFonts() {
  if (fontsRegistered) return;
  const dir = resolve(process.cwd(), "public", "brand", "fonts");
  if (existsSync(resolve(dir, "PlayfairDisplay-VariableFont.ttf"))) {
    GlobalFonts.registerFromPath(
      resolve(dir, "PlayfairDisplay-VariableFont.ttf"),
      "Playfair Display",
    );
  }
  if (existsSync(resolve(dir, "Inter-VariableFont.ttf"))) {
    GlobalFonts.registerFromPath(resolve(dir, "Inter-VariableFont.ttf"), "Inter");
  }
  fontsRegistered = true;
}

// ---- template inputs ----
export type StylizedTemplate =
  | { kind: "hook"; title: string; subtitle?: string }
  | { kind: "list"; title: string; items: string[] }
  | { kind: "stat_card"; school: SchoolContext; headline?: string; subline?: string }
  | { kind: "image_text"; school: SchoolContext; heading: string; lines: string[] };

export interface SchoolContext {
  name: string;
  city?: string | null;
  state?: string | null;
  heroImageUrl?: string | null;
  logoUrl?: string | null;
  acceptanceRate?: number | null; // basis points (e.g. 9444 = 94.44%)
  satMid50Low?: number | null;
  satMid50High?: number | null;
  actMid50Low?: number | null;
  actMid50High?: number | null;
  enrollment?: number | null;
  avgNetPrice?: number | null;
}

export interface RenderStylizedInput {
  slides: StylizedTemplate[];
  outDir: string;
  mediaCacheDir: string;
}

export interface RenderStylizedOutput {
  slidePaths: string[];
}

export async function renderStylized(input: RenderStylizedInput): Promise<RenderStylizedOutput> {
  registerFonts();
  const outDir = resolve(input.outDir);
  const cacheDir = resolve(input.mediaCacheDir);
  await mkdir(outDir, { recursive: true });
  await mkdir(cacheDir, { recursive: true });

  const paths: string[] = [];
  for (let i = 0; i < input.slides.length; i++) {
    const slide = input.slides[i];
    const outPath = resolve(outDir, `slide-${String(i + 1).padStart(2, "0")}.png`);
    const canvas: Canvas = createCanvas(SLIDE_W, SLIDE_H);
    const ctx = canvas.getContext("2d");
    paintBackground(ctx);
    paintStrips(ctx);
    paintUrlPill(ctx);

    if (slide.kind === "hook") renderHook(ctx, slide);
    else if (slide.kind === "list") renderList(ctx, slide);
    else if (slide.kind === "stat_card") await renderStatCard(ctx, slide, cacheDir);
    else if (slide.kind === "image_text") await renderImageText(ctx, slide, cacheDir);

    paintSwipeArrow(ctx);
    const buf = await canvas.encode("png");
    await mkdir(dirname(outPath), { recursive: true });
    await writeFile(outPath, buf);
    paths.push(outPath);
  }

  return { slidePaths: paths };
}

// ---- shared chrome ----

function paintBackground(ctx: SKRSContext2D) {
  ctx.fillStyle = BRAND_BG;
  ctx.fillRect(0, 0, SLIDE_W, SLIDE_H);
}

function paintStrips(ctx: SKRSContext2D) {
  const gTop = ctx.createLinearGradient(0, 0, SLIDE_W, 0);
  gTop.addColorStop(0, BRAND_BLUE_LIGHT);
  gTop.addColorStop(0.5, BRAND_BLUE);
  gTop.addColorStop(1, BRAND_BLUE_DEEP);
  ctx.fillStyle = gTop;
  ctx.fillRect(0, 0, SLIDE_W, STRIP_H);
  ctx.fillStyle = gTop;
  ctx.fillRect(0, SLIDE_H - STRIP_H, SLIDE_W, STRIP_H);
}

function paintUrlPill(ctx: SKRSContext2D) {
  ctx.font = `700 28px ${SANS}`;
  const padX = 18;
  const padY = 12;
  const w = ctx.measureText(BRAND_URL).width + padX * 2;
  const h = 28 + padY * 2;
  const x = SLIDE_W - w - 40;
  const y = 40 + STRIP_H;
  roundedRect(ctx, x, y, w, h, 10, BRAND_BLUE);
  ctx.fillStyle = "#fff";
  ctx.textBaseline = "middle";
  ctx.fillText(BRAND_URL, x + padX, y + h / 2 + 2);
  ctx.textBaseline = "alphabetic";
}

function paintSwipeArrow(ctx: SKRSContext2D) {
  const y = SLIDE_H - 90;
  const x = SLIDE_W - 140;
  ctx.strokeStyle = BRAND_BLUE;
  ctx.lineWidth = 6;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(x + 80, y);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(x + 80, y);
  ctx.lineTo(x + 60, y - 18);
  ctx.moveTo(x + 80, y);
  ctx.lineTo(x + 60, y + 18);
  ctx.stroke();
}

// ---- template: hook ----

function renderHook(ctx: SKRSContext2D, slide: Extract<StylizedTemplate, { kind: "hook" }>) {
  // Large serif title with **word** markup for accent color.
  const top = 260;
  const maxWidth = SLIDE_W - 160;
  const lineHeight = 108;
  ctx.textBaseline = "alphabetic";
  const lines = layoutMarkupLines(ctx, {
    text: slide.title,
    font: `900 92px ${SERIF}`,
    maxWidth,
  });
  lines.forEach((line, i) => drawMarkupLine(ctx, line, 80, top + i * lineHeight, BRAND_TEXT, BRAND_BLUE));

  if (slide.subtitle) {
    ctx.font = `500 38px ${SANS}`;
    ctx.fillStyle = BRAND_SUBTEXT;
    wrapSansText(ctx, slide.subtitle, 80, top + lines.length * lineHeight + 40, maxWidth, 52);
  }
}

// ---- template: list ----

function renderList(ctx: SKRSContext2D, slide: Extract<StylizedTemplate, { kind: "list" }>) {
  const top = 220;
  const maxWidth = SLIDE_W - 160;

  const lines = layoutMarkupLines(ctx, {
    text: slide.title,
    font: `900 72px ${SERIF}`,
    maxWidth,
  });
  lines.forEach((line, i) => drawMarkupLine(ctx, line, 80, top + i * 88, BRAND_TEXT, BRAND_BLUE));

  const listStart = top + lines.length * 88 + 70;
  slide.items.slice(0, 5).forEach((item, i) => {
    const y = listStart + i * 120;
    // circle number
    ctx.beginPath();
    ctx.arc(80 + 38, y + 6, 38, 0, Math.PI * 2);
    ctx.strokeStyle = BRAND_BLUE;
    ctx.lineWidth = 4;
    ctx.stroke();
    ctx.font = `800 36px ${SANS}`;
    ctx.fillStyle = BRAND_BLUE;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(String(i + 1), 80 + 38, y + 7);
    ctx.textAlign = "left";
    ctx.textBaseline = "alphabetic";
    // body
    ctx.font = `500 32px ${SANS}`;
    ctx.fillStyle = BRAND_TEXT;
    wrapSansText(ctx, item, 180, y + 18, maxWidth - 120, 42);
  });
}

// ---- template: stat_card ----

async function renderStatCard(
  ctx: SKRSContext2D,
  slide: Extract<StylizedTemplate, { kind: "stat_card" }>,
  cacheDir: string,
) {
  const { school } = slide;
  let y = 220;

  if (school.heroImageUrl) {
    const img = await loadRemoteImage(school.heroImageUrl, cacheDir);
    if (img) {
      drawCoverImage(ctx, img, 80, y, SLIDE_W - 160, 480, 24);
      y += 480 + 80; // extra padding so the title baseline clears the image.
    }
  }

  // Title row: small logo badge + school name in serif.
  const logoImg = school.logoUrl ? await loadRemoteImage(school.logoUrl, cacheDir) : null;
  const logoSize = 72;
  const titleLeft = logoImg ? 80 + logoSize + 24 : 80;
  const titleMaxWidth = SLIDE_W - 160 - (logoImg ? logoSize + 24 : 0);
  if (logoImg) {
    drawCoverImage(ctx, logoImg, 80, y - 8, logoSize, logoSize, 14);
  }

  ctx.font = `900 72px ${SERIF}`;
  ctx.fillStyle = BRAND_BLUE_DEEP;
  const titleLines = layoutMarkupLines(ctx, {
    text: school.name,
    font: `900 72px ${SERIF}`,
    maxWidth: titleMaxWidth,
  });
  titleLines.forEach((line, i) =>
    drawMarkupLine(ctx, line, titleLeft, y + 52 + i * 86, BRAND_BLUE_DEEP, BRAND_BLUE),
  );
  y += Math.max(logoSize, titleLines.length * 86) + 30;

  // Three stat cards in a row.
  const cardW = (SLIDE_W - 160 - 32) / 2;
  const cardH = 150;
  const stats: { label: string; value: string }[] = [];
  if (school.acceptanceRate != null) {
    stats.push({ label: "ACCEPTANCE", value: `${(school.acceptanceRate / 100).toFixed(1)}%` });
  }
  if (school.enrollment != null) {
    stats.push({ label: "ENROLLMENT", value: school.enrollment.toLocaleString() });
  }
  if (school.satMid50Low != null && school.satMid50High != null) {
    stats.push({ label: "SAT MID 50%", value: `${school.satMid50Low}–${school.satMid50High}` });
  }
  if (school.avgNetPrice != null) {
    stats.push({ label: "AVG NET PRICE", value: `$${school.avgNetPrice.toLocaleString()}` });
  }

  for (let i = 0; i < Math.min(stats.length, 4); i++) {
    const col = i % 2;
    const row = Math.floor(i / 2);
    const x = 80 + col * (cardW + 32);
    const yy = y + row * (cardH + 24);
    roundedRect(ctx, x, yy, cardW, cardH, 18, "#EFF6FF");
    ctx.font = `600 22px ${SANS}`;
    ctx.fillStyle = BRAND_BLUE;
    ctx.fillText(stats[i].label, x + 24, yy + 44);
    ctx.font = `800 56px ${SANS}`;
    ctx.fillStyle = BRAND_TEXT;
    ctx.fillText(stats[i].value, x + 24, yy + 110);
  }

  if (slide.subline) {
    const subY = y + 2 * (cardH + 24) + 40;
    ctx.font = `400 24px ${SANS}`;
    ctx.fillStyle = BRAND_SUBTEXT;
    wrapSansText(ctx, slide.subline, 80, subY, SLIDE_W - 160, 34);
  }
}

// ---- template: image_text ----

async function renderImageText(
  ctx: SKRSContext2D,
  slide: Extract<StylizedTemplate, { kind: "image_text" }>,
  cacheDir: string,
) {
  const { school, heading, lines } = slide;
  let y = 220;
  if (school.heroImageUrl) {
    const img = await loadRemoteImage(school.heroImageUrl, cacheDir);
    if (img) {
      drawCoverImage(ctx, img, 80, y, SLIDE_W - 160, 520, 24);
      y += 520 + 80; // extra padding so text baseline doesn't collide with the image.
    }
  }

  const hl = layoutMarkupLines(ctx, {
    text: heading,
    font: `900 70px ${SERIF}`,
    maxWidth: SLIDE_W - 160,
  });
  hl.forEach((line, i) => drawMarkupLine(ctx, line, 80, y + i * 82, BRAND_BLUE_DEEP, BRAND_BLUE));
  y += hl.length * 82 + 24;

  ctx.font = `500 32px ${SANS}`;
  ctx.fillStyle = BRAND_TEXT;
  for (const line of lines.slice(0, 4)) {
    wrapSansText(ctx, line, 80, y, SLIDE_W - 160, 44);
    y += 58;
  }
}

// ---- markup-aware text layout ----

interface MarkupToken {
  text: string;
  accent: boolean;
}
interface MarkupLine {
  tokens: MarkupToken[];
}

function tokenize(markup: string): MarkupToken[] {
  // **bold** segments = accent-colored words.
  const tokens: MarkupToken[] = [];
  const re = /\*\*([^*]+)\*\*|([^*]+)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(markup))) {
    if (m[1] != null) {
      for (const w of m[1].split(/(\s+)/)) if (w.length) tokens.push({ text: w, accent: true });
    } else if (m[2] != null) {
      for (const w of m[2].split(/(\s+)/)) if (w.length) tokens.push({ text: w, accent: false });
    }
  }
  return tokens;
}

function layoutMarkupLines(
  ctx: SKRSContext2D,
  opts: { text: string; font: string; maxWidth: number },
): MarkupLine[] {
  ctx.font = opts.font;
  const tokens = tokenize(opts.text);
  const lines: MarkupLine[] = [];
  let cur: MarkupToken[] = [];
  let curW = 0;
  for (const tok of tokens) {
    const tw = ctx.measureText(tok.text).width;
    if (curW + tw > opts.maxWidth && cur.length) {
      // trim trailing whitespace.
      while (cur.length && /^\s+$/.test(cur[cur.length - 1].text)) cur.pop();
      lines.push({ tokens: cur });
      cur = [];
      curW = 0;
      if (/^\s+$/.test(tok.text)) continue;
    }
    cur.push(tok);
    curW += tw;
  }
  if (cur.length) {
    while (cur.length && /^\s+$/.test(cur[cur.length - 1].text)) cur.pop();
    lines.push({ tokens: cur });
  }
  // Preserve font across the draw pass.
  return lines;
}

function drawMarkupLine(
  ctx: SKRSContext2D,
  line: MarkupLine,
  x: number,
  y: number,
  baseColor: string,
  accentColor: string,
) {
  let cursor = x;
  for (const tok of line.tokens) {
    ctx.fillStyle = tok.accent ? accentColor : baseColor;
    ctx.fillText(tok.text, cursor, y);
    cursor += ctx.measureText(tok.text).width;
  }
}

function wrapSansText(
  ctx: SKRSContext2D,
  text: string,
  x: number,
  y: number,
  maxWidth: number,
  lineHeight: number,
) {
  const words = text.split(/\s+/);
  let line = "";
  let yy = y;
  for (const word of words) {
    const candidate = line ? `${line} ${word}` : word;
    if (ctx.measureText(candidate).width > maxWidth && line) {
      ctx.fillText(line, x, yy);
      line = word;
      yy += lineHeight;
    } else {
      line = candidate;
    }
  }
  if (line) ctx.fillText(line, x, yy);
}

function roundedRect(
  ctx: SKRSContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
  fill: string,
) {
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
  ctx.fillStyle = fill;
  ctx.fill();
}

function drawCoverImage(
  ctx: SKRSContext2D,
  img: Image,
  x: number,
  y: number,
  w: number,
  h: number,
  radius: number,
) {
  ctx.save();
  roundedRectPath(ctx, x, y, w, h, radius);
  ctx.clip();
  const srcRatio = img.width / img.height;
  const dstRatio = w / h;
  let sx = 0,
    sy = 0,
    sw = img.width,
    sh = img.height;
  if (srcRatio > dstRatio) {
    const targetW = img.height * dstRatio;
    sx = (img.width - targetW) / 2;
    sw = targetW;
  } else {
    const targetH = img.width / dstRatio;
    sy = (img.height - targetH) / 2;
    sh = targetH;
  }
  ctx.drawImage(img, sx, sy, sw, sh, x, y, w, h);
  ctx.restore();
}

function roundedRectPath(
  ctx: SKRSContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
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
}

async function loadRemoteImage(url: string, cacheDir: string): Promise<Image | null> {
  const safeName = url.replace(/[^a-z0-9]+/gi, "_").slice(-120);
  const cachePath = resolve(cacheDir, `remote_${safeName}`);
  try {
    if (!existsSync(cachePath)) {
      const res = await fetch(url);
      if (!res.ok) return null;
      const buf = Buffer.from(await res.arrayBuffer());
      await mkdir(dirname(cachePath), { recursive: true });
      await writeFile(cachePath, buf);
    }
    return await loadImage(cachePath);
  } catch {
    return null;
  }
}
