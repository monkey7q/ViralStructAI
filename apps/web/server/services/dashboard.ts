import { db } from "@/server/db";
import { getReferenceVideoAnalysis } from "@/server/services/analysis";
import { getEvaluation } from "@/server/services/evaluation";
import { listGenerationVersions } from "@/server/services/generation";
import { getMaterialGapAnalysis } from "@/server/services/material";
import { listProjects } from "@/server/services/projects";
import { listProjectTasks } from "@/server/services/tasks";
import { getReferenceVideoTemplate } from "@/server/services/template";
import { getTimelinePlan } from "@/server/services/timeline";
import { listReferenceVideos, listUserAssets } from "@/server/services/uploads";

export const DASHBOARD_CONTEXT_COOKIE = "attentioncut-dashboard-context";

type DashboardContext = {
  projectId: string | null;
  referenceVideoId: string | null;
  generationVersionId: string | null;
};

type TodoLevel = "danger" | "warning" | "primary";

type TodoItem = {
  id: string;
  type: string;
  level: TodoLevel;
  text: string;
  count: number;
  targetRoute: string;
  relatedEntity: {
    projectId?: string | null;
    referenceVideoId?: string | null;
    generationVersionId?: string | null;
  };
};

const WORKFLOW_STAGES = [
  { key: "reference", label: "参考视频" },
  { key: "analysis", label: "视频分析" },
  { key: "template", label: "结构模板" },
  { key: "gap", label: "缺口分析" },
  { key: "generation", label: "版本生成" },
  { key: "evaluation", label: "效果评估" },
  { key: "timeline", label: "时间线" },
] as const;

function safeJsonParse<T>(value: string | null | undefined, fallback: T) {
  if (!value) return fallback;
  try {
    return JSON.parse(value) as T;
  } catch {
    return fallback;
  }
}

function text(value: unknown, fallback = "-") {
  return typeof value === "string" && value.trim() ? value : fallback;
}

function shorten(value: unknown, max = 72) {
  const raw = text(value, "");
  if (!raw) return "-";
  return raw.length > max ? `${raw.slice(0, max)}...` : raw;
}

function formatProgress(completed: number, total: number) {
  if (total <= 0) return 0;
  return Math.round((completed / total) * 100);
}

function formatDurationLabel(durationMs: number | null | undefined) {
  if (typeof durationMs !== "number" || !Number.isFinite(durationMs) || durationMs <= 0) {
    return null;
  }

  const totalSeconds = Math.max(0, Math.round(durationMs / 1000));
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
}

function pickTimelinePreviewAssetId(value: string | null | undefined) {
  const segments = safeJsonParse<Array<{ assetId?: string | null }> | null>(value, null);
  if (!Array.isArray(segments)) {
    return null;
  }

  for (const segment of segments) {
    if (typeof segment?.assetId === "string" && segment.assetId) {
      return segment.assetId;
    }
  }

  return null;
}

function stageSnapshot(flags: {
  hasReference: boolean;
  hasAnalysis: boolean;
  hasTemplate: boolean;
  hasGap: boolean;
  hasGeneration: boolean;
  hasEvaluation: boolean;
  hasTimeline: boolean;
}) {
  const checks = [
    flags.hasReference,
    flags.hasAnalysis,
    flags.hasTemplate,
    flags.hasGap,
    flags.hasGeneration,
    flags.hasEvaluation,
    flags.hasTimeline,
  ];

  const completedStages = checks.filter(Boolean).length;
  const currentStageIndex = checks.findIndex((item) => !item);
  const stageIndex = currentStageIndex === -1 ? checks.length - 1 : currentStageIndex;
  const currentStage = WORKFLOW_STAGES[stageIndex]?.key ?? WORKFLOW_STAGES[0].key;
  const currentStageLabel = WORKFLOW_STAGES[stageIndex]?.label ?? WORKFLOW_STAGES[0].label;

  return {
    completedStages,
    progressPercent: formatProgress(completedStages, WORKFLOW_STAGES.length),
    currentStage,
    currentStageLabel,
  };
}

