import { getDashboardOverview, parseDashboardContextCookie } from "@/server/services/dashboard";
import { toErrorResponse, toSuccessResponse } from "@/server/utils/http";

export async function GET(request: Request) {
  try {
    const url = new URL(request.url);
    const cookieContext = parseDashboardContextCookie(request.headers.get("cookie"));
    const projectId = url.searchParams.get("projectId") || cookieContext.projectId;
    const referenceVideoId =
      url.searchParams.get("referenceVideoId") || cookieContext.referenceVideoId;
    const generationVersionId =
      url.searchParams.get("generationVersionId") || cookieContext.generationVersionId;

    const overview = await getDashboardOverview({
      projectId,
      referenceVideoId,
      generationVersionId,
    });

    return toSuccessResponse(overview);
  } catch (error) {
    return toErrorResponse(error);
  }
}
