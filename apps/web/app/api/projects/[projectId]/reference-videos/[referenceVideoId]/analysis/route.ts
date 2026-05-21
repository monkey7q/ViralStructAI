import { getReferenceVideoAnalysis } from "@/server/services/analysis";
import { toErrorResponse, toSuccessResponse } from "@/server/utils/http";

export async function GET(
  _request: Request,
  context: { params: Promise<{ projectId: string; referenceVideoId: string }> },
) {
  try {
    const { projectId, referenceVideoId } = await context.params;
    const analysis = await getReferenceVideoAnalysis(projectId, referenceVideoId);

    if (!analysis) {
      return Response.json(
        { ok: false, error: { code: "NOT_FOUND", message: "analysis result not found" } },
        { status: 404 },
      );
    }

    return toSuccessResponse({ analysis });
  } catch (error) {
    return toErrorResponse(error);
  }
}
