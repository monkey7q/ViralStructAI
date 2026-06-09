import { execFile } from "node:child_process";
import { randomUUID } from "node:crypto";
import { promises as fs } from "node:fs";
import { existsSync } from "node:fs";
import path from "node:path";
import os from "node:os";
import { promisify } from "node:util";
import { readPrompt } from "@/server/utils/prompts";

type DoubaoContentPart =
  | {
      type: "text";
      text: string;
    }
  | {
      type: "image_url";
      image_url: {
        url: string;
      };
    }
  | {
      type: "input_audio";
      input_audio: {
        data: string;
        format: "wav";
      };
    };

type DoubaoMessage = {
  role: "system" | "user" | "assistant";
  content: string | DoubaoContentPart[];
};

type DoubaoChatChoice = {
  index: number;
  message?: {
    role?: string;
    content?: string;
  };
  finish_reason?: string | null;
};

type DoubaoChatResponse = {
  id?: string;
  model?: string;
  choices?: DoubaoChatChoice[];
  usage?: {
    prompt_tokens?: number;
    completion_tokens?: number;
    total_tokens?: number;
  };
};

type DoubaoResponseContent =
  | {
      type?: string;
      text?: string;
    }
  | {
      type?: string;
      content?: string;
    };

type DoubaoResponsesApiResponse = {
  output?: Array<{
    content?: DoubaoResponseContent[];
  }>;
  output_text?: string;
};

type TranscriptSegment = {
  index: number;
  text: string;
};

type TranscriptResult = {
  fullTranscript: string;
  segments: TranscriptSegment[];
  language: string;
};

type VisualSummaryFrame = {
  frameIndex: number;
  timestampMs: number;
  summary: string;
  visualType: string;
  detectedTexts: string[];
  packagingHints: string[];
};

type VisualPatternSummary = {
  overallStyle: string;
  subtitleDensity: string;
  emotionTone: string;
  transitionStyle: string;
};

type SceneHint = {
  startMs: number;
  endMs: number;
  hint: string;
};

type VisualSummaryResult = {
  frameSummaries: VisualSummaryFrame[];
  visualPatternSummary: VisualPatternSummary;
  sceneHints: SceneHint[];
};

const execFileAsync = promisify(execFile);

const BUNDLED_PYTHON_PATH =
  "C:\\Users\\25485\\.cache\\codex-runtimes\\codex-primary-runtime\\dependencies\\python\\python.exe";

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

function getDoubaoConfig() {
  const apiKey = process.env.DOUBAO_API_KEY;
  const model = process.env.DOUBAO_MODEL?.trim();
  const endpoint = process.env.DOUBAO_EP?.trim();
  const baseUrl = process.env.DOUBAO_BASE_URL;

  if (!apiKey) {
    throw new Error("DOUBAO_API_KEY_MISSING");
  }

  if (!model && !endpoint) {
    throw new Error("DOUBAO_MODEL_OR_EP_MISSING");
  }

  if (!baseUrl) {
    throw new Error("DOUBAO_BASE_URL_MISSING");
  }

  return {
    apiKey,
    model: model || endpoint!,
    baseUrl: baseUrl.replace(/\/+$/, ""),
  };
}

async function postJson(url: string, body: string, apiKey: string) {
  const tempFilePath = path.join(
    os.tmpdir(),
    `attentioncut-doubao-${randomUUID()}.json`,
  );
  await fs.writeFile(tempFilePath, body, "utf8");

  const args = [
    "--silent",
    "--show-error",
    "--max-time",
    "30",
    "--request",
    "POST",
    url,
    "--header",
    "Content-Type: application/json",
    "--header",
    `Authorization: Bearer ${apiKey}`,
    "--data-binary",
    `@${tempFilePath}`,
    "--write-out",
    "\n__CURL_STATUS__:%{http_code}",
  ];

  try {
    const { stdout, stderr } = await execFileAsync("curl.exe", args, {
      windowsHide: true,
      maxBuffer: 10 * 1024 * 1024,
    });

    const marker = "\n__CURL_STATUS__:";
    const markerIndex = stdout.lastIndexOf(marker);

    if (markerIndex === -1) {
      throw new Error(
        `DOUBAO_FETCH_ERROR:CURL_MALFORMED_RESPONSE:${stderr || stdout}`,
      );
    }

    const rawText = stdout.slice(0, markerIndex).trim();
    const statusText = stdout.slice(markerIndex + marker.length).trim();
    const status = Number.parseInt(statusText, 10);

    if (Number.isNaN(status)) {
      throw new Error(
        `DOUBAO_FETCH_ERROR:CURL_INVALID_STATUS:${statusText || stdout}`,
      );
    }

    return {
      status,
      statusText: stderr.trim(),
      rawText,
    };
  } catch (error) {
    if (error instanceof Error && error.message.startsWith("DOUBAO_FETCH_ERROR:")) {
      throw error;
    }

    if (error && typeof error === "object" && "stderr" in error) {
      const stderr =
        typeof error.stderr === "string" ? error.stderr.trim() : String(error.stderr);
      const message =
        error instanceof Error ? error.message : "curl subprocess failed";
      throw new Error(`DOUBAO_FETCH_ERROR:${message}:${stderr}`);
    }

    if (error instanceof Error) {
      throw new Error(`DOUBAO_FETCH_ERROR:${error.message}`);
    }

    throw new Error(`DOUBAO_FETCH_ERROR:${String(error)}`);
  } finally {
    await fs.rm(tempFilePath, { force: true });
  }
}

