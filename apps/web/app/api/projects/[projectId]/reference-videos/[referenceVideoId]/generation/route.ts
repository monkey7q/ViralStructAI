import {
  getLatestGenerationVersion,
  triggerGenerationVersion,
} from "@/server/services/generation";
import { toErrorResponse, toSuccessResponse } from "@/server/utils/http";

export async function GET(
  _request: Request,
  context: { params: Promise<{ projectId: string; referenceVideoId: string }> },
) {
  try {
    const { projectId, referenceVideoId } = await context.params;
    const generationVersion = await getLatestGenerationVersion(projectId, referenceVideoId);

    if (!generationVersion) {
      return Response.json(
        { ok: false, error: { code: "NOT_FOUND", message: "generation version not found" } },
        { status: 404 },
      );
    }

    return toSuccessResponse({ generationVersion });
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
    const task = await triggerGenerationVersion(projectId, referenceVideoId);

    return toSuccessResponse({ task }, { status: 202 });
  } catch (error) {
    return toErrorResponse(error);
  }
}
