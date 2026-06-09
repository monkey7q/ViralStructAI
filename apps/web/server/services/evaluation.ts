import {
  evaluationResultSchema,
  materialGapAnalysisSchema,
  structureTemplateSchema,
} from "@attentioncut/shared";
import path from "node:path";
import { promises as fs } from "node:fs";
import { db } from "@/server/db";
import { callDoubaoTextViaPythonSdk } from "@/server/clients/doubao";
import { getLatestReadyGenerationVersion } from "@/server/services/generation";
import { getMaterialGapAnalysis } from "@/server/services/material";
import { getReferenceVideoTemplate } from "@/server/services/template";
import { readPrompt } from "@/server/utils/prompts";
import {
  ensureDirectory,
  getReferenceVideoEvaluationDir,
} from "@/server/utils/storage";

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

function normalizeScore(value: unknown) {
  if (typeof value === "number" && Number.isFinite(value)) {
    return Math.max(1, Math.min(5, Math.round(value)));
  }
  if (typeof value === "string") {
    const parsed = Number.parseInt(value, 10);
    if (Number.isFinite(parsed)) {
      return Math.max(1, Math.min(5, parsed));
    }
  }
  return 3;
}

function normalizeEvaluationCandidate(value: unknown): unknown {
  if (!value || typeof value !== "object") {
    return value;
  }

  const candidate = structuredClone(value) as Record<string, unknown>;

  if (!candidate.dimensionScores && candidate.scores && typeof candidate.scores === "object") {
    candidate.dimensionScores = candidate.scores;
  }

  candidate.strengths = toStringArray(candidate.strengths);
  candidate.weaknesses = toStringArray(candidate.weaknesses);
  candidate.recommendations = toStringArray(candidate.recommendations);

  if (candidate.dimensionScores && typeof candidate.dimensionScores === "object") {
    const dimensionScores = candidate.dimensionScores as Record<string, unknown>;

    if (!dimensionScores.assetUtilization && dimensionScores.assetReuse) {
      dimensionScores.assetUtilization = dimensionScores.assetReuse;
    }
    if (!dimensionScores.gapHandling && dimensionScores.supplementation) {
      dimensionScores.gapHandling = dimensionScores.supplementation;
    }
    if (!dimensionScores.ctaEffectiveness && dimensionScores.ctaStrength) {
      dimensionScores.ctaEffectiveness = dimensionScores.ctaStrength;
    }
    if (!dimensionScores.executionRisk && dimensionScores.risk) {
      dimensionScores.executionRisk = dimensionScores.risk;
    }

    for (const key of [
      "templateFaithfulness",
      "assetUtilization",
      "gapHandling",
      "ctaEffectiveness",
      "executionRisk",
    ]) {
      const current = dimensionScores[key];
      if (typeof current === "string" || typeof current === "number") {
        dimensionScores[key] = {
          score: normalizeScore(current),
          reason: typeof current === "string" ? current : "",
        };
      } else if (current && typeof current === "object") {
        const scoreObject = current as Record<string, unknown>;
        scoreObject.score = normalizeScore(scoreObject.score);
        if (typeof scoreObject.reason !== "string") {
          scoreObject.reason = "";
        }
      }
    }
  }

  return candidate;
}

function parseEvaluationResult(
  rawText: string,
  projectId: string,
  templateId: string,
  generationVersionId: string,
) {
  let parsed: unknown;
  try {
    parsed = JSON.parse(extractJsonObjectText(rawText));
  } catch {
    throw new Error("EVALUATION_RESULT_PARSE_ERROR");
  }

  if (!parsed || typeof parsed !== "object") {
    throw new Error("EVALUATION_RESULT_PARSE_ERROR");
  }

  try {
    return evaluationResultSchema.parse({
      ...(normalizeEvaluationCandidate(parsed) as Record<string, unknown>),
      projectId,
      templateId,
      generationVersionId,
    });
  } catch {
    throw new Error("EVALUATION_RESULT_PARSE_ERROR");
  }
}

