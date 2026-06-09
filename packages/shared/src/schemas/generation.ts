import { z } from "zod";

export const generationGapHandlingStatusSchema = z.enum([
  "direct",
  "adapted",
  "supplemented",
  "unresolved",
]);

export const generationGapHandlingMethodSchema = z.enum([
  "reuse_existing_asset",
  "structure_downgrade",
  "subtitle_voiceover_fill",
  "packaging_fill",
  "aigc_or_reshoot_needed",
]);

export const generationGapHandlingSchema = z.object({
  status: generationGapHandlingStatusSchema,
  method: generationGapHandlingMethodSchema,
  notes: z.array(z.string().trim().min(1)).default([]),
});

export const generationSegmentSchema = z.object({
  index: z.number().int().positive(),
  templateSegmentLabel: z.string().trim().min(1),
  objective: z.string().trim().min(1),
  selectedAssetIds: z.array(z.string().trim().min(1)).default([]),
  scriptDraft: z.string().trim().min(1),
  visualPlan: z.string().trim().min(1),
  gapHandling: generationGapHandlingSchema,
  confidence: z.string().trim().min(1),
});

export const generationCtaPlanSchema = z.object({
  scriptDraft: z.string().trim().min(1),
  presentation: z.string().trim().min(1),
  selectedAssetIds: z.array(z.string().trim().min(1)).default([]),
});

export const generationPackagingPlanSchema = z.object({
  subtitleStyle: z.string().trim().min(1),
  transitionStyle: z.string().trim().min(1),
  emotionTone: z.string().trim().min(1),
  ctaPresentation: z.string().trim().min(1),
  notes: z.array(z.string().trim().min(1)).default([]),
});

export const generationVersionCoreSchema = z.object({
  versionType: z.string().trim().min(1),
  summary: z.string().trim().min(1),
  generationStrategy: z.string().trim().min(1),
  segments: z.array(generationSegmentSchema).min(1),
  ctaPlan: generationCtaPlanSchema,
  packagingPlan: generationPackagingPlanSchema,
  gapResolutionSummary: z.string().trim().min(1),
  risks: z.array(z.string().trim().min(1)).default([]),
});

export const generationVersionSchema = generationVersionCoreSchema.extend({
  projectId: z.string().trim().min(1),
  templateId: z.string().trim().min(1),
  sourceAssetIds: z.array(z.string().trim().min(1)).default([]),
});

export type GenerationVersionCorePayload = z.infer<typeof generationVersionCoreSchema>;
export type GenerationVersionPayload = z.infer<typeof generationVersionSchema>;
