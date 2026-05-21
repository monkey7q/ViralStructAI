import { AssetType } from "@attentioncut/shared";
import { promises as fs } from "node:fs";
import { db } from "@/server/db";
import {
  ensureDirectory,
  getReferenceVideosDir,
  getUserAssetsDir,
  sanitizeFileName,
} from "@/server/utils/storage";

async function writeFileToProjectDir(
  projectId: string,
  bucket: "reference-videos" | "user-assets",
  file: File,
) {
  const dirPath =
    bucket === "reference-videos"
      ? getReferenceVideosDir(projectId)
      : getUserAssetsDir(projectId);
  await ensureDirectory(dirPath);

  const fileName = sanitizeFileName(file.name || `${bucket}.bin`);
  const storedFileName = `${Date.now()}-${fileName}`;
  const absolutePath = `${dirPath}\\${storedFileName}`;
  const buffer = Buffer.from(await file.arrayBuffer());

  await fs.writeFile(absolutePath, buffer);

  return {
    filePath: absolutePath,
    fileName,
    fileSize: buffer.byteLength,
    mimeType: file.type || "application/octet-stream",
  };
}

function inferAssetType(file: File): AssetType {
  if (file.type.startsWith("video/")) {
    return AssetType.VIDEO;
  }

  if (file.type.startsWith("image/")) {
    return AssetType.IMAGE;
  }

  return AssetType.TEXT;
}

async function assertProjectExists(projectId: string) {
  const project = await db.project.findUnique({ where: { id: projectId } });

  if (!project) {
    throw new Error("PROJECT_NOT_FOUND");
  }
}

export async function createReferenceVideo(projectId: string, file: File) {
  await assertProjectExists(projectId);
  const stored = await writeFileToProjectDir(projectId, "reference-videos", file);

  return db.referenceVideo.create({
    data: {
      projectId,
      fileName: stored.fileName,
      filePath: stored.filePath,
      mimeType: stored.mimeType,
      fileSize: BigInt(stored.fileSize),
      status: "uploaded",
      preprocessStatus: "pending",
    },
  });
}

export async function createUserAsset(projectId: string, file: File) {
  await assertProjectExists(projectId);
  const stored = await writeFileToProjectDir(projectId, "user-assets", file);

  return db.userAsset.create({
    data: {
      projectId,
      fileName: stored.fileName,
      filePath: stored.filePath,
      mimeType: stored.mimeType,
      fileSize: BigInt(stored.fileSize),
      assetType: inferAssetType(file),
      status: "uploaded",
      preprocessStatus: "pending",
    },
  });
}

export async function listReferenceVideos(projectId: string) {
  return db.referenceVideo.findMany({
    where: { projectId },
    orderBy: { createdAt: "desc" },
  });
}

export async function listUserAssets(projectId: string) {
  return db.userAsset.findMany({
    where: { projectId },
    orderBy: { createdAt: "desc" },
  });
}

export async function getReferenceVideoById(projectId: string, referenceVideoId: string) {
  return db.referenceVideo.findFirst({
    where: { id: referenceVideoId, projectId },
  });
}

export async function getUserAssetById(projectId: string, assetId: string) {
  return db.userAsset.findFirst({
    where: { id: assetId, projectId },
  });
}
