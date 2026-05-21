export const TASK_STATUSES = ["pending", "processing", "success", "failed"] as const;

export type TaskStatus = (typeof TASK_STATUSES)[number];

export const TASK_TYPES = [
  "preprocess",
  "analyze",
  "template",
  "gap_analysis",
  "generate",
  "timeline_plan",
  "evaluate",
  "render",
] as const;

export type TaskType = (typeof TASK_TYPES)[number];
