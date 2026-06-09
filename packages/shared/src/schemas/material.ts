import { z } from "zod";

export const assetUnderstandingCapabilitySchema = z.enum([
  "hook",
  "pain_point",
  "product_show",
  "demo_explanation",
  "cta_support",
]);

export const assetUnderstandingSchema = z.object({
  assetId: z.string().trim().min(1),
  projectId: z.string().trim().min(1),
  summary: z.string().trim().min(1),
  contentType: z.string().trim().min(1),
  speakingPresence: z.string().trim().min(1),
  productPresence: z.string().trim().min(1),
  humanPresence: z.string().trim().min(1),
  detectedCapabilities: z.array(assetUnderstandingCapabilitySchema).min(1),
  usableSlotTypes: z.array(z.string().trim().min(1)).min(1),
  limitations: z.array(z.string().trim().min(1)).default([]),
});

export const gapSlotCoverageStatusSchema = z.enum(["covered", "partial", "missing"]);
export const gapImpactLevelSchema = z.enum(["high", "medium", "low"]);

export const materialGapSlotCoverageSchema = z.object({
  slotId: z.string().trim().min(1),
  coverageStatus: gapSlotCoverageStatusSchema,
  matchedAssetIds: z.array(z.string().trim().min(1)).default([]),
  reason: z.string().trim().min(1),
  impact: gapImpactLevelSchema,
  suggestions: z.array(z.string().trim().min(1)).default([]),
});

export const materialGapAnalysisSchema = z.object({
  projectId: z.string().trim().min(1),
  templateId: z.string().trim().min(1),
  summary: z.string().trim().min(1),
  coveredSlots: z.array(z.string().trim().min(1)).default([]),
  partialSlots: z.array(z.string().trim().min(1)).default([]),
  missingSlots: z.array(z.string().trim().min(1)).default([]),
  slotCoverage: z.array(materialGapSlotCoverageSchema).min(1),
  fillSuggestions: z.array(z.string().trim().min(1)).default([]),
});

export type AssetUnderstandingPayload = z.infer<typeof assetUnderstandingSchema>;
export type MaterialGapAnalysisPayload = z.infer<typeof materialGapAnalysisSchema>;
