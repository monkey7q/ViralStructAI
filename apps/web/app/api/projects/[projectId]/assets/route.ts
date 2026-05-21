import { NextResponse } from "next/server";
import { createUserAsset, listUserAssets } from "@/server/services/uploads";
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

    const userAsset = await createUserAsset(projectId, file);

    return toSuccessResponse({ userAsset }, { status: 201 });
  } catch (error) {
    return toErrorResponse(error);
  }
}

export async function GET(
  _request: Request,
  context: { params: Promise<{ projectId: string }> },
) {
  try {
    const { projectId } = await context.params;
    const userAssets = await listUserAssets(projectId);

    return toSuccessResponse({ userAssets });
  } catch (error) {
    return toErrorResponse(error);
  }
}
