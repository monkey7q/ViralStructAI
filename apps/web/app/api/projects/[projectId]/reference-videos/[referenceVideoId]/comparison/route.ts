import {
  getVersionComparison,
  triggerVersionComparison,
} from "@/server/services/comparison";
import { toErrorResponse, toSuccessResponse } from "@/server/utils/http";

export async function GET(
  _request: Request,
  context: { params: Promise<{ projectId: string; referenceVideoId: string }> },
) {
  try {
    const { projectId, referenceVideoId } = await context.params;
    const versionComparison = await getVersionComparison(projectId, referenceVideoId);

    if (!versionComparison) {
      return Response.json(
        { ok: false, error: { code: "NOT_FOUND", message: "version comparison not found" } },
        { status: 404 },
      );
    }

    return toSuccessResponse({ versionComparison });
  } catch (error) {
    return toErrorResponse(error);
  }
}

export async function POST(
  _request: Request,
  context: { params: Promise<{ projectId: string; referenceVideoId: string }> },
) {
  try {
    const { projectId, referenceVideoId } = await context.params;
    const task = await triggerVersionComparison(projectId, referenceVideoId);

    return toSuccessResponse({ task }, { status: 202 });
  } catch (error) {
    return toErrorResponse(error);
  }
}
