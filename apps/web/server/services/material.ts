import {
  assetUnderstandingSchema,
  materialGapAnalysisSchema,
  structureTemplateSchema,
} from "@attentioncut/shared";
import path from "node:path";
import { existsSync, readdirSync } from "node:fs";
import { promises as fs } from "node:fs";
import os from "node:os";
import { randomUUID } from "node:crypto";
import { spawn } from "node:child_process";
import { db } from "@/server/db";
import {
  callDoubaoChat,
  summarizeFramesWithDoubao,
  callDoubaoTextViaPythonSdk,
  transcribeAudioWithDoubao,
} from "@/server/clients/doubao";
import { getUserAssetById, listUserAssets } from "@/server/services/uploads";
import { getReferenceVideoTemplate } from "@/server/services/template";
import { readPrompt } from "@/server/utils/prompts";
import {
  ensureDirectory,
  getReferenceVideoGapAnalysisDir,
  getUserAssetDerivedDir,
  getUserAssetUnderstandingDir,
} from "@/server/utils/storage";
import ffmpegPath from "ffmpeg-static";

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
  hasAudio?: boolean;
  audioPath?: string | null;
  frames?: ManifestFrame[];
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
    `attentioncut-material-frame-${randomUUID()}.jpg`,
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

async function readStoredJsonFile<T>(filePath: string) {
  try {
    const raw = await fs.readFile(filePath, "utf8");
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

function getAssetUnderstandingArtifactPaths(projectId: string, assetId: string) {
  const understandingDir = getUserAssetUnderstandingDir(projectId, assetId);
  return {
    understandingDir,
    transcriptPath: path.join(understandingDir, "transcript.json"),
    visualSummaryPath: path.join(understandingDir, "visual-summary.json"),
    understandingPath: path.join(understandingDir, "asset-understanding.json"),
    rawModelOutputPath: path.join(understandingDir, "raw-model-output.json"),
  };
}

async function recoverAssetUnderstandingFromArtifacts(projectId: string, assetId: string) {
  const {
    understandingPath,
    visualSummaryPath,
    transcriptPath,
    rawModelOutputPath,
  } = getAssetUnderstandingArtifactPaths(projectId, assetId);

  const storedUnderstanding = await readStoredJsonFile<unknown>(understandingPath);
  if (!storedUnderstanding || typeof storedUnderstanding !== "object") {
    return null;
  }

  const understanding = assetUnderstandingSchema.parse({
    ...(storedUnderstanding as Record<string, unknown>),
    assetId,
    projectId,
  });

  const hasVisualSummary = existsSync(visualSummaryPath);
  const hasTranscript = existsSync(transcriptPath);
  const hasRawModelOutput = existsSync(rawModelOutputPath);

  const stored = await db.assetUnderstanding.upsert({
    where: { userAssetId: assetId },
    create: {
      projectId,
      userAssetId: assetId,
      status: "ready",
      summary: understanding.summary,
      contentType: understanding.contentType,
      speakingPresence: understanding.speakingPresence,
      productPresence: understanding.productPresence,
      humanPresence: understanding.humanPresence,
      detectedCapabilitiesJson: JSON.stringify(understanding.detectedCapabilities),
      usableSlotTypesJson: JSON.stringify(understanding.usableSlotTypes),
      limitationsJson: JSON.stringify(understanding.limitations),
      understandingPath,
      visualSummaryPath: hasVisualSummary ? visualSummaryPath : null,
      transcriptPath: hasTranscript ? transcriptPath : null,
      rawModelOutputPath: hasRawModelOutput ? rawModelOutputPath : null,
    },
    update: {
      status: "ready",
      summary: understanding.summary,
      contentType: understanding.contentType,
      speakingPresence: understanding.speakingPresence,
      productPresence: understanding.productPresence,
      humanPresence: understanding.humanPresence,
      detectedCapabilitiesJson: JSON.stringify(understanding.detectedCapabilities),
      usableSlotTypesJson: JSON.stringify(understanding.usableSlotTypes),
      limitationsJson: JSON.stringify(understanding.limitations),
      understandingPath,
      visualSummaryPath: hasVisualSummary ? visualSummaryPath : null,
      transcriptPath: hasTranscript ? transcriptPath : null,
      rawModelOutputPath: hasRawModelOutput ? rawModelOutputPath : null,
    },
  });

  return stored;
}

function buildFallbackVisualSummary(
  manifest: ManifestData,
  frames: ManifestFrame[],
) {
  const selectedFrames = pickRepresentativeFrames(frames, 3);
  const durationMs = manifest.metadata?.durationMs ?? frames[frames.length - 1]?.timestampMs ?? 0;

  return {
    frameSummaries: selectedFrames.map((frame, index) => ({
      frameIndex: frame.index,
      timestampMs: frame.timestampMs,
      summary: `第 ${index + 1} 帧，时间点约 ${Math.round(frame.timestampMs / 1000)} 秒，可用于辅助判断该素材的主体画面与表达内容。`,
      visualType: "视频抽帧",
      detectedTexts: [],
      packagingHints: buildMetadataSummary(manifest) ? [buildMetadataSummary(manifest)] : [],
    })),
    visualPatternSummary: {
      overallStyle: "基于用户素材抽帧生成的通用视觉摘要",
      subtitleDensity: "未知，需结合原始画面进一步确认",
      emotionTone: "中性，需结合口播和场景进一步确认",
      transitionStyle: "按抽帧顺序进行粗粒度场景判断",
    },
    sceneHints:
      selectedFrames.length > 0
        ? selectedFrames.map((frame, index) => ({
            startMs: frame.timestampMs,
            endMs:
              selectedFrames[index + 1]?.timestampMs ??
              Math.max(frame.timestampMs + 1000, durationMs),
            hint: `素材在约 ${Math.round(frame.timestampMs / 1000)} 秒附近包含可供理解的代表性画面。`,
          }))
        : [
            {
              startMs: 0,
              endMs: Math.max(1000, durationMs),
              hint: "当前仅能基于素材元信息进行粗略视觉理解。",
            },
          ],
  };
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

function parseAssetUnderstanding(rawText: string, assetId: string, projectId: string) {
  let parsed: unknown;
  try {
    parsed = JSON.parse(extractJsonObjectText(rawText));
  } catch {
    throw new Error("ASSET_UNDERSTANDING_PARSE_ERROR");
  }

  if (!parsed || typeof parsed !== "object") {
    throw new Error("ASSET_UNDERSTANDING_PARSE_ERROR");
  }

  try {
    return assetUnderstandingSchema.parse({
      ...(parsed as Record<string, unknown>),
      assetId,
      projectId,
    });
  } catch {
    throw new Error("ASSET_UNDERSTANDING_PARSE_ERROR");
  }
}

function parseMaterialGapAnalysis(rawText: string, projectId: string, templateId: string) {
  let parsed: unknown;
  try {
    parsed = JSON.parse(extractJsonObjectText(rawText));
  } catch {
    throw new Error("MATERIAL_GAP_ANALYSIS_PARSE_ERROR");
  }

  if (!parsed || typeof parsed !== "object") {
    throw new Error("MATERIAL_GAP_ANALYSIS_PARSE_ERROR");
  }

  try {
    return materialGapAnalysisSchema.parse({
      ...(parsed as Record<string, unknown>),
      projectId,
      templateId,
    });
  } catch {
    throw new Error("MATERIAL_GAP_ANALYSIS_PARSE_ERROR");
  }
}

async function readUserAssetManifest(projectId: string, assetId: string) {
  const manifestPath = path.join(getUserAssetDerivedDir(projectId, assetId), "manifest.json");
  try {
    const raw = await fs.readFile(manifestPath, "utf8");
    return JSON.parse(raw) as ManifestData;
  } catch {
    throw new Error("PREPROCESS_NOT_READY");
  }
}

async function buildUserAssetVisualSummary(projectId: string, assetId: string) {
  const manifest = await readUserAssetManifest(projectId, assetId);
  const frames = Array.isArray(manifest.frames) ? manifest.frames : [];

  if (frames.length === 0) {
    throw new Error("FRAMES_NOT_FOUND");
  }

  const selectedFrames = pickRepresentativeFrames(frames, 3);
  const tempFrames = await Promise.all(
    selectedFrames.map(async (frame) => ({
      frameIndex: frame.index,
      timestampMs: frame.timestampMs,
      filePath: await compressFrameImage(frame.filePath),
    })),
  );

  try {
    try {
      const result = await summarizeFramesWithDoubao({
        frames: tempFrames,
        metadataSummary: buildMetadataSummary(manifest),
      });

      return {
        manifest,
        visualSummary: result.visualSummary,
        rawResponse: result.rawResponse,
      };
    } catch (error) {
      const { visualSummaryPath } = getAssetUnderstandingArtifactPaths(projectId, assetId);
      const storedVisualSummary = await readStoredJsonFile<unknown>(visualSummaryPath);

      if (storedVisualSummary && typeof storedVisualSummary === "object") {
        return {
          manifest,
          visualSummary: storedVisualSummary,
          rawResponse: {
            fallback: "stored_visual_summary",
          },
        };
      }

      if (shouldFallbackFromPythonSdk(error)) {
        return {
          manifest,
          visualSummary: buildFallbackVisualSummary(manifest, frames),
          rawResponse: {
            fallback: "heuristic_visual_summary",
            reason: error instanceof Error ? error.message : String(error),
          },
        };
      }

      throw error;
    }
  } finally {
    await Promise.all(tempFrames.map((frame) => fs.rm(frame.filePath, { force: true })));
  }
}

async function buildUserAssetTranscript(projectId: string, assetId: string) {
  const manifest = await readUserAssetManifest(projectId, assetId);
  const audioPath = manifest.audioPath;

  if (!audioPath || !manifest.hasAudio) {
    return {
      transcript: null,
      rawResponse: null,
    };
  }

  try {
    await fs.access(audioPath);
  } catch {
    throw new Error("AUDIO_NOT_FOUND");
  }

  try {
    const result = await transcribeAudioWithDoubao({ audioPath });
    return {
      transcript: result.transcript,
      rawResponse: result.rawResponse,
    };
  } catch (error) {
    const { transcriptPath } = getAssetUnderstandingArtifactPaths(projectId, assetId);
    const storedTranscript = await readStoredJsonFile<unknown>(transcriptPath);

    if (storedTranscript && typeof storedTranscript === "object") {
      return {
        transcript: storedTranscript,
        rawResponse: {
          fallback: "stored_transcript",
        },
      };
    }

    if (shouldFallbackFromPythonSdk(error)) {
      return {
        transcript: null,
        rawResponse: {
          fallback: "transcript_unavailable",
          reason: error instanceof Error ? error.message : String(error),
        },
      };
    }

    throw error;
  }
}

async function buildAssetUnderstanding(input: {
  projectId: string;
  assetId: string;
}) {
  const userAsset = await getUserAssetById(input.projectId, input.assetId);
  if (!userAsset) {
    throw new Error("USER_ASSET_NOT_FOUND");
  }

  if (userAsset.assetType !== "video" || userAsset.preprocessStatus !== "ready") {
    throw new Error("PREPROCESS_NOT_READY");
  }

  const visual = await buildUserAssetVisualSummary(input.projectId, input.assetId);
  const transcriptResult = await buildUserAssetTranscript(input.projectId, input.assetId);
  const promptTemplate = await readPrompt(path.join("material", "asset-understanding-v1.txt"));

  const userContent = [
    promptTemplate.trim(),
    `Project id: ${input.projectId}.`,
    `Asset id: ${input.assetId}.`,
    visual.manifest.metadata ? `Asset metadata JSON: ${JSON.stringify(visual.manifest.metadata)}` : "",
    transcriptResult.transcript
      ? `Asset transcript JSON: ${JSON.stringify(transcriptResult.transcript)}`
      : "Asset transcript JSON: null",
    `Asset visual summary JSON: ${JSON.stringify(visual.visualSummary)}`,
  ]
    .filter(Boolean)
    .join("\n\n");

  let modelResult: { text: string; rawResponse: unknown };
  try {
    modelResult = await callDoubaoTextViaPythonSdk({
      systemPrompt:
        "You are a video material understanding assistant. Return only valid JSON matching the requested schema.",
      userContent,
    });
  } catch (error) {
    if (!shouldFallbackFromPythonSdk(error)) {
      throw error;
    }

    const fallbackResult = await callDoubaoChat([
      {
        role: "system",
        content:
          "You are a video material understanding assistant. Return only valid JSON matching the requested schema.",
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

  return {
    understanding: parseAssetUnderstanding(modelResult.text.trim(), input.assetId, input.projectId),
    visualSummary: visual.visualSummary,
    visualRawResponse: visual.rawResponse,
    transcript: transcriptResult.transcript,
    transcriptRawResponse: transcriptResult.rawResponse,
    rawResponse: modelResult.rawResponse,
  };
}

async function persistAssetUnderstanding(input: {
  projectId: string;
  assetId: string;
  result: Awaited<ReturnType<typeof buildAssetUnderstanding>>;
}) {
  const understandingDir = getUserAssetUnderstandingDir(input.projectId, input.assetId);
  await ensureDirectory(understandingDir);

  const transcriptPath = path.join(understandingDir, "transcript.json");
  const visualSummaryPath = path.join(understandingDir, "visual-summary.json");
  const understandingPath = path.join(understandingDir, "asset-understanding.json");
  const rawModelOutputPath = path.join(understandingDir, "raw-model-output.json");

  if (input.result.transcript) {
    await writeJsonFile(transcriptPath, input.result.transcript);
  }
  await writeJsonFile(visualSummaryPath, input.result.visualSummary);
  await writeJsonFile(understandingPath, input.result.understanding);
  await writeJsonFile(rawModelOutputPath, {
    understandingResponse: input.result.rawResponse,
    transcriptResponse: input.result.transcriptRawResponse,
    visualResponse: input.result.visualRawResponse,
  });

  return db.assetUnderstanding.upsert({
    where: { userAssetId: input.assetId },
    create: {
      projectId: input.projectId,
      userAssetId: input.assetId,
      status: "ready",
      summary: input.result.understanding.summary,
      contentType: input.result.understanding.contentType,
      speakingPresence: input.result.understanding.speakingPresence,
      productPresence: input.result.understanding.productPresence,
      humanPresence: input.result.understanding.humanPresence,
      detectedCapabilitiesJson: JSON.stringify(input.result.understanding.detectedCapabilities),
      usableSlotTypesJson: JSON.stringify(input.result.understanding.usableSlotTypes),
      limitationsJson: JSON.stringify(input.result.understanding.limitations),
      understandingPath,
      visualSummaryPath,
      transcriptPath: input.result.transcript ? transcriptPath : null,
      rawModelOutputPath,
    },
    update: {
      status: "ready",
      summary: input.result.understanding.summary,
      contentType: input.result.understanding.contentType,
      speakingPresence: input.result.understanding.speakingPresence,
      productPresence: input.result.understanding.productPresence,
      humanPresence: input.result.understanding.humanPresence,
      detectedCapabilitiesJson: JSON.stringify(input.result.understanding.detectedCapabilities),
      usableSlotTypesJson: JSON.stringify(input.result.understanding.usableSlotTypes),
      limitationsJson: JSON.stringify(input.result.understanding.limitations),
      understandingPath,
      visualSummaryPath,
      transcriptPath: input.result.transcript ? transcriptPath : null,
      rawModelOutputPath,
    },
  });
}

async function handleAssetUnderstandingFailure(input: {
  taskId: string;
  error: unknown;
  projectId: string;
  assetId: string;
}) {
  const message = input.error instanceof Error ? input.error.message : "asset understanding failed";

  const existing = await db.assetUnderstanding.findFirst({
    where: { projectId: input.projectId, userAssetId: input.assetId },
  });
  const recovered = await recoverAssetUnderstandingFromArtifacts(input.projectId, input.assetId);

  if (existing?.status === "ready" || recovered) {
    await updateTask(input.taskId, {
      status: "failed",
      finishedAt: new Date(),
      message,
    });
    return;
  }

  await db.assetUnderstanding.upsert({
    where: { userAssetId: input.assetId },
    create: {
      projectId: input.projectId,
      userAssetId: input.assetId,
      status: "failed",
      summary: "",
      contentType: "",
      speakingPresence: "",
      productPresence: "",
      humanPresence: "",
    },
    update: {
      status: "failed",
      summary: "",
      contentType: "",
      speakingPresence: "",
      productPresence: "",
      humanPresence: "",
      detectedCapabilitiesJson: null,
      usableSlotTypesJson: null,
      limitationsJson: null,
      understandingPath: null,
      visualSummaryPath: null,
      transcriptPath: null,
      rawModelOutputPath: null,
    },
  });

  await updateTask(input.taskId, {
    status: "failed",
    finishedAt: new Date(),
    message,
  });
}

async function runAssetUnderstanding(input: {
  taskId: string;
  projectId: string;
  assetId: string;
}) {
  await updateTask(input.taskId, {
    status: "processing",
    stage: "asset_understanding",
    startedAt: new Date(),
    message: "building asset understanding",
  });

  const result = await buildAssetUnderstanding(input);

  await updateTask(input.taskId, {
    stage: "persisting",
    message: "writing asset understanding artifacts",
  });

  const stored = await persistAssetUnderstanding({
    projectId: input.projectId,
    assetId: input.assetId,
    result,
  });

  await updateTask(input.taskId, {
    status: "success",
    stage: "persisting",
    finishedAt: new Date(),
    message: "asset understanding completed",
  });

  return stored;
}

function mapAssetUnderstandingRecord(record: {
  id: string;
  projectId: string;
  userAssetId: string;
  status: string;
  summary: string;
  contentType: string;
  speakingPresence: string;
  productPresence: string;
  humanPresence: string;
  detectedCapabilitiesJson: string | null;
  usableSlotTypesJson: string | null;
  limitationsJson: string | null;
  understandingPath: string | null;
  visualSummaryPath: string | null;
  transcriptPath: string | null;
  rawModelOutputPath: string | null;
  createdAt: Date;
  updatedAt: Date;
}) {
  return {
    id: record.id,
    assetId: record.userAssetId,
    projectId: record.projectId,
    status: record.status,
    summary: record.summary,
    contentType: record.contentType,
    speakingPresence: record.speakingPresence,
    productPresence: record.productPresence,
    humanPresence: record.humanPresence,
    detectedCapabilities: safeParseStoredJson(record.detectedCapabilitiesJson, []),
    usableSlotTypes: safeParseStoredJson(record.usableSlotTypesJson, []),
    limitations: safeParseStoredJson(record.limitationsJson, []),
    understandingPath: record.understandingPath,
    visualSummaryPath: record.visualSummaryPath,
    transcriptPath: record.transcriptPath,
    rawModelOutputPath: record.rawModelOutputPath,
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
  };
}

export async function triggerUserAssetUnderstanding(projectId: string, assetId: string) {
  const userAsset = await getUserAssetById(projectId, assetId);
  if (!userAsset) {
    throw new Error("USER_ASSET_NOT_FOUND");
  }
  if (userAsset.assetType !== "video" || userAsset.preprocessStatus !== "ready") {
    throw new Error("PREPROCESS_NOT_READY");
  }

  const task = await db.task.create({
    data: {
      projectId,
      type: "asset_understanding",
      status: "pending",
      stage: "asset_understanding",
      message: "queued for asset understanding",
      userAssetId: assetId,
    },
  });

  void runAssetUnderstanding({
    taskId: task.id,
    projectId,
    assetId,
  }).catch(async (error) => {
    await handleAssetUnderstandingFailure({
      taskId: task.id,
      error,
      projectId,
      assetId,
    });
  });

  return task;
}

export async function getUserAssetUnderstanding(projectId: string, assetId: string) {
  const record = await db.assetUnderstanding.findFirst({
    where: { projectId, userAssetId: assetId },
  });

  if (record?.status === "ready") {
    return mapAssetUnderstandingRecord(record);
  }

  const recovered = await recoverAssetUnderstandingFromArtifacts(projectId, assetId);
  if (recovered) {
    return mapAssetUnderstandingRecord(recovered);
  }

  return record ? mapAssetUnderstandingRecord(record) : null;
}

export async function getUserAssetUnderstandingArtifacts(projectId: string, assetId: string) {
  const record = await db.assetUnderstanding.findFirst({
    where: { projectId, userAssetId: assetId },
    select: {
      understandingPath: true,
      visualSummaryPath: true,
      transcriptPath: true,
      rawModelOutputPath: true,
    },
  });

  if (!record) {
    const recovered = await recoverAssetUnderstandingFromArtifacts(projectId, assetId);
    if (!recovered) {
      return null;
    }

    return {
      understandingPath: recovered.understandingPath,
      visualSummaryPath: recovered.visualSummaryPath,
      transcriptPath: recovered.transcriptPath,
      rawModelOutputPath: recovered.rawModelOutputPath,
    };
  }

  if (
    record.understandingPath ||
    record.visualSummaryPath ||
    record.transcriptPath ||
    record.rawModelOutputPath
  ) {
    return record;
  }

  const recovered = await recoverAssetUnderstandingFromArtifacts(projectId, assetId);
  if (!recovered) {
    return record;
  }

  return {
    understandingPath: recovered.understandingPath,
    visualSummaryPath: recovered.visualSummaryPath,
    transcriptPath: recovered.transcriptPath,
    rawModelOutputPath: recovered.rawModelOutputPath,
  };
}

async function ensureAssetUnderstandingsForProject(projectId: string) {
  const userAssets = await listUserAssets(projectId);
  const readyVideoAssets = userAssets.filter(
    (asset) => asset.assetType === "video" && asset.preprocessStatus === "ready",
  );

  if (readyVideoAssets.length === 0) {
    throw new Error("NO_READY_VIDEO_ASSETS");
  }

  const understandings = [];

  for (const asset of readyVideoAssets) {
    const existing = await db.assetUnderstanding.findFirst({
      where: { projectId, userAssetId: asset.id, status: "ready" },
    });

    if (existing) {
      understandings.push(mapAssetUnderstandingRecord(existing));
      continue;
    }

    const built = await buildAssetUnderstanding({
      projectId,
      assetId: asset.id,
    });
    const stored = await persistAssetUnderstanding({
      projectId,
      assetId: asset.id,
      result: built,
    });
    understandings.push(mapAssetUnderstandingRecord(stored));
  }

  return understandings;
}

function buildKeywordMatcherText(parts: Array<string | null | undefined>) {
  return parts
    .filter((part): part is string => typeof part === "string" && part.trim().length > 0)
    .join(" ")
    .toLowerCase();
}

function scoreAssetUnderstandingForSlot(
  slotText: string,
  asset: {
    summary: string;
    contentType: string;
    detectedCapabilities: string[];
    usableSlotTypes: string[];
  },
) {
  let score = 0;
  const capabilitySet = new Set(asset.detectedCapabilities);
  const sceneText = buildKeywordMatcherText(asset.usableSlotTypes);
  const assetText = buildKeywordMatcherText([asset.summary, asset.contentType, ...asset.usableSlotTypes]);

  if (
    slotText.includes("hook") ||
    slotText.includes("开场") ||
    slotText.includes("开篇") ||
    slotText.includes("吸引") ||
    slotText.includes("对峙") ||
    slotText.includes("冲突")
  ) {
    if (capabilitySet.has("hook")) score += 3;
    if (sceneText.includes("开场") || sceneText.includes("吸引")) score += 2;
  }

  if (slotText.includes("痛点") || slotText.includes("不便")) {
    if (capabilitySet.has("pain_point")) score += 3;
    if (sceneText.includes("痛点")) score += 2;
  }

  if (
    slotText.includes("产品") ||
    slotText.includes("实物") ||
    slotText.includes("展示") ||
    slotText.includes("外观") ||
    slotText.includes("特写")
  ) {
    if (capabilitySet.has("product_show")) score += 3;
    if (sceneText.includes("产品") || sceneText.includes("种草")) score += 2;
  }

  if (
    slotText.includes("卖点") ||
    slotText.includes("演示") ||
    slotText.includes("讲解") ||
    slotText.includes("说明")
  ) {
    if (capabilitySet.has("demo_explanation")) score += 3;
    if (sceneText.includes("讲解") || sceneText.includes("卖点")) score += 2;
  }

  if (
    slotText.includes("cta") ||
    slotText.includes("收口") ||
    slotText.includes("引导") ||
    slotText.includes("直播间") ||
    slotText.includes("关注") ||
    slotText.includes("下单") ||
    slotText.includes("价格")
  ) {
    if (capabilitySet.has("cta_support")) score += 3;
    if (sceneText.includes("收口") || sceneText.includes("cta")) score += 2;
  }

  if (assetText.includes("场景") && slotText.includes("场景")) score += 1;
  if (assetText.includes("产品") && slotText.includes("产品")) score += 1;
  if (assetText.includes("讲解") && slotText.includes("讲解")) score += 1;

  return score;
}

function buildHeuristicMaterialGapAnalysis(input: {
  projectId: string;
  templateId: string;
  materialSlots: Array<{
    slotId: string;
    slotName: string;
    role: string;
    description: string;
    required: boolean;
  }>;
  assetUnderstandings: Array<{
    assetId: string;
    summary: string;
    contentType: string;
    detectedCapabilities: string[];
    usableSlotTypes: string[];
  }>;
}) {
  const slotCoverage = input.materialSlots.map((slot) => {
    const slotText = buildKeywordMatcherText([
      slot.slotId,
      slot.slotName,
      slot.role,
      slot.description,
    ]);

    const matchedAssets = input.assetUnderstandings
      .map((asset) => ({
        assetId: asset.assetId,
        score: scoreAssetUnderstandingForSlot(slotText, asset),
      }))
      .filter((asset) => asset.score >= 2)
      .sort((a, b) => b.score - a.score);

    const bestScore = matchedAssets[0]?.score ?? 0;
    const coverageStatus =
      bestScore >= 4 ? "covered" : bestScore >= 2 ? "partial" : "missing";
    const impact =
      slot.required && coverageStatus !== "covered"
        ? "high"
        : coverageStatus === "missing"
          ? "medium"
          : "low";

    const reason =
      coverageStatus === "covered"
        ? `现有素材已基本覆盖“${slot.slotName}”所需能力，可直接进入后续版本生成。`
        : coverageStatus === "partial"
          ? `现有素材与“${slot.slotName}”部分匹配，但支撑强度还不够完整，建议补充更聚焦的对应素材。`
          : `现有素材无法稳定支撑“${slot.slotName}”，当前缺少与该槽位直接匹配的表达内容。`;

    const suggestions =
      coverageStatus === "covered"
        ? ["优先复用当前已匹配素材，生成时只做轻量包装和节奏调整。"]
        : coverageStatus === "partial"
          ? [`补充一条更贴近“${slot.slotName}”的专用素材，增强槽位表达完整度。`]
          : [`新增一条面向“${slot.slotName}”的专用素材，优先满足该模板槽位要求。`];

    return {
      slotId: slot.slotId,
      coverageStatus,
      matchedAssetIds: matchedAssets.map((asset) => asset.assetId),
      reason,
      impact,
      suggestions,
    } as const;
  });

  const coveredSlots = slotCoverage
    .filter((item) => item.coverageStatus === "covered")
    .map((item) => item.slotId);
  const partialSlots = slotCoverage
    .filter((item) => item.coverageStatus === "partial")
    .map((item) => item.slotId);
  const missingSlots = slotCoverage
    .filter((item) => item.coverageStatus === "missing")
    .map((item) => item.slotId);

  const highPriorityCount = slotCoverage.filter((item) => item.impact === "high").length;
  const summary =
    missingSlots.length === 0 && partialSlots.length === 0
      ? "当前素材已基本覆盖模板关键槽位，可以直接进入版本生成。"
      : `当前模板共 ${slotCoverage.length} 个素材槽位，已覆盖 ${coveredSlots.length} 个，部分覆盖 ${partialSlots.length} 个，缺失 ${missingSlots.length} 个，其中高优先级缺口 ${highPriorityCount} 个。建议先补齐高优先级槽位后再进入正式生成。`;

  const fillSuggestions = [
    ...(highPriorityCount > 0 ? ["优先补齐高优先级缺口，避免生成阶段出现结构性断档。"] : []),
    ...(partialSlots.length > 0 ? ["对部分覆盖槽位补充更聚焦的短素材，提升模板适配度。"] : []),
    ...(missingSlots.length > 0 ? ["新增与缺失槽位一一对应的专用素材，减少生成时的过度降级。"] : []),
  ];

  return materialGapAnalysisSchema.parse({
    projectId: input.projectId,
    templateId: input.templateId,
    summary,
    coveredSlots,
    partialSlots,
    missingSlots,
    slotCoverage,
    fillSuggestions,
  });
}

function shouldFallbackToHeuristicGapAnalysis(error: unknown) {
  return (
    shouldFallbackFromPythonSdk(error) ||
    (error instanceof Error &&
      (error.message === "MATERIAL_GAP_ANALYSIS_PARSE_ERROR" ||
        error.message.includes("DOUBAO_HTTP_ERROR") ||
        error.message.includes("DOUBAO_FETCH_ERROR")))
  );
}

async function buildMaterialGapAnalysis(input: {
  projectId: string;
  referenceVideoId: string;
}) {
  const structureTemplate = await getReferenceVideoTemplate(
    input.projectId,
    input.referenceVideoId,
  );

  if (!structureTemplate || structureTemplate.status !== "ready") {
    throw new Error("STRUCTURE_TEMPLATE_NOT_FOUND");
  }

  const assetUnderstandings = await ensureAssetUnderstandingsForProject(input.projectId);
  const promptTemplate = await readPrompt(path.join("material", "gap-analysis-v1.txt"));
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

  const userContent = [
    promptTemplate.trim(),
    `Project id: ${input.projectId}.`,
    `Reference video id: ${input.referenceVideoId}.`,
    `StructureTemplate JSON: ${JSON.stringify(templatePayload)}`,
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
          "You are a material gap analysis assistant. Return only valid JSON matching the requested schema.",
        userContent,
      });
    } catch (error) {
      if (!shouldFallbackFromPythonSdk(error)) {
        throw error;
      }

      const fallbackResult = await callDoubaoChat([
        {
          role: "system",
          content:
            "You are a material gap analysis assistant. Return only valid JSON matching the requested schema.",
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

    let gapAnalysis;
    try {
      gapAnalysis = parseMaterialGapAnalysis(
        modelResult.text.trim(),
        input.projectId,
        structureTemplate.id,
      );
    } catch (error) {
      if (
        error instanceof Error &&
        error.message === "MATERIAL_GAP_ANALYSIS_PARSE_ERROR"
      ) {
        const normalizePrompt = await readPrompt(
          path.join("material", "gap-analysis-normalize-v1.txt"),
        );

        let normalizeResult: { text: string; rawResponse: unknown };
        try {
          normalizeResult = await callDoubaoTextViaPythonSdk({
            systemPrompt: normalizePrompt.trim(),
            userContent: modelResult.text.trim(),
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

        gapAnalysis = parseMaterialGapAnalysis(
          normalizeResult.text.trim(),
          input.projectId,
          structureTemplate.id,
        );

        return {
          structureTemplate,
          assetUnderstandings,
          gapAnalysis,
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
      assetUnderstandings,
      gapAnalysis,
      rawResponse: modelResult.rawResponse,
    };
  } catch (error) {
    if (!shouldFallbackToHeuristicGapAnalysis(error)) {
      throw error;
    }

    return {
      structureTemplate,
      assetUnderstandings,
      gapAnalysis: buildHeuristicMaterialGapAnalysis({
        projectId: input.projectId,
        templateId: structureTemplate.id,
        materialSlots: structureTemplate.materialSlots,
        assetUnderstandings: assetUnderstandings.map((item) => ({
          assetId: item.assetId,
          summary: item.summary,
          contentType: item.contentType,
          detectedCapabilities: item.detectedCapabilities,
          usableSlotTypes: item.usableSlotTypes,
        })),
      }),
      rawResponse: {
        fallback: "heuristic_gap_analysis",
        reason: error instanceof Error ? error.message : String(error),
      },
    };
  }
}

async function handleGapAnalysisFailure(input: {
  taskId: string;
  error: unknown;
  projectId: string;
  structureTemplateId: string | null;
}) {
  const message =
    input.error instanceof Error ? input.error.message : "material gap analysis failed";

  if (input.structureTemplateId) {
    const existing = await db.materialGapAnalysis.findUnique({
      where: { structureTemplateId: input.structureTemplateId },
      select: { status: true },
    });

    if (!existing) {
      await db.materialGapAnalysis.create({
        data: {
          projectId: input.projectId,
          structureTemplateId: input.structureTemplateId,
          status: "failed",
          summary: "",
        },
      });
    } else if (existing.status !== "ready") {
      await db.materialGapAnalysis.update({
        where: { structureTemplateId: input.structureTemplateId },
        data: {
          status: "failed",
          summary: "",
          coveredSlotsJson: null,
          partialSlotsJson: null,
          missingSlotsJson: null,
          slotCoverageJson: null,
          fillSuggestionsJson: null,
          sourceAssetIdsJson: null,
          gapAnalysisPath: null,
          rawModelOutputPath: null,
        },
      });
    }
  }

  await updateTask(input.taskId, {
    status: "failed",
    finishedAt: new Date(),
    message,
  });
}

async function runMaterialGapAnalysis(input: {
  taskId: string;
  projectId: string;
  referenceVideoId: string;
}) {
  await updateTask(input.taskId, {
    status: "processing",
    stage: "gap_analysis",
    startedAt: new Date(),
    message: "building material gap analysis",
  });

  const result = await buildMaterialGapAnalysis(input);

  await updateTask(input.taskId, {
    stage: "persisting",
    message: "writing material gap analysis artifacts",
  });

  const gapDir = getReferenceVideoGapAnalysisDir(input.projectId, input.referenceVideoId);
  await ensureDirectory(gapDir);
  const gapAnalysisPath = path.join(gapDir, "material-gap-analysis.json");
  const rawModelOutputPath = path.join(gapDir, "raw-model-output.json");

  await writeJsonFile(gapAnalysisPath, result.gapAnalysis);
  await writeJsonFile(rawModelOutputPath, {
    response: result.rawResponse,
    sourceAssetIds: result.assetUnderstandings.map((item) => item.assetId),
  });

  const stored = await db.materialGapAnalysis.upsert({
    where: { structureTemplateId: result.structureTemplate.id },
    create: {
      projectId: input.projectId,
      structureTemplateId: result.structureTemplate.id,
      status: "ready",
      summary: result.gapAnalysis.summary,
      coveredSlotsJson: JSON.stringify(result.gapAnalysis.coveredSlots),
      partialSlotsJson: JSON.stringify(result.gapAnalysis.partialSlots),
      missingSlotsJson: JSON.stringify(result.gapAnalysis.missingSlots),
      slotCoverageJson: JSON.stringify(result.gapAnalysis.slotCoverage),
      fillSuggestionsJson: JSON.stringify(result.gapAnalysis.fillSuggestions),
      sourceAssetIdsJson: JSON.stringify(result.assetUnderstandings.map((item) => item.assetId)),
      gapAnalysisPath,
      rawModelOutputPath,
    },
    update: {
      status: "ready",
      summary: result.gapAnalysis.summary,
      coveredSlotsJson: JSON.stringify(result.gapAnalysis.coveredSlots),
      partialSlotsJson: JSON.stringify(result.gapAnalysis.partialSlots),
      missingSlotsJson: JSON.stringify(result.gapAnalysis.missingSlots),
      slotCoverageJson: JSON.stringify(result.gapAnalysis.slotCoverage),
      fillSuggestionsJson: JSON.stringify(result.gapAnalysis.fillSuggestions),
      sourceAssetIdsJson: JSON.stringify(result.assetUnderstandings.map((item) => item.assetId)),
      gapAnalysisPath,
      rawModelOutputPath,
    },
  });

  await updateTask(input.taskId, {
    status: "success",
    stage: "persisting",
    finishedAt: new Date(),
    message: "material gap analysis completed",
  });

  return stored;
}

export async function triggerMaterialGapAnalysis(projectId: string, referenceVideoId: string) {
  const structureTemplate = await getReferenceVideoTemplate(projectId, referenceVideoId);

  if (!structureTemplate || structureTemplate.status !== "ready") {
    throw new Error("STRUCTURE_TEMPLATE_NOT_FOUND");
  }

  const task = await db.task.create({
    data: {
      projectId,
      type: "gap_analysis",
      status: "pending",
      stage: "gap_analysis",
      message: "queued for material gap analysis",
      referenceVideoId,
    },
  });

  void runMaterialGapAnalysis({
    taskId: task.id,
    projectId,
    referenceVideoId,
  }).catch(async (error) => {
    await handleGapAnalysisFailure({
      taskId: task.id,
      error,
      projectId,
      structureTemplateId: structureTemplate.id,
    });
  });

  return task;
}

function mapMaterialGapAnalysisRecord(record: {
  id: string;
  projectId: string;
  structureTemplateId: string;
  status: string;
  summary: string;
  coveredSlotsJson: string | null;
  partialSlotsJson: string | null;
  missingSlotsJson: string | null;
  slotCoverageJson: string | null;
  fillSuggestionsJson: string | null;
  sourceAssetIdsJson: string | null;
  gapAnalysisPath: string | null;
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
    coveredSlots: safeParseStoredJson(record.coveredSlotsJson, []),
    partialSlots: safeParseStoredJson(record.partialSlotsJson, []),
    missingSlots: safeParseStoredJson(record.missingSlotsJson, []),
    slotCoverage: safeParseStoredJson(record.slotCoverageJson, []),
    fillSuggestions: safeParseStoredJson(record.fillSuggestionsJson, []),
    sourceAssetIds: safeParseStoredJson(record.sourceAssetIdsJson, []),
    gapAnalysisPath: record.gapAnalysisPath,
    rawModelOutputPath: record.rawModelOutputPath,
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
  };
}

export async function getMaterialGapAnalysis(projectId: string, referenceVideoId: string) {
  const structureTemplate = await getReferenceVideoTemplate(projectId, referenceVideoId);

  if (!structureTemplate) {
    return null;
  }

  const record = await db.materialGapAnalysis.findFirst({
    where: {
      projectId,
      structureTemplateId: structureTemplate.id,
    },
  });

  return record ? mapMaterialGapAnalysisRecord(record) : null;
}

export async function getMaterialGapAnalysisArtifacts(projectId: string, referenceVideoId: string) {
  const structureTemplate = await getReferenceVideoTemplate(projectId, referenceVideoId);

  if (!structureTemplate) {
    return null;
  }

  const record = await db.materialGapAnalysis.findFirst({
    where: {
      projectId,
      structureTemplateId: structureTemplate.id,
    },
    select: {
      gapAnalysisPath: true,
      rawModelOutputPath: true,
      sourceAssetIdsJson: true,
    },
  });

  if (!record) {
    return null;
  }

  return {
    gapAnalysisPath: record.gapAnalysisPath,
    rawModelOutputPath: record.rawModelOutputPath,
    sourceAssetIds: safeParseStoredJson(record.sourceAssetIdsJson, []),
  };
}
