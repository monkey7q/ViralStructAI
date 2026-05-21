import type {
  PreprocessArtifactType,
  PreprocessSourceType,
} from "@attentioncut/shared";
import { db } from "@/server/db";
import { getReferenceVideoById, getUserAssetById } from "@/server/services/uploads";
import {
  ensureDirectory,
  getReferenceVideoDerivedDir,
  getUserAssetDerivedDir,
} from "@/server/utils/storage";
import { execFile, spawn } from "node:child_process";
import { existsSync, readdirSync } from "node:fs";
import { promises as fs } from "node:fs";
import path from "node:path";
import { promisify } from "node:util";
import ffmpegPath from "ffmpeg-static";
import ffprobeStatic from "ffprobe-static";

const execFileAsync = promisify(execFile);

type ProbeStream = {
  codec_type?: string;
  codec_name?: string;
  width?: number;
  height?: number;
  avg_frame_rate?: string;
  bit_rate?: string;
  tags?: { rotate?: string };
  side_data_list?: Array<{ rotation?: number }>;
  display_aspect_ratio?: string;
};

type ProbeFormat = {
  duration?: string;
  bit_rate?: string;
  format_name?: string;
};

type ProbeResult = {
  streams?: ProbeStream[];
  format?: ProbeFormat;
};

type MediaMetadata = {
  durationMs: number | null;
  width: number | null;
  height: number | null;
  fps: number | null;
  hasAudio: boolean;
  videoCodec: string | null;
  audioCodec: string | null;
  bitRate: number | null;
  rotation: number | null;
  aspectRatio: string | null;
  containerFormat: string | null;
};

type FrameEntry = {
  index: number;
  timestampMs: number;
  fileName: string;
  filePath: string;
};

type Manifest = {
  sourceType: PreprocessSourceType;
  sourceId: string;
  projectId: string;
  generatedAt: string;
  metadata: MediaMetadata;
  metadataPath: string;
  framesDir: string;
  frames: FrameEntry[];
  audioPath: string | null;
  hasAudio: boolean;
};

function requireBinaryPath(binaryPath: string | null | undefined, binaryName: string) {
  if (!binaryPath) {
    throw new Error(`${binaryName.toUpperCase()}_NOT_AVAILABLE`);
  }

  return binaryPath;
}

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

function resolveFfprobeExecutablePath() {
  const packageDir = resolveInstalledPackageDir("ffprobe-static");
  if (!packageDir) {
    return requireBinaryPath(ffprobeStatic.path, "ffprobe");
  }
  const platform = process.platform;
  const arch = process.arch;
  const executableName = platform === "win32" ? "ffprobe.exe" : "ffprobe";
  const candidate = path.join(packageDir, "bin", platform, arch, executableName);

  if (!existsSync(candidate)) {
    return requireBinaryPath(ffprobeStatic.path, "ffprobe");
  }

  return candidate;
}

function resolveFfmpegExecutablePath() {
  const packageDir = resolveInstalledPackageDir("ffmpeg-static");
  if (!packageDir) {
    return requireBinaryPath(ffmpegPath, "ffmpeg");
  }
  const executableName = process.platform === "win32" ? "ffmpeg.exe" : "ffmpeg";
  const candidate = path.join(packageDir, executableName);

  if (!existsSync(candidate)) {
    return requireBinaryPath(ffmpegPath, "ffmpeg");
  }

  return candidate;
}

function parseFrameRate(value: string | undefined) {
  if (!value || value === "0/0") {
    return null;
  }

  const [numerator, denominator] = value.split("/").map(Number);

  if (!Number.isFinite(numerator) || !Number.isFinite(denominator) || denominator === 0) {
    return null;
  }

  return numerator / denominator;
}

function parseInteger(value: string | undefined) {
  if (!value) {
    return null;
  }

  const parsed = Number.parseInt(value, 10);
  return Number.isFinite(parsed) ? parsed : null;
}

