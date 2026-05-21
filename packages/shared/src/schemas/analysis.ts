import { z } from "zod";

export const analysisHookSchema = z.object({
  type: z.string().trim().min(1),
  summary: z.string().trim().min(1),
  strength: z.string().trim().min(1),
  reason: z.string().trim().min(1),
  startTime: z.number().int().nonnegative().nullable().optional(),
  endTime: z.number().int().nonnegative().nullable().optional(),
});

export const analysisSegmentSchema = z.object({
  index: z.number().int().positive(),
  title: z.string().trim().min(1),
  summary: z.string().trim().min(1),
  purpose: z.string().trim().min(1),
  startMs: z.number().int().nonnegative().nullable().optional(),
  endMs: z.number().int().nonnegative().nullable().optional(),
  visualCues: z.array(z.string().trim().min(1)).default([]),
});

export const analysisCtaSchema = z.object({
  present: z.boolean(),
  summary: z.string().trim().min(1),
  text: z.string().trim().optional(),
  startMs: z.number().int().nonnegative().nullable().optional(),
  endMs: z.number().int().nonnegative().nullable().optional(),
});

export const analysisPackagingStyleSchema = z.object({
  summary: z.string().trim().min(1),
  subtitleDensity: z.string().trim().min(1),
  emotionTone: z.string().trim().min(1),
  transitionStyle: z.string().trim().min(1),
  visualStyle: z.string().trim().min(1),
});

export const analysisRhythmSchema = z.object({
  summary: z.string().trim().min(1),
});

export const analysisSellingPointFlowSchema = z.object({
  summary: z.string().trim().min(1),
  steps: z.array(z.string().trim().min(1)).default([]),
});

export const analysisDirectorNotesSchema = z.object({
  summary: z.string().trim().min(1),
  recommendations: z.array(z.string().trim().min(1)).default([]),
});

export const analysisResultSchema = z.object({
  summary: z.string().trim().min(1),
  hook: analysisHookSchema,
  segments: z.array(analysisSegmentSchema).min(1),
  rhythm: analysisRhythmSchema,
  sellingPointFlow: analysisSellingPointFlowSchema,
  cta: analysisCtaSchema,
  packagingStyle: analysisPackagingStyleSchema,
  directorNotes: analysisDirectorNotesSchema,
});

export type AnalysisResultPayload = z.infer<typeof analysisResultSchema>;
