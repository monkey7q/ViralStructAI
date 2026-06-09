import { db } from "@/server/db";
import { getReferenceVideoAnalysis } from "@/server/services/analysis";
import { getEvaluation } from "@/server/services/evaluation";
import { listGenerationVersions } from "@/server/services/generation";
import { getMaterialGapAnalysis } from "@/server/services/material";
import { getProjectById } from "@/server/services/projects";
import { listProjectTasks } from "@/server/services/tasks";
import { getReferenceVideoTemplate } from "@/server/services/template";
import { getTimelinePlan } from "@/server/services/timeline";
import { listReferenceVideos, listUserAssets } from "@/server/services/uploads";

type ProjectActivity = {
  id: string;
  type:
    | "project_created"
    | "reference_uploaded"
    | "analysis_completed"
    | "template_generated"
    | "assets_uploaded"
    | "asset_understanding_completed"
    | "gap_analysis_completed"
    | "generation_completed"
    | "evaluation_completed"
    | "timeline_completed"
    | "task_failed";
  title: string;
  meta: string;
  occurredAt: string;
  route?: string | null;
  referenceVideoId?: string | null;
  generationVersionId?: string | null;
  taskId?: string | null;
};

function toIsoString(value: Date | string | null | undefined) {
  if (!value) {
    return null;
  }

  if (value instanceof Date) {
    return value.toISOString();
  }

  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? new Date(parsed).toISOString() : null;
}

function buildMeta(value: Date | string | null | undefined) {
  return toIsoString(value) ?? "-";
}

