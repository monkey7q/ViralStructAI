import {
  analysisResultSchema,
  type AnalysisResultPayload,
} from "@attentioncut/shared";
import { execFile, spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { existsSync, readdirSync } from "node:fs";
import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import ffmpegPath from "ffmpeg-static";
import {
  summarizeFramesWithDoubao,
  callDoubaoTextViaPythonSdk,
  transcribeAudioWithDoubao,
} from "@/server/clients/doubao";
import { db } from "@/server/db";
import { getReferenceVideoById } from "@/server/services/uploads";
import { readPrompt } from "@/server/utils/prompts";
import {
  ensureDirectory,
  getReferenceVideoAnalysisDir,
  getReferenceVideoDerivedDir,
} from "@/server/utils/storage";

const execFileAsync = promisify(execFile);

type ManifestFrame = {
  index: number;
  timestampMs: number;
  fileName: string;
  filePath: string;
};

type ManifestData = {
  metadata?: {
    durationMs?: number | null;
    width?: number | null;
    height?: number | null;
    fps?: number | null;
    hasAudio?: boolean;
    aspectRatio?: string | null;
  };
  frames?: ManifestFrame[];
};

type TranscriptArtifact = {
  fullTranscript: string;
  segments: Array<{
    index: number;
    text: string;
  }>;
  language: string;
};

function findWorkspaceRoot() {
  let currentDir = process.cwd();

  while (true) {
    if (existsSync(path.join(currentDir, "pnpm-workspace.yaml"))) {
      return currentDir;
    }

    const parentDir = path.dirname(currentDir);
    if (parentDir === currentDir) {
      return process.cwd();
    }

    currentDir = parentDir;
  }
}

function resolveInstalledPackageDir(packageName: string) {
  const workspaceRoot = findWorkspaceRoot();
  const pnpmDir = path.join(workspaceRoot, "node_modules", ".pnpm");

  if (!existsSync(pnpmDir)) {
    return null;
  }

  const packageDirName = readdirSync(pnpmDir).find((entry) =>
    entry.startsWith(`${packageName}@`),
  );

  if (!packageDirName) {
    return null;
  }

  const packageDir = path.join(
    pnpmDir,
    packageDirName,
    "node_modules",
    packageName,
  );

  return existsSync(packageDir) ? packageDir : null;
}

function resolveFfmpegExecutablePath() {
  const packageDir = resolveInstalledPackageDir("ffmpeg-static");
  if (!packageDir) {
    if (!ffmpegPath) {
      throw new Error("FFMPEG_NOT_AVAILABLE");
    }

    return ffmpegPath;
  }

  const executableName = process.platform === "win32" ? "ffmpeg.exe" : "ffmpeg";
  const candidate = path.join(packageDir, executableName);

  if (existsSync(candidate)) {
    return candidate;
  }

  if (!ffmpegPath) {
    throw new Error("FFMPEG_NOT_AVAILABLE");
  }

  return ffmpegPath;
}

async function compressFrameImage(framePath: string) {
  const ffmpegExecutable = resolveFfmpegExecutablePath();
  const tempOutputPath = path.join(
    os.tmpdir(),
    `attentioncut-analysis-frame-${randomUUID()}.jpg`,
  );

  await new Promise<void>((resolve, reject) => {
    const child = spawn(
      ffmpegExecutable,
      [
        "-y",
        "-i",
        framePath,
        "-vf",
        "scale=512:-2:force_original_aspect_ratio=decrease",
        "-q:v",
        "18",
        tempOutputPath,
      ],
      { stdio: ["ignore", "ignore", "pipe"] },
    );

    let stderr = "";
    child.stderr.on("data", (chunk) => {
      stderr += chunk.toString();
    });
    child.on("error", reject);
    child.on("close", (code) => {
      if (code === 0) {
        resolve();
        return;
      }
      reject(new Error(`ffmpeg frame compression failed with code ${code}: ${stderr}`));
    });
  });

  return tempOutputPath;
}

function pickRepresentativeFrames(frames: ManifestFrame[], maxFrames: number) {
  if (frames.length <= maxFrames) {
    return frames;
  }

  if (maxFrames === 1) {
    return [frames[0]];
  }

  const selected: ManifestFrame[] = [];
  const lastIndex = frames.length - 1;

  for (let i = 0; i < maxFrames; i += 1) {
    const frameIndex = Math.round((i * lastIndex) / (maxFrames - 1));
    selected.push(frames[frameIndex]);
  }

  return selected;
}

function buildMetadataSummary(manifest: ManifestData) {
  const metadata = manifest.metadata;
  if (!metadata) {
    return "";
  }

  return [
    metadata.durationMs ? `durationMs=${metadata.durationMs}` : null,
    metadata.width && metadata.height
      ? `resolution=${metadata.width}x${metadata.height}`
      : null,
    metadata.fps ? `fps=${metadata.fps}` : null,
    typeof metadata.hasAudio === "boolean"
      ? `hasAudio=${metadata.hasAudio}`
      : null,
    metadata.aspectRatio ? `aspectRatio=${metadata.aspectRatio}` : null,
  ]
    .filter(Boolean)
    .join(", ");
}

async function writeJsonFile(filePath: string, data: unknown) {
  await fs.writeFile(filePath, `${JSON.stringify(data, null, 2)}\n`, "utf8");
}

function parseModelJson<T>(rawText: string, parser: (value: unknown) => T) {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    throw new Error("ANALYSIS_RESULT_PARSE_ERROR");
  }
  return parser(normalizeAnalysisCandidate(parsed));
}

