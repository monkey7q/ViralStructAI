import { triggerUserAssetPreprocess } from "@/server/services/preprocess";
import { getUserAssetById } from "@/server/services/uploads";
import { toErrorResponse, toSuccessResponse } from "@/server/utils/http";

export async function POST(
  _request: Request,
  context: { params: Promise<{ projectId: string; assetId: string }> },
) {
  try {
    const { projectId, assetId } = await context.params;
    const task = await triggerUserAssetPreprocess(projectId, assetId);
    const userAsset = await getUserAssetById(projectId, assetId);

    return toSuccessResponse({ task, userAsset }, { status: 202 });
  } catch (error) {
    return toErrorResponse(error);
  }
}
