import { getReferenceVideoArtifacts } from "@/server/services/preprocess";
import { toErrorResponse, toSuccessResponse } from "@/server/utils/http";

export async function GET(
  _request: Request,
  context: { params: Promise<{ projectId: string; referenceVideoId: string }> },
) {
  try {
    const { projectId, referenceVideoId } = await context.params;
    const artifacts = await getReferenceVideoArtifacts(projectId, referenceVideoId);

    return toSuccessResponse({ artifacts });
  } catch (error) {
    return toErrorResponse(error);
  }
}
