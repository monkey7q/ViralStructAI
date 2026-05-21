import { listProjectTasks } from "@/server/services/tasks";
import { toErrorResponse, toSuccessResponse } from "@/server/utils/http";

export async function GET(
  _request: Request,
  context: { params: Promise<{ projectId: string }> },
) {
  try {
    const { projectId } = await context.params;
    const tasks = await listProjectTasks(projectId);

    return toSuccessResponse({ tasks });
  } catch (error) {
    return toErrorResponse(error);
  }
}
