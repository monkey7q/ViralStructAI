import { z } from "zod";
import { NextResponse } from "next/server";
import {
  DASHBOARD_CONTEXT_COOKIE,
  parseDashboardContextCookie,
  resolveDashboardContext,
  serializeDashboardContextCookie,
} from "@/server/services/dashboard";
import { toErrorResponse, toSuccessResponse } from "@/server/utils/http";

const dashboardContextSchema = z.object({
  projectId: z.string().trim().min(1).nullable().optional(),
  referenceVideoId: z.string().trim().min(1).nullable().optional(),
  generationVersionId: z.string().trim().min(1).nullable().optional(),
});

export async function GET(request: Request) {
  try {
    const cookieContext = parseDashboardContextCookie(request.headers.get("cookie"));
    const resolved = await resolveDashboardContext(cookieContext);
    return toSuccessResponse({ context: resolved.context });
  } catch (error) {
    return toErrorResponse(error);
  }
}

export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => ({}));
    const input = dashboardContextSchema.parse(body);
    const resolved = await resolveDashboardContext(input);

    const response = NextResponse.json({
      ok: true,
      data: {
        context: resolved.context,
      },
    });

    response.cookies.set(DASHBOARD_CONTEXT_COOKIE, serializeDashboardContextCookie(resolved.context), {
      httpOnly: false,
      sameSite: "lax",
      path: "/",
      maxAge: 60 * 60 * 24 * 30,
    });

    return response;
  } catch (error) {
    return toErrorResponse(error);
  }
}
