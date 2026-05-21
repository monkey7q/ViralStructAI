export const PREPROCESS_STATUSES = [
  "pending",
  "processing",
  "ready",
  "failed",
] as const;

export type PreprocessStatus = (typeof PREPROCESS_STATUSES)[number];

export const PREPROCESS_SOURCE_TYPES = [
  "referenceVideo",
  "userAsset",
] as const;

export type PreprocessSourceType = (typeof PREPROCESS_SOURCE_TYPES)[number];

export const PREPROCESS_ARTIFACT_TYPES = [
  "metadata",
  "frames",
  "audio",
  "manifest",
] as const;

export type PreprocessArtifactType = (typeof PREPROCESS_ARTIFACT_TYPES)[number];