function coerceNumberOrNull(value: unknown) {
  if (typeof value === "number") {
    return value;
  }

  if (typeof value === "string") {
    const trimmed = value.trim();
    if (!trimmed) {
      return value;
    }

    const parsed = Number(trimmed);
    return Number.isFinite(parsed) ? parsed : value;
  }

  return value;
}

function normalizeAnalysisCandidate(value: unknown): unknown {
  if (!value || typeof value !== "object") {
    return value;
  }

  const candidate = structuredClone(value) as Record<string, unknown>;

  const hook =
    candidate.hook && typeof candidate.hook === "object"
      ? (candidate.hook as Record<string, unknown>)
      : null;
  if (hook) {
    hook.startTime = coerceNumberOrNull(hook.startTime);
    hook.endTime = coerceNumberOrNull(hook.endTime);
  }

  const segments = Array.isArray(candidate.segments) ? candidate.segments : [];
  for (const segment of segments) {
    if (!segment || typeof segment !== "object") {
      continue;
    }

    const record = segment as Record<string, unknown>;
    record.index = coerceNumberOrNull(record.index);
    record.startMs = coerceNumberOrNull(record.startMs);
    record.endMs = coerceNumberOrNull(record.endMs);
  }

  const cta =
    candidate.cta && typeof candidate.cta === "object"
      ? (candidate.cta as Record<string, unknown>)
      : null;
  if (cta) {
    cta.startMs = coerceNumberOrNull(cta.startMs);
    cta.endMs = coerceNumberOrNull(cta.endMs);
  }

  return candidate;
}

