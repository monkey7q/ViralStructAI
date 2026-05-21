import { triggerReferenceVideoPreprocess } from "@/server/services/preprocess";
import { getReferenceVideoById } from "@/server/services/uploads";
import { toErrorResponse, toSuccessResponse } from "@/server/utils/http";

export async function POST(
  _request: Request,
  context: { params: Promise<{ projectId: string; referenceVideoId: string }> },
) {
  try {
    const { projectId, referenceVideoId } = await context.params;
    const task = await triggerReferenceVideoPreprocess(projectId, referenceVideoId);
    const referenceVideo = await getReferenceVideoById(projectId, referenceVideoId);

    return toSuccessResponse({ task, referenceVideo }, { status: 202 });
  } catch (error) {
    return toErrorResponse(error);
  }
}
