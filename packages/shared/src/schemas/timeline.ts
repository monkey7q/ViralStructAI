import { z } from "zod";
import { generationGapHandlingSchema } from "./generation";

export const timelineEditableFieldSchema = z.enum([
  "segment_order",
  "segment_duration",
  "segment_asset",
  "segment_script",
  "cta_position",
  "cta_script",
]);

export const timelineEditableActionSchema = z.object({
  action: timelineEditableFieldSchema,
  enabled: z.boolean(),
  note: z.string().trim().min(1),
});

export const timelineRenderHintsSchema = z.object({
  subtitleStyle: z.string().trim().min(1),
  transitionStyle: z.string().trim().min(1),
  emotionTone: z.string().trim().min(1),
  ctaPresentation: z.string().trim().min(1),
  notes: z.array(z.string().trim().min(1)).default([]),
});

export const timelineSegmentSchema = z.object({
  index: z.number().int().positive(),
  label: z.string().trim().min(1),
  startMs: z.number().int().min(0),
  durationMs: z.number().int().positive(),
  assetId: z.string().trim().min(1).nullable(),
  sourceStartMs: z.number().int().min(0).default(0),
  sourceDurationMs: z.number().int().positive(),
  emphasis: z.enum(["hook", "pain", "demo", "benefit", "cta", "neutral"]).default("neutral"),
  subtitleLines: z.array(z.string().trim().min(1)).min(1),
  scriptDraft: z.string().trim().min(1),
  visualPlan: z.string().trim().min(1),
  gapHandling: generationGapHandlingSchema,
  editable: z.boolean(),
});

export const timelineCtaPlacementSchema = z.object({
  startMs: z.number().int().min(0),
  durationMs: z.number().int().positive(),
  scriptDraft: z.string().trim().min(1),
  presentation: z.string().trim().min(1),
  assetId: z.string().trim().min(1).nullable(),
});

export const timelinePlanCoreSchema = z.object({
  summary: z.string().trim().min(1),
  totalDurationMs: z.number().int().positive(),
  timelineSegments: z.array(timelineSegmentSchema).min(1),
  ctaPlacement: timelineCtaPlacementSchema,
  editableActions: z.array(timelineEditableActionSchema).min(1),
  renderHints: timelineRenderHintsSchema,
});

export const timelinePlanSchema = timelinePlanCoreSchema.extend({
  projectId: z.string().trim().min(1),
  templateId: z.string().trim().min(1),
  generationVersionId: z.string().trim().min(1),
});

export type TimelinePlanCorePayload = z.infer<typeof timelinePlanCoreSchema>;
export type TimelinePlanPayload = z.infer<typeof timelinePlanSchema>;