async function buildEvaluationResult(input: {
  projectId: string;
  referenceVideoId: string;
}) {
  const structureTemplate = await getReferenceVideoTemplate(input.projectId, input.referenceVideoId);
  if (!structureTemplate || structureTemplate.status !== "ready") {
    throw new Error("STRUCTURE_TEMPLATE_NOT_FOUND");
  }

  const gapAnalysis = await getMaterialGapAnalysis(input.projectId, input.referenceVideoId);
  if (!gapAnalysis || gapAnalysis.status !== "ready") {
    throw new Error("MATERIAL_GAP_ANALYSIS_NOT_FOUND");
  }

  const generationVersion = await getLatestReadyGenerationVersion(
    input.projectId,
    input.referenceVideoId,
  );
  if (!generationVersion || generationVersion.status !== "ready") {
    throw new Error("GENERATION_VERSION_NOT_FOUND");
  }

  const promptTemplate = await readPrompt(path.join("evaluation", "evaluation-result-v1.txt"));

  const templatePayload = structureTemplateSchema.parse({
    name: structureTemplate.name,
    summary: structureTemplate.summary,
    templateType: structureTemplate.templateType,
    applicableScenarios: structureTemplate.applicableScenarios,
    hookTemplate: structureTemplate.hookTemplate,
    segmentTemplates: structureTemplate.segmentTemplates,
    rhythmTemplate: structureTemplate.rhythmTemplate,
    sellingPointFlowTemplate: structureTemplate.sellingPointFlowTemplate,
    ctaTemplate: structureTemplate.ctaTemplate,
    packagingStyleTemplate: structureTemplate.packagingStyleTemplate,
    materialSlots: structureTemplate.materialSlots,
    adaptationRules: structureTemplate.adaptationRules,
    sourceAnalysisRef: structureTemplate.sourceAnalysisRef,
  });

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
    `StructureTemplate JSON: ${JSON.stringify(templatePayload)}`,
    `MaterialGapAnalysis JSON: ${JSON.stringify(gapPayload)}`,
    `GenerationVersion JSON: ${JSON.stringify({
      id: generationVersion.id,
      versionType: generationVersion.versionType,
      summary: generationVersion.summary,
      generationStrategy: generationVersion.generationStrategy,
      segments: generationVersion.segments,
      ctaPlan: generationVersion.ctaPlan,
      packagingPlan: generationVersion.packagingPlan,
      gapResolutionSummary: generationVersion.gapResolutionSummary,
      risks: generationVersion.risks,
      sourceAssetIds: generationVersion.sourceAssetIds,
    })}`,
  ].join("\n\n");

  const modelResult = await callDoubaoTextViaPythonSdk({
    systemPrompt:
      "You are a short-video generation evaluation assistant. Return only valid JSON matching the requested schema.",
    userContent,
    timeoutMs: 90000,
  });

  let evaluationResult;
  try {
    evaluationResult = parseEvaluationResult(
      modelResult.text.trim(),
      input.projectId,
      structureTemplate.id,
      generationVersion.id,
    );
  } catch (error) {
    if (error instanceof Error && error.message === "EVALUATION_RESULT_PARSE_ERROR") {
      const normalizePrompt = await readPrompt(
        path.join("evaluation", "evaluation-result-normalize-v1.txt"),
      );
      const normalizeResult = await callDoubaoTextViaPythonSdk({
        systemPrompt: normalizePrompt.trim(),
        userContent: modelResult.text.trim(),
        timeoutMs: 60000,
      });

      evaluationResult = parseEvaluationResult(
        normalizeResult.text.trim(),
        input.projectId,
        structureTemplate.id,
        generationVersion.id,
      );

      return {
        structureTemplate,
        generationVersion,
        evaluationResult,
        rawResponse: {
          response: modelResult.rawResponse,
          normalizedResponse: normalizeResult.rawResponse,
        },
      };
    }

    throw error;
  }

  return {
    structureTemplate,
    generationVersion,
    evaluationResult,
    rawResponse: modelResult.rawResponse,
  };
}

async function handleEvaluationFailure(input: {
  taskId: string;
  error: unknown;
  projectId: string;
  structureTemplateId: string | null;
  generationVersionId: string | null;
}) {
  const message = input.error instanceof Error ? input.error.message : "evaluation failed";

  if (input.structureTemplateId && input.generationVersionId) {
    await db.evaluationResult.upsert({
      where: { generationVersionId: input.generationVersionId },
      create: {
        projectId: input.projectId,
        structureTemplateId: input.structureTemplateId,
        generationVersionId: input.generationVersionId,
        status: "failed",
        summary: "",
        overallJudgement: "",
      },
      update: {
        status: "failed",
        summary: "",
        dimensionScoresJson: null,
        strengthsJson: null,
        weaknessesJson: null,
        recommendationsJson: null,
        overallJudgement: "",
        evaluationPath: null,
        rawModelOutputPath: null,
      },
    });
  }

  await updateTask(input.taskId, {
    status: "failed",
    finishedAt: new Date(),
    message,
  });
}

