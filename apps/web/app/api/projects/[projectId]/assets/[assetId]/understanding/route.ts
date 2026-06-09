import {
  getUserAssetUnderstanding,
  triggerUserAssetUnderstanding,
} from "@/server/services/material";
import { toErrorResponse, toSuccessResponse } from "@/server/utils/http";

export async function GET(
  _request: Request,
  context: { params: Promise<{ projectId: string; assetId: string }> },
) {
  try {
    const { projectId, assetId } = await context.params;
    const assetUnderstanding = await getUserAssetUnderstanding(projectId, assetId);

    if (!assetUnderstanding) {
      return Response.json(
        { ok: false, error: { code: "NOT_FOUND", message: "asset understanding not found" } },
        { status: 404 },
      );
    }

    return toSuccessResponse({ assetUnderstanding });
  } catch (error) {
    return toErrorResponse(error);
  }
}

export async function POST(
  _request: Request,
  context: { params: Promise<{ projectId: string; assetId: string }> },
) {
  try {
    const { projectId, assetId } = await context.params;
    const task = await triggerUserAssetUnderstanding(projectId, assetId);

    return toSuccessResponse({ task }, { status: 202 });
  } catch (error) {
    return toErrorResponse(error);
  }
}
