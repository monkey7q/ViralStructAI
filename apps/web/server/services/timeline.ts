import { timelinePlanSchema } from "@attentioncut/shared";
import path from "node:path";
import { promises as fs } from "node:fs";
import { db } from "@/server/db";
import { getGenerationVersionById, getLatestReadyGenerationVersion } from "@/server/services/generation";
import { getUserAssetUnderstanding } from "@/server/services/material";
import { getReferenceVideoTemplate } from "@/server/services/template";
import { getUserAssetById } from "@/server/services/uploads";
import {
  ensureDirectory,
  getReferenceVideoTimelineDir,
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

function allocateSegmentDurations(segmentCount: number, totalDurationMs: number) {
  const ctaDurationMs = 4000;
  const remainingDurationMs = Math.max(1000, totalDurationMs - ctaDurationMs);
  const base = Math.floor(remainingDurationMs / segmentCount);
  const remainder = remainingDurationMs % segmentCount;

  return Array.from({ length: segmentCount }, (_, index) => base + (index < remainder ? 1 : 0));
}

function inferSegmentEmphasis(label: string) {
  const lower = label.toLowerCase();
  if (lower.includes("hook")) return "hook" as const;
  if (label.includes("开篇") || label.includes("开场") || label.includes("吸引")) return "hook" as const;
  if (lower.includes("pain")) return "pain" as const;
  if (label.includes("痛点") || label.includes("矛盾") || label.includes("冲突")) return "pain" as const;
  if (lower.includes("demo") || lower.includes("usage")) return "demo" as const;
  if (label.includes("讲解") || label.includes("演示") || label.includes("使用") || label.includes("植入")) return "demo" as const;
  if (lower.includes("benefit") || lower.includes("value")) return "benefit" as const;
  if (label.includes("卖点") || label.includes("优势") || label.includes("利益")) return "benefit" as const;
  if (lower.includes("cta")) return "cta" as const;
  if (label.includes("价格") || label.includes("收口") || label.includes("转化")) return "cta" as const;
  return "neutral" as const;
}

function extractPrimaryProduct(summary: string) {
  const patterns = [
    /讲解(.{2,12}?)的包装/u,
    /讲解(.{2,12}?)(?:的|，|、|。)/u,
    /以(.{2,12}?)为核心/u,
    /围绕(.{2,12}?)(?:展开|进行)/u,
  ];

  for (const pattern of patterns) {
    const match = summary.match(pattern);
    if (match?.[1]?.trim()) {
      return match[1].trim();
    }
  }

  return "这款零食";
}

function extractPrimaryScenario(summary: string) {
  const patterns = [
    /(办公室下午茶)/u,
    /(同事分享)/u,
    /(下午茶)/u,
    /(种草短视频)/u,
  ];

  for (const pattern of patterns) {
    const match = summary.match(pattern);
    if (match?.[1]?.trim()) {
      return match[1].trim();
    }
  }

  return "日常场景";
}

function compactLine(value: string, maxLength = 14) {
  const clean = value.replace(/[，。！？、,.!?]/g, "").trim();
  if (clean.length <= maxLength) {
    return clean;
  }
  return clean.slice(0, maxLength);
}

function buildSubtitleLines(input: {
  emphasis: "hook" | "pain" | "demo" | "benefit" | "cta" | "neutral";
  objective: string;
  productName: string;
  scenario: string;
  gapStatus: "direct" | "adapted" | "supplemented" | "unresolved";
  gapMethod:
    | "reuse_existing_asset"
    | "structure_downgrade"
    | "subtitle_voiceover_fill"
    | "packaging_fill"
    | "aigc_or_reshoot_needed";
}) {
  const product = compactLine(input.productName, 10);
  const scenario = compactLine(input.scenario, 8);

  switch (input.emphasis) {
    case "hook":
      return [
        compactLine(`${scenario}别只会随便吃`, 12),
        compactLine(`${product}一口就上头`, 12),
      ];
    case "pain":
      return [
        compactLine("想吃点甜的又怕腻", 12),
        compactLine(`${product}刚好补上这口`, 12),
      ];
    case "demo":
      return [
        compactLine(`${product}直接上桌`, 12),
        compactLine("包装口感一起给到位", 12),
      ];
    case "benefit":
      return [
        compactLine(`${product}不止好吃`, 12),
        compactLine("分享也更有记忆点", 12),
      ];
    case "cta":
      return [
        compactLine(`${product}现在就安排`, 12),
        compactLine("下次下午茶别再错过", 12),
      ];
    default:
      if (input.gapStatus === "supplemented" && input.gapMethod === "packaging_fill") {
        return [
          compactLine(`${product}重点直接打脸上`, 14),
          compactLine("少镜头也能把信息说清", 14),
        ];
      }

      return [
        compactLine(product, 10),
        compactLine(input.objective || "把重点说清楚", 14),
      ];
  }
}

async function resolveSegmentClip(input: {
  projectId: string;
  assetId: string | null;
  segmentLabel: string;
  index: number;
  durationMs: number;
}) {
  if (!input.assetId) {
    return {
      sourceStartMs: 0,
      sourceDurationMs: input.durationMs,
    };
  }

  const asset = await getUserAssetById(input.projectId, input.assetId);
  const assetDurationMs =
    typeof asset?.durationMs === "number" && Number.isFinite(asset.durationMs) && asset.durationMs > 0
      ? asset.durationMs
      : null;

  if (!assetDurationMs) {
    return {
      sourceStartMs: 0,
      sourceDurationMs: input.durationMs,
    };
  }

  const safeDurationMs = Math.min(input.durationMs, assetDurationMs);
  const label = input.segmentLabel.toLowerCase();

  let sourceStartMs = 0;
  if (label.includes("hook")) {
    sourceStartMs = 0;
  } else if (label.includes("pain")) {
    sourceStartMs = Math.round(assetDurationMs * 0.18);
  } else if (label.includes("demo") || label.includes("usage")) {
    sourceStartMs = Math.round(assetDurationMs * 0.42);
  } else if (label.includes("benefit") || label.includes("value")) {
    sourceStartMs = Math.round(assetDurationMs * 0.62);
  } else if (label.includes("cta")) {
    sourceStartMs = Math.max(0, assetDurationMs - safeDurationMs - 600);
  } else {
    sourceStartMs = Math.round((assetDurationMs * (input.index % 4)) / 6);
  }

  const maxStart = Math.max(0, assetDurationMs - safeDurationMs);
  sourceStartMs = Math.min(Math.max(0, sourceStartMs), maxStart);

  return {
    sourceStartMs,
    sourceDurationMs: safeDurationMs,
  };
}

async function buildTimelinePlan(input: {
  projectId: string;
  referenceVideoId: string;
  generationVersionId?: string;
}) {
  const structureTemplate = await getReferenceVideoTemplate(input.projectId, input.referenceVideoId);
  if (!structureTemplate || structureTemplate.status !== "ready") {
    throw new Error("STRUCTURE_TEMPLATE_NOT_FOUND");
  }

  const generationVersion =
    input.generationVersionId
      ? await getGenerationVersionById(input.projectId, input.generationVersionId)
      : await getLatestReadyGenerationVersion(
        input.projectId,
        input.referenceVideoId,
      );
  if (!generationVersion || generationVersion.status !== "ready") {
    throw new Error("GENERATION_VERSION_NOT_FOUND");
  }

  const segmentCount = Array.isArray(generationVersion.segments)
    ? generationVersion.segments.length
    : 0;
  if (segmentCount === 0) {
    throw new Error("GENERATION_VERSION_NOT_FOUND");
  }

  const totalDurationMs = 50000;
  const segmentDurations = allocateSegmentDurations(segmentCount, totalDurationMs);

  const segments = generationVersion.segments as Array<{
    templateSegmentLabel: string;
    objective: string;
    selectedAssetIds: string[];
    scriptDraft: string;
    visualPlan: string;
    gapHandling: {
      status: "direct" | "adapted" | "supplemented" | "unresolved";
      method:
        | "reuse_existing_asset"
        | "structure_downgrade"
        | "subtitle_voiceover_fill"
        | "packaging_fill"
        | "aigc_or_reshoot_needed";
      notes: string[];
    };
  }>;

  const ctaPlan = generationVersion.ctaPlan as
    | {
        scriptDraft: string;
        presentation: string;
        selectedAssetIds: string[];
      }
    | null;

  const packagingPlan = generationVersion.packagingPlan as
    | {
        subtitleStyle: string;
        transitionStyle: string;
        emotionTone: string;
        ctaPresentation: string;
        notes: string[];
      }
    | null;

  const assetUnderstandingMap = new Map<string, Awaited<ReturnType<typeof getUserAssetUnderstanding>>>();
  for (const segment of segments) {
    const assetId = segment.selectedAssetIds[0];
    if (!assetId || assetUnderstandingMap.has(assetId)) {
      continue;
    }

    assetUnderstandingMap.set(
      assetId,
      await getUserAssetUnderstanding(input.projectId, assetId),
    );
  }

  let cursor = 0;
  const timelineSegments = await Promise.all(segments.map(async (segment, index) => {
    const durationMs = segmentDurations[index] ?? 0;
    const emphasis = inferSegmentEmphasis(segment.templateSegmentLabel);
    const primaryAssetId = segment.selectedAssetIds[0] ?? null;
    const assetUnderstanding = primaryAssetId ? assetUnderstandingMap.get(primaryAssetId) ?? null : null;
    const productName = extractPrimaryProduct(assetUnderstanding?.summary ?? "");
    const scenario = extractPrimaryScenario(assetUnderstanding?.summary ?? "");
    const clip = await resolveSegmentClip({
      projectId: input.projectId,
      assetId: primaryAssetId,
      segmentLabel: segment.templateSegmentLabel,
      index,
      durationMs,
    });
    const item = {
      index: index + 1,
      label: segment.templateSegmentLabel,
      startMs: cursor,
      durationMs,
      assetId: primaryAssetId,
      sourceStartMs: clip.sourceStartMs,
      sourceDurationMs: clip.sourceDurationMs,
      emphasis,
      subtitleLines: buildSubtitleLines({
        emphasis,
        objective: segment.objective ?? "",
        productName,
        scenario,
        gapStatus: segment.gapHandling.status,
        gapMethod: segment.gapHandling.method,
      }),
      scriptDraft: segment.scriptDraft,
      visualPlan: segment.visualPlan,
      gapHandling: segment.gapHandling,
      editable: true,
    };
    cursor += durationMs;
    return item;
  }));

  const ctaPlacement = {
    startMs: Math.max(0, totalDurationMs - 4000),
    durationMs: 4000,
    scriptDraft: ctaPlan?.scriptDraft ?? "Place CTA near the ending block.",
    presentation: ctaPlan?.presentation ?? "Natural CTA delivery near the final segment.",
    assetId: ctaPlan?.selectedAssetIds?.[0] ?? null,
  };

  const timelinePlan = timelinePlanSchema.parse({
    projectId: input.projectId,
    templateId: structureTemplate.id,
    generationVersionId: generationVersion.id,
    summary: `Timeline plan for ${generationVersion.versionType} with ${timelineSegments.length} editable segments.`,
    totalDurationMs,
    timelineSegments,
    ctaPlacement,
    editableActions: [
      {
        action: "segment_order",
        enabled: true,
        note: "Segments can be reordered if the core hook-to-CTA progression remains intact.",
      },
      {
        action: "segment_duration",
        enabled: true,
        note: "Segment durations can be stretched or compressed within the 45-60s total runtime target.",
      },
      {
        action: "segment_asset",
        enabled: true,
        note: "Mapped asset can be replaced with another already-understood asset.",
      },
      {
        action: "segment_script",
        enabled: true,
        note: "Subtitle or voiceover draft can be lightly edited without changing the structural role.",
      },
      {
        action: "cta_position",
        enabled: true,
        note: "CTA can move slightly earlier or later near the ending block.",
      },
      {
        action: "cta_script",
        enabled: true,
        note: "CTA text can be softened or strengthened while preserving the conversion objective.",
      },
    ],
    renderHints: {
      subtitleStyle: packagingPlan?.subtitleStyle ?? "双行大字幕，重点词高亮，底部居中呈现。",
      transitionStyle: packagingPlan?.transitionStyle ?? "以直接切换为主，结构切点保持干脆。",
      emotionTone: packagingPlan?.emotionTone ?? "前强后稳，保持从吸引到转化的推进节奏。",
      ctaPresentation: packagingPlan?.ctaPresentation ?? "结尾用强提示 CTA 卡片收束，强化行动指令。",
      notes: packagingPlan?.notes ?? [],
    },
  });

  return {
    structureTemplate,
    generationVersion,
    timelinePlan,
  };
}

async function handleTimelineFailure(input: {
  taskId: string;
  error: unknown;
  projectId: string;
  structureTemplateId: string | null;
  generationVersionId: string | null;
}) {
  const message = input.error instanceof Error ? input.error.message : "timeline failed";

  if (input.structureTemplateId && input.generationVersionId) {
    await db.timelinePlan.upsert({
      where: { generationVersionId: input.generationVersionId },
      create: {
        projectId: input.projectId,
        structureTemplateId: input.structureTemplateId,
        generationVersionId: input.generationVersionId,
        status: "failed",
        summary: "",
        totalDurationMs: 0,
      },
      update: {
        status: "failed",
        summary: "",
        totalDurationMs: 0,
        timelineSegmentsJson: null,
        ctaPlacementJson: null,
        editableActionsJson: null,
        renderHintsJson: null,
        timelinePath: null,
      },
    });
  }

  await updateTask(input.taskId, {
    status: "failed",
    finishedAt: new Date(),
    message,
  });
}

async function runTimelinePlan(input: {
  taskId: string;
  projectId: string;
  referenceVideoId: string;
  generationVersionId?: string;
}) {
  await updateTask(input.taskId, {
    status: "processing",
    stage: "timeline_planning",
    startedAt: new Date(),
    message: "building timeline plan",
  });

  const result = await buildTimelinePlan(input);

  await updateTask(input.taskId, {
    stage: "persisting",
    message: "writing timeline artifacts",
  });

  const timelineDir = getReferenceVideoTimelineDir(input.projectId, input.referenceVideoId);
  await ensureDirectory(timelineDir);
  const timelinePath = path.join(timelineDir, "timeline-plan.json");
  await writeJsonFile(timelinePath, result.timelinePlan);

  await db.timelinePlan.upsert({
    where: { generationVersionId: result.generationVersion.id },
    create: {
      projectId: input.projectId,
      structureTemplateId: result.structureTemplate.id,
      generationVersionId: result.generationVersion.id,
      status: "ready",
      summary: result.timelinePlan.summary,
      totalDurationMs: result.timelinePlan.totalDurationMs,
      timelineSegmentsJson: JSON.stringify(result.timelinePlan.timelineSegments),
      ctaPlacementJson: JSON.stringify(result.timelinePlan.ctaPlacement),
      editableActionsJson: JSON.stringify(result.timelinePlan.editableActions),
      renderHintsJson: JSON.stringify(result.timelinePlan.renderHints),
      timelinePath,
    },
    update: {
      status: "ready",
      summary: result.timelinePlan.summary,
      totalDurationMs: result.timelinePlan.totalDurationMs,
      timelineSegmentsJson: JSON.stringify(result.timelinePlan.timelineSegments),
      ctaPlacementJson: JSON.stringify(result.timelinePlan.ctaPlacement),
      editableActionsJson: JSON.stringify(result.timelinePlan.editableActions),
      renderHintsJson: JSON.stringify(result.timelinePlan.renderHints),
      timelinePath,
    },
  });

  await updateTask(input.taskId, {
    status: "success",
    stage: "persisting",
    finishedAt: new Date(),
    message: "timeline plan completed",
  });
}

function mapTimelinePlanRecord(record: {
  id: string;
  projectId: string;
  structureTemplateId: string;
  generationVersionId: string;
  status: string;
  summary: string;
  totalDurationMs: number;
  timelineSegmentsJson: string | null;
  ctaPlacementJson: string | null;
  editableActionsJson: string | null;
  renderHintsJson: string | null;
  timelinePath: string | null;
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
    totalDurationMs: record.totalDurationMs,
    timelineSegments: safeParseStoredJson(record.timelineSegmentsJson, []),
    ctaPlacement: safeParseStoredJson(record.ctaPlacementJson, null),
    editableActions: safeParseStoredJson(record.editableActionsJson, []),
    renderHints: safeParseStoredJson(record.renderHintsJson, null),
    timelinePath: record.timelinePath,
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
  };
}

export async function triggerTimelinePlan(projectId: string, referenceVideoId: string) {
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
      type: "timeline",
      status: "pending",
      stage: "timeline_planning",
      message: "queued for timeline plan",
      referenceVideoId,
    },
  });

  void runTimelinePlan({
    taskId: task.id,
    projectId,
    referenceVideoId,
  }).catch(async (error) => {
    await handleTimelineFailure({
      taskId: task.id,
      error,
      projectId,
      structureTemplateId: structureTemplate.id,
      generationVersionId: generationVersion.id,
    });
  });

  return task;
}

