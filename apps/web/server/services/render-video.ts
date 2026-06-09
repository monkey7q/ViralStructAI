import path from "node:path";
import { promises as fs } from "node:fs";
import { db } from "@/server/db";
import { getTimelinePlan } from "@/server/services/timeline";
import { getUserAssetById } from "@/server/services/uploads";
import {
  ensureDirectory,
  getReferenceVideoTimelineDir,
} from "@/server/utils/storage";
import type { TimelinePlanPayload } from "@attentioncut/shared";
import type {
  TimelineRenderCta,
  TimelineRenderSegment,
  TimelineVideoInputProps,
} from "../../remotion-render/timeline-video";

type RenderStatus = "missing" | "processing" | "ready" | "failed";

type TimelinePlanRecord = Awaited<ReturnType<typeof getTimelinePlan>>;

type RenderVideoArtifact = {
  status: RenderStatus;
  videoUrl: string | null;
  filePath: string | null;
  updatedAt: Date | null;
  task: {
    id: string;
    status: string;
    stage: string | null;
    message: string | null;
    updatedAt: Date;
  } | null;
};

const RENDER_TASK_TYPE = "render_video";
const FPS = 30;

let bundlePromise: Promise<string> | null = null;

async function importAtRuntime(moduleName: string) {
  const runtimeImport = new Function("moduleName", "return import(moduleName);") as (
    value: string,
  ) => Promise<unknown>;
  return runtimeImport(moduleName);
}

function toFrames(durationMs: number) {
  return Math.max(1, Math.round((durationMs / 1000) * FPS));
}

function getEntryPointPath() {
  return path.join(process.cwd(), "remotion-render", "index.ts");
}

async function getServeUrl() {
  const { bundle } = (await importAtRuntime("@remotion/bundler")) as {
    bundle: (input: {
      entryPoint: string;
      webpackOverride?: (config: unknown) => unknown;
    }) => Promise<string>;
  };

  if (!bundlePromise) {
    bundlePromise = bundle({
      entryPoint: getEntryPointPath(),
      webpackOverride: (config) => config,
    });
  }

  return bundlePromise;
}

function getRenderOutputPath(projectId: string, referenceVideoId: string, generationVersionId?: string) {
  const suffix = generationVersionId ? `timeline-render-${generationVersionId}.mp4` : "timeline-render.mp4";
  return path.join(
    getReferenceVideoTimelineDir(projectId, referenceVideoId),
    suffix,
  );
}