function readCookieValue(cookieHeader: string | null, name: string) {
  if (!cookieHeader) return null;
  const cookies = cookieHeader.split(";").map((item) => item.trim());
  const match = cookies.find((item) => item.startsWith(`${name}=`));
  if (!match) return null;
  return decodeURIComponent(match.slice(name.length + 1));
}

export function parseDashboardContextCookie(cookieHeader: string | null): DashboardContext {
  const raw = readCookieValue(cookieHeader, DASHBOARD_CONTEXT_COOKIE);
  const parsed = safeJsonParse<Partial<DashboardContext> | null>(raw, null);
  return {
    projectId: typeof parsed?.projectId === "string" && parsed.projectId ? parsed.projectId : null,
    referenceVideoId:
      typeof parsed?.referenceVideoId === "string" && parsed.referenceVideoId
        ? parsed.referenceVideoId
        : null,
    generationVersionId:
      typeof parsed?.generationVersionId === "string" && parsed.generationVersionId
        ? parsed.generationVersionId
        : null,
  };
}

export function serializeDashboardContextCookie(context: DashboardContext) {
  return JSON.stringify(context);
}

export async function resolveDashboardContext(input?: Partial<DashboardContext>) {
  const projects = await listProjects();
  const activeProject =
    (input?.projectId
      ? projects.find((item) => item.id === input.projectId)
      : null) ?? projects[0] ?? null;

  if (!activeProject) {
    return {
      context: {
        projectId: null,
        referenceVideoId: null,
        generationVersionId: null,
      },
      activeProject: null,
      activeReferenceVideo: null,
      activeGenerationVersion: null,
    };
  }

  const [referenceVideos, generationCandidates] = await Promise.all([
    listReferenceVideos(activeProject.id),
    input?.referenceVideoId ? listGenerationVersions(activeProject.id, input.referenceVideoId).catch(() => []) : Promise.resolve([]),
  ]);

  const activeReferenceVideo =
    (input?.referenceVideoId
      ? referenceVideos.find((item) => item.id === input.referenceVideoId)
      : null) ?? referenceVideos[0] ?? null;

  const generationVersions = activeReferenceVideo
    ? activeReferenceVideo.id === input?.referenceVideoId
      ? generationCandidates
      : await listGenerationVersions(activeProject.id, activeReferenceVideo.id).catch(() => [])
    : [];

  const activeGenerationVersion =
    (input?.generationVersionId
      ? generationVersions.find((item) => item.id === input.generationVersionId)
      : null) ?? generationVersions[0] ?? null;

  return {
    context: {
      projectId: activeProject.id,
      referenceVideoId: activeReferenceVideo?.id ?? null,
      generationVersionId: activeGenerationVersion?.id ?? null,
    },
    activeProject,
    activeReferenceVideo,
    activeGenerationVersion,
  };
}