async function normalizeAnalysisResult(rawText: string) {
  const normalizePrompt = await readPrompt(
    path.join("analysis", "final-analysis-normalize-v1.txt"),
  );

  const normalizeResult = await callDoubaoTextViaPythonSdk({
    systemPrompt: normalizePrompt.trim(),
    userContent: rawText,
  });

  return normalizeResult.text.trim();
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

async function readJsonArtifact<T>(filePath: string | null | undefined) {
  if (!filePath) {
    return null;
  }

  try {
    const raw = await fs.readFile(filePath, "utf8");
    return JSON.parse(raw) as T;
  } catch {
    return null;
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

async function buildReferenceVisualSummary(input: {
  projectId: string;
  referenceVideoId: string;
}) {
  const derivedDir = getReferenceVideoDerivedDir(input.projectId, input.referenceVideoId);
  const manifestPath = path.join(derivedDir, "manifest.json");
  const manifest = JSON.parse(
    await fs.readFile(manifestPath, "utf8"),
  ) as ManifestData;
  const frames = Array.isArray(manifest.frames) ? manifest.frames : [];

  if (frames.length === 0) {
    throw new Error("FRAMES_NOT_FOUND");
  }

  const selectedFrames = pickRepresentativeFrames(frames, 3);
  const promptTemplate = await readPrompt(path.join("analysis", "visual-summary-v1.txt"));
  const tempFrames = await Promise.all(
    selectedFrames.map(async (frame) => ({
      frameIndex: frame.index,
      timestampMs: frame.timestampMs,
      filePath: await compressFrameImage(frame.filePath),
    })),
  );

  try {
    const result = await summarizeFramesWithDoubao({
      frames: tempFrames,
      metadataSummary: buildMetadataSummary(manifest),
      promptTemplate,
    });

    return {
      selectedFrames,
      metadataSummary: buildMetadataSummary(manifest),
      visualSummary: result.visualSummary,
      rawResponse: result.rawResponse,
    };
  } finally {
    await Promise.all(
      tempFrames.map((frame) => fs.rm(frame.filePath, { force: true })),
    );
  }
}

async function buildReferenceTranscript(input: {
  projectId: string;
  referenceVideoId: string;
}) {
  const derivedDir = getReferenceVideoDerivedDir(input.projectId, input.referenceVideoId);
  const audioPath = path.join(derivedDir, "audio.wav");

  try {
    await fs.access(audioPath);
  } catch {
    throw new Error("AUDIO_NOT_FOUND");
  }

  const result = await transcribeAudioWithDoubao({ audioPath });

  return {
    transcript: result.transcript satisfies TranscriptArtifact,
    rawResponse: result.rawResponse,
  };
}

async function runReferenceVideoAnalysis(input: {
  taskId: string;
  projectId: string;
  referenceVideoId: string;
}) {
  const referenceVideo = await getReferenceVideoById(input.projectId, input.referenceVideoId);
  if (!referenceVideo) {
    throw new Error("REFERENCE_VIDEO_NOT_FOUND");
  }

  const analysisDir = getReferenceVideoAnalysisDir(input.projectId, input.referenceVideoId);
  await ensureDirectory(analysisDir);

  await updateTask(input.taskId, {
    status: "processing",
    stage: "transcript",
    startedAt: new Date(),
    message: "building transcript",
  });

  const transcriptResult = await buildReferenceTranscript(input);
  const transcriptPath = path.join(analysisDir, "transcript.json");
  await writeJsonFile(transcriptPath, transcriptResult.transcript);

  await updateTask(input.taskId, {
    status: "processing",
    stage: "visual_understanding",
    message: "building visual summary",
  });

  const visual = await buildReferenceVisualSummary(input);
  const visualSummaryPath = path.join(analysisDir, "visual-summary.json");
  const visualRawPath = path.join(analysisDir, "visual-raw-response.json");
  await writeJsonFile(visualSummaryPath, visual.visualSummary);
  await writeJsonFile(visualRawPath, visual.rawResponse);

  await updateTask(input.taskId, {
    stage: "final_analysis",
    message: "building structured analysis result",
  });

  const finalPromptTemplate = await readPrompt(path.join("analysis", "final-analysis-v1.txt"));
  const finalUserPrompt = [
    finalPromptTemplate.trim(),
    `Reference video id: ${input.referenceVideoId}.`,
    visual.metadataSummary ? `Video metadata: ${visual.metadataSummary}.` : "",
    `Transcript JSON: ${JSON.stringify(transcriptResult.transcript)}`,
    `Visual summary JSON: ${JSON.stringify(visual.visualSummary)}`,
  ]
    .filter(Boolean)
    .join("\n\n");

  const analysisModelResult = await callDoubaoTextViaPythonSdk({
    systemPrompt:
      "你是一名短视频结构分析师。请只返回符合要求的合法 JSON，且所有可读文本内容使用简体中文。",
    userContent: finalUserPrompt,
  });

  const analysisRawText = analysisModelResult.text.trim();

  let parsedAnalysis: AnalysisResultPayload;
  try {
    parsedAnalysis = parseModelJson(analysisRawText, (value) =>
      analysisResultSchema.parse(value),
    );
  } catch (error) {
    if (
      error instanceof Error &&
      error.message === "ANALYSIS_RESULT_PARSE_ERROR"
    ) {
      throw error;
    }

    const normalizedRawText = await normalizeAnalysisResult(analysisRawText);
    parsedAnalysis = parseModelJson(normalizedRawText, (value) =>
      analysisResultSchema.parse(value),
    );
  }

  await updateTask(input.taskId, {
    stage: "persisting",
    message: "writing analysis artifacts",
  });

  const analysisResultPath = path.join(analysisDir, "analysis-result.json");
  const rawModelOutputPath = path.join(analysisDir, "raw-model-output.json");
  await writeJsonFile(analysisResultPath, parsedAnalysis);
  await writeJsonFile(rawModelOutputPath, {
    response: analysisModelResult.rawResponse,
  });

  const stored = await db.analysisResult.upsert({
    where: { referenceVideoId: input.referenceVideoId },
    create: {
      projectId: input.projectId,
      referenceVideoId: input.referenceVideoId,
      status: "ready",
      summary: parsedAnalysis.summary,
      hookJson: JSON.stringify(parsedAnalysis.hook),
      segmentsJson: JSON.stringify(parsedAnalysis.segments),
      rhythmJson: JSON.stringify(parsedAnalysis.rhythm),
      sellingPointFlowJson: JSON.stringify(parsedAnalysis.sellingPointFlow),
      ctaJson: JSON.stringify(parsedAnalysis.cta),
      packagingStyleJson: JSON.stringify(parsedAnalysis.packagingStyle),
      directorNotesJson: JSON.stringify(parsedAnalysis.directorNotes),
      visualSummaryPath,
      analysisResultPath,
      rawModelOutputPath,
    },
    update: {
      status: "ready",
      summary: parsedAnalysis.summary,
      hookJson: JSON.stringify(parsedAnalysis.hook),
      segmentsJson: JSON.stringify(parsedAnalysis.segments),
      rhythmJson: JSON.stringify(parsedAnalysis.rhythm),
      sellingPointFlowJson: JSON.stringify(parsedAnalysis.sellingPointFlow),
      ctaJson: JSON.stringify(parsedAnalysis.cta),
      packagingStyleJson: JSON.stringify(parsedAnalysis.packagingStyle),
      directorNotesJson: JSON.stringify(parsedAnalysis.directorNotes),
      visualSummaryPath,
      analysisResultPath,
      rawModelOutputPath,
    },
  });

  await updateTask(input.taskId, {
    status: "success",
    stage: "persisting",
    finishedAt: new Date(),
    message: "analysis completed",
  });

  return {
    taskId: input.taskId,
    analysisResult: stored,
  };
}

async function handleAnalysisFailure(input: {
  taskId: string;
  error: unknown;
  projectId: string;
  referenceVideoId: string;
}) {
  const message = input.error instanceof Error ? input.error.message : "analysis failed";

  await db.analysisResult.upsert({
    where: { referenceVideoId: input.referenceVideoId },
    create: {
      projectId: input.projectId,
      referenceVideoId: input.referenceVideoId,
      status: "failed",
      summary: "",
    },
    update: {
      status: "failed",
      summary: "",
      hookJson: null,
      segmentsJson: null,
      rhythmJson: null,
      sellingPointFlowJson: null,
      ctaJson: null,
      packagingStyleJson: null,
      directorNotesJson: null,
      visualSummaryPath: null,
      analysisResultPath: null,
      rawModelOutputPath: null,
    },
  });

  await updateTask(input.taskId, {
    status: "failed",
    finishedAt: new Date(),
    message,
  });
}

function mapAnalysisResultRecord(record: {
  id: string;
  projectId: string;
  referenceVideoId: string;
  status: string;
  summary: string;
  hookJson: string | null;
  segmentsJson: string | null;
  rhythmJson: string | null;
  sellingPointFlowJson: string | null;
  ctaJson: string | null;
  packagingStyleJson: string | null;
  directorNotesJson: string | null;
  visualSummaryPath: string | null;
  analysisResultPath: string | null;
  rawModelOutputPath: string | null;
  createdAt: Date;
  updatedAt: Date;
}) {
  return {
    id: record.id,
    projectId: record.projectId,
    referenceVideoId: record.referenceVideoId,
    status: record.status,
    summary: record.summary,
    hook: safeParseStoredJson(record.hookJson, null),
    segments: safeParseStoredJson(record.segmentsJson, []),
    rhythm: safeParseStoredJson(record.rhythmJson, null),
    sellingPointFlow: safeParseStoredJson(record.sellingPointFlowJson, null),
    cta: safeParseStoredJson(record.ctaJson, null),
    packagingStyle: safeParseStoredJson(record.packagingStyleJson, null),
    directorNotes: safeParseStoredJson(record.directorNotesJson, null),
    transcriptPath: path.join(
      getReferenceVideoAnalysisDir(record.projectId, record.referenceVideoId),
      "transcript.json",
    ),
    visualSummaryPath: record.visualSummaryPath,
    analysisResultPath: record.analysisResultPath,
    rawModelOutputPath: record.rawModelOutputPath,
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
  };
}

export async function triggerReferenceVideoAnalysis(projectId: string, referenceVideoId: string) {
  const referenceVideo = await getReferenceVideoById(projectId, referenceVideoId);
  if (!referenceVideo) {
    throw new Error("REFERENCE_VIDEO_NOT_FOUND");
  }

  const task = await db.task.create({
    data: {
      projectId,
      type: "analyze",
      status: "pending",
      stage: "transcript",
      message: "queued for analysis",
      referenceVideoId,
    },
  });

  void runReferenceVideoAnalysis({
    taskId: task.id,
    projectId,
    referenceVideoId,
  }).catch(async (error) => {
    await handleAnalysisFailure({
      taskId: task.id,
      error,
      projectId,
      referenceVideoId,
    });
  });

  return task;
}

export async function getReferenceVideoAnalysis(projectId: string, referenceVideoId: string) {
  const record = await db.analysisResult.findFirst({
    where: {
      projectId,
      referenceVideoId,
    },
  });

  return record ? mapAnalysisResultRecord(record) : null;
}

export async function getReferenceVideoAnalysisArtifacts(
  projectId: string,
  referenceVideoId: string,
) {
  const record = await db.analysisResult.findFirst({
    where: {
      projectId,
      referenceVideoId,
    },
    select: {
      visualSummaryPath: true,
      analysisResultPath: true,
      rawModelOutputPath: true,
    },
  });

  if (!record) {
    return null;
  }

  const transcriptPath = path.join(
    getReferenceVideoAnalysisDir(projectId, referenceVideoId),
    "transcript.json",
  );

  return {
    transcriptPath,
    visualSummaryPath: record.visualSummaryPath,
    analysisResultPath: record.analysisResultPath,
    rawModelOutputPath: record.rawModelOutputPath,
    transcript: await readJsonArtifact(transcriptPath),
    visualSummary: await readJsonArtifact(record.visualSummaryPath),
    analysisResult: await readJsonArtifact(record.analysisResultPath),
  };
}
