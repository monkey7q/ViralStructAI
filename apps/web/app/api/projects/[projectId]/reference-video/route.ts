import { NextResponse } from "next/server";
import { createReferenceVideo } from "@/server/services/uploads";
import { toErrorResponse, toSuccessResponse } from "@/server/utils/http";

export async function POST(
  request: Request,
  context: { params: Promise<{ projectId: string }> },
) {
  try {
    const { projectId } = await context.params;
    const formData = await request.formData();
    const file = formData.get("file");

    if (!(file instanceof File)) {
      return NextResponse.json(
        { ok: false, error: { code: "INVALID_FILE", message: "file is required" } },
        { status: 400 },
      );
    }

    const referenceVideo = await createReferenceVideo(projectId, file);

    return toSuccessResponse({ referenceVideo }, { status: 201 });
  } catch (error) {
    return toErrorResponse(error);
  }
}