export async function callDoubaoChat(messages: DoubaoMessage[]) {
  const config = getDoubaoConfig();
  const payload = JSON.stringify({
    model: config.model,
    messages,
    temperature: 0,
    stream: false,
  });

  const response = await postJson(
    `${config.baseUrl}/chat/completions`,
    payload,
    config.apiKey,
  );

  let parsed: DoubaoChatResponse | unknown = null;

  try {
    parsed = response.rawText
      ? (JSON.parse(response.rawText) as DoubaoChatResponse)
      : null;
  } catch {
    parsed = null;
  }

  if (response.status < 200 || response.status >= 300) {
    throw new Error(
      `DOUBAO_HTTP_ERROR:${response.status}:${response.rawText || response.statusText}`,
    );
  }

  return {
    rawText: response.rawText,
    parsed: parsed as DoubaoChatResponse | null,
  };
}

export async function pingDoubao() {
  const result = await callDoubaoChat([
    {
      role: "system",
      content: "You are a concise assistant. Reply with only OK.",
    },
    {
      role: "user",
      content: "Ping",
    },
  ]);

  return {
    text:
      result.parsed?.choices?.[0]?.message?.content?.trim() ??
      result.rawText.trim(),
    rawResponse: result.parsed ?? result.rawText,
  };
}

function parseTranscriptResult(rawText: string) {
  let parsed: unknown;

  try {
    parsed = JSON.parse(extractJsonObjectText(rawText));
  } catch {
    throw new Error("TRANSCRIPT_PARSE_ERROR");
  }

  if (!parsed || typeof parsed !== "object") {
    throw new Error("TRANSCRIPT_PARSE_ERROR");
  }

  const fullTranscript =
    "fullTranscript" in parsed && typeof parsed.fullTranscript === "string"
      ? parsed.fullTranscript.trim()
      : "";
  const language =
    "language" in parsed && typeof parsed.language === "string"
      ? parsed.language.trim()
      : "";
  const segments =
    "segments" in parsed && Array.isArray(parsed.segments)
      ? parsed.segments
          .map((segment, index) => {
            if (!segment || typeof segment !== "object") {
              return null;
            }

            const text =
              "text" in segment && typeof segment.text === "string"
                ? segment.text.trim()
                : "";
            const segmentIndex =
              "index" in segment
                ? typeof segment.index === "number"
                  ? segment.index
                  : typeof segment.index === "string"
                    ? Number.parseInt(segment.index, 10)
                    : index + 1
                : index + 1;

            if (!text || !Number.isFinite(segmentIndex)) {
              return null;
            }

            return {
              index: segmentIndex,
              text,
            };
          })
          .filter((segment): segment is TranscriptSegment => Boolean(segment))
      : [];

  if (!fullTranscript || !language || segments.length === 0) {
    throw new Error("TRANSCRIPT_PARSE_ERROR");
  }

  return {
    fullTranscript,
    segments,
    language,
  } satisfies TranscriptResult;
}

