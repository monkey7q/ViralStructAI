import { getReferenceVideoTemplateArtifacts } from "@/server/services/template";
import { toErrorResponse, toSuccessResponse } from "@/server/utils/http";

export async function GET(
  _request: Request,
  context: { params: Promise<{ projectId: string; referenceVideoId: string }> },
) {
  try {
    const { projectId, referenceVideoId } = await context.params;
    const artifacts = await getReferenceVideoTemplateArtifacts(projectId, referenceVideoId);

    if (!artifacts) {
      return Response.json(
        {
          ok: false,
          error: { code: "NOT_FOUND", message: "structure template artifacts not found" },
        },
        { status: 404 },
      );
    }

    return toSuccessResponse({ artifacts });
  } catch (error) {
    return toErrorResponse(error);
  }
}
