import { getUserAssetArtifacts } from "@/server/services/preprocess";
import { toErrorResponse, toSuccessResponse } from "@/server/utils/http";

export async function GET(
  _request: Request,
  context: { params: Promise<{ projectId: string; assetId: string }> },
) {
  try {
    const { projectId, assetId } = await context.params;
    const artifacts = await getUserAssetArtifacts(projectId, assetId);

    return toSuccessResponse({ artifacts });
  } catch (error) {
    return toErrorResponse(error);
  }
}
