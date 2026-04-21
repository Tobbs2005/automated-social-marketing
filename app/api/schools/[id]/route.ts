import { NextResponse } from "next/server";
import { getOrScrapeSchool } from "@/lib/schools";

export const runtime = "nodejs";

export async function GET(
  _req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  try {
    const school = await getOrScrapeSchool({ scorecardId: id });
    return NextResponse.json(school);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ error: message }, { status: 502 });
  }
}
