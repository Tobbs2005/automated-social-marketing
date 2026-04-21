import { NextResponse } from "next/server";
import { searchSchools } from "@/lib/schools";

export const runtime = "nodejs";

export async function GET(req: Request) {
  const url = new URL(req.url);
  const q = url.searchParams.get("q") ?? "";
  const limit = Math.min(Number(url.searchParams.get("limit") ?? 8), 20);

  try {
    const results = await searchSchools(q, limit);
    return NextResponse.json({ results });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ error: message, results: [] }, { status: 502 });
  }
}