async function runEvaluation(input: {
  taskId: string;
  projectId: string;
  referenceVideoId: string;
}) {
  await updateTask(input.taskId, {
    status: "processing",
    stage: "evaluation",
    startedAt: new Date(),
    message: "building evaluation result",
  });

  const result = await buildEvaluationResult(input);

  await updateTask(input.taskId, {
    stage: "persisting",
    message: "writing evaluation artifacts",
  });

  const evaluationDir = getReferenceVideoEvaluationDir(input.projectId, input.referenceVideoId);
  await ensureDirectory(evaluationDir);
  const evaluationPath = path.join(evaluationDir, "evaluation-result.json");
  const rawModelOutputPath = path.join(evaluationDir, "raw-model-output.json");

  await writeJsonFile(evaluationPath, result.evaluationResult);
  await writeJsonFile(rawModelOutputPath, {
    response: result.rawResponse,
    generationVersionId: result.generationVersion.id,
  });

  await db.evaluationResult.upsert({
    where: { generationVersionId: result.generationVersion.id },
    create: {
      projectId: input.projectId,
      structureTemplateId: result.structureTemplate.id,
      generationVersionId: result.generationVersion.id,
      status: "ready",
      summary: result.evaluationResult.summary,
      dimensionScoresJson: JSON.stringify(result.evaluationResult.dimensionScores),
      strengthsJson: JSON.stringify(result.evaluationResult.strengths),
      weaknessesJson: JSON.stringify(result.evaluationResult.weaknesses),
      recommendationsJson: JSON.stringify(result.evaluationResult.recommendations),
      overallJudgement: result.evaluationResult.overallJudgement,
      evaluationPath,
      rawModelOutputPath,
    },
    update: {
      status: "ready",
      summary: result.evaluationResult.summary,
      dimensionScoresJson: JSON.stringify(result.evaluationResult.dimensionScores),
      strengthsJson: JSON.stringify(result.evaluationResult.strengths),
      weaknessesJson: JSON.stringify(result.evaluationResult.weaknesses),
      recommendationsJson: JSON.stringify(result.evaluationResult.recommendations),
      overallJudgement: result.evaluationResult.overallJudgement,
      evaluationPath,
      rawModelOutputPath,
    },
  });

  await updateTask(input.taskId, {
    status: "success",
    stage: "persisting",
    finishedAt: new Date(),
    message: "evaluation completed",
  });
}

function mapEvaluationResultRecord(record: {
  id: string;
  projectId: string;
  structureTemplateId: string;
  generationVersionId: string;
  status: string;
  summary: string;
  dimensionScoresJson: string | null;
  strengthsJson: string | null;
  weaknessesJson: string | null;
  recommendationsJson: string | null;
  overallJudgement: string;
  evaluationPath: string | null;
  rawModelOutputPath: string | null;
  createdAt: Date;
  updatedAt: Date;
}) {
  return {
    id: record.id,
    projectId: record.projectId,
    templateId: record.structureTemplateId,
    generationVersionId: record.generationVersionId,
    status: record.status,
    summary: record.summary,
    dimensionScores: safeParseStoredJson(record.dimensionScoresJson, null),
    strengths: safeParseStoredJson(record.strengthsJson, []),
    weaknesses: safeParseStoredJson(record.weaknessesJson, []),
    recommendations: safeParseStoredJson(record.recommendationsJson, []),
    overallJudgement: record.overallJudgement,
    evaluationPath: record.evaluationPath,
    rawModelOutputPath: record.rawModelOutputPath,
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
  };
}

export async function triggerEvaluation(projectId: string, referenceVideoId: string) {
  const structureTemplate = await getReferenceVideoTemplate(projectId, referenceVideoId);
  if (!structureTemplate || structureTemplate.status !== "ready") {
    throw new Error("STRUCTURE_TEMPLATE_NOT_FOUND");
  }

  const generationVersion = await getLatestReadyGenerationVersion(projectId, referenceVideoId);
  if (!generationVersion || generationVersion.status !== "ready") {
    throw new Error("GENERATION_VERSION_NOT_FOUND");
  }

  const task = await db.task.create({
    data: {
      projectId,
      type: "evaluate",
      status: "pending",
      stage: "evaluation",
      message: "queued for evaluation",
      referenceVideoId,
    },
  });

  void runEvaluation({
    taskId: task.id,
    projectId,
    referenceVideoId,
  }).catch(async (error) => {
    await handleEvaluationFailure({
      taskId: task.id,
      error,
      projectId,
      structureTemplateId: structureTemplate.id,
      generationVersionId: generationVersion.id,
    });
  });

  return task;
}

export async function getEvaluation(projectId: string, referenceVideoId: string) {
  const structureTemplate = await getReferenceVideoTemplate(projectId, referenceVideoId);
  if (!structureTemplate) {
    return null;
  }

  const record = await db.evaluationResult.findFirst({
    where: {
      projectId,
      structureTemplateId: structureTemplate.id,
    },
    orderBy: { createdAt: "desc" },
  });

  return record ? mapEvaluationResultRecord(record) : null;
}

export async function getEvaluationArtifacts(projectId: string, referenceVideoId: string) {
  const structureTemplate = await getReferenceVideoTemplate(projectId, referenceVideoId);
  if (!structureTemplate) {
    return null;
  }

  const record = await db.evaluationResult.findFirst({
    where: {
      projectId,
      structureTemplateId: structureTemplate.id,
    },
    orderBy: { createdAt: "desc" },
    select: {
      evaluationPath: true,
      rawModelOutputPath: true,
      generationVersionId: true,
    },
  });

  if (!record) {
    return null;
  }

  return {
    evaluationPath: record.evaluationPath,
    rawModelOutputPath: record.rawModelOutputPath,
    generationVersionId: record.generationVersionId,
  };
}
