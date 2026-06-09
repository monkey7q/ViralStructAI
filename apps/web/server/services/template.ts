import {
  structureTemplateCoreSchema,
  structureTemplateSchema,
} from "@attentioncut/shared";
import path from "node:path";
import { promises as fs } from "node:fs";
import { db } from "@/server/db";
import { getReferenceVideoById } from "@/server/services/uploads";
import { getReferenceVideoAnalysis } from "@/server/services/analysis";
import { callDoubaoTextViaPythonSdk } from "@/server/clients/doubao";
import { readPrompt } from "@/server/utils/prompts";
import {
  ensureDirectory,
  getReferenceVideoTemplateDir,
} from "@/server/utils/storage";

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

async function writeJsonFile(filePath: string, data: unknown) {
  await fs.writeFile(filePath, `${JSON.stringify(data, null, 2)}\n`, "utf8");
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

function parseStructureTemplateCore(rawText: string) {
  const trimmed = rawText.trim();
  const fencedMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)\s*```/i);
  const jsonText = fencedMatch?.[1]?.trim()
    ? fencedMatch[1].trim()
    : (() => {
        const firstBrace = trimmed.indexOf("{");
        const lastBrace = trimmed.lastIndexOf("}");
        return firstBrace >= 0 && lastBrace > firstBrace
          ? trimmed.slice(firstBrace, lastBrace + 1)
          : trimmed;
      })();

  let parsed: unknown;

  try {
    parsed = JSON.parse(jsonText);
  } catch {
    throw new Error("STRUCTURE_TEMPLATE_PARSE_ERROR");
  }

  try {
    return structureTemplateCoreSchema.parse(parsed);
  } catch {
    throw new Error("STRUCTURE_TEMPLATE_PARSE_ERROR");
  }
}

async function buildStructureTemplate(input: {
  projectId: string;
  referenceVideoId: string;
}) {
  const analysis = await getReferenceVideoAnalysis(
    input.projectId,
    input.referenceVideoId,
  );

  if (!analysis || analysis.status !== "ready") {
    throw new Error("ANALYSIS_RESULT_NOT_FOUND");
  }

  const promptTemplate = await readPrompt(
    path.join("template", "structure-template-v1.txt"),
  );

  const userContent = [
    promptTemplate.trim(),
    `Project id: ${input.projectId}.`,
    `Reference video id: ${input.referenceVideoId}.`,
    `Analysis result JSON: ${JSON.stringify(analysis)}`,
  ].join("\n\n");

  const modelResult = await callDoubaoTextViaPythonSdk({
    systemPrompt:
      "你是一名短视频结构迁移模板规划师。请只返回符合要求的合法 JSON，且所有可读文本内容使用简体中文。",
    userContent,
  });

  const coreTemplate = parseStructureTemplateCore(modelResult.text.trim());
  const template = structureTemplateSchema.parse({
    ...coreTemplate,
    sourceAnalysisRef: {
      projectId: input.projectId,
      referenceVideoId: input.referenceVideoId,
      analysisResultId: analysis.id,
    },
  });

  return {
    sourceAnalysisResultId: analysis.id,
    template,
    rawResponse: modelResult.rawResponse,
  };
}

async function runReferenceVideoTemplateGeneration(input: {
  taskId: string;
  projectId: string;
  referenceVideoId: string;
}) {
  const referenceVideo = await getReferenceVideoById(
    input.projectId,
    input.referenceVideoId,
  );

  if (!referenceVideo) {
    throw new Error("REFERENCE_VIDEO_NOT_FOUND");
  }

  const templateDir = getReferenceVideoTemplateDir(
    input.projectId,
    input.referenceVideoId,
  );
  await ensureDirectory(templateDir);

  await updateTask(input.taskId, {
    status: "processing",
    stage: "template_abstraction",
    startedAt: new Date(),
    message: "building structure template",
  });

  const result = await buildStructureTemplate(input);

  await updateTask(input.taskId, {
    stage: "persisting",
    message: "writing structure template artifacts",
  });

  const structureTemplatePath = path.join(templateDir, "structure-template.json");
  const rawModelOutputPath = path.join(templateDir, "raw-model-output.json");

  await writeJsonFile(structureTemplatePath, result.template);
  await writeJsonFile(rawModelOutputPath, {
    response: result.rawResponse,
  });

  const stored = await db.structureTemplate.upsert({
    where: { referenceVideoId: input.referenceVideoId },
    create: {
      projectId: input.projectId,
      referenceVideoId: input.referenceVideoId,
      sourceAnalysisResultId: result.sourceAnalysisResultId,
      status: "ready",
      name: result.template.name,
      summary: result.template.summary,
      templateType: result.template.templateType,
      applicableScenariosJson: JSON.stringify(result.template.applicableScenarios),
      hookTemplateJson: JSON.stringify(result.template.hookTemplate),
      segmentTemplatesJson: JSON.stringify(result.template.segmentTemplates),
      rhythmTemplateJson: JSON.stringify(result.template.rhythmTemplate),
      sellingPointFlowJson: JSON.stringify(result.template.sellingPointFlowTemplate),
      ctaTemplateJson: JSON.stringify(result.template.ctaTemplate),
      packagingStyleJson: JSON.stringify(result.template.packagingStyleTemplate),
      materialSlotsJson: JSON.stringify(result.template.materialSlots),
      adaptationRulesJson: JSON.stringify(result.template.adaptationRules),
      structureTemplatePath,
      rawModelOutputPath,
    },
    update: {
      sourceAnalysisResultId: result.sourceAnalysisResultId,
      status: "ready",
      name: result.template.name,
      summary: result.template.summary,
      templateType: result.template.templateType,
      applicableScenariosJson: JSON.stringify(result.template.applicableScenarios),
      hookTemplateJson: JSON.stringify(result.template.hookTemplate),
      segmentTemplatesJson: JSON.stringify(result.template.segmentTemplates),
      rhythmTemplateJson: JSON.stringify(result.template.rhythmTemplate),
      sellingPointFlowJson: JSON.stringify(result.template.sellingPointFlowTemplate),
      ctaTemplateJson: JSON.stringify(result.template.ctaTemplate),
      packagingStyleJson: JSON.stringify(result.template.packagingStyleTemplate),
      materialSlotsJson: JSON.stringify(result.template.materialSlots),
      adaptationRulesJson: JSON.stringify(result.template.adaptationRules),
      structureTemplatePath,
      rawModelOutputPath,
    },
  });

  await updateTask(input.taskId, {
    status: "success",
    stage: "persisting",
    finishedAt: new Date(),
    message: "structure template completed",
  });

  return {
    taskId: input.taskId,
    structureTemplate: stored,
  };
}

async function handleStructureTemplateFailure(input: {
  taskId: string;
  error: unknown;
  projectId: string;
  referenceVideoId: string;
}) {
  const message =
    input.error instanceof Error ? input.error.message : "structure template failed";

  const analysis = await getReferenceVideoAnalysis(
    input.projectId,
    input.referenceVideoId,
  );

  if (analysis?.id) {
    await db.structureTemplate.upsert({
      where: { referenceVideoId: input.referenceVideoId },
      create: {
        projectId: input.projectId,
        referenceVideoId: input.referenceVideoId,
        sourceAnalysisResultId: analysis.id,
        status: "failed",
        name: "",
        summary: "",
        templateType: "",
      },
      update: {
        sourceAnalysisResultId: analysis.id,
        status: "failed",
        name: "",
        summary: "",
        templateType: "",
        applicableScenariosJson: null,
        hookTemplateJson: null,
        segmentTemplatesJson: null,
        rhythmTemplateJson: null,
        sellingPointFlowJson: null,
        ctaTemplateJson: null,
        packagingStyleJson: null,
        materialSlotsJson: null,
        adaptationRulesJson: null,
        structureTemplatePath: null,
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

function mapStructureTemplateRecord(record: {
  id: string;
  projectId: string;
  referenceVideoId: string;
  sourceAnalysisResultId: string;
  status: string;
  name: string;
  summary: string;
  templateType: string;
  applicableScenariosJson: string | null;
  hookTemplateJson: string | null;
  segmentTemplatesJson: string | null;
  rhythmTemplateJson: string | null;
  sellingPointFlowJson: string | null;
  ctaTemplateJson: string | null;
  packagingStyleJson: string | null;
  materialSlotsJson: string | null;
  adaptationRulesJson: string | null;
  structureTemplatePath: string | null;
  rawModelOutputPath: string | null;
  createdAt: Date;
  updatedAt: Date;
}) {
  return {
    id: record.id,
    projectId: record.projectId,
    referenceVideoId: record.referenceVideoId,
    status: record.status,
    name: record.name,
    summary: record.summary,
    templateType: record.templateType,
    applicableScenarios: safeParseStoredJson(record.applicableScenariosJson, []),
    hookTemplate: safeParseStoredJson(record.hookTemplateJson, null),
    segmentTemplates: safeParseStoredJson(record.segmentTemplatesJson, []),
    rhythmTemplate: safeParseStoredJson(record.rhythmTemplateJson, null),
    sellingPointFlowTemplate: safeParseStoredJson(record.sellingPointFlowJson, null),
    ctaTemplate: safeParseStoredJson(record.ctaTemplateJson, null),
    packagingStyleTemplate: safeParseStoredJson(record.packagingStyleJson, null),
    materialSlots: safeParseStoredJson(record.materialSlotsJson, []),
    adaptationRules: safeParseStoredJson(record.adaptationRulesJson, null),
    sourceAnalysisRef: {
      projectId: record.projectId,
      referenceVideoId: record.referenceVideoId,
      analysisResultId: record.sourceAnalysisResultId,
    },
    structureTemplatePath: record.structureTemplatePath,
    rawModelOutputPath: record.rawModelOutputPath,
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
  };
}

export async function triggerReferenceVideoTemplateGeneration(
  projectId: string,
  referenceVideoId: string,
) {
  const referenceVideo = await getReferenceVideoById(projectId, referenceVideoId);

  if (!referenceVideo) {
    throw new Error("REFERENCE_VIDEO_NOT_FOUND");
  }

  const task = await db.task.create({
    data: {
      projectId,
      type: "template",
      status: "pending",
      stage: "template_abstraction",
      message: "queued for structure template generation",
      referenceVideoId,
    },
  });

  void runReferenceVideoTemplateGeneration({
    taskId: task.id,
    projectId,
    referenceVideoId,
  }).catch(async (error) => {
    await handleStructureTemplateFailure({
      taskId: task.id,
      error,
      projectId,
      referenceVideoId,
    });
  });

  return task;
}

export async function getReferenceVideoTemplate(projectId: string, referenceVideoId: string) {
  const record = await db.structureTemplate.findFirst({
    where: {
      projectId,
      referenceVideoId,
    },
  });

  return record ? mapStructureTemplateRecord(record) : null;
}

export async function getReferenceVideoTemplateArtifacts(
  projectId: string,
  referenceVideoId: string,
) {
  const record = await db.structureTemplate.findFirst({
    where: {
      projectId,
      referenceVideoId,
    },
    select: {
      structureTemplatePath: true,
      rawModelOutputPath: true,
    },
  });

  if (!record) {
    return null;
  }

  return {
    structureTemplatePath: record.structureTemplatePath,
    rawModelOutputPath: record.rawModelOutputPath,
  };
}
