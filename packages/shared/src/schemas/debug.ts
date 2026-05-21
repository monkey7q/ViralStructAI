import { z } from "zod";

export const debugReferenceAudioTranscriptSchema = z.object({
  projectId: z.string().trim().min(1),
  referenceVideoId: z.string().trim().min(1),
});

export const debugReferenceVisualSummarySchema = z.object({
  projectId: z.string().trim().min(1),
  referenceVideoId: z.string().trim().min(1),
  maxFrames: z.number().int().min(1).max(6).optional(),
});

export type DebugReferenceAudioTranscriptInput = z.infer<
  typeof debugReferenceAudioTranscriptSchema
>;

export type DebugReferenceVisualSummaryInput = z.infer<
  typeof debugReferenceVisualSummarySchema
>;
