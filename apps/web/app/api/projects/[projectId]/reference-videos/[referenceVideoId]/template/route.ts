import {
  getReferenceVideoTemplate,
  triggerReferenceVideoTemplateGeneration,
} from "@/server/services/template";
import { toErrorResponse, toSuccessResponse } from "@/server/utils/http";

export async function GET(
  _request: Request,
  context: { params: Promise<{ projectId: string; referenceVideoId: string }> },
) {
  try {
    const { projectId, referenceVideoId } = await context.params;
    const structureTemplate = await getReferenceVideoTemplate(projectId, referenceVideoId);

    if (!structureTemplate) {
      return Response.json(
        { ok: false, error: { code: "NOT_FOUND", message: "structure template not found" } },
        { status: 404 },
      );
    }

    return toSuccessResponse({ structureTemplate });
  } catch (error) {
    return toErrorResponse(error);
  }
}

export async function POST(
  _request: Request,
  context: { params: Promise<{ projectId: string; referenceVideoId: string }> },
) {
  try {
    const { projectId, referenceVideoId } = await context.params;
    const task = await triggerReferenceVideoTemplateGeneration(projectId, referenceVideoId);

    return toSuccessResponse({ task }, { status: 202 });
  } catch (error) {
    return toErrorResponse(error);
  }
}
