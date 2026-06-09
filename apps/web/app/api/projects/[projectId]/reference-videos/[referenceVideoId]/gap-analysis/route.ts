import {
  getMaterialGapAnalysis,
  triggerMaterialGapAnalysis,
} from "@/server/services/material";
import { toErrorResponse, toSuccessResponse } from "@/server/utils/http";

export async function GET(
  _request: Request,
  context: { params: Promise<{ projectId: string; referenceVideoId: string }> },
) {
  try {
    const { projectId, referenceVideoId } = await context.params;
    const gapAnalysis = await getMaterialGapAnalysis(projectId, referenceVideoId);

    if (!gapAnalysis) {
      return Response.json(
        { ok: false, error: { code: "NOT_FOUND", message: "material gap analysis not found" } },
        { status: 404 },
      );
    }

    return toSuccessResponse({ gapAnalysis });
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
    const task = await triggerMaterialGapAnalysis(projectId, referenceVideoId);

    return toSuccessResponse({ task }, { status: 202 });
  } catch (error) {
    return toErrorResponse(error);
  }
}