export async function listProjectActivities(projectId: string) {
  const project = await getProjectById(projectId);
  if (!project) {
    throw new Error("PROJECT_NOT_FOUND");
  }

  const [referenceVideos, userAssets, tasks] = await Promise.all([
    listReferenceVideos(projectId),
    listUserAssets(projectId),
    listProjectTasks(projectId),
  ]);

  const latestReference = referenceVideos[0] ?? null;
  const [analysis, template, gapAnalysis, generationVersions, evaluation, timeline, understandingTasks] =
    latestReference
      ? await Promise.all([
          getReferenceVideoAnalysis(projectId, latestReference.id),
          getReferenceVideoTemplate(projectId, latestReference.id),
          getMaterialGapAnalysis(projectId, latestReference.id),
          listGenerationVersions(projectId, latestReference.id),
          getEvaluation(projectId, latestReference.id),
          getTimelinePlan(projectId, latestReference.id),
          db.task.findMany({
            where: {
              projectId,
              type: {
                in: ["asset_understanding", "understanding"],
              },
              status: "success",
            },
            orderBy: { updatedAt: "desc" },
          }),
        ])
      : [null, null, null, [], null, null, []];

  const activities: ProjectActivity[] = [];

  if (project.createdAt) {
    activities.push({
      id: `project-${project.id}`,
      type: "project_created",
      title: "项目已创建",
      meta: buildMeta(project.createdAt),
      occurredAt: project.createdAt instanceof Date ? project.createdAt.toISOString() : String(project.createdAt),
      route: "/projects",
    });
  }

  if (latestReference) {
    activities.push({
      id: `reference-${latestReference.id}`,
      type: "reference_uploaded",
      title: `已上传参考视频 ${latestReference.fileName}`,
      meta: buildMeta(latestReference.createdAt ?? latestReference.updatedAt),
      occurredAt: buildMeta(latestReference.createdAt ?? latestReference.updatedAt),
      route: "/reference-analysis/video-analysis",
      referenceVideoId: latestReference.id,
    });
  }

  if (analysis) {
    activities.push({
      id: `analysis-${asString((analysis as { id?: string }).id, "latest")}`,
      type: "analysis_completed",
      title: "已完成参考视频分析",
      meta: buildMeta((analysis as { updatedAt?: string | Date }).updatedAt),
      occurredAt: buildMeta((analysis as { updatedAt?: string | Date }).updatedAt),
      route: "/reference-analysis/video-analysis",
      referenceVideoId: latestReference?.id ?? null,
    });
  }

  if (template) {
    activities.push({
      id: `template-${asString((template as { id?: string }).id, "latest")}`,
      type: "template_generated",
      title: `已生成结构模板 ${asString((template as { name?: string }).name, "")}`.trim(),
      meta: buildMeta((template as { updatedAt?: string | Date }).updatedAt),
      occurredAt: buildMeta((template as { updatedAt?: string | Date }).updatedAt),
      route: "/reference-analysis/structure-template",
      referenceVideoId: latestReference?.id ?? null,
    });
  }

  if (userAssets.length > 0) {
    activities.push({
      id: `assets-${projectId}`,
      type: "assets_uploaded",
      title: `已上传 ${userAssets.length} 个用户素材`,
      meta: buildMeta(userAssets[0]?.createdAt ?? userAssets[0]?.updatedAt),
      occurredAt: buildMeta(userAssets[0]?.createdAt ?? userAssets[0]?.updatedAt),
      route: "/asset-library/asset-management",
    });
  }

  if (understandingTasks.length > 0) {
    activities.push({
      id: `understanding-${understandingTasks[0].id}`,
      type: "asset_understanding_completed",
      title: "已完成素材理解",
      meta: buildMeta(understandingTasks[0].updatedAt),
      occurredAt: buildMeta(understandingTasks[0].updatedAt),
      route: "/asset-library/asset-understanding",
      taskId: understandingTasks[0].id,
    });
  }

  if (gapAnalysis) {
    activities.push({
      id: `gap-${asString((gapAnalysis as { id?: string }).id, "latest")}`,
      type: "gap_analysis_completed",
      title: "已完成缺口分析",
      meta: buildMeta((gapAnalysis as { updatedAt?: string | Date }).updatedAt),
      occurredAt: buildMeta((gapAnalysis as { updatedAt?: string | Date }).updatedAt),
      route: "/generation-center/gap-analysis",
      referenceVideoId: latestReference?.id ?? null,
    });
  }

  generationVersions.slice(0, 3).forEach((item) => {
    activities.push({
      id: `generation-${item.id}`,
      type: "generation_completed",
      title: `已生成版本 ${item.versionType}`,
      meta: buildMeta(item.updatedAt),
      occurredAt: buildMeta(item.updatedAt),
      route: "/generation-center/version-generation",
      referenceVideoId: latestReference?.id ?? null,
      generationVersionId: item.id,
    });
  });

  if (evaluation) {
    activities.push({
      id: `evaluation-${asString((evaluation as { id?: string }).id, "latest")}`,
      type: "evaluation_completed",
      title: "已完成效果评估",
      meta: buildMeta((evaluation as { updatedAt?: string | Date }).updatedAt),
      occurredAt: buildMeta((evaluation as { updatedAt?: string | Date }).updatedAt),
      route: "/timeline",
      referenceVideoId: latestReference?.id ?? null,
      generationVersionId: asNullableString(
        (evaluation as { generationVersionId?: string }).generationVersionId,
      ),
    });
  }

  if (timeline) {
    activities.push({
      id: `timeline-${asString((timeline as { id?: string }).id, "latest")}`,
      type: "timeline_completed",
      title: "已生成时间线",
      meta: buildMeta((timeline as { updatedAt?: string | Date }).updatedAt),
      occurredAt: buildMeta((timeline as { updatedAt?: string | Date }).updatedAt),
      route: "/timeline",
      referenceVideoId: latestReference?.id ?? null,
      generationVersionId: asNullableString(
        (timeline as { generationVersionId?: string }).generationVersionId,
      ),
    });
  }

  tasks
    .filter((item) => item.status === "failed")
    .slice(0, 3)
    .forEach((item) => {
      activities.push({
        id: `task-failed-${item.id}`,
        type: "task_failed",
        title: `${item.type ? item.type.replace(/[_-]/g, " ") : "task"} 执行失败`,
        meta: buildMeta(item.updatedAt),
        occurredAt: buildMeta(item.updatedAt),
        route: "/projects",
        referenceVideoId: item.referenceVideoId ?? null,
        taskId: item.id,
      });
    });

  return activities
    .filter((item) => item.occurredAt !== "-")
    .sort((left, right) => (left.occurredAt < right.occurredAt ? 1 : -1));
}

function asString(value: unknown, fallback: string) {
  return typeof value === "string" && value.trim() ? value : fallback;
}

function asNullableString(value: unknown) {
  return typeof value === "string" && value.trim() ? value : null;
}
