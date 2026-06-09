import { z } from "zod";

const durationRangeSchema = z.object({
  minMs: z.number().int().nonnegative(),
  maxMs: z.number().int().nonnegative(),
});

export const structureTemplateHookSchema = z.object({
  hookType: z.string().trim().min(1),
  goal: z.string().trim().min(1),
  mechanism: z.string().trim().min(1),
  durationMsRange: durationRangeSchema,
  mustKeep: z.array(z.string().trim().min(1)).min(1),
});

export const structureTemplateSegmentSchema = z.object({
  index: z.number().int().positive(),
  label: z.string().trim().min(1),
  structuralPurpose: z.string().trim().min(1),
  summary: z.string().trim().min(1),
  durationMsRange: durationRangeSchema,
  informationGoal: z.string().trim().min(1),
  suggestedVisualTypes: z.array(z.string().trim().min(1)).min(1),
  requiredSlotIds: z.array(z.string().trim().min(1)).min(1),
  transitionRule: z.string().trim().min(1),
});

export const structureTemplateRhythmSchema = z.object({
  pace: z.string().trim().min(1),
  beatPattern: z.string().trim().min(1),
  notes: z.array(z.string().trim().min(1)).min(1),
});

export const structureTemplateSellingPointFlowSchema = z.object({
  strategy: z.string().trim().min(1),
  steps: z.array(z.string().trim().min(1)).min(1),
  revealOrder: z.array(z.string().trim().min(1)).min(1),
});

export const structureTemplateCtaSchema = z.object({
  present: z.boolean(),
  ctaType: z.string().trim().min(1),
  placement: z.string().trim().min(1),
  triggerCondition: z.string().trim().min(1),
  mustKeep: z.array(z.string().trim().min(1)).default([]),
});

export const structureTemplatePackagingStyleSchema = z.object({
  subtitleDensity: z.string().trim().min(1),
  emotionTone: z.string().trim().min(1),
  transitionStyle: z.string().trim().min(1),
  visualStyle: z.string().trim().min(1),
  packagingNotes: z.array(z.string().trim().min(1)).min(1),
});

export const structureTemplateMaterialSlotSchema = z.object({
  slotId: z.string().trim().min(1),
  slotName: z.string().trim().min(1),
  role: z.string().trim().min(1),
  description: z.string().trim().min(1),
  required: z.boolean(),
  preferredAssetTypes: z.array(z.string().trim().min(1)).min(1),
  coveredBySegmentIndexes: z.array(z.number().int().positive()).min(1),
});

export const structureTemplateAdaptationRulesSchema = z.object({
  mustKeep: z.array(z.string().trim().min(1)).min(1),
  shouldKeep: z.array(z.string().trim().min(1)).default([]),
  canAdapt: z.array(z.string().trim().min(1)).min(1),
  avoid: z.array(z.string().trim().min(1)).min(1),
});

export const structureTemplateSourceAnalysisRefSchema = z.object({
  projectId: z.string().trim().min(1),
  referenceVideoId: z.string().trim().min(1),
  analysisResultId: z.string().trim().min(1),
});

export const structureTemplateCoreSchema = z.object({
  name: z.string().trim().min(1),
  summary: z.string().trim().min(1),
  templateType: z.string().trim().min(1),
  applicableScenarios: z.array(z.string().trim().min(1)).min(1),
  hookTemplate: structureTemplateHookSchema,
  segmentTemplates: z.array(structureTemplateSegmentSchema).min(1),
  rhythmTemplate: structureTemplateRhythmSchema,
  sellingPointFlowTemplate: structureTemplateSellingPointFlowSchema,
  ctaTemplate: structureTemplateCtaSchema,
  packagingStyleTemplate: structureTemplatePackagingStyleSchema,
  materialSlots: z.array(structureTemplateMaterialSlotSchema).min(1),
  adaptationRules: structureTemplateAdaptationRulesSchema,
});

export const structureTemplateSchema = structureTemplateCoreSchema.extend({
  sourceAnalysisRef: structureTemplateSourceAnalysisRefSchema,
});

export type StructureTemplateCorePayload = z.infer<typeof structureTemplateCoreSchema>;
export type StructureTemplatePayload = z.infer<typeof structureTemplateSchema>;
