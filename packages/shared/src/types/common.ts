import type { AssetType } from "../constants/assets";
import type { TaskStatus, TaskType } from "../constants/tasks";

export type Id = string;

export type UploadResource = {
  id: Id;
  projectId: Id;
  fileName: string;
  filePath: string;
  mimeType: string;
  fileSize: string;
  status: string;
  createdAt: string;
  updatedAt: string;
};

export type ReferenceVideoRecord = UploadResource & {
  durationMs?: number | null;
  width?: number | null;
  height?: number | null;
  fps?: number | null;
};

export type UserAssetRecord = UploadResource & {
  assetType: AssetType;
  durationMs?: number | null;
  width?: number | null;
  height?: number | null;
};

export type TaskRecord = {
  id: Id;
  projectId: Id;
  type: TaskType;
  status: TaskStatus;
  stage?: string | null;
  message?: string | null;
  referenceVideoId?: Id | null;
  userAssetId?: Id | null;
  createdAt: string;
  updatedAt: string;
  startedAt?: string | null;
  finishedAt?: string | null;
};
