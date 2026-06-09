import { getEvaluationArtifacts } from "@/server/services/evaluation";
import { toErrorResponse, toSuccessResponse } from "@/server/utils/http";

export async function GET(
  _request: Request,
  context: { params: Promise<{ projectId: string; referenceVideoId: string }> },
) {
  try {
    const { projectId, referenceVideoId } = await context.params;
    const evaluationArtifacts = await getEvaluationArtifacts(projectId, referenceVideoId);

    if (!evaluationArtifacts) {
      return Response.json(
        { ok: false, error: { code: "NOT_FOUND", message: "evaluation artifacts not found" } },
        { status: 404 },
      );
    }

    return toSuccessResponse({ evaluationArtifacts });
  } catch (error) {
    return toErrorResponse(error);
  }
}
