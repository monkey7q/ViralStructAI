import { NextResponse } from "next/server";
import { updateProjectSchema } from "@attentioncut/shared";
import { getProjectById, updateProject } from "@/server/services/projects";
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

export async function PATCH(
  request: Request,
  context: { params: Promise<{ projectId: string }> },
) {
  try {
    const { projectId } = await context.params;
    const body = await request.json();
    const input = updateProjectSchema.parse(body);
    const project = await updateProject(projectId, input);
    return toSuccessResponse({ project });
  } catch (error) {
    return toErrorResponse(error);
  }
}
