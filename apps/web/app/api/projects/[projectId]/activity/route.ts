import { listProjectActivities } from "@/server/services/project-activity";
import { toErrorResponse, toSuccessResponse } from "@/server/utils/http";

export async function GET(
  _request: Request,
  context: { params: Promise<{ projectId: string }> },
) {
  try {
    const { projectId } = await context.params;
    const activities = await listProjectActivities(projectId);
    return toSuccessResponse({ activities });
  } catch (error) {
    return toErrorResponse(error);
  }
}
