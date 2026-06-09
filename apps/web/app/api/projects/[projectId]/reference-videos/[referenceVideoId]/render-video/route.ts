import {
  getRenderedVideoArtifact,
  triggerRenderVideo,
} from "@/server/services/render-video";
import { toErrorResponse, toSuccessResponse } from "@/server/utils/http";

export async function GET(
  request: Request,
  context: { params: Promise<{ projectId: string; referenceVideoId: string }> },
) {
  try {
    const { projectId, referenceVideoId } = await context.params;
    const generationVersionId = new URL(request.url).searchParams.get("generationVersionId") ?? undefined;
    const renderedVideo = await getRenderedVideoArtifact(projectId, referenceVideoId, generationVersionId);
    return toSuccessResponse({ renderedVideo });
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
    const origin = new URL(request.url).origin;
    const body = await request.json().catch(() => ({})) as { generationVersionId?: string | null };
    const task = await triggerRenderVideo(
      projectId,
      referenceVideoId,
      origin,
      body.generationVersionId ?? undefined,
    );
    return toSuccessResponse({ task }, { status: 202 });
  } catch (error) {
    return toErrorResponse(error);
  }
}
