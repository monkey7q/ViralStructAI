import { z } from "zod";

export const evaluationScoreSchema = z.object({
  score: z.number().int().min(1).max(5),
  reason: z.string().trim().min(1),
});

export const evaluationDimensionScoresSchema = z.object({
  templateFaithfulness: evaluationScoreSchema,
  assetUtilization: evaluationScoreSchema,
  gapHandling: evaluationScoreSchema,
  ctaEffectiveness: evaluationScoreSchema,
  executionRisk: evaluationScoreSchema,
});

export const evaluationResultCoreSchema = z.object({
  summary: z.string().trim().min(1),
  dimensionScores: evaluationDimensionScoresSchema,
  strengths: z.array(z.string().trim().min(1)).min(1),
  weaknesses: z.array(z.string().trim().min(1)).min(1),
  recommendations: z.array(z.string().trim().min(1)).min(1),
  overallJudgement: z.string().trim().min(1),
});

export const evaluationResultSchema = evaluationResultCoreSchema.extend({
  projectId: z.string().trim().min(1),
  templateId: z.string().trim().min(1),
  generationVersionId: z.string().trim().min(1),
});

export type EvaluationResultCorePayload = z.infer<typeof evaluationResultCoreSchema>;
export type EvaluationResultPayload = z.infer<typeof evaluationResultSchema>;
