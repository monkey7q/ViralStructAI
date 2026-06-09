import {
  getTimelinePlan,
  triggerTimelinePlan,
  triggerTimelinePlanForVersion,
} from "@/server/services/timeline";
import { toErrorResponse, toSuccessResponse } from "@/server/utils/http";

export async function GET(
  request: Request,
  context: { params: Promise<{ projectId: string; referenceVideoId: string }> },
) {
  try {
    const { projectId, referenceVideoId } = await context.params;
    const generationVersionId = new URL(request.url).searchParams.get("generationVersionId") ?? undefined;
    const timelinePlan = await getTimelinePlan(projectId, referenceVideoId, generationVersionId);

    if (!timelinePlan) {
      return Response.json(
        { ok: false, error: { code: "NOT_FOUND", message: "timeline plan not found" } },
        { status: 404 },
      );
    }

    return toSuccessResponse({ timelinePlan });
  } catch (error) {
    return toErrorResponse(error);
  }
}

export async function POST(
  request: Request,
  context: { params: Promise<{ projectId: string; referenceVideoId: string }> },
) {
  try {
    const { projectId, referenceVideoId } = await context.params;
    const body = await request.json().catch(() => ({})) as { generationVersionId?: string | null };
    const task = body.generationVersionId
      ? await triggerTimelinePlanForVersion(projectId, referenceVideoId, body.generationVersionId)
      : await triggerTimelinePlan(projectId, referenceVideoId);

    return toSuccessResponse({ task }, { status: 202 });
  } catch (error) {
    return toErrorResponse(error);
  }
}
