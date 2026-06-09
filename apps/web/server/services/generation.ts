import {
  generationVersionSchema,
  materialGapAnalysisSchema,
} from "@attentioncut/shared";
import path from "node:path";
import { promises as fs } from "node:fs";
import { db } from "@/server/db";
import { callDoubaoChat, callDoubaoTextViaPythonSdk } from "@/server/clients/doubao";
import { getReferenceVideoTemplate } from "@/server/services/template";
import {
  getMaterialGapAnalysis,
  getUserAssetUnderstanding,
} from "@/server/services/material";
import { readPrompt } from "@/server/utils/prompts";
import {
  ensureDirectory,
  getReferenceVideoGenerationDir,
  sanitizeFileName,
} from "@/server/utils/storage";

const SINGLE_GENERATION_VERSION_TYPE = "single_version_v1";

const GENERATION_STRATEGY_PRESETS = {
  balanced: {
    key: "balanced",
    versionType: "balanced_v1",
    guidance:
      "Stay close to the template structure while making only moderate adaptations for missing slots.",
  },
  reuse_first: {
    key: "reuse_first",
    versionType: "reuse_first_v1",
    guidance:
      "Maximize reuse of existing assets, prefer structure downgrade over creating new demands, and keep supplementation light.",
  },
  conversion_first: {
    key: "conversion_first",
    versionType: "conversion_first_v1",
    guidance:
      "Prioritize hook sharpness, selling-point clarity, and CTA conversion strength, even if that requires more subtitle, voiceover, or packaging supplementation.",
  },
} as const;

const DEFAULT_MULTI_GENERATION_STRATEGIES = [
  GENERATION_STRATEGY_PRESETS.balanced.key,
  GENERATION_STRATEGY_PRESETS.reuse_first.key,
  GENERATION_STRATEGY_PRESETS.conversion_first.key,
] as const;

type MultiGenerationStrategyKey = keyof typeof GENERATION_STRATEGY_PRESETS;

type GenerationStrategyPreset = {
  key: string;
  versionType: string;
  guidance: string;
};

async function writeJsonFile(filePath: string, data: unknown) {
  await fs.writeFile(filePath, `${JSON.stringify(data, null, 2)}\n`, "utf8");
}

function safeParseStoredJson<T>(value: string | null | undefined, fallback: T) {
  if (!value) {
    return fallback;
  }
  try {
    return JSON.parse(value) as T;
  } catch {
    return fallback;
  }
}

function getSingleGenerationPreset(): GenerationStrategyPreset {
  return {
    key: "single_version",
    versionType: SINGLE_GENERATION_VERSION_TYPE,
    guidance:
      "Generate the strongest single transfer version for the current template and assets. Keep the result balanced and executable.",
  };
}

function getMultiGenerationPreset(strategyKey: MultiGenerationStrategyKey): GenerationStrategyPreset {
  return GENERATION_STRATEGY_PRESETS[strategyKey];
}

function getArtifactStem(versionType: string) {
  return sanitizeFileName(versionType.toLowerCase().replace(/\s+/g, "-"));
}

function shouldFallbackFromPythonSdk(error: unknown) {
  return (
    error instanceof Error &&
    (error.message.includes("DOUBAO_FETCH_ERROR") ||
      error.message.includes("ModuleNotFoundError") ||
      error.message.includes("volcenginesdkarkruntime"))
  );
}

async function updateTask(
  taskId: string,
  data: {
    status?: string;
    stage?: string | null;
    message?: string | null;
    startedAt?: Date | null;
    finishedAt?: Date | null;
  },
) {
  await db.task.update({
    where: { id: taskId },
    data,
  });
}