export async function triggerTimelinePlanForVersion(
  projectId: string,
  referenceVideoId: string,
  generationVersionId: string,
) {
  const structureTemplate = await getReferenceVideoTemplate(projectId, referenceVideoId);
  if (!structureTemplate || structureTemplate.status !== "ready") {
    throw new Error("STRUCTURE_TEMPLATE_NOT_FOUND");
  }

  const generationVersion = await getGenerationVersionById(projectId, generationVersionId);
  if (!generationVersion || generationVersion.status !== "ready") {
    throw new Error("GENERATION_VERSION_NOT_FOUND");
  }

  const task = await db.task.create({
    data: {
      projectId,
      type: "timeline",
      status: "pending",
      stage: "timeline_planning",
      message: "queued for timeline plan",
      referenceVideoId,
    },
  });

  void runTimelinePlan({
    taskId: task.id,
    projectId,
    referenceVideoId,
    generationVersionId,
  }).catch(async (error) => {
    await handleTimelineFailure({
      taskId: task.id,
      error,
      projectId,
      structureTemplateId: structureTemplate.id,
      generationVersionId: generationVersion.id,
    });
  });

  return task;
}

export async function getTimelinePlan(
  projectId: string,
  referenceVideoId: string,
  generationVersionId?: string,
) {
  const structureTemplate = await getReferenceVideoTemplate(projectId, referenceVideoId);
  if (!structureTemplate) {
    return null;
  }

  const record = generationVersionId
    ? await db.timelinePlan.findUnique({
      where: { generationVersionId },
    })
    : await db.timelinePlan.findFirst({
      where: {
        projectId,
        structureTemplateId: structureTemplate.id,
      },
      orderBy: { createdAt: "desc" },
    });

  if (!record || record.projectId !== projectId || record.structureTemplateId !== structureTemplate.id) {
    return null;
  }

  return mapTimelinePlanRecord(record);
}

export async function getTimelinePlanArtifacts(projectId: string, referenceVideoId: string) {
  const structureTemplate = await getReferenceVideoTemplate(projectId, referenceVideoId);
  if (!structureTemplate) {
    return null;
  }

  const record = await db.timelinePlan.findFirst({
    where: {
      projectId,
      structureTemplateId: structureTemplate.id,
    },
    orderBy: { createdAt: "desc" },
    select: {
      timelinePath: true,
      generationVersionId: true,
    },
  });

  if (!record) {
    return null;
  }

  return {
    timelinePath: record.timelinePath,
    generationVersionId: record.generationVersionId,
  };
}
