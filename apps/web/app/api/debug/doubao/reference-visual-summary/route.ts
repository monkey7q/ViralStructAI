import { debugReferenceVisualSummarySchema } from "@attentioncut/shared";
import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { promises as fs } from "node:fs";
import { existsSync, readdirSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { summarizeFramesWithDoubao } from "@/server/clients/doubao";
import { getReferenceVideoById } from "@/server/services/uploads";
import { toErrorResponse, toSuccessResponse } from "@/server/utils/http";
import { getReferenceVideoDerivedDir } from "@/server/utils/storage";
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
    `attentioncut-frame-${randomUUID()}.jpg`,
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

  try {
    return await fs.readFile(tempOutputPath);
  } finally {
    await fs.rm(tempOutputPath, { force: true });
  }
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

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const input = debugReferenceVisualSummarySchema.parse(body);
    const referenceVideo = await getReferenceVideoById(
      input.projectId,
      input.referenceVideoId,
    );

    if (!referenceVideo) {
      throw new Error("REFERENCE_VIDEO_NOT_FOUND");
    }

    const derivedDir = getReferenceVideoDerivedDir(
      input.projectId,
      input.referenceVideoId,
    );
    const manifestPath = path.join(derivedDir, "manifest.json");
    const framesDir = path.join(derivedDir, "frames");

    try {
      await fs.access(framesDir);
      await fs.access(manifestPath);
    } catch {
      throw new Error("FRAMES_NOT_FOUND");
    }

    const manifest = JSON.parse(
      await fs.readFile(manifestPath, "utf8"),
    ) as ManifestData;
    const manifestFrames = Array.isArray(manifest.frames) ? manifest.frames : [];

    if (manifestFrames.length === 0) {
      throw new Error("FRAMES_NOT_FOUND");
    }

    const selectedFrames = pickRepresentativeFrames(
      manifestFrames,
      input.maxFrames ?? 3,
    );
    const frameInputs = await Promise.all(
      selectedFrames.map(async (frame) => {
        const compressedBuffer = await compressFrameImage(frame.filePath);
        const tempFramePath = path.join(
          os.tmpdir(),
          `attentioncut-visual-frame-${randomUUID()}.jpg`,
        );
        await fs.writeFile(tempFramePath, compressedBuffer);
        return {
          frameIndex: frame.index,
          timestampMs: frame.timestampMs,
          filePath: tempFramePath,
        };
      }),
    );

    try {
      const result = await summarizeFramesWithDoubao({
        frames: frameInputs,
        metadataSummary: buildMetadataSummary(manifest),
      });

      return toSuccessResponse({
        selectedFrames,
        ...result,
      });
    } finally {
      await Promise.all(
        frameInputs.map((frame) => fs.rm(frame.filePath, { force: true })),
      );
    }
  } catch (error) {
    return toErrorResponse(error);
  }
}
