import { NextResponse } from "next/server";
import { DriveConfigError, isDriveConfigured, listImages, listVideos, serviceAccountEmail } from "@/lib/drive";

export const runtime = "nodejs";

export async function GET(req: Request) {
  const url = new URL(req.url);
  const folderId = url.searchParams.get("folderId");
  const kind = url.searchParams.get("kind") ?? "images"; // "images" | "videos"

  if (!isDriveConfigured()) {
    return NextResponse.json(
      {
        configured: false,
        serviceAccountEmail: null,
        error:
          "Google service account not configured. Drop drive-sa.json into ./secrets/ (see README).",
      },
      { status: 200 },
    );
  }

  if (!folderId) {
    return NextResponse.json(
      { configured: true, serviceAccountEmail: serviceAccountEmail(), error: "folderId required" },
      { status: 400 },
    );
  }

  try {
    const files = kind === "videos" ? await listVideos(folderId) : await listImages(folderId);
    return NextResponse.json({
      configured: true,
      serviceAccountEmail: serviceAccountEmail(),
      folderId,
      kind,
      files,
    });
  } catch (err) {
    if (err instanceof DriveConfigError) {
      return NextResponse.json(
        { configured: false, error: err.message },
        { status: 500 },
      );
    }
    const message = err instanceof Error ? err.message : String(err);
    return NextResponse.json(
      { configured: true, serviceAccountEmail: serviceAccountEmail(), error: message },
      { status: 502 },
    );
  }
}
