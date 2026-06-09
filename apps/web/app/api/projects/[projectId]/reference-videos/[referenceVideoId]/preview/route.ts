import path from "node:path";
import { promises as fs } from "node:fs";
import { NextResponse } from "next/server";
import { getReferenceVideoById } from "@/server/services/uploads";
import { getReferenceVideoDerivedDir } from "@/server/utils/storage";

function inferMimeType(filePath: string, fallback = "application/octet-stream") {
  const ext = path.extname(filePath).toLowerCase();

  switch (ext) {
    case ".jpg":
    case ".jpeg":
      return "image/jpeg";
    case ".png":
      return "image/png";
    case ".webp":
      return "image/webp";
    case ".gif":
      return "image/gif";
    default:
      return fallback;
  }
}

type ManifestFrame = {
  timestampMs?: number;
  filePath?: string;
};

async function resolvePreviewFilePath(projectId: string, referenceVideoId: string, atMs?: number) {
  const referenceVideo = await getReferenceVideoById(projectId, referenceVideoId);

  if (!referenceVideo) {
    return null;
  }

  const manifestPath = path.join(getReferenceVideoDerivedDir(projectId, referenceVideoId), "manifest.json");
  try {
    const manifest = JSON.parse(await fs.readFile(manifestPath, "utf8")) as {
      frames?: ManifestFrame[];
    };
    const frames = Array.isArray(manifest.frames) ? manifest.frames : [];

    if (frames.length === 0) {
      return null;
    }

    const nextFrame =
      typeof atMs === "number"
        ? frames.reduce<ManifestFrame | null>((closest, frame) => {
            if (typeof frame.filePath !== "string" || !frame.filePath) {
              return closest;
            }

            if (!closest || typeof closest.timestampMs !== "number") {
              return frame;
            }

            const currentDistance = Math.abs((frame.timestampMs ?? 0) - atMs);
            const bestDistance = Math.abs((closest.timestampMs ?? 0) - atMs);
            return currentDistance < bestDistance ? frame : closest;
          }, null)
        : frames.find((frame) => typeof frame.filePath === "string" && frame.filePath) ?? null;

    if (!nextFrame?.filePath) {
      return null;
    }

    return {
      filePath: nextFrame.filePath,
      mimeType: inferMimeType(nextFrame.filePath, "image/jpeg"),
    };
  } catch {
    return null;
  }
}

export async function GET(
  request: Request,
  context: { params: Promise<{ projectId: string; referenceVideoId: string }> },
) {
  const { projectId, referenceVideoId } = await context.params;
  const { searchParams } = new URL(request.url);
  const atMsValue = Number(searchParams.get("atMs"));
  const preview = await resolvePreviewFilePath(
    projectId,
    referenceVideoId,
    Number.isFinite(atMsValue) ? atMsValue : undefined,
  );

  if (!preview) {
    return NextResponse.json(
      { ok: false, error: { code: "NOT_FOUND", message: "reference video preview not found" } },
      { status: 404 },
    );
  }

  const fileBuffer = await fs.readFile(preview.filePath);
  return new NextResponse(fileBuffer, {
    status: 200,
    headers: {
      "Content-Type": preview.mimeType,
      "Cache-Control": "private, max-age=60",
    },
  });
}
