import { listGenerationVersionArtifacts } from "@/server/services/generation";
import { toErrorResponse, toSuccessResponse } from "@/server/utils/http";

export async function GET(
  _request: Request,
  context: { params: Promise<{ projectId: string; referenceVideoId: string }> },
) {
  try {
    const { projectId, referenceVideoId } = await context.params;
    const generationArtifacts = await listGenerationVersionArtifacts(projectId, referenceVideoId);

    return toSuccessResponse({ generationArtifacts });
  } catch (error) {
    return toErrorResponse(error);
  }
}
