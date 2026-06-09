import { promises as fs } from "node:fs";
import path from "node:path";
import { NextResponse } from "next/server";
import { getUserAssetById } from "@/server/services/uploads";

function inferMimeType(filePath: string, fallback = "application/octet-stream") {
  const ext = path.extname(filePath).toLowerCase();

  switch (ext) {
    case ".mp4":
      return "video/mp4";
    case ".mov":
      return "video/quicktime";
    case ".webm":
      return "video/webm";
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

export async function GET(
  request: Request,
  context: { params: Promise<{ projectId: string; assetId: string }> },
) {
  const { projectId, assetId } = await context.params;
  const asset = await getUserAssetById(projectId, assetId);

  if (!asset) {
    return NextResponse.json(
      { ok: false, error: { code: "NOT_FOUND", message: "user asset not found" } },
      { status: 404 },
    );
  }

  const stat = await fs.stat(asset.filePath);
  const fileSize = stat.size;
  const range = request.headers.get("range");
  const contentType = inferMimeType(asset.filePath, asset.mimeType);

  if (range && contentType.startsWith("video/")) {
    const match = range.match(/bytes=(\d+)-(\d*)/);
    if (!match) {
      return new NextResponse(null, {
        status: 416,
        headers: {
          "Content-Range": `bytes */${fileSize}`,
        },
      });
    }

    const start = Number.parseInt(match[1] ?? "0", 10);
    const requestedEnd = match[2] ? Number.parseInt(match[2], 10) : fileSize - 1;
    const end = Math.min(requestedEnd, fileSize - 1);

    if (!Number.isFinite(start) || !Number.isFinite(end) || start > end || start >= fileSize) {
      return new NextResponse(null, {
        status: 416,
        headers: {
          "Content-Range": `bytes */${fileSize}`,
        },
      });
    }

    const chunk = await fs.readFile(asset.filePath);
    const sliced = chunk.subarray(start, end + 1);

    return new NextResponse(sliced, {
      status: 206,
      headers: {
        "Content-Type": contentType,
        "Accept-Ranges": "bytes",
        "Content-Length": String(end - start + 1),
        "Content-Range": `bytes ${start}-${end}/${fileSize}`,
        "Cache-Control": "private, max-age=60",
      },
    });
  }

  const fileBuffer = await fs.readFile(asset.filePath);
  return new NextResponse(fileBuffer, {
    status: 200,
    headers: {
      "Content-Type": contentType,
      "Accept-Ranges": "bytes",
      "Content-Length": String(fileSize),
      "Cache-Control": "private, max-age=60",
    },
  });
}
