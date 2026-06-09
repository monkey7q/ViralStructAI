import { getTimelinePlanArtifacts } from "@/server/services/timeline";
import { toErrorResponse, toSuccessResponse } from "@/server/utils/http";

export async function GET(
  _request: Request,
  context: { params: Promise<{ projectId: string; referenceVideoId: string }> },
) {
  try {
    const { projectId, referenceVideoId } = await context.params;
    const timelineArtifacts = await getTimelinePlanArtifacts(projectId, referenceVideoId);

    if (!timelineArtifacts) {
      return Response.json(
        { ok: false, error: { code: "NOT_FOUND", message: "timeline artifacts not found" } },
        { status: 404 },
      );
    }

    return toSuccessResponse({ timelineArtifacts });
  } catch (error) {
    return toErrorResponse(error);
  }
}