export async function getDashboardOverview(input?: Partial<DashboardContext>) {
  const projects = await listProjects();
  const projectCount = projects.length;
  const activeProject =
    (input?.projectId ? projects.find((item) => item.id === input.projectId) : null) ?? projects[0] ?? null;

  if (!activeProject) {
    return {
      context: {
        projectId: null,
        referenceVideoId: null,
        generationVersionId: null,
      },
      activeProject: null,
      activeReferenceVideo: null,
      activeGenerationVersion: null,
      metrics: {
        projectCount: 0,
        referenceVideoCount: 0,
        assetCount: 0,
        generationVersionCount: 0,
      },
      workflow: {
        currentStage: "reference",
        currentStageLabel: "参考视频",
        completedStages: 0,
        progressPercent: 0,
        updatedAt: null,
      },
      progressRows: [],
      todos: [],
      recentGenerationVersions: [],
      nextRecommendedAction: {
        actionKey: "create_project",
        title: "创建项目",
        description: "先创建一个项目以开始完整工作流。",
        targetRoute: "/projects",
      },
    };
  }

  const [referenceVideos, userAssets, tasks] = await Promise.all([
    listReferenceVideos(activeProject.id),
    listUserAssets(activeProject.id),
    listProjectTasks(activeProject.id),
  ]);

  const previewableAssetMap = new Map(
    userAssets.map((item) => [
      item.id,
      item.assetType === "image" || item.preprocessStatus === "ready",
    ]),
  );

  const activeReferenceVideo =
    (input?.referenceVideoId
      ? referenceVideos.find((item) => item.id === input.referenceVideoId)
      : null) ?? referenceVideos[0] ?? null;

  const [analysis, template, gapAnalysis, generationVersions, evaluation, timeline] =
    activeReferenceVideo
      ? await Promise.all([
          getReferenceVideoAnalysis(activeProject.id, activeReferenceVideo.id),
          getReferenceVideoTemplate(activeProject.id, activeReferenceVideo.id),
          getMaterialGapAnalysis(activeProject.id, activeReferenceVideo.id),
          listGenerationVersions(activeProject.id, activeReferenceVideo.id),
          getEvaluation(activeProject.id, activeReferenceVideo.id),
          getTimelinePlan(activeProject.id, activeReferenceVideo.id),
        ])
      : [null, null, null, [], null, null];

  const activeGenerationVersion =
    (input?.generationVersionId
      ? generationVersions.find((item) => item.id === input.generationVersionId)
      : null) ?? generationVersions[0] ?? null;

  const workflow = stageSnapshot({
    hasReference: Boolean(activeReferenceVideo),
    hasAnalysis: Boolean(analysis),
    hasTemplate: Boolean(template),
    hasGap: Boolean(gapAnalysis),
    hasGeneration: generationVersions.length > 0,
    hasEvaluation: Boolean(evaluation),
    hasTimeline: Boolean(timeline),
  });

  const referenceChain = stageSnapshot({
    hasReference: Boolean(activeReferenceVideo),
    hasAnalysis: Boolean(analysis),
    hasTemplate: Boolean(template),
    hasGap: false,
    hasGeneration: false,
    hasEvaluation: false,
    hasTimeline: false,
  });

  const generationChain = stageSnapshot({
    hasReference: false,
    hasAnalysis: false,
    hasTemplate: false,
    hasGap: Boolean(gapAnalysis),
    hasGeneration: generationVersions.length > 0,
    hasEvaluation: Boolean(evaluation),
    hasTimeline: Boolean(timeline),
  });

  const missingSlots = Array.isArray(gapAnalysis?.missingSlots) ? gapAnalysis.missingSlots.length : 0;
  const failedTasks = tasks.filter((item) => item.status === "failed");
  const processingTasks = tasks.filter((item) => item.status === "processing" || item.status === "pending");

  const todos: TodoItem[] = [];

  if (referenceVideos.length === 0) {
    todos.push({
      id: "missing-reference",
      type: "missing_reference_video",
      level: "warning",
      text: `${activeProject.name}：请先上传参考视频`,
      count: 1,
      targetRoute: "/reference-analysis/video-analysis",
      relatedEntity: { projectId: activeProject.id },
    });
  }

  if (userAssets.length === 0) {
    todos.push({
      id: "missing-assets",
      type: "missing_user_assets",
      level: "warning",
      text: `${activeProject.name}：请先上传用户素材`,
      count: 1,
      targetRoute: "/asset-library/asset-management",
      relatedEntity: { projectId: activeProject.id },
    });
  }

  if (activeReferenceVideo && !analysis) {
    todos.push({
      id: "missing-analysis",
      type: "missing_analysis",
      level: "primary",
      text: `${activeReferenceVideo.fileName}：待执行视频分析`,
      count: 1,
      targetRoute: "/reference-analysis/video-analysis",
      relatedEntity: {
        projectId: activeProject.id,
        referenceVideoId: activeReferenceVideo.id,
      },
    });
  }

  if (analysis && !template) {
    todos.push({
      id: "missing-template",
      type: "missing_template",
      level: "primary",
      text: `${activeReferenceVideo?.fileName ?? activeProject.name}：待生成结构模板`,
      count: 1,
      targetRoute: "/reference-analysis/structure-template",
      relatedEntity: {
        projectId: activeProject.id,
        referenceVideoId: activeReferenceVideo?.id ?? null,
      },
    });
  }

  if (template && !gapAnalysis) {
    todos.push({
      id: "missing-gap-analysis",
      type: "missing_gap_analysis",
      level: "primary",
      text: `${activeProject.name}：待执行缺口分析`,
      count: 1,
      targetRoute: "/generation-center/gap-analysis",
      relatedEntity: {
        projectId: activeProject.id,
        referenceVideoId: activeReferenceVideo?.id ?? null,
      },
    });
  }

  if (missingSlots > 0) {
    todos.push({
      id: "missing-slots",
      type: "missing_slots",
      level: "danger",
      text: `${activeProject.name}：存在 ${missingSlots} 个缺失槽位`,
      count: missingSlots,
      targetRoute: "/generation-center/gap-analysis",
      relatedEntity: {
        projectId: activeProject.id,
        referenceVideoId: activeReferenceVideo?.id ?? null,
      },
    });
  }

  if (gapAnalysis && generationVersions.length === 0) {
    todos.push({
      id: "missing-generations",
      type: "missing_generations",
      level: "primary",
      text: `${activeProject.name}：待生成版本方案`,
      count: 1,
      targetRoute: "/generation-center/version-generation",
      relatedEntity: {
        projectId: activeProject.id,
        referenceVideoId: activeReferenceVideo?.id ?? null,
      },
    });
  }

  if (generationVersions.length > 0 && !timeline) {
    todos.push({
      id: "missing-timeline-entry",
      type: "missing_timeline",
      level: "primary",
      text: `${activeProject.name}：待执行效果评估`,
      count: 1,
      targetRoute: "/timeline",
      relatedEntity: {
        projectId: activeProject.id,
        referenceVideoId: activeReferenceVideo?.id ?? null,
        generationVersionId: activeGenerationVersion?.id ?? null,
      },
    });
  }

  if (evaluation && !timeline) {
    todos.push({
      id: "missing-timeline",
      type: "missing_timeline",
      level: "warning",
      text: `${activeProject.name}：待生成时间线计划`,
      count: 1,
      targetRoute: "/timeline",
      relatedEntity: {
        projectId: activeProject.id,
        referenceVideoId: activeReferenceVideo?.id ?? null,
        generationVersionId: activeGenerationVersion?.id ?? null,
      },
    });
  }

  if (failedTasks.length > 0) {
    todos.push({
      id: "failed-tasks",
      type: "failed_tasks",
      level: "danger",
      text: `系统日志：有 ${failedTasks.length} 条失败任务需要关注`,
      count: failedTasks.length,
      targetRoute: "/projects",
      relatedEntity: { projectId: activeProject.id },
    });
  }

  if (processingTasks.length > 0) {
    todos.push({
      id: "processing-tasks",
      type: "processing_tasks",
      level: "primary",
      text: `任务队列：有 ${processingTasks.length} 条任务仍在处理中`,
      count: processingTasks.length,
      targetRoute: "/projects",
      relatedEntity: { projectId: activeProject.id },
    });
  }

  const evaluationMap = generationVersions.length
    ? new Map(
        (
          await db.evaluationResult.findMany({
            where: {
              generationVersionId: { in: generationVersions.map((item) => item.id) },
            },
            orderBy: { createdAt: "desc" },
          })
        ).map((item) => [item.generationVersionId, item]),
      )
    : new Map<string, {
        generationVersionId: string;
        overallJudgement: string;
        updatedAt: Date;
      }>();

  const timelineMap = generationVersions.length
    ? new Map(
        (
          await db.timelinePlan.findMany({
            where: {
              generationVersionId: { in: generationVersions.map((item) => item.id) },
            },
            select: {
              generationVersionId: true,
              totalDurationMs: true,
              timelineSegmentsJson: true,
            },
          })
        ).map((item) => [
          item.generationVersionId,
          {
            totalDurationMs: item.totalDurationMs,
            previewAssetId: pickTimelinePreviewAssetId(item.timelineSegmentsJson),
          },
        ]),
      )
    : new Map<string, {
        totalDurationMs: number;
        previewAssetId: string | null;
      }>();

  const recentGenerationVersions = generationVersions.slice(0, 3).map((item, index) => {
    const evalRecord = evaluationMap.get(item.id);
    const timelineRecord = timelineMap.get(item.id);
    const durationMs = timelineRecord?.totalDurationMs ?? null;
    const previewAssetId = timelineRecord?.previewAssetId ?? item.sourceAssetIds?.[0] ?? null;
    const hasPreview = previewAssetId ? previewableAssetMap.get(previewAssetId) === true : false;
    return {
      id: item.id,
      title: `${activeProject.name} - ${item.versionType}`,
      versionType: item.versionType,
      generationStrategy: item.generationStrategy,
      status: item.status,
      statusLabel: item.status === "ready" ? "已完成" : item.status === "failed" ? "失败" : "处理中",
      durationMs,
      durationLabel: formatDurationLabel(durationMs),
      thumbnailUrl: hasPreview && previewAssetId
        ? `/api/projects/${activeProject.id}/assets/${previewAssetId}/preview`
        : null,
      evaluationSummary: evalRecord?.overallJudgement || shorten(item.summary, 24),
      evaluationScore: evalRecord?.overallJudgement || null,
      updatedAt: item.updatedAt,
      targetRoute: "/generation-center/version-generation",
    };
  });

  const nextRecommendedAction = todos[0]
    ? {
        actionKey: todos[0].type,
        title: todos[0].text,
        description: `建议前往${todos[0].targetRoute}完成当前最关键的一步。`,
        targetRoute: todos[0].targetRoute,
      }
    : {
        actionKey: "review_latest_generation",
        title: "查看最近生成版本",
        description: "当前主流程已经较完整，可以回看版本结果并继续优化。",
        targetRoute: recentGenerationVersions.length > 0 ? "/generation-center/version-generation" : "/projects",
      };

  return {
    projects,
    context: {
      projectId: activeProject.id,
      referenceVideoId: activeReferenceVideo?.id ?? null,
      generationVersionId: activeGenerationVersion?.id ?? null,
    },
    activeProject,
    activeReferenceVideo,
    activeGenerationVersion,
    metrics: {
      projectCount,
      referenceVideoCount: referenceVideos.length,
      assetCount: userAssets.length,
      generationVersionCount: generationVersions.length,
    },
    workflow: {
      ...workflow,
      updatedAt:
        timeline?.updatedAt
        ?? evaluation?.updatedAt
        ?? activeGenerationVersion?.updatedAt
        ?? gapAnalysis?.updatedAt
        ?? template?.updatedAt
        ?? analysis?.updatedAt
        ?? activeReferenceVideo?.updatedAt
        ?? activeProject.updatedAt,
    },
    progressRows: [
      {
        id: "workflow-main",
        name: activeProject.name,
        percent: workflow.progressPercent,
        stage: workflow.completedStages,
        status: workflow.currentStage,
        updatedAt:
          timeline?.updatedAt
          ?? evaluation?.updatedAt
          ?? activeGenerationVersion?.updatedAt
          ?? gapAnalysis?.updatedAt
          ?? template?.updatedAt
          ?? analysis?.updatedAt
          ?? activeProject.updatedAt,
      },
      {
        id: "reference-chain",
        name: activeReferenceVideo?.fileName ?? "参考样片链路",
        percent: formatProgress(referenceChain.completedStages, 3),
        stage: Math.min(referenceChain.completedStages, 3),
        status: referenceChain.currentStage,
        updatedAt:
          template?.updatedAt
          ?? analysis?.updatedAt
          ?? activeReferenceVideo?.updatedAt
          ?? activeProject.updatedAt,
      },
      {
        id: "generation-chain",
        name: generationVersions.length > 0 ? "版本生成链路" : "版本生成链路（待开始）",
        percent: formatProgress(Math.max(0, generationChain.completedStages - 3), 4),
        stage: Math.max(0, generationChain.completedStages - 3),
        status: generationChain.currentStage,
        updatedAt:
          timeline?.updatedAt
          ?? evaluation?.updatedAt
          ?? activeGenerationVersion?.updatedAt
          ?? gapAnalysis?.updatedAt
          ?? activeProject.updatedAt,
      },
    ],
    todos,
    recentGenerationVersions,
    nextRecommendedAction,
  };
}
