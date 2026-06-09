import { getUserAssetUnderstandingArtifacts } from "@/server/services/material";
import { toErrorResponse, toSuccessResponse } from "@/server/utils/http";

export async function GET(
  _request: Request,
  context: { params: Promise<{ projectId: string; assetId: string }> },
) {
  try {
    const { projectId, assetId } = await context.params;
    const artifacts = await getUserAssetUnderstandingArtifacts(projectId, assetId);

    if (!artifacts) {
      return Response.json(
        { ok: false, error: { code: "NOT_FOUND", message: "asset understanding artifacts not found" } },
        { status: 404 },
      );
    }

    return toSuccessResponse({ artifacts });
  } catch (error) {
    return toErrorResponse(error);
  }
}
