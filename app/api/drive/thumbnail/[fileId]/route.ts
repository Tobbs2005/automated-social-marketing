import { NextResponse } from "next/server";
import { DriveConfigError, streamFile } from "@/lib/drive";

export const runtime = "nodejs";

export async function GET(
  _req: Request,
  { params }: { params: Promise<{ fileId: string }> },
) {
  const { fileId } = await params;

  try {
    const { stream, mimeType } = await streamFile(fileId);
    return new NextResponse(stream as unknown as ReadableStream, {
      headers: {
        "content-type": mimeType,
        "cache-control": "private, max-age=3600",
      },
    });
  } catch (err) {
    if (err instanceof DriveConfigError) {
      return NextResponse.json({ error: err.message }, { status: 500 });
    }
    const message = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ error: message }, { status: 502 });
  }
}
