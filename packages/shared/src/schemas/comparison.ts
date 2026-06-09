import { z } from "zod";

export const versionComparisonDimensionSchema = z.object({
  templateFaithfulness: z.string().trim().min(1),
  assetReuseLevel: z.string().trim().min(1),
  supplementationLevel: z.string().trim().min(1),
  ctaAggressiveness: z.string().trim().min(1),
  executionRisk: z.string().trim().min(1),
});

export const versionComparisonVersionSummarySchema = z.object({
  versionId: z.string().trim().min(1),
  versionType: z.string().trim().min(1),
  strategySummary: z.string().trim().min(1),
  strengths: z.array(z.string().trim().min(1)).min(1),
  tradeoffs: z.array(z.string().trim().min(1)).min(1),
  bestFor: z.array(z.string().trim().min(1)).min(1),
});

export const versionComparisonCoreSchema = z.object({
  summary: z.string().trim().min(1),
  dimensions: versionComparisonDimensionSchema,
  versionSummaries: z.array(versionComparisonVersionSummarySchema).min(2),
  recommendedScenarios: z.array(z.string().trim().min(1)).min(1),
  selectionNotes: z.string().trim().min(1),
});

export const versionComparisonSchema = versionComparisonCoreSchema.extend({
  projectId: z.string().trim().min(1),
  templateId: z.string().trim().min(1),
  versionIds: z.array(z.string().trim().min(1)).min(2),
});

export type VersionComparisonCorePayload = z.infer<typeof versionComparisonCoreSchema>;
export type VersionComparisonPayload = z.infer<typeof versionComparisonSchema>;