function getRotation(stream: ProbeStream | undefined) {
  if (!stream) {
    return null;
  }

  const fromSideData = stream.side_data_list?.find(
    (entry) => typeof entry.rotation === "number",
  )?.rotation;

  if (typeof fromSideData === "number") {
    return fromSideData;
  }

  return parseInteger(stream.tags?.rotate);
}

function buildAspectRatio(stream: ProbeStream | undefined) {
  if (!stream) {
    return null;
  }

  if (
    stream.display_aspect_ratio &&
    stream.display_aspect_ratio !== "0:1" &&
    stream.display_aspect_ratio !== "N/A"
  ) {
    return stream.display_aspect_ratio;
  }

  if (stream.width && stream.height) {
    return `${stream.width}:${stream.height}`;
  }

  return null;
}

async function probeMedia(filePath: string) {
  const ffprobePath = resolveFfprobeExecutablePath();
  const { stdout } = await execFileAsync(ffprobePath, [
    "-v",
    "error",
    "-print_format",
    "json",
    "-show_format",
    "-show_streams",
    filePath,
  ]);

  const parsed = JSON.parse(stdout) as ProbeResult;
  const videoStream = parsed.streams?.find((stream) => stream.codec_type === "video");
  const audioStream = parsed.streams?.find((stream) => stream.codec_type === "audio");
  const durationSeconds = parsed.format?.duration
    ? Number.parseFloat(parsed.format.duration)
    : null;

  const metadata: MediaMetadata = {
    durationMs:
      durationSeconds && Number.isFinite(durationSeconds)
        ? Math.round(durationSeconds * 1000)
        : null,
    width: videoStream?.width ?? null,
    height: videoStream?.height ?? null,
    fps: parseFrameRate(videoStream?.avg_frame_rate),
    hasAudio: Boolean(audioStream),
    videoCodec: videoStream?.codec_name ?? null,
    audioCodec: audioStream?.codec_name ?? null,
    bitRate: parseInteger(parsed.format?.bit_rate ?? videoStream?.bit_rate),
    rotation: getRotation(videoStream),
    aspectRatio: buildAspectRatio(videoStream),
    containerFormat: parsed.format?.format_name ?? null,
  };

  return metadata;
}

async function runFfmpeg(args: string[]) {
  const ffmpegExecutable = resolveFfmpegExecutablePath();

  await new Promise<void>((resolve, reject) => {
    const child = spawn(ffmpegExecutable, args, { stdio: ["ignore", "pipe", "pipe"] });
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

      reject(new Error(`ffmpeg failed with code ${code}: ${stderr}`));
    });
  });
}

async function extractFrames(sourceFilePath: string, framesDir: string) {
  await ensureDirectory(framesDir);
  const outputPattern = path.join(framesDir, "frame-%04d.jpg");

  await runFfmpeg([
    "-y",
    "-i",
    sourceFilePath,
    "-vf",
    "fps=1",
    outputPattern,
  ]);

  const frameFiles = (await fs.readdir(framesDir))
    .filter((fileName) => fileName.toLowerCase().endsWith(".jpg"))
    .sort();

  return frameFiles.map((fileName, index) => ({
    index: index + 1,
    timestampMs: index * 1000,
    fileName,
    filePath: path.join(framesDir, fileName),
  }));
}

async function extractAudio(sourceFilePath: string, outputPath: string) {
  await runFfmpeg([
    "-y",
    "-i",
    sourceFilePath,
    "-vn",
    "-acodec",
    "pcm_s16le",
    "-ar",
    "16000",
    "-ac",
    "1",
    outputPath,
  ]);
}

async function writeJsonFile(filePath: string, data: unknown) {
  await fs.writeFile(filePath, `${JSON.stringify(data, null, 2)}\n`, "utf8");
}

