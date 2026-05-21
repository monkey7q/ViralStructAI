import { NextResponse } from "next/server";
import { listReferenceVideos } from "@/server/services/uploads";
import { toErrorResponse, toSuccessResponse } from "@/server/utils/http";

export async function GET(
  _request: Request,
  context: { params: Promise<{ projectId: string }> },
) {
  try {
    const { projectId } = await context.params;
    const referenceVideos = await listReferenceVideos(projectId);

    return toSuccessResponse({ referenceVideos });
  } catch (error) {
    return toErrorResponse(error);
  }
}
