import { getTaskById } from "@/server/services/tasks";
import { toErrorResponse, toSuccessResponse } from "@/server/utils/http";

export async function GET(
  _request: Request,
  context: { params: Promise<{ taskId: string }> },
) {
  try {
    const { taskId } = await context.params;
    const task = await getTaskById(taskId);

    if (!task) {
      return Response.json(
        { ok: false, error: { code: "NOT_FOUND", message: "task not found" } },
        { status: 404 },
      );
    }

    return toSuccessResponse({ task });
  } catch (error) {
    return toErrorResponse(error);
  }
}