async function upsertArtifact(input: {
  projectId: string;
  sourceType: PreprocessSourceType;
  sourceId: string;
  artifactType: PreprocessArtifactType;
  filePath: string;
  status: string;
}) {
  return db.preprocessArtifact.upsert({
    where: {
      sourceType_sourceId_artifactType: {
        sourceType: input.sourceType,
        sourceId: input.sourceId,
        artifactType: input.artifactType,
      },
    },
    create: input,
    update: {
      filePath: input.filePath,
      status: input.status,
    },
  });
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

async function preprocessVideoResource(input: {
  taskId: string;
  projectId: string;
  sourceType: PreprocessSourceType;
  sourceId: string;
  sourceFilePath: string;
  derivedDir: string;
}) {
  await ensureDirectory(input.derivedDir);
  await updateTask(input.taskId, {
    status: "processing",
    stage: "metadata",
    startedAt: new Date(),
    message: "probing media metadata",
  });

  const metadata = await probeMedia(input.sourceFilePath);
  const metadataPath = path.join(input.derivedDir, "metadata.json");
  await writeJsonFile(metadataPath, metadata);
  await upsertArtifact({
    projectId: input.projectId,
    sourceType: input.sourceType,
    sourceId: input.sourceId,
    artifactType: "metadata",
    filePath: metadataPath,
    status: "ready",
  });

  if (input.sourceType === "referenceVideo") {
    await db.referenceVideo.update({
      where: { id: input.sourceId },
      data: {
        durationMs: metadata.durationMs,
        width: metadata.width,
        height: metadata.height,
        fps: metadata.fps,
        hasAudio: metadata.hasAudio,
        videoCodec: metadata.videoCodec,
        audioCodec: metadata.audioCodec,
        bitRate: metadata.bitRate,
        rotation: metadata.rotation,
        aspectRatio: metadata.aspectRatio,
        containerFormat: metadata.containerFormat,
        preprocessStatus: "processing",
      },
    });
  } else {
    await db.userAsset.update({
      where: { id: input.sourceId },
      data: {
        durationMs: metadata.durationMs,
        width: metadata.width,
        height: metadata.height,
        fps: metadata.fps,
        hasAudio: metadata.hasAudio,
        videoCodec: metadata.videoCodec,
        audioCodec: metadata.audioCodec,
        bitRate: metadata.bitRate,
        rotation: metadata.rotation,
        aspectRatio: metadata.aspectRatio,
        containerFormat: metadata.containerFormat,
        preprocessStatus: "processing",
      },
    });
  }

  await updateTask(input.taskId, {
    stage: "frames",
    message: "extracting video frames",
  });
  const framesDir = path.join(input.derivedDir, "frames");
  const frames = await extractFrames(input.sourceFilePath, framesDir);
  await upsertArtifact({
    projectId: input.projectId,
    sourceType: input.sourceType,
    sourceId: input.sourceId,
    artifactType: "frames",
    filePath: framesDir,
    status: "ready",
  });

  await updateTask(input.taskId, {
    stage: "audio",
    message: metadata.hasAudio ? "extracting audio track" : "source has no audio track",
  });
  let audioPath: string | null = null;

  if (metadata.hasAudio) {
    audioPath = path.join(input.derivedDir, "audio.wav");
    await extractAudio(input.sourceFilePath, audioPath);
    await upsertArtifact({
      projectId: input.projectId,
      sourceType: input.sourceType,
      sourceId: input.sourceId,
      artifactType: "audio",
      filePath: audioPath,
      status: "ready",
    });
  }

  await updateTask(input.taskId, {
    stage: "manifest",
    message: "writing preprocess manifest",
  });
  const manifestPath = path.join(input.derivedDir, "manifest.json");
  const manifest: Manifest = {
    sourceType: input.sourceType,
    sourceId: input.sourceId,
    projectId: input.projectId,
    generatedAt: new Date().toISOString(),
    metadata,
    metadataPath,
    framesDir,
    frames,
    audioPath,
    hasAudio: metadata.hasAudio,
  };

  await writeJsonFile(manifestPath, manifest);
  await upsertArtifact({
    projectId: input.projectId,
    sourceType: input.sourceType,
    sourceId: input.sourceId,
    artifactType: "manifest",
    filePath: manifestPath,
    status: "ready",
  });

  const updateData = { preprocessStatus: "ready" as const };
  if (input.sourceType === "referenceVideo") {
    await db.referenceVideo.update({
      where: { id: input.sourceId },
      data: updateData,
    });
  } else {
    await db.userAsset.update({
      where: { id: input.sourceId },
      data: updateData,
    });
  }

  await updateTask(input.taskId, {
    status: "success",
    stage: "manifest",
    finishedAt: new Date(),
    message: "preprocess completed",
  });
}

async function handlePreprocessFailure(input: {
  taskId: string;
  sourceType: PreprocessSourceType;
  sourceId: string;
  error: unknown;
}) {
  const message = input.error instanceof Error ? input.error.message : "preprocess failed";

  if (input.sourceType === "referenceVideo") {
    await db.referenceVideo.update({
      where: { id: input.sourceId },
      data: { preprocessStatus: "failed" },
    });
  } else {
    await db.userAsset.update({
      where: { id: input.sourceId },
      data: { preprocessStatus: "failed" },
    });
  }

  await updateTask(input.taskId, {
    status: "failed",
    finishedAt: new Date(),
    message,
  });
}

export async function getReferenceVideoArtifacts(projectId: string, referenceVideoId: string) {
  return db.preprocessArtifact.findMany({
    where: {
      projectId,
      sourceType: "referenceVideo",
      sourceId: referenceVideoId,
    },
    orderBy: { createdAt: "asc" },
  });
}

export async function getUserAssetArtifacts(projectId: string, assetId: string) {
  return db.preprocessArtifact.findMany({
    where: {
      projectId,
      sourceType: "userAsset",
      sourceId: assetId,
    },
    orderBy: { createdAt: "asc" },
  });
}

export async function triggerReferenceVideoPreprocess(projectId: string, referenceVideoId: string) {
  const referenceVideo = await getReferenceVideoById(projectId, referenceVideoId);

  if (!referenceVideo) {
    throw new Error("REFERENCE_VIDEO_NOT_FOUND");
  }

  const task = await db.task.create({
    data: {
      projectId,
      type: "preprocess",
      status: "pending",
      stage: "metadata",
      message: "queued for preprocess",
      referenceVideoId,
    },
  });

  await db.referenceVideo.update({
    where: { id: referenceVideoId },
    data: { preprocessStatus: "processing" },
  });

  void preprocessVideoResource({
    taskId: task.id,
    projectId,
    sourceType: "referenceVideo",
    sourceId: referenceVideoId,
    sourceFilePath: referenceVideo.filePath,
    derivedDir: getReferenceVideoDerivedDir(projectId, referenceVideoId),
  }).catch(async (error) => {
    await handlePreprocessFailure({
      taskId: task.id,
      sourceType: "referenceVideo",
      sourceId: referenceVideoId,
      error,
    });
  });

  return task;
}

export async function triggerUserAssetPreprocess(projectId: string, assetId: string) {
  const userAsset = await getUserAssetById(projectId, assetId);

  if (!userAsset) {
    throw new Error("USER_ASSET_NOT_FOUND");
  }

  if (userAsset.assetType !== "video") {
    throw new Error("UNSUPPORTED_ASSET_TYPE");
  }

  const task = await db.task.create({
    data: {
      projectId,
      type: "preprocess",
      status: "pending",
      stage: "metadata",
      message: "queued for preprocess",
      userAssetId: assetId,
    },
  });

  await db.userAsset.update({
    where: { id: assetId },
    data: { preprocessStatus: "processing" },
  });

  void preprocessVideoResource({
    taskId: task.id,
    projectId,
    sourceType: "userAsset",
    sourceId: assetId,
    sourceFilePath: userAsset.filePath,
    derivedDir: getUserAssetDerivedDir(projectId, assetId),
  }).catch(async (error) => {
    await handlePreprocessFailure({
      taskId: task.id,
      sourceType: "userAsset",
      sourceId: assetId,
      error,
    });
  });

  return task;
}
