import { promises as fs } from "node:fs";
import path from "node:path";

export function getStorageRoot() {
  return path.resolve(process.cwd(), process.env.STORAGE_DIR || "storage");
}

export async function ensureDirectory(dirPath: string) {
  await fs.mkdir(dirPath, { recursive: true });
}

export function getProjectStorageDir(projectId: string) {
  return path.join(getStorageRoot(), "projects", projectId);
}

export function getReferenceVideosDir(projectId: string) {
  return path.join(getProjectStorageDir(projectId), "reference-videos");
}

export function getUserAssetsDir(projectId: string) {
  return path.join(getProjectStorageDir(projectId), "user-assets");
}

export function getDerivedRootDir(projectId: string) {
  return path.join(getProjectStorageDir(projectId), "derived");
}

export function getReferenceVideoDerivedDir(projectId: string, referenceVideoId: string) {
  return path.join(
    getDerivedRootDir(projectId),
    "reference-videos",
    referenceVideoId,
  );
}

export function getReferenceVideoAnalysisDir(projectId: string, referenceVideoId: string) {
  return path.join(getReferenceVideoDerivedDir(projectId, referenceVideoId), "analysis");
}

export function getReferenceVideoTemplateDir(projectId: string, referenceVideoId: string) {
  return path.join(getReferenceVideoDerivedDir(projectId, referenceVideoId), "template");
}

export function getReferenceVideoGapAnalysisDir(projectId: string, referenceVideoId: string) {
  return path.join(getReferenceVideoDerivedDir(projectId, referenceVideoId), "gap-analysis");
}

export function getReferenceVideoGenerationDir(projectId: string, referenceVideoId: string) {
  return path.join(getReferenceVideoDerivedDir(projectId, referenceVideoId), "generation");
}

export function getReferenceVideoComparisonDir(projectId: string, referenceVideoId: string) {
  return path.join(getReferenceVideoDerivedDir(projectId, referenceVideoId), "comparison");
}

export function getReferenceVideoEvaluationDir(projectId: string, referenceVideoId: string) {
  return path.join(getReferenceVideoDerivedDir(projectId, referenceVideoId), "evaluation");
}

export function getReferenceVideoTimelineDir(projectId: string, referenceVideoId: string) {
  return path.join(getReferenceVideoDerivedDir(projectId, referenceVideoId), "timeline");
}

export function getUserAssetDerivedDir(projectId: string, assetId: string) {
  return path.join(getDerivedRootDir(projectId), "user-assets", assetId);
}

export function getUserAssetUnderstandingDir(projectId: string, assetId: string) {
  return path.join(getUserAssetDerivedDir(projectId, assetId), "understanding");
}

export function sanitizeFileName(fileName: string) {
  return fileName.replace(/[<>:\"/\\|?*\u0000-\u001F]/g, "_");
}
