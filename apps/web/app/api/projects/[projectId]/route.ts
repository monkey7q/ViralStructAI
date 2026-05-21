import { NextResponse } from "next/server";
import { getProjectById } from "@/server/services/projects";
import { toErrorResponse, toSuccessResponse } from "@/server/utils/http";

export async function GET(
  _request: Request,
  context: { params: Promise<{ projectId: string }> },
) {
  try {
    const { projectId } = await context.params;
    const project = await getProjectById(projectId);

    if (!project) {
      return NextResponse.json(
        { ok: false, error: { code: "NOT_FOUND", message: "project not found" } },
        { status: 404 },
      );
    }

    return toSuccessResponse({ project });
  } catch (error) {
    return toErrorResponse(error);
  }
}
