import { NextResponse } from "next/server";
import { ZodError } from "zod";

function normalizeJsonValue(value: unknown): unknown {
  if (typeof value === "bigint") {
    return value.toString();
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