function extractJsonObjectText(rawText: string) {
  const trimmed = rawText.trim();
  if (!trimmed) {
    throw new Error("EMPTY_MODEL_RESPONSE");
  }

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

async function callDoubaoAudioTranscriptViaPythonSdk(input: {
  audioPath: string;
  prompt: string;
}) {
  const config = getDoubaoConfig();
  const workspaceRoot = findWorkspaceRoot();
  const scriptPath = path.join(
    workspaceRoot,
    "scripts",
    "doubao_audio_transcript.py",
  );
  const payloadPath = path.join(
    os.tmpdir(),
    `attentioncut-doubao-audio-${randomUUID()}.json`,
  );

  await fs.writeFile(
    payloadPath,
    JSON.stringify({
      baseUrl: config.baseUrl,
      apiKey: config.apiKey,
      model: config.model,
      audioPath: input.audioPath,
      prompt: input.prompt,
    }),
    "utf8",
  );

  try {
    const { stdout, stderr } = await execFileAsync(
      BUNDLED_PYTHON_PATH,
      [scriptPath, payloadPath],
      {
        windowsHide: true,
        maxBuffer: 10 * 1024 * 1024,
        env: {
          ...process.env,
          PYTHONUTF8: "1",
          PYTHONIOENCODING: "utf-8",
        },
      },
    );

    if (stderr?.trim()) {
      throw new Error(`DOUBAO_FETCH_ERROR:${stderr.trim()}`);
    }

    let parsed: unknown;
    try {
      parsed = JSON.parse(stdout.trim());
    } catch {
      throw new Error(`DOUBAO_FETCH_ERROR:PYTHON_INVALID_JSON:${stdout.trim()}`);
    }

    if (!parsed || typeof parsed !== "object") {
      throw new Error("DOUBAO_FETCH_ERROR:PYTHON_EMPTY_RESPONSE");
    }

    if (
      "ok" in parsed &&
      parsed.ok === false &&
      "error" in parsed &&
      typeof parsed.error === "string"
    ) {
      throw new Error(`DOUBAO_FETCH_ERROR:${parsed.error}`);
    }

    return parsed as {
      ok: true;
      text: string;
      rawResponse: unknown;
      fileId?: string;
    };
  } catch (error) {
    if (error instanceof Error && error.message.startsWith("DOUBAO_FETCH_ERROR:")) {
      throw error;
    }

    if (error instanceof Error) {
      throw new Error(`DOUBAO_FETCH_ERROR:${error.message}`);
    }

    throw new Error(`DOUBAO_FETCH_ERROR:${String(error)}`);
  } finally {
    await fs.rm(payloadPath, { force: true });
  }
}

export async function transcribeAudioWithDoubao(input: {
  audioPath: string;
}) {
  const prompt =
    '请识别音频中的内容，以文字形式返回识别结果。Return only valid JSON in this exact shape: {"fullTranscript":"...","segments":[{"index":1,"text":"..."}],"language":"zh"}. Do not add markdown or explanation.';
  const pythonResult = await callDoubaoAudioTranscriptViaPythonSdk({
    audioPath: input.audioPath,
    prompt,
  });
  const content = pythonResult.text.trim();

  try {
    return {
      transcript: parseTranscriptResult(content),
      rawResponse: {
        response: pythonResult.rawResponse,
        fileId: pythonResult.fileId ?? null,
      },
    };
  } catch (error) {
    if (error instanceof Error && error.message === "TRANSCRIPT_PARSE_ERROR") {
      const normalizePrompt = await readPrompt(
        path.join("analysis", "transcript-normalize-v1.txt"),
      );
      const normalizeResult = await callDoubaoTextViaPythonSdk({
        systemPrompt: normalizePrompt.trim(),
        userContent: content,
      });

      try {
        return {
          transcript: parseTranscriptResult(normalizeResult.text.trim()),
          rawResponse: {
            response: pythonResult.rawResponse,
            fileId: pythonResult.fileId ?? null,
            normalizedResponse: normalizeResult.rawResponse,
          },
        };
      } catch {
        throw new Error(`TRANSCRIPT_PARSE_ERROR:${content}`);
      }
    }

    throw error;
  }
}

function parseVisualSummaryResult(rawText: string) {
  let parsed: unknown;

  try {
    parsed = JSON.parse(extractJsonObjectText(rawText));
  } catch {
    throw new Error("VISUAL_SUMMARY_PARSE_ERROR");
  }

  if (!parsed || typeof parsed !== "object") {
    throw new Error("VISUAL_SUMMARY_PARSE_ERROR");
  }

  const frameSummaries =
    "frameSummaries" in parsed && Array.isArray(parsed.frameSummaries)
      ? parsed.frameSummaries
          .map((frame) => {
            if (!frame || typeof frame !== "object") {
              return null;
            }

            const frameIndex =
              "frameIndex" in frame
                ? typeof frame.frameIndex === "number"
                  ? frame.frameIndex
                  : typeof frame.frameIndex === "string"
                    ? Number.parseInt(frame.frameIndex, 10)
                    : null
                : null;
            const timestampMs =
              "timestampMs" in frame
                ? typeof frame.timestampMs === "number"
                  ? frame.timestampMs
                  : typeof frame.timestampMs === "string"
                    ? Number.parseInt(frame.timestampMs, 10)
                    : null
                : null;
            const summary =
              "summary" in frame && typeof frame.summary === "string"
                ? frame.summary.trim()
                : "";
            const visualType =
              "visualType" in frame && typeof frame.visualType === "string"
                ? frame.visualType.trim()
                : "";
            const detectedTexts =
              "detectedTexts" in frame
                ? Array.isArray(frame.detectedTexts)
                  ? frame.detectedTexts.filter(
                      (entry: unknown): entry is string =>
                        typeof entry === "string" && entry.trim().length > 0,
                    )
                  : typeof frame.detectedTexts === "string" && frame.detectedTexts.trim().length > 0
                    ? [frame.detectedTexts.trim()]
                    : []
                : [];
            const packagingHints =
              "packagingHints" in frame
                ? Array.isArray(frame.packagingHints)
                  ? frame.packagingHints.filter(
                      (entry: unknown): entry is string =>
                        typeof entry === "string" && entry.trim().length > 0,
                    )
                  : typeof frame.packagingHints === "string" && frame.packagingHints.trim().length > 0
                    ? [frame.packagingHints.trim()]
                    : []
                : [];

            if (
              frameIndex === null ||
              !Number.isFinite(frameIndex) ||
              timestampMs === null ||
              !Number.isFinite(timestampMs) ||
              !summary ||
              !visualType
            ) {
              return null;
            }

            return {
              frameIndex,
              timestampMs,
              summary,
              visualType,
              detectedTexts,
              packagingHints,
            };
          })
          .filter((frame): frame is VisualSummaryFrame => Boolean(frame))
      : [];

  const visualPatternSummary =
    "visualPatternSummary" in parsed &&
    parsed.visualPatternSummary &&
    typeof parsed.visualPatternSummary === "object" &&
    "overallStyle" in parsed.visualPatternSummary &&
    "subtitleDensity" in parsed.visualPatternSummary &&
    "emotionTone" in parsed.visualPatternSummary &&
    "transitionStyle" in parsed.visualPatternSummary &&
    typeof parsed.visualPatternSummary.overallStyle === "string" &&
    typeof parsed.visualPatternSummary.subtitleDensity === "string" &&
    typeof parsed.visualPatternSummary.emotionTone === "string" &&
    typeof parsed.visualPatternSummary.transitionStyle === "string"
      ? {
          overallStyle: parsed.visualPatternSummary.overallStyle.trim(),
          subtitleDensity: parsed.visualPatternSummary.subtitleDensity.trim(),
          emotionTone: parsed.visualPatternSummary.emotionTone.trim(),
          transitionStyle: parsed.visualPatternSummary.transitionStyle.trim(),
        }
      : null;

  const sceneHints =
    "sceneHints" in parsed && Array.isArray(parsed.sceneHints)
      ? parsed.sceneHints
          .map((hint) => {
            if (!hint || typeof hint !== "object") {
              return null;
            }

            const startMs =
              "startMs" in hint
                ? typeof hint.startMs === "number"
                  ? hint.startMs
                  : typeof hint.startMs === "string"
                    ? Number.parseInt(hint.startMs, 10)
                    : null
                : null;
            const endMs =
              "endMs" in hint
                ? typeof hint.endMs === "number"
                  ? hint.endMs
                  : typeof hint.endMs === "string"
                    ? Number.parseInt(hint.endMs, 10)
                    : null
                : null;
            const textHint =
              "hint" in hint && typeof hint.hint === "string"
                ? hint.hint.trim()
                : "";

            if (
              startMs === null ||
              !Number.isFinite(startMs) ||
              endMs === null ||
              !Number.isFinite(endMs) ||
              !textHint
            ) {
              return null;
            }

            return {
              startMs,
              endMs,
              hint: textHint,
            };
          })
          .filter((hint): hint is SceneHint => Boolean(hint))
      : [];

  if (!visualPatternSummary || frameSummaries.length === 0) {
    throw new Error("VISUAL_SUMMARY_PARSE_ERROR");
  }

  return {
    frameSummaries,
    visualPatternSummary,
    sceneHints,
  } satisfies VisualSummaryResult;
}

async function callDoubaoResponsesApi(input: {
  prompt: string;
  imageUrl: string;
}) {
  const config = getDoubaoConfig();
  const payload = JSON.stringify({
    model: config.model,
    input: [
      {
        role: "user",
        content: [
          {
            type: "input_text",
            text: input.prompt,
          },
          {
            type: "input_image",
            image_url: input.imageUrl,
          },
        ],
      },
    ],
  });

  const response = await postJson(
    `${config.baseUrl}/responses`,
    payload,
    config.apiKey,
  );

  let parsed: DoubaoResponsesApiResponse | unknown = null;

  try {
    parsed = response.rawText
      ? (JSON.parse(response.rawText) as DoubaoResponsesApiResponse)
      : null;
  } catch {
    parsed = null;
  }

  if (response.status < 200 || response.status >= 300) {
    throw new Error(
      `DOUBAO_HTTP_ERROR:${response.status}:${response.rawText || response.statusText}`,
    );
  }

  return {
    rawText: response.rawText,
    parsed: parsed as DoubaoResponsesApiResponse | null,
  };
}

function extractResponsesText(result: {
  parsed: DoubaoResponsesApiResponse | null;
  rawText: string;
}) {
  if (result.parsed?.output_text?.trim()) {
    return result.parsed.output_text.trim();
  }

  const firstText = result.parsed?.output
    ?.flatMap((item) => item.content ?? [])
    .find(
      (content) =>
        (content.type === "output_text" || content.type === "text") &&
        "text" in content &&
        typeof content.text === "string" &&
        content.text.trim().length > 0,
    );

  if (firstText && "text" in firstText && typeof firstText.text === "string" && firstText.text.trim()) {
    return firstText.text.trim();
  }

  return result.rawText.trim();
}

async function callDoubaoVisualSummaryViaPythonSdk(input: {
  prompt: string;
  imagePaths: string[];
}) {
  const config = getDoubaoConfig();
  const workspaceRoot = findWorkspaceRoot();
  const scriptPath = path.join(
    workspaceRoot,
    "scripts",
    "doubao_visual_summary.py",
  );
  const payloadPath = path.join(
    os.tmpdir(),
    `attentioncut-doubao-visual-${randomUUID()}.json`,
  );

  await fs.writeFile(
    payloadPath,
    JSON.stringify({
      baseUrl: config.baseUrl,
      apiKey: config.apiKey,
      model: config.model,
      prompt: input.prompt,
      imagePaths: input.imagePaths,
    }),
    "utf8",
  );

  try {
    const { stdout, stderr } = await execFileAsync(
      BUNDLED_PYTHON_PATH,
      [scriptPath, payloadPath],
      {
        windowsHide: true,
        maxBuffer: 10 * 1024 * 1024,
        env: {
          ...process.env,
          PYTHONUTF8: "1",
          PYTHONIOENCODING: "utf-8",
        },
      },
    );

    if (stderr?.trim()) {
      throw new Error(`DOUBAO_FETCH_ERROR:${stderr.trim()}`);
    }

    let parsed: unknown;
    try {
      parsed = JSON.parse(stdout.trim());
    } catch {
      throw new Error(`DOUBAO_FETCH_ERROR:PYTHON_INVALID_JSON:${stdout.trim()}`);
    }

    if (!parsed || typeof parsed !== "object") {
      throw new Error("DOUBAO_FETCH_ERROR:PYTHON_EMPTY_RESPONSE");
    }

    if (
      "ok" in parsed &&
      parsed.ok === false &&
      "error" in parsed &&
      typeof parsed.error === "string"
    ) {
      throw new Error(`DOUBAO_FETCH_ERROR:${parsed.error}`);
    }

    return parsed as {
      ok: true;
      text: string;
      rawResponse: unknown;
    };
  } catch (error) {
    if (error instanceof Error && error.message.startsWith("DOUBAO_FETCH_ERROR:")) {
      throw error;
    }

    if (error instanceof Error) {
      throw new Error(`DOUBAO_FETCH_ERROR:${error.message}`);
    }

    throw new Error(`DOUBAO_FETCH_ERROR:${String(error)}`);
  } finally {
    await fs.rm(payloadPath, { force: true });
  }
}

export async function callDoubaoTextViaPythonSdk(input: {
  systemPrompt: string;
  userContent: string;
  timeoutMs?: number;
}) {
  const config = getDoubaoConfig();
  const workspaceRoot = findWorkspaceRoot();
  const scriptPath = path.join(
    workspaceRoot,
    "scripts",
    "doubao_json_normalize.py",
  );
  const payloadPath = path.join(
    os.tmpdir(),
    `attentioncut-doubao-normalize-${randomUUID()}.json`,
  );

  await fs.writeFile(
    payloadPath,
    JSON.stringify({
      baseUrl: config.baseUrl,
      apiKey: config.apiKey,
      model: config.model,
      systemPrompt: input.systemPrompt,
      userContent: input.userContent,
    }),
    "utf8",
  );

  try {
    const { stdout, stderr } = await execFileAsync(
      BUNDLED_PYTHON_PATH,
      [scriptPath, payloadPath],
      {
        windowsHide: true,
        maxBuffer: 10 * 1024 * 1024,
        timeout: input.timeoutMs ?? 120000,
        env: {
          ...process.env,
          PYTHONUTF8: "1",
          PYTHONIOENCODING: "utf-8",
        },
      },
    );

    if (stderr?.trim()) {
      throw new Error(`DOUBAO_FETCH_ERROR:${stderr.trim()}`);
    }

    let parsed: unknown;
    try {
      parsed = JSON.parse(stdout.trim());
    } catch {
      throw new Error(`DOUBAO_FETCH_ERROR:PYTHON_INVALID_JSON:${stdout.trim()}`);
    }

    if (!parsed || typeof parsed !== "object") {
      throw new Error("DOUBAO_FETCH_ERROR:PYTHON_EMPTY_RESPONSE");
    }

    if (
      "ok" in parsed &&
      parsed.ok === false &&
      "error" in parsed &&
      typeof parsed.error === "string"
    ) {
      throw new Error(`DOUBAO_FETCH_ERROR:${parsed.error}`);
    }

    return parsed as {
      ok: true;
      text: string;
      rawResponse: unknown;
    };
  } catch (error) {
    if (error instanceof Error && error.message.startsWith("DOUBAO_FETCH_ERROR:")) {
      throw error;
    }

    if (error instanceof Error) {
      throw new Error(`DOUBAO_FETCH_ERROR:${error.message}`);
    }

    throw new Error(`DOUBAO_FETCH_ERROR:${String(error)}`);
  } finally {
    await fs.rm(payloadPath, { force: true });
  }
}

export async function summarizeFramesWithDoubao(input: {
  frames: Array<{
    frameIndex: number;
    timestampMs: number;
    filePath: string;
  }>;
  metadataSummary?: string;
  promptTemplate?: string;
}) {
  const singleFrame = input.frames[0];
  if (!singleFrame) {
    throw new Error("FRAMES_NOT_FOUND");
  }

  const frameDescriptors = input.frames
    .map((frame) => `frameIndex=${frame.frameIndex}, timestampMs=${frame.timestampMs}`)
    .join("; ");

  const prompt = [
    input.promptTemplate?.trim() || "",
    `Provided frames: ${frameDescriptors}.`,
    input.metadataSummary ? `Video metadata: ${input.metadataSummary}.` : "",
    `The number of provided frames is ${input.frames.length}.`,
    "Return one frame summary for each provided frame.",
    "Infer a reasonable overall visual pattern summary from the provided frame sequence.",
    "If only one frame is available, you may return a single coarse scene hint covering the visible context.",
  ]
    .filter(Boolean)
    .join(" ");

  const pythonResult = await callDoubaoVisualSummaryViaPythonSdk({
    prompt,
    imagePaths: input.frames.map((frame) => frame.filePath),
  });
  const contentText = pythonResult.text.trim();
  let visualSummary: VisualSummaryResult;
  try {
    visualSummary = parseVisualSummaryResult(contentText);
  } catch (error) {
    if (error instanceof Error && error.message === "VISUAL_SUMMARY_PARSE_ERROR") {
      const normalizePrompt = await readPrompt(
        path.join("analysis", "visual-summary-normalize-v1.txt"),
      );
      const normalizeResult = await callDoubaoTextViaPythonSdk({
        systemPrompt: normalizePrompt.trim(),
        userContent: contentText,
      });

      const normalizedText = normalizeResult.text.trim();

      try {
        visualSummary = parseVisualSummaryResult(normalizedText);
      } catch {
        throw new Error(`VISUAL_SUMMARY_PARSE_ERROR:${contentText}`);
      }
    } else {
      throw error;
    }
  }

  return {
    visualSummary,
    rawResponse: {
      response: pythonResult.rawResponse,
      imageUrls: input.frames.map(
        (frame) => `file://${frame.filePath.replaceAll("\\", "/")}`,
      ),
    },
  };
}
