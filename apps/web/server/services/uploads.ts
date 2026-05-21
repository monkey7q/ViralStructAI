import { AssetType } from "@attentioncut/shared";
import { promises as fs } from "node:fs";
import path from "node:path";
import { db } from "@/server/db";

function getStorageRoot() {
  return path.resolve(process.cwd(), process.env.STORAGE_DIR || "storage");
}

function sanitizeFileName(fileName: string) {
  return fileName.replace(/[<>:\"/\\|?*\u0000-\u001F]/g, "_");
}

async function ensureDirectory(dirPath: string) {
  await fs.mkdir(dirPath, { recursive: true });
}

async function writeFileToProjectDir(
  projectId: string,
  bucket: "reference-videos" | "user-assets",
  file: File,
) {
  const root = getStorageRoot();
  const dirPath = path.join(root, "projects", projectId, bucket);
  await ensureDirectory(dirPath);

  const fileName = sanitizeFileName(file.name || `${bucket}.bin`);
  const storedFileName = `${Date.now()}-${fileName}`;
  const absolutePath = path.join(dirPath, storedFileName);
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
