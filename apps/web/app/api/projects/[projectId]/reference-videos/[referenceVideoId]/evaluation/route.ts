import { getEvaluation, triggerEvaluation } from "@/server/services/evaluation";
import { toErrorResponse, toSuccessResponse } from "@/server/utils/http";

export async function GET(
  _request: Request,
  context: { params: Promise<{ projectId: string; referenceVideoId: string }> },
) {
  try {
    const { projectId, referenceVideoId } = await context.params;
    const evaluationResult = await getEvaluation(projectId, referenceVideoId);

    if (!evaluationResult) {
      return Response.json(
        { ok: false, error: { code: "NOT_FOUND", message: "evaluation result not found" } },
        { status: 404 },
      );
    }

    return toSuccessResponse({ evaluationResult });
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
    const task = await triggerEvaluation(projectId, referenceVideoId);

    return toSuccessResponse({ task }, { status: 202 });
  } catch (error) {
    return toErrorResponse(error);
  }
}
