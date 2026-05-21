import type { AssetType } from "../constants/assets";
import type {
  PreprocessArtifactType,
  PreprocessSourceType,
  PreprocessStatus,
} from "../constants/preprocess";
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
  hasAudio?: boolean | null;
  videoCodec?: string | null;
  audioCodec?: string | null;
  bitRate?: number | null;
  rotation?: number | null;
  aspectRatio?: string | null;
  containerFormat?: string | null;
  preprocessStatus: PreprocessStatus;
};

export type UserAssetRecord = UploadResource & {
  assetType: AssetType;
  durationMs?: number | null;
  width?: number | null;
  height?: number | null;
  fps?: number | null;
  hasAudio?: boolean | null;
  videoCodec?: string | null;
  audioCodec?: string | null;
  bitRate?: number | null;
  rotation?: number | null;
  aspectRatio?: string | null;
  containerFormat?: string | null;
  preprocessStatus: PreprocessStatus;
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

export type PreprocessArtifactRecord = {
  id: Id;
  projectId: Id;
  sourceType: PreprocessSourceType;
  sourceId: Id;
  artifactType: PreprocessArtifactType;
  filePath: string;
  status: string;
  createdAt: string;
  updatedAt: string;
};

export type AnalysisResultRecord = {
  id: Id;
  projectId: Id;
  referenceVideoId: Id;
  status: string;
  summary: string;
  hook: unknown;
  segments: unknown[];
  rhythm: unknown;
  sellingPointFlow: unknown;
  cta: unknown;
  packagingStyle: unknown;
  directorNotes: unknown;
  transcriptPath?: string | null;
  visualSummaryPath?: string | null;
  analysisResultPath?: string | null;
  rawModelOutputPath?: string | null;
  createdAt: string;
  updatedAt: string;
};
