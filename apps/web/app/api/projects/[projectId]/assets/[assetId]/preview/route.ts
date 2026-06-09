import path from "node:path";
import { promises as fs } from "node:fs";
import { NextResponse } from "next/server";
import { getUserAssetDerivedDir } from "@/server/utils/storage";
import { getUserAssetById } from "@/server/services/uploads";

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

async function resolvePreviewFilePath(projectId: string, assetId: string) {
  const asset = await getUserAssetById(projectId, assetId);

  if (!asset) {
    return null;
  }

  if (asset.assetType === "image") {
    return {
      filePath: asset.filePath,
      mimeType: inferMimeType(asset.filePath, asset.mimeType),
    };
  }

  const manifestPath = path.join(getUserAssetDerivedDir(projectId, assetId), "manifest.json");
  try {
    const manifest = JSON.parse(await fs.readFile(manifestPath, "utf8")) as {
      frames?: Array<{ filePath?: string }>;
    };
    const firstFramePath = manifest.frames?.find(
      (frame) => typeof frame?.filePath === "string" && frame.filePath,
    )?.filePath;

    if (!firstFramePath) {
      return null;
    }

    return {
      filePath: firstFramePath,
      mimeType: inferMimeType(firstFramePath, "image/jpeg"),
    };
  } catch {
    return null;
  }
}

export async function GET(
  _request: Request,
  context: { params: Promise<{ projectId: string; assetId: string }> },
) {
  const { projectId, assetId } = await context.params;
  const preview = await resolvePreviewFilePath(projectId, assetId);

  if (!preview) {
    return NextResponse.json(
      { ok: false, error: { code: "NOT_FOUND", message: "asset preview not found" } },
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
