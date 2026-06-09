import { versionComparisonSchema } from "@attentioncut/shared";
import path from "node:path";
import { promises as fs } from "node:fs";
import { db } from "@/server/db";
import { callDoubaoTextViaPythonSdk } from "@/server/clients/doubao";
import { listGenerationVersions } from "@/server/services/generation";
import { getReferenceVideoTemplate } from "@/server/services/template";
import { readPrompt } from "@/server/utils/prompts";
import {
  ensureDirectory,
  getReferenceVideoComparisonDir,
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

function normalizeVersionComparisonCandidate(value: unknown): unknown {
  if (!value || typeof value !== "object") {
    return value;
  }

  const candidate = structuredClone(value) as Record<string, unknown>;

  if (!candidate.versionSummaries && Array.isArray(candidate.versions)) {
    candidate.versionSummaries = candidate.versions;
  }

  if (!candidate.recommendedScenarios && Array.isArray(candidate.recommendations)) {
    candidate.recommendedScenarios = candidate.recommendations;
  }

  if (!candidate.selectionNotes && typeof candidate.selectionNote === "string") {
    candidate.selectionNotes = candidate.selectionNote;
  }

  if (candidate.dimensions && typeof candidate.dimensions === "object") {
    const dimensions = candidate.dimensions as Record<string, unknown>;
    if (!dimensions.assetReuseLevel && typeof dimensions.assetReuse === "string") {
      dimensions.assetReuseLevel = dimensions.assetReuse;
    }
    if (!dimensions.supplementationLevel && typeof dimensions.supplementation === "string") {
      dimensions.supplementationLevel = dimensions.supplementation;
    }
    if (!dimensions.executionRisk && typeof dimensions.risk === "string") {
      dimensions.executionRisk = dimensions.risk;
    }
  }

  candidate.recommendedScenarios = toStringArray(candidate.recommendedScenarios);

  if (Array.isArray(candidate.versionSummaries)) {
    candidate.versionSummaries = candidate.versionSummaries.map((item) => {
      if (!item || typeof item !== "object") {
        return item;
      }

      const summary = item as Record<string, unknown>;
      if (!summary.strategySummary && typeof summary.summary === "string") {
        summary.strategySummary = summary.summary;
      }
      summary.strengths = toStringArray(summary.strengths);
      summary.tradeoffs = toStringArray(summary.tradeoffs);
      summary.bestFor = toStringArray(summary.bestFor);
      return summary;
    });
  }

  return candidate;
}

function parseVersionComparison(
  rawText: string,
  projectId: string,
  templateId: string,
  versionIds: string[],
) {
  let parsed: unknown;
  try {
    parsed = JSON.parse(extractJsonObjectText(rawText));
  } catch {
    throw new Error("VERSION_COMPARISON_PARSE_ERROR");
  }

  if (!parsed || typeof parsed !== "object") {
    throw new Error("VERSION_COMPARISON_PARSE_ERROR");
  }

  try {
    return versionComparisonSchema.parse({
      ...(normalizeVersionComparisonCandidate(parsed) as Record<string, unknown>),
      projectId,
      templateId,
      versionIds,
    });
  } catch {
    throw new Error("VERSION_COMPARISON_PARSE_ERROR");
  }
}

async function buildVersionComparison(input: {
  projectId: string;
  referenceVideoId: string;
}) {
  const structureTemplate = await getReferenceVideoTemplate(input.projectId, input.referenceVideoId);
  if (!structureTemplate || structureTemplate.status !== "ready") {
    throw new Error("STRUCTURE_TEMPLATE_NOT_FOUND");
  }

  const generationVersions = (await listGenerationVersions(input.projectId, input.referenceVideoId)).filter(
    (item) => item.status === "ready",
  );

  if (generationVersions.length < 2) {
    throw new Error("INSUFFICIENT_GENERATION_VERSIONS");
  }

  const promptTemplate = await readPrompt(path.join("comparison", "version-comparison-v1.txt"));
  const versionIds = generationVersions.map((item) => item.id);

  const userContent = [
    promptTemplate.trim(),
    `Project id: ${input.projectId}.`,
    `Reference video id: ${input.referenceVideoId}.`,
    `Structure template id: ${structureTemplate.id}.`,
    `GenerationVersions JSON: ${JSON.stringify(generationVersions.map((item) => ({
      id: item.id,
      versionType: item.versionType,
      summary: item.summary,
      generationStrategy: item.generationStrategy,
      segments: item.segments,
      ctaPlan: item.ctaPlan,
      packagingPlan: item.packagingPlan,
      gapResolutionSummary: item.gapResolutionSummary,
      risks: item.risks,
      sourceAssetIds: item.sourceAssetIds,
    })))}.`,
  ].join("\n\n");

  const modelResult = await callDoubaoTextViaPythonSdk({
    systemPrompt:
      "You are a short-video version comparison assistant. Return only valid JSON matching the requested schema.",
    userContent,
    timeoutMs: 90000,
  });

  let comparison;
  try {
    comparison = parseVersionComparison(
      modelResult.text.trim(),
      input.projectId,
      structureTemplate.id,
      versionIds,
    );
  } catch (error) {
    if (error instanceof Error && error.message === "VERSION_COMPARISON_PARSE_ERROR") {
      const normalizePrompt = await readPrompt(
        path.join("comparison", "version-comparison-normalize-v1.txt"),
      );
      const normalizeResult = await callDoubaoTextViaPythonSdk({
        systemPrompt: normalizePrompt.trim(),
        userContent: modelResult.text.trim(),
        timeoutMs: 60000,
      });

      comparison = parseVersionComparison(
        normalizeResult.text.trim(),
        input.projectId,
        structureTemplate.id,
        versionIds,
      );

      return {
        structureTemplate,
        comparison,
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
    comparison,
    rawResponse: modelResult.rawResponse,
  };
}

async function handleVersionComparisonFailure(input: {
  taskId: string;
  error: unknown;
  projectId: string;
  structureTemplateId: string | null;
}) {
  const message = input.error instanceof Error ? input.error.message : "version comparison failed";

  if (input.structureTemplateId) {
    await db.versionComparison.upsert({
      where: { structureTemplateId: input.structureTemplateId },
      create: {
        projectId: input.projectId,
        structureTemplateId: input.structureTemplateId,
        status: "failed",
        summary: "",
        selectionNotes: "",
      },
      update: {
        status: "failed",
        summary: "",
        versionIdsJson: null,
        dimensionsJson: null,
        versionSummariesJson: null,
        recommendedScenariosJson: null,
        selectionNotes: "",
        comparisonPath: null,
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

async function runVersionComparison(input: {
  taskId: string;
  projectId: string;
  referenceVideoId: string;
}) {
  await updateTask(input.taskId, {
    status: "processing",
    stage: "version_comparison",
    startedAt: new Date(),
    message: "building version comparison",
  });

  const result = await buildVersionComparison(input);

  await updateTask(input.taskId, {
    stage: "persisting",
    message: "writing version comparison artifacts",
  });

  const comparisonDir = getReferenceVideoComparisonDir(input.projectId, input.referenceVideoId);
  await ensureDirectory(comparisonDir);
  const comparisonPath = path.join(comparisonDir, "version-comparison.json");
  const rawModelOutputPath = path.join(comparisonDir, "raw-model-output.json");

  await writeJsonFile(comparisonPath, result.comparison);
  await writeJsonFile(rawModelOutputPath, {
    response: result.rawResponse,
  });

  await db.versionComparison.upsert({
    where: { structureTemplateId: result.structureTemplate.id },
    create: {
      projectId: input.projectId,
      structureTemplateId: result.structureTemplate.id,
      status: "ready",
      summary: result.comparison.summary,
      versionIdsJson: JSON.stringify(result.comparison.versionIds),
      dimensionsJson: JSON.stringify(result.comparison.dimensions),
      versionSummariesJson: JSON.stringify(result.comparison.versionSummaries),
      recommendedScenariosJson: JSON.stringify(result.comparison.recommendedScenarios),
      selectionNotes: result.comparison.selectionNotes,
      comparisonPath,
      rawModelOutputPath,
    },
    update: {
      status: "ready",
      summary: result.comparison.summary,
      versionIdsJson: JSON.stringify(result.comparison.versionIds),
      dimensionsJson: JSON.stringify(result.comparison.dimensions),
      versionSummariesJson: JSON.stringify(result.comparison.versionSummaries),
      recommendedScenariosJson: JSON.stringify(result.comparison.recommendedScenarios),
      selectionNotes: result.comparison.selectionNotes,
      comparisonPath,
      rawModelOutputPath,
    },
  });

  await updateTask(input.taskId, {
    status: "success",
    stage: "persisting",
    finishedAt: new Date(),
    message: "version comparison completed",
  });
}

function mapVersionComparisonRecord(record: {
  id: string;
  projectId: string;
  structureTemplateId: string;
  status: string;
  summary: string;
  versionIdsJson: string | null;
  dimensionsJson: string | null;
  versionSummariesJson: string | null;
  recommendedScenariosJson: string | null;
  selectionNotes: string;
  comparisonPath: string | null;
  rawModelOutputPath: string | null;
  createdAt: Date;
  updatedAt: Date;
}) {
  return {
    id: record.id,
    projectId: record.projectId,
    templateId: record.structureTemplateId,
    status: record.status,
    summary: record.summary,
    versionIds: safeParseStoredJson(record.versionIdsJson, []),
    dimensions: safeParseStoredJson(record.dimensionsJson, null),
    versionSummaries: safeParseStoredJson(record.versionSummariesJson, []),
    recommendedScenarios: safeParseStoredJson(record.recommendedScenariosJson, []),
    selectionNotes: record.selectionNotes,
    comparisonPath: record.comparisonPath,
    rawModelOutputPath: record.rawModelOutputPath,
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
  };
}

export async function triggerVersionComparison(projectId: string, referenceVideoId: string) {
  const structureTemplate = await getReferenceVideoTemplate(projectId, referenceVideoId);

  if (!structureTemplate || structureTemplate.status !== "ready") {
    throw new Error("STRUCTURE_TEMPLATE_NOT_FOUND");
  }

  const task = await db.task.create({
    data: {
      projectId,
      type: "version_compare",
      status: "pending",
      stage: "version_comparison",
      message: "queued for version comparison",
      referenceVideoId,
    },
  });

  void runVersionComparison({
    taskId: task.id,
    projectId,
    referenceVideoId,
  }).catch(async (error) => {
    await handleVersionComparisonFailure({
      taskId: task.id,
      error,
      projectId,
      structureTemplateId: structureTemplate.id,
    });
  });

  return task;
}

export async function getVersionComparison(projectId: string, referenceVideoId: string) {
  const structureTemplate = await getReferenceVideoTemplate(projectId, referenceVideoId);

  if (!structureTemplate) {
    return null;
  }

  const record = await db.versionComparison.findFirst({
    where: {
      projectId,
      structureTemplateId: structureTemplate.id,
    },
  });

  return record ? mapVersionComparisonRecord(record) : null;
}

export async function getVersionComparisonArtifacts(projectId: string, referenceVideoId: string) {
  const structureTemplate = await getReferenceVideoTemplate(projectId, referenceVideoId);

  if (!structureTemplate) {
    return null;
  }

  const record = await db.versionComparison.findFirst({
    where: {
      projectId,
      structureTemplateId: structureTemplate.id,
    },
    select: {
      comparisonPath: true,
      rawModelOutputPath: true,
      versionIdsJson: true,
    },
  });

  if (!record) {
    return null;
  }

  return {
    comparisonPath: record.comparisonPath,
    rawModelOutputPath: record.rawModelOutputPath,
    versionIds: safeParseStoredJson(record.versionIdsJson, []),
  };
}