function extractJsonObjectText(rawText: string) {
  const trimmed = rawText.trim();
  const fencedMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)\s*```/i);
  if (fencedMatch?.[1]?.trim()) {
    return fencedMatch[1].trim();
  }
  const firstBrace = trimmed.indexOf("{");
  const lastBrace = trimmed.lastIndexOf("}");
  if (firstBrace >= 0 && lastBrace > firstBrace) {
    return trimmed.slice(firstBrace, lastBrace + 1);
  }
  return trimmed;
}

function toStringArray(value: unknown) {
  if (Array.isArray(value)) {
    return value
      .filter((entry): entry is string | number => typeof entry === "string" || typeof entry === "number")
      .map((entry) => String(entry).trim())
      .filter(Boolean);
  }

  if (typeof value === "string" && value.trim()) {
    return [value.trim()];
  }

  return [];
}

function normalizeGenerationCandidate(value: unknown): unknown {
  if (!value || typeof value !== "object") {
    return value;
  }

  const candidate = structuredClone(value) as Record<string, unknown>;

  if (!candidate.generationStrategy && typeof candidate.strategy === "string") {
    candidate.generationStrategy = candidate.strategy;
  }

  if (!candidate.gapResolutionSummary && typeof candidate.gapSummary === "string") {
    candidate.gapResolutionSummary = candidate.gapSummary;
  }

  if (!candidate.ctaPlan && candidate.cta && typeof candidate.cta === "object") {
    candidate.ctaPlan = candidate.cta;
  }

  if (!candidate.packagingPlan && candidate.packaging && typeof candidate.packaging === "object") {
    candidate.packagingPlan = candidate.packaging;
  }

  candidate.risks = toStringArray(candidate.risks);

  if (candidate.ctaPlan && typeof candidate.ctaPlan === "object") {
    const ctaPlan = candidate.ctaPlan as Record<string, unknown>;
    if (!ctaPlan.scriptDraft && typeof ctaPlan.script === "string") {
      ctaPlan.scriptDraft = ctaPlan.script;
    }
    if (!ctaPlan.presentation && typeof ctaPlan.visualPlan === "string") {
      ctaPlan.presentation = ctaPlan.visualPlan;
    }
    ctaPlan.selectedAssetIds = toStringArray(ctaPlan.selectedAssetIds);
  }

  if (candidate.packagingPlan && typeof candidate.packagingPlan === "object") {
    const packagingPlan = candidate.packagingPlan as Record<string, unknown>;
    if (!packagingPlan.subtitleStyle && typeof packagingPlan.subtitle === "string") {
      packagingPlan.subtitleStyle = packagingPlan.subtitle;
    }
    if (!packagingPlan.ctaPresentation && typeof packagingPlan.cta === "string") {
      packagingPlan.ctaPresentation = packagingPlan.cta;
    }
    packagingPlan.notes = toStringArray(packagingPlan.notes);
  }

  if (Array.isArray(candidate.segments)) {
    candidate.segments = candidate.segments.map((segment, index) => {
      if (!segment || typeof segment !== "object") {
        return segment;
      }

      const record = segment as Record<string, unknown>;

      if (typeof record.index === "string") {
        const parsed = Number.parseInt(record.index, 10);
        record.index = Number.isFinite(parsed) ? parsed : index + 1;
      } else if (typeof record.index !== "number") {
        record.index = index + 1;
      }

      if (!record.templateSegmentLabel && typeof record.templateSegment === "string") {
        record.templateSegmentLabel = record.templateSegment;
      }
      if (!record.templateSegmentLabel && typeof record.label === "string") {
        record.templateSegmentLabel = record.label;
      }
      if (!record.objective && typeof record.purpose === "string") {
        record.objective = record.purpose;
      }
      if (!record.scriptDraft && typeof record.script === "string") {
        record.scriptDraft = record.script;
      }
      if (!record.visualPlan && typeof record.visuals === "string") {
        record.visualPlan = record.visuals;
      }
      if (!record.visualPlan && typeof record.shotPlan === "string") {
        record.visualPlan = record.shotPlan;
      }

      record.selectedAssetIds = toStringArray(record.selectedAssetIds);

      if (typeof record.confidence === "number") {
        record.confidence = String(record.confidence);
      } else if (!record.confidence) {
        record.confidence = "medium";
      }

      if (typeof record.gapHandling === "string" && record.gapHandling.trim()) {
        record.gapHandling = {
          status: "adapted",
          method: "structure_downgrade",
          notes: [record.gapHandling.trim()],
        };
      }

      if (record.gapHandling && typeof record.gapHandling === "object") {
        const gapHandling = record.gapHandling as Record<string, unknown>;
        if (!gapHandling.status || typeof gapHandling.status !== "string") {
          gapHandling.status = "adapted";
        }
        if (!gapHandling.method || typeof gapHandling.method !== "string") {
          gapHandling.method = "structure_downgrade";
        }
        gapHandling.notes = toStringArray(gapHandling.notes);
      }

      return record;
    });
  }

  return candidate;
}

function parseGenerationVersion(rawText: string, projectId: string, templateId: string, sourceAssetIds: string[]) {
  let parsed: unknown;
  try {
    parsed = JSON.parse(extractJsonObjectText(rawText));
  } catch {
    throw new Error("GENERATION_VERSION_PARSE_ERROR");
  }

  if (!parsed || typeof parsed !== "object") {
    throw new Error("GENERATION_VERSION_PARSE_ERROR");
  }

  try {
    return generationVersionSchema.parse({
      ...(normalizeGenerationCandidate(parsed) as Record<string, unknown>),
      projectId,
      templateId,
      sourceAssetIds,
    });
  } catch {
    throw new Error("GENERATION_VERSION_PARSE_ERROR");
  }
}

function inferGapHandlingMethod(coverageStatus: string | undefined, strategyKey: string) {
  if (coverageStatus === "covered") return "reuse_existing_asset" as const;
  if (coverageStatus === "partial") {
    return strategyKey === "conversion_first"
      ? "subtitle_voiceover_fill"
      : "structure_downgrade";
  }
  return strategyKey === "conversion_first"
    ? "packaging_fill"
    : strategyKey === "reuse_first"
      ? "structure_downgrade"
      : "subtitle_voiceover_fill";
}

function inferGapHandlingStatus(coverageStatus: string | undefined) {
  if (coverageStatus === "covered") return "direct" as const;
  if (coverageStatus === "partial") return "adapted" as const;
  return "supplemented" as const;
}

function buildHeuristicGenerationVersion(input: {
  projectId: string;
  templateId: string;
  strategyPreset: GenerationStrategyPreset;
  structureTemplate: {
    summary: string;
    segmentTemplates: Array<{
      index: number;
      label: string;
      structuralPurpose: string;
      requiredSlotIds: string[];
    }>;
    ctaTemplate?: {
      placement?: string;
      ctaType?: string;
    } | null;
    packagingStyleTemplate?: {
      subtitleDensity?: string;
      transitionStyle?: string;
      emotionTone?: string;
    } | null;
  };
  gapAnalysis: {
    slotCoverage: Array<{
      slotId: string;
      coverageStatus: "covered" | "partial" | "missing";
      matchedAssetIds: string[];
      reason: string;
      suggestions: string[];
    }>;
    summary: string;
  };
  sourceAssetIds: string[];
}) {
  const slotMap = new Map(
    input.gapAnalysis.slotCoverage.map((slot) => [slot.slotId, slot] as const),
  );

  const segments = input.structureTemplate.segmentTemplates.map((segment) => {
    const linkedSlots = segment.requiredSlotIds
      .map((slotId) => slotMap.get(slotId))
      .filter(Boolean);
    const selectedAssetIds = Array.from(
      new Set(linkedSlots.flatMap((slot) => slot?.matchedAssetIds ?? [])),
    );
    const hasMissing = linkedSlots.some((slot) => slot?.coverageStatus === "missing");
    const hasPartial = linkedSlots.some((slot) => slot?.coverageStatus === "partial");
    const coverageStatus = hasMissing ? "missing" : hasPartial ? "partial" : "covered";
    const gapMethod = inferGapHandlingMethod(coverageStatus, input.strategyPreset.key);
    const gapStatus = inferGapHandlingStatus(coverageStatus);

    const scriptDraft =
      gapStatus === "direct"
        ? `沿用“${segment.label}”的原始结构目的，围绕现有素材直接输出对应表达。`
        : gapStatus === "adapted"
          ? `保留“${segment.label}”的核心目标，但对表达强度做轻量降级，并用字幕或口播补齐信息。`
          : `“${segment.label}”存在素材缺口，需通过${gapMethod === "packaging_fill" ? "包装强化" : gapMethod === "subtitle_voiceover_fill" ? "字幕/口播补齐" : "结构降级"}完成可执行版本。`;

    const visualPlan =
      selectedAssetIds.length > 0
        ? `优先复用已匹配素材镜头，并围绕“${segment.structuralPurpose}”做节奏和包装调整。`
        : `当前无直接匹配素材，建议以保守结构迁移为主，减少对新镜头的依赖。`;

    return {
      index: segment.index,
      templateSegmentLabel: segment.label,
      objective: segment.structuralPurpose,
      selectedAssetIds,
      scriptDraft,
      visualPlan,
      gapHandling: {
        status: gapStatus,
        method: gapMethod,
        notes: linkedSlots.flatMap((slot) => slot?.suggestions?.slice(0, 1) ?? []),
      },
      confidence: gapStatus === "direct" ? "high" : gapStatus === "adapted" ? "medium" : "medium",
    };
  });

  const risks = input.gapAnalysis.slotCoverage
    .filter((slot) => slot.coverageStatus !== "covered")
    .slice(0, 3)
    .map((slot) => `槽位 ${slot.slotId} 仍存在${slot.coverageStatus === "missing" ? "明显缺口" : "部分缺口"}，可能影响生成表现稳定性。`);

  const summary =
    input.strategyPreset.key === "balanced"
      ? "该版本以结构稳定和可执行落地为优先，尽量在现有素材基础上完成平衡迁移。"
      : input.strategyPreset.key === "reuse_first"
        ? "该版本优先复用现有素材，以更低补充成本完成迁移生成。"
        : "该版本优先强化转化表达，在必要位置通过补充包装提升输出力度。";

  const generationStrategy =
    input.strategyPreset.key === "balanced"
      ? "平衡迁移策略"
      : input.strategyPreset.key === "reuse_first"
        ? "复用优先策略"
        : "转化优先策略";

  const gapResolutionSummary =
    risks.length === 0
      ? "当前关键槽位均已具备可执行承接素材，生成阶段以轻量适配为主。"
      : "当前版本已尽量用现有素材承接模板结构，剩余缺口通过结构降级、字幕口播或包装强化方式补齐。";

  return generationVersionSchema.parse({
    projectId: input.projectId,
    templateId: input.templateId,
    versionType: input.strategyPreset.versionType,
    summary,
    generationStrategy,
    segments,
    ctaPlan: {
      scriptDraft: "结尾延续当前版本主叙事，明确引导用户完成关注、点击或进入后续转化动作。",
      presentation: input.structureTemplate.ctaTemplate?.placement ?? "将 CTA 放在收尾段，保持自然露出。",
      selectedAssetIds: input.sourceAssetIds.slice(0, 1),
    },
    packagingPlan: {
      subtitleStyle: input.structureTemplate.packagingStyleTemplate?.subtitleDensity ?? "简洁字幕",
      transitionStyle: input.structureTemplate.packagingStyleTemplate?.transitionStyle ?? "自然转场",
      emotionTone: input.structureTemplate.packagingStyleTemplate?.emotionTone ?? "贴近日常表达",
      ctaPresentation: input.structureTemplate.ctaTemplate?.ctaType ?? "自然转化引导",
      notes: [
        "全片优先保持结构清晰，避免为了补缺口而过度堆叠信息。",
      ],
    },
    gapResolutionSummary,
    risks,
    sourceAssetIds: input.sourceAssetIds,
  });
}

async function buildGenerationVersion(input: {
  projectId: string;
  referenceVideoId: string;
  strategyPreset: GenerationStrategyPreset;
}) {
  const structureTemplate = await getReferenceVideoTemplate(
    input.projectId,
    input.referenceVideoId,
  );
  if (!structureTemplate || structureTemplate.status !== "ready") {
    throw new Error("STRUCTURE_TEMPLATE_NOT_FOUND");
  }

  const gapAnalysis = await getMaterialGapAnalysis(input.projectId, input.referenceVideoId);
  if (!gapAnalysis || gapAnalysis.status !== "ready") {
    throw new Error("MATERIAL_GAP_ANALYSIS_NOT_FOUND");
  }

  const sourceAssetIds = gapAnalysis.sourceAssetIds ?? [];
  const assetUnderstandings = [];

  for (const assetId of sourceAssetIds) {
    const understanding = await getUserAssetUnderstanding(input.projectId, assetId);
    if (understanding && understanding.status === "ready") {
      assetUnderstandings.push(understanding);
    }
  }

  const promptTemplate = await readPrompt(
    path.join("generation", "generation-version-v1.txt"),
  );

  const gapPayload = materialGapAnalysisSchema.parse({
    projectId: gapAnalysis.projectId,
    templateId: gapAnalysis.templateId,
    summary: gapAnalysis.summary,
    coveredSlots: gapAnalysis.coveredSlots,
    partialSlots: gapAnalysis.partialSlots,
    missingSlots: gapAnalysis.missingSlots,
    slotCoverage: gapAnalysis.slotCoverage,
    fillSuggestions: gapAnalysis.fillSuggestions,
  });

  const userContent = [
    promptTemplate.trim(),
    `Project id: ${input.projectId}.`,
    `Reference video id: ${input.referenceVideoId}.`,
    `Generation strategy key: ${input.strategyPreset.key}.`,
    `Generation strategy guidance: ${input.strategyPreset.guidance}`,
    `Return versionType exactly as "${input.strategyPreset.versionType}".`,
    `StructureTemplate JSON: ${JSON.stringify({
      name: structureTemplate.name,
      summary: structureTemplate.summary,
      templateType: structureTemplate.templateType,
      hookTemplate: structureTemplate.hookTemplate,
      segmentTemplates: (Array.isArray(structureTemplate.segmentTemplates)
        ? structureTemplate.segmentTemplates
        : []
      ).map((segment) => {
        const value = segment as {
          index: number;
          label: string;
          structuralPurpose: string;
          informationGoal: string;
          requiredSlotIds: string[];
        };

        return {
          index: value.index,
          label: value.label,
          structuralPurpose: value.structuralPurpose,
          informationGoal: value.informationGoal,
          requiredSlotIds: value.requiredSlotIds,
        };
      }),
      ctaTemplate: structureTemplate.ctaTemplate,
      packagingStyleTemplate: structureTemplate.packagingStyleTemplate,
      materialSlots: structureTemplate.materialSlots,
      adaptationRules: structureTemplate.adaptationRules,
    })}`,
    `MaterialGapAnalysis JSON: ${JSON.stringify(gapPayload)}`,
    `AssetUnderstanding JSON: ${JSON.stringify(assetUnderstandings.map((item) => ({
      assetId: item.assetId,
      summary: item.summary,
      contentType: item.contentType,
      speakingPresence: item.speakingPresence,
      productPresence: item.productPresence,
      humanPresence: item.humanPresence,
      detectedCapabilities: item.detectedCapabilities,
      usableSlotTypes: item.usableSlotTypes,
      limitations: item.limitations,
    })))} `,
  ].join("\n\n");

  try {
    let modelResult: { text: string; rawResponse: unknown };
    try {
      modelResult = await callDoubaoTextViaPythonSdk({
        systemPrompt:
          "你是一名短视频迁移生成规划助手。请只返回符合要求的合法 JSON，且所有可读文本内容使用简体中文。",
        userContent,
        timeoutMs: 90000,
      });
    } catch (error) {
      if (!shouldFallbackFromPythonSdk(error)) {
        throw error;
      }

      const fallbackResult = await callDoubaoChat([
        {
          role: "system",
          content:
            "你是一名短视频迁移生成规划助手。请只返回符合要求的合法 JSON，且所有可读文本内容使用简体中文。",
        },
        {
          role: "user",
          content: userContent,
        },
      ]);

      modelResult = {
        text:
          fallbackResult.parsed?.choices?.[0]?.message?.content?.trim() ??
          fallbackResult.rawText.trim(),
        rawResponse: fallbackResult.parsed ?? fallbackResult.rawText,
      };
    }

    let generationVersion;
    try {
      generationVersion = parseGenerationVersion(
        modelResult.text.trim(),
        input.projectId,
        structureTemplate.id,
        sourceAssetIds,
      );
    } catch (error) {
      if (error instanceof Error && error.message === "GENERATION_VERSION_PARSE_ERROR") {
        const normalizePrompt = await readPrompt(
          path.join("generation", "generation-version-normalize-v1.txt"),
        );

        let normalizeResult: { text: string; rawResponse: unknown };
        try {
          normalizeResult = await callDoubaoTextViaPythonSdk({
            systemPrompt: normalizePrompt.trim(),
            userContent: modelResult.text.trim(),
            timeoutMs: 60000,
          });
        } catch (normalizeError) {
          if (!shouldFallbackFromPythonSdk(normalizeError)) {
            throw normalizeError;
          }

          const fallbackResult = await callDoubaoChat([
            {
              role: "system",
              content: normalizePrompt.trim(),
            },
            {
              role: "user",
              content: modelResult.text.trim(),
            },
          ]);

          normalizeResult = {
            text:
              fallbackResult.parsed?.choices?.[0]?.message?.content?.trim() ??
              fallbackResult.rawText.trim(),
            rawResponse: fallbackResult.parsed ?? fallbackResult.rawText,
          };
        }

        generationVersion = parseGenerationVersion(
          normalizeResult.text.trim(),
          input.projectId,
          structureTemplate.id,
          sourceAssetIds,
        );

        generationVersion = {
          ...generationVersion,
          versionType: input.strategyPreset.versionType,
        };

        return {
          structureTemplate,
          generationVersion,
          rawResponse: {
            response: modelResult.rawResponse,
            normalizedResponse: normalizeResult.rawResponse,
          },
        };
      }

      throw error;
    }

    generationVersion = {
      ...generationVersion,
      versionType: input.strategyPreset.versionType,
    };

    return {
      structureTemplate,
      generationVersion,
      rawResponse: modelResult.rawResponse,
    };
  } catch (error) {
    if (
      !(error instanceof Error) ||
      (!error.message.includes("DOUBAO_FETCH_ERROR") &&
        !error.message.includes("DOUBAO_HTTP_ERROR") &&
        error.message !== "GENERATION_VERSION_PARSE_ERROR")
    ) {
      throw error;
    }

    return {
      structureTemplate,
      generationVersion: buildHeuristicGenerationVersion({
        projectId: input.projectId,
        templateId: structureTemplate.id,
        strategyPreset: input.strategyPreset,
        structureTemplate: {
          summary: structureTemplate.summary,
          segmentTemplates: (Array.isArray(structureTemplate.segmentTemplates)
            ? structureTemplate.segmentTemplates
            : []
          ).map((segment) => {
            const value = segment as {
              index: number;
              label: string;
              structuralPurpose: string;
              requiredSlotIds: string[];
            };
            return {
              index: value.index,
              label: value.label,
              structuralPurpose: value.structuralPurpose,
              requiredSlotIds: value.requiredSlotIds,
            };
          }),
          ctaTemplate: structureTemplate.ctaTemplate as
            | { placement?: string; ctaType?: string }
            | null
            | undefined,
          packagingStyleTemplate: structureTemplate.packagingStyleTemplate as
            | { subtitleDensity?: string; transitionStyle?: string; emotionTone?: string }
            | null
            | undefined,
        },
        gapAnalysis: {
          slotCoverage: gapPayload.slotCoverage,
          summary: gapPayload.summary,
        },
        sourceAssetIds,
      }),
      rawResponse: {
        fallback: "heuristic_generation_version",
        reason: error.message,
      },
    };
  }
}

async function handleGenerationFailure(input: {
  taskId: string;
  error: unknown;
  projectId: string;
  structureTemplateId: string | null;
  versionType?: string;
}) {
  const message = input.error instanceof Error ? input.error.message : "generation failed";

  if (input.structureTemplateId) {
    await db.generationVersion.create({
      data: {
        projectId: input.projectId,
        structureTemplateId: input.structureTemplateId,
        versionType: input.versionType ?? SINGLE_GENERATION_VERSION_TYPE,
        status: "failed",
        summary: "",
        generationStrategy: "",
        gapResolutionSummary: "",
      },
    });
  }

  await updateTask(input.taskId, {
    status: "failed",
    finishedAt: new Date(),
    message,
  });
}

async function persistGenerationVersion(input: {
  projectId: string;
  referenceVideoId: string;
  strategyPreset: GenerationStrategyPreset;
}) {
  const result = await buildGenerationVersion(input);
  const generationDir = getReferenceVideoGenerationDir(
    input.projectId,
    input.referenceVideoId,
  );
  await ensureDirectory(generationDir);
  const artifactStem = getArtifactStem(result.generationVersion.versionType);
  const generationPath = path.join(generationDir, `${artifactStem}.generation-version.json`);
  const rawModelOutputPath = path.join(generationDir, `${artifactStem}.raw-model-output.json`);

  await writeJsonFile(generationPath, result.generationVersion);
  await writeJsonFile(rawModelOutputPath, {
    response: result.rawResponse,
  });

  const stored = await db.generationVersion.create({
    data: {
      projectId: input.projectId,
      structureTemplateId: result.structureTemplate.id,
      versionType: result.generationVersion.versionType,
      status: "ready",
      summary: result.generationVersion.summary,
      generationStrategy: result.generationVersion.generationStrategy,
      segmentsJson: JSON.stringify(result.generationVersion.segments),
      ctaPlanJson: JSON.stringify(result.generationVersion.ctaPlan),
      packagingPlanJson: JSON.stringify(result.generationVersion.packagingPlan),
      gapResolutionSummary: result.generationVersion.gapResolutionSummary,
      risksJson: JSON.stringify(result.generationVersion.risks),
      sourceAssetIdsJson: JSON.stringify(result.generationVersion.sourceAssetIds),
      generationPath,
      rawModelOutputPath,
    },
  });

  return stored;
}

async function runGenerationVersion(input: {
  taskId: string;
  projectId: string;
  referenceVideoId: string;
  strategyPreset: GenerationStrategyPreset;
}) {
  await updateTask(input.taskId, {
    status: "processing",
    stage: "generation_planning",
    startedAt: new Date(),
    message: `building generation version: ${input.strategyPreset.key}`,
  });

  await updateTask(input.taskId, {
    stage: "persisting",
    message: `writing generation artifacts: ${input.strategyPreset.versionType}`,
  });

  const stored = await persistGenerationVersion(input);

  await updateTask(input.taskId, {
    status: "success",
    stage: "persisting",
    finishedAt: new Date(),
    message: `generation version completed: ${input.strategyPreset.versionType}`,
  });

  return stored;
}

async function runGenerationVersionsBatch(input: {
  taskId: string;
  projectId: string;
  referenceVideoId: string;
  strategyPresets: GenerationStrategyPreset[];
}) {
  await updateTask(input.taskId, {
    status: "processing",
    stage: "generation_planning",
    startedAt: new Date(),
    message: `building ${input.strategyPresets.length} generation versions`,
  });

  const createdVersionIds: string[] = [];
  const failedStrategies: string[] = [];

  for (const strategyPreset of input.strategyPresets) {
    await updateTask(input.taskId, {
      stage: "generation_planning",
      message: `building generation version: ${strategyPreset.key}`,
    });

    try {
      const stored = await persistGenerationVersion({
        projectId: input.projectId,
        referenceVideoId: input.referenceVideoId,
        strategyPreset,
      });
      createdVersionIds.push(stored.id);
    } catch {
      failedStrategies.push(strategyPreset.key);
    }
  }

  if (createdVersionIds.length === 0) {
    throw new Error("GENERATION_BATCH_EMPTY");
  }

  await updateTask(input.taskId, {
    status: "success",
    stage: "persisting",
    finishedAt: new Date(),
    message:
      failedStrategies.length > 0
        ? `generated ${createdVersionIds.length} versions; failed: ${failedStrategies.join(", ")}`
        : `generated ${createdVersionIds.length} versions`,
  });

  return {
    createdVersionIds,
    failedStrategies,
  };
}

function mapGenerationVersionRecord(record: {
  id: string;
  projectId: string;
  structureTemplateId: string;
  versionType: string;
  status: string;
  summary: string;
  generationStrategy: string;
  segmentsJson: string | null;
  ctaPlanJson: string | null;
  packagingPlanJson: string | null;
  gapResolutionSummary: string;
  risksJson: string | null;
  sourceAssetIdsJson: string | null;
  generationPath: string | null;
  rawModelOutputPath: string | null;
  createdAt: Date;
  updatedAt: Date;
}) {
  return {
    id: record.id,
    projectId: record.projectId,
    templateId: record.structureTemplateId,
    versionType: record.versionType,
    status: record.status,
    summary: record.summary,
    generationStrategy: record.generationStrategy,
    segments: safeParseStoredJson(record.segmentsJson, []),
    ctaPlan: safeParseStoredJson(record.ctaPlanJson, null),
    packagingPlan: safeParseStoredJson(record.packagingPlanJson, null),
    gapResolutionSummary: record.gapResolutionSummary,
    risks: safeParseStoredJson(record.risksJson, []),
    sourceAssetIds: safeParseStoredJson(record.sourceAssetIdsJson, []),
    generationPath: record.generationPath,
    rawModelOutputPath: record.rawModelOutputPath,
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
  };
}

export function normalizeGenerationVersionRecord(record: {
  id: string;
  projectId: string;
  structureTemplateId: string;
  versionType: string;
  status: string;
  summary: string;
  generationStrategy: string;
  segmentsJson: string | null;
  ctaPlanJson: string | null;
  packagingPlanJson: string | null;
  gapResolutionSummary: string;
  risksJson: string | null;
  sourceAssetIdsJson: string | null;
  generationPath: string | null;
  rawModelOutputPath: string | null;
  createdAt: Date;
  updatedAt: Date;
}) {
  return mapGenerationVersionRecord(record);
}

export async function triggerGenerationVersion(projectId: string, referenceVideoId: string) {
  const structureTemplate = await getReferenceVideoTemplate(projectId, referenceVideoId);

  if (!structureTemplate || structureTemplate.status !== "ready") {
    throw new Error("STRUCTURE_TEMPLATE_NOT_FOUND");
  }

  const task = await db.task.create({
    data: {
      projectId,
      type: "generate",
      status: "pending",
      stage: "generation_planning",
      message: "queued for generation version",
      referenceVideoId,
    },
  });

  void runGenerationVersion({
    taskId: task.id,
    projectId,
    referenceVideoId,
    strategyPreset: getSingleGenerationPreset(),
  }).catch(async (error) => {
    await handleGenerationFailure({
      taskId: task.id,
      error,
      projectId,
      structureTemplateId: structureTemplate.id,
      versionType: SINGLE_GENERATION_VERSION_TYPE,
    });
  });

  return task;
}

export function getSupportedMultiGenerationStrategies() {
  return DEFAULT_MULTI_GENERATION_STRATEGIES.map((strategyKey) => ({
    key: strategyKey,
    versionType: GENERATION_STRATEGY_PRESETS[strategyKey].versionType,
    guidance: GENERATION_STRATEGY_PRESETS[strategyKey].guidance,
  }));
}

export async function triggerMultiGenerationVersions(
  projectId: string,
  referenceVideoId: string,
  strategyKeys: MultiGenerationStrategyKey[] = [...DEFAULT_MULTI_GENERATION_STRATEGIES],
) {
  const structureTemplate = await getReferenceVideoTemplate(projectId, referenceVideoId);

  if (!structureTemplate || structureTemplate.status !== "ready") {
    throw new Error("STRUCTURE_TEMPLATE_NOT_FOUND");
  }

  const uniqueStrategyKeys = Array.from(new Set(strategyKeys));
  const strategyPresets = uniqueStrategyKeys.map((strategyKey) =>
    getMultiGenerationPreset(strategyKey),
  );

  const task = await db.task.create({
    data: {
      projectId,
      type: "generate_versions",
      status: "pending",
      stage: "generation_planning",
      message: `queued ${strategyPresets.length} generation versions`,
      referenceVideoId,
    },
  });

  void runGenerationVersionsBatch({
    taskId: task.id,
    projectId,
    referenceVideoId,
    strategyPresets,
  }).catch(async (error) => {
    await updateTask(task.id, {
      status: "failed",
      finishedAt: new Date(),
      message: error instanceof Error ? error.message : "multi generation failed",
    });
  });

  return task;
}

export async function getLatestGenerationVersion(projectId: string, referenceVideoId: string) {
  const structureTemplate = await getReferenceVideoTemplate(projectId, referenceVideoId);

  if (!structureTemplate) {
    return null;
  }

  let record = await db.generationVersion.findFirst({
    where: {
      projectId,
      structureTemplateId: structureTemplate.id,
      versionType: SINGLE_GENERATION_VERSION_TYPE,
      status: "ready",
    },
    orderBy: { createdAt: "desc" },
  });

  if (!record) {
    record = await db.generationVersion.findFirst({
      where: {
        projectId,
        structureTemplateId: structureTemplate.id,
        status: "ready",
      },
      orderBy: { createdAt: "desc" },
    });
  }

  if (!record) {
    record = await db.generationVersion.findFirst({
      where: {
        projectId,
        structureTemplateId: structureTemplate.id,
        versionType: SINGLE_GENERATION_VERSION_TYPE,
      },
      orderBy: { createdAt: "desc" },
    });
  }

  return record ? mapGenerationVersionRecord(record) : null;
}

export async function listGenerationVersions(projectId: string, referenceVideoId: string) {
  const structureTemplate = await getReferenceVideoTemplate(projectId, referenceVideoId);

  if (!structureTemplate) {
    return [];
  }

  const records = await db.generationVersion.findMany({
    where: {
      projectId,
      structureTemplateId: structureTemplate.id,
    },
    orderBy: [{ createdAt: "desc" }, { versionType: "asc" }],
  });

  return records.map(mapGenerationVersionRecord);
}

export async function getLatestGenerationVersionArtifacts(projectId: string, referenceVideoId: string) {
  const structureTemplate = await getReferenceVideoTemplate(projectId, referenceVideoId);

  if (!structureTemplate) {
    return null;
  }

  let record = await db.generationVersion.findFirst({
    where: {
      projectId,
      structureTemplateId: structureTemplate.id,
      versionType: SINGLE_GENERATION_VERSION_TYPE,
      status: "ready",
    },
    orderBy: { createdAt: "desc" },
    select: {
      generationPath: true,
      rawModelOutputPath: true,
      sourceAssetIdsJson: true,
    },
  });

  if (!record) {
    record = await db.generationVersion.findFirst({
      where: {
        projectId,
        structureTemplateId: structureTemplate.id,
        status: "ready",
      },
      orderBy: { createdAt: "desc" },
      select: {
        generationPath: true,
        rawModelOutputPath: true,
        sourceAssetIdsJson: true,
      },
    });
  }

  if (!record) {
    record = await db.generationVersion.findFirst({
      where: {
        projectId,
        structureTemplateId: structureTemplate.id,
        versionType: SINGLE_GENERATION_VERSION_TYPE,
      },
      orderBy: { createdAt: "desc" },
      select: {
        generationPath: true,
        rawModelOutputPath: true,
        sourceAssetIdsJson: true,
      },
    });
  }

  if (!record) {
    return null;
  }

  return {
    generationPath: record.generationPath,
    rawModelOutputPath: record.rawModelOutputPath,
    sourceAssetIds: safeParseStoredJson(record.sourceAssetIdsJson, []),
  };
}

export async function listGenerationVersionArtifacts(projectId: string, referenceVideoId: string) {
  const structureTemplate = await getReferenceVideoTemplate(projectId, referenceVideoId);

  if (!structureTemplate) {
    return [];
  }

  const records = await db.generationVersion.findMany({
    where: {
      projectId,
      structureTemplateId: structureTemplate.id,
    },
    orderBy: { createdAt: "desc" },
    select: {
      versionType: true,
      status: true,
      generationPath: true,
      rawModelOutputPath: true,
      sourceAssetIdsJson: true,
      createdAt: true,
      updatedAt: true,
    },
  });

  return records.map((record) => ({
    versionType: record.versionType,
    status: record.status,
    generationPath: record.generationPath,
    rawModelOutputPath: record.rawModelOutputPath,
    sourceAssetIds: safeParseStoredJson(record.sourceAssetIdsJson, []),
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
  }));
}

export async function getLatestReadyGenerationVersion(projectId: string, referenceVideoId: string) {
  const structureTemplate = await getReferenceVideoTemplate(projectId, referenceVideoId);

  if (!structureTemplate) {
    return null;
  }

  const record = await db.generationVersion.findFirst({
    where: {
      projectId,
      structureTemplateId: structureTemplate.id,
      status: "ready",
    },
    orderBy: { createdAt: "desc" },
  });

  return record ? mapGenerationVersionRecord(record) : null;
}

export async function getGenerationVersionById(projectId: string, generationVersionId: string) {
  const record = await db.generationVersion.findFirst({
    where: {
      id: generationVersionId,
      projectId,
    },
  });

  return record ? mapGenerationVersionRecord(record) : null;
}
