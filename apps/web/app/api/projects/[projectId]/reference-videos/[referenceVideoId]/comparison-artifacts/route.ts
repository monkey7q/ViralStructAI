import { getVersionComparisonArtifacts } from "@/server/services/comparison";
import { toErrorResponse, toSuccessResponse } from "@/server/utils/http";

export async function GET(
  _request: Request,
  context: { params: Promise<{ projectId: string; referenceVideoId: string }> },
) {
  try {
    const { projectId, referenceVideoId } = await context.params;
    const comparisonArtifacts = await getVersionComparisonArtifacts(projectId, referenceVideoId);

    if (!comparisonArtifacts) {
      return Response.json(
        { ok: false, error: { code: "NOT_FOUND", message: "version comparison artifacts not found" } },
        { status: 404 },
      );
    }

    return toSuccessResponse({ comparisonArtifacts });
  } catch (error) {
    return toErrorResponse(error);
  }
}
