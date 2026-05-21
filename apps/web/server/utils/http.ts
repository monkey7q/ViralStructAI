import { NextResponse } from "next/server";
import { ZodError } from "zod";

function normalizeJsonValue(value: unknown): unknown {
  if (typeof value === "bigint") {
    return value.toString();
  }

  if (value instanceof Date) {
    return value.toISOString();
  }

  if (Array.isArray(value)) {
    return value.map(normalizeJsonValue);
  }

  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value).map(([key, entryValue]) => [key, normalizeJsonValue(entryValue)]),
    );
  }

  return value;
}

export function toSuccessResponse(data: unknown, init?: ResponseInit) {
  return NextResponse.json(
    {
      ok: true,
      data: normalizeJsonValue(data),
    },
    init,
  );
}

export function toErrorResponse(error: unknown) {
  if (error instanceof ZodError) {
    return NextResponse.json(
      {
        ok: false,
        error: {
          code: "VALIDATION_ERROR",
          message: "request validation failed",
          details: error.flatten(),
        },
      },
      { status: 400 },
    );
  }

  if (error instanceof Error && error.message === "PROJECT_NOT_FOUND") {
    return NextResponse.json(
      {
        ok: false,
        error: {
          code: "NOT_FOUND",
          message: "project not found",
        },
      },
      { status: 404 },
    );
  }

  if (
    error instanceof Error &&
    [
      "DOUBAO_API_KEY_MISSING",
      "DOUBAO_EP_MISSING",
      "DOUBAO_MODEL_OR_EP_MISSING",
      "DOUBAO_BASE_URL_MISSING",
    ].includes(error.message)
  ) {
    return NextResponse.json(
      {
        ok: false,
        error: {
          code: "CONFIG_MISSING",
          message: error.message,
        },
      },
      { status: 500 },
    );
  }

  if (error instanceof Error && error.message.startsWith("DOUBAO_HTTP_ERROR:")) {
    const [, status, ...rest] = error.message.split(":");
    return NextResponse.json(
      {
        ok: false,
        error: {
          code: "DOUBAO_HTTP_ERROR",
          message: rest.join(":"),
        },
      },
      { status: Number.parseInt(status, 10) || 502 },
    );
  }

  if (error instanceof Error && error.message.startsWith("DOUBAO_FETCH_ERROR:")) {
    const [, ...rest] = error.message.split(":");
    return NextResponse.json(
      {
        ok: false,
        error: {
          code: "DOUBAO_FETCH_ERROR",
          message: rest.join(":"),
        },
      },
      { status: 502 },
    );
  }

  if (error instanceof Error && error.message === "REFERENCE_VIDEO_NOT_FOUND") {
    return NextResponse.json(
      {
        ok: false,
        error: {
          code: "NOT_FOUND",
          message: "reference video not found",
        },
      },
      { status: 404 },
    );
  }

  if (error instanceof Error && error.message === "USER_ASSET_NOT_FOUND") {
    return NextResponse.json(
      {
        ok: false,
        error: {
          code: "NOT_FOUND",
          message: "user asset not found",
        },
      },
      { status: 404 },
    );
  }

  if (error instanceof Error && error.message === "UNSUPPORTED_ASSET_TYPE") {
    return NextResponse.json(
      {
        ok: false,
        error: {
          code: "UNSUPPORTED_ASSET_TYPE",
          message: "only video assets can be preprocessed in step 3",
        },
      },
      { status: 400 },
    );
  }

  if (error instanceof Error && error.message === "AUDIO_NOT_FOUND") {
    return NextResponse.json(
      {
        ok: false,
        error: {
          code: "AUDIO_NOT_FOUND",
          message: "preprocessed audio file not found for this reference video",
        },
      },
      { status: 404 },
    );
  }

  if (error instanceof Error && error.message.startsWith("TRANSCRIPT_PARSE_ERROR")) {
    const [, ...rest] = error.message.split(":");
    return NextResponse.json(
      {
        ok: false,
        error: {
          code: "TRANSCRIPT_PARSE_ERROR",
          message:
            rest.length > 0
              ? rest.join(":")
              : "model response could not be parsed into transcript json",
        },
      },
      { status: 502 },
    );
  }

  if (error instanceof Error && error.message === "FRAMES_NOT_FOUND") {
    return NextResponse.json(
      {
        ok: false,
        error: {
          code: "FRAMES_NOT_FOUND",
          message: "preprocessed frames not found for this reference video",
        },
      },
      { status: 404 },
    );
  }

  if (error instanceof Error && error.message.startsWith("VISUAL_SUMMARY_PARSE_ERROR")) {
    const [, ...rest] = error.message.split(":");
    return NextResponse.json(
      {
        ok: false,
        error: {
          code: "VISUAL_SUMMARY_PARSE_ERROR",
          message:
            rest.length > 0
              ? rest.join(":")
              : "model response could not be parsed into visual summary json",
        },
      },
      { status: 502 },
    );
  }

  if (error instanceof Error && error.message === "ANALYSIS_RESULT_PARSE_ERROR") {
    return NextResponse.json(
      {
        ok: false,
        error: {
          code: "ANALYSIS_RESULT_PARSE_ERROR",
          message: "model response could not be parsed into analysis result json",
        },
      },
      { status: 502 },
    );
  }

  if (
    error instanceof Error &&
    (error.message === "FFPROBE_NOT_AVAILABLE" || error.message === "FFMPEG_NOT_AVAILABLE")
  ) {
    return NextResponse.json(
      {
        ok: false,
        error: {
          code: "DEPENDENCY_MISSING",
          message: error.message.toLowerCase().replaceAll("_", " "),
        },
      },
      { status: 500 },
    );
  }

  return NextResponse.json(
    {
      ok: false,
      error: {
        code: "INTERNAL_ERROR",
        message: error instanceof Error ? error.message : "unexpected error",
      },
    },
    { status: 500 },
  );
}