function buildRenderedVideoUrl(projectId: string, referenceVideoId: string, generationVersionId?: string) {
  const query = generationVersionId ? `?generationVersionId=${encodeURIComponent(generationVersionId)}` : "";
  return `/api/projects/${projectId}/reference-videos/${referenceVideoId}/rendered-video${query}`;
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

async function getLatestRenderTask(projectId: string, referenceVideoId: string, generationVersionId?: string) {
  return db.task.findFirst({
    where: {
      projectId,
      referenceVideoId,
      type: RENDER_TASK_TYPE,
      ...(generationVersionId ? { message: { contains: generationVersionId } } : {}),
    },
    orderBy: { createdAt: "desc" },
    select: {
      id: true,
      status: true,
      stage: true,
      message: true,
      updatedAt: true,
    },
  });
}

async function resolveAssetMedia(
  projectId: string,
  origin: string,
  assetId: string | null,
) {
  if (!assetId) {
    return {
      assetType: null,
      mediaUrl: null,
    };
  }

  const asset = await getUserAssetById(projectId, assetId);
  if (!asset) {
    return {
      assetType: null,
      mediaUrl: null,
    };
  }

  if (asset.assetType !== "video" && asset.assetType !== "image") {
    return {
      assetType: asset.assetType ?? null,
      mediaUrl: null,
    };
  }

  return {
    assetType: asset.assetType ?? null,
    mediaUrl: `${origin}/api/projects/${projectId}/assets/${assetId}/media`,
  };
}

async function buildRenderInputProps(input: {
  projectId: string;
  referenceVideoId: string;
  origin: string;
  timelinePlan: NonNullable<TimelinePlanRecord>;
}): Promise<TimelineVideoInputProps> {
  const timelinePlan = input.timelinePlan as unknown as TimelinePlanPayload & {
    status?: string;
    updatedAt?: Date | string;
  };

  let cursorFrame = 0;
  const segments: TimelineRenderSegment[] = [];

  for (const segment of timelinePlan.timelineSegments ?? []) {
    const assetMedia = await resolveAssetMedia(
      input.projectId,
      input.origin,
      segment.assetId,
    );

    const durationInFrames = toFrames(segment.durationMs);
    segments.push({
      index: segment.index,
      label: segment.label,
      scriptDraft: segment.scriptDraft,
      visualPlan: segment.visualPlan,
      subtitleLines: Array.isArray(segment.subtitleLines) ? segment.subtitleLines : [segment.scriptDraft],
      emphasis: segment.emphasis ?? "neutral",
      startFrame: cursorFrame,
      durationInFrames,
      sourceStartFrame: toFrames(segment.sourceStartMs ?? 0),
      sourceDurationInFrames: toFrames(segment.sourceDurationMs ?? segment.durationMs),
      assetType: assetMedia.assetType,
      mediaUrl: assetMedia.mediaUrl,
    });
    cursorFrame += durationInFrames;
  }

  let cta: TimelineRenderCta | null = null;
  if (timelinePlan.ctaPlacement) {
    cta = {
      startFrame: toFrames(timelinePlan.ctaPlacement.startMs),
      durationInFrames: toFrames(timelinePlan.ctaPlacement.durationMs),
      scriptDraft: timelinePlan.ctaPlacement.scriptDraft,
      presentation: timelinePlan.ctaPlacement.presentation,
    };
  }

  return {
    title: timelinePlan.summary,
    totalDurationMs: timelinePlan.totalDurationMs,
    segments,
    cta,
  };
}

async function runRenderVideo(input: {
  taskId: string;
  projectId: string;
  referenceVideoId: string;
  origin: string;
  generationVersionId?: string;
}) {
  await updateTask(input.taskId, {
    status: "processing",
    stage: "prepare_timeline",
    startedAt: new Date(),
    message: "preparing render timeline",
  });

  const timelinePlan = await getTimelinePlan(
    input.projectId,
    input.referenceVideoId,
    input.generationVersionId,
  );
  if (!timelinePlan || timelinePlan.status !== "ready") {
    throw new Error("TIMELINE_PLAN_NOT_FOUND");
  }

  const inputProps = await buildRenderInputProps({
    projectId: input.projectId,
    referenceVideoId: input.referenceVideoId,
    origin: input.origin,
    timelinePlan,
  });

  await updateTask(input.taskId, {
    stage: "bundle_remotion",
    message: "bundling remotion composition",
  });

  const serveUrl = await getServeUrl();

  await updateTask(input.taskId, {
    stage: "render_video",
    message: "rendering mp4 video",
  });

  const { selectComposition, renderMedia } = (await importAtRuntime("@remotion/renderer")) as {
    selectComposition: (input: {
      serveUrl: string;
      id: string;
      inputProps: TimelineVideoInputProps;
    }) => Promise<unknown>;
    renderMedia: (input: {
      serveUrl: string;
      composition: unknown;
      codec: string;
      outputLocation: string;
      inputProps: TimelineVideoInputProps;
      overwrite: boolean;
      chromiumOptions?: { gl?: string };
    }) => Promise<void>;
  };

  const composition = await selectComposition({
    serveUrl,
    id: "timeline-video",
    inputProps,
  });

  const timelineDir = getReferenceVideoTimelineDir(input.projectId, input.referenceVideoId);
  await ensureDirectory(timelineDir);
  const outputLocation = getRenderOutputPath(
    input.projectId,
    input.referenceVideoId,
    timelinePlan.generationVersionId,
  );

  await renderMedia({
    serveUrl,
    composition,
    codec: "h264",
    outputLocation,
    inputProps,
    overwrite: true,
    chromiumOptions: {
      gl: "angle",
    },
  });

  await updateTask(input.taskId, {
    status: "success",
    stage: "completed",
    finishedAt: new Date(),
    message: "rendered video completed",
  });
}

async function handleRenderFailure(taskId: string, error: unknown) {
  const message =
    error instanceof Error ? error.message : "render video failed";

  await updateTask(taskId, {
    status: "failed",
    finishedAt: new Date(),
    message,
  });
}

export async function triggerRenderVideo(
  projectId: string,
  referenceVideoId: string,
  origin: string,
  generationVersionId?: string,
) {
  const timelinePlan = await getTimelinePlan(projectId, referenceVideoId, generationVersionId);
  if (!timelinePlan || timelinePlan.status !== "ready") {
    throw new Error("TIMELINE_PLAN_NOT_FOUND");
  }

  const task = await db.task.create({
    data: {
      projectId,
      referenceVideoId,
      type: RENDER_TASK_TYPE,
      status: "pending",
      stage: "queued",
      message: `queued for remotion rendering:${timelinePlan.generationVersionId}`,
    },
  });

  void runRenderVideo({
    taskId: task.id,
    projectId,
    referenceVideoId,
    origin,
    generationVersionId: timelinePlan.generationVersionId,
  }).catch(async (error) => {
    await handleRenderFailure(task.id, error);
  });

  return task;
}

export async function getRenderedVideoArtifact(
  projectId: string,
  referenceVideoId: string,
  generationVersionId?: string,
): Promise<RenderVideoArtifact> {
  const filePath = getRenderOutputPath(projectId, referenceVideoId, generationVersionId);
  const task = await getLatestRenderTask(projectId, referenceVideoId, generationVersionId);

  try {
    const stat = await fs.stat(filePath);
    return {
      status: "ready",
      videoUrl: buildRenderedVideoUrl(projectId, referenceVideoId, generationVersionId),
      filePath,
      updatedAt: stat.mtime,
      task,
    };
  } catch {
    if (task?.status === "processing" || task?.status === "pending") {
      return {
        status: "processing",
        videoUrl: null,
        filePath: null,
        updatedAt: task.updatedAt,
        task,
      };
    }

    if (task?.status === "failed") {
      return {
        status: "failed",
        videoUrl: null,
        filePath: null,
        updatedAt: task.updatedAt,
        task,
      };
    }

    return {
      status: "missing",
      videoUrl: null,
      filePath: null,
      updatedAt: null,
      task,
    };
  }
}

export async function getRenderedVideoFilePath(
  projectId: string,
  referenceVideoId: string,
  generationVersionId?: string,
) {
  const filePath = getRenderOutputPath(projectId, referenceVideoId, generationVersionId);
  try {
    await fs.access(filePath);
  } catch {
    throw new Error("RENDERED_VIDEO_NOT_FOUND");
  }
  return filePath;
}
