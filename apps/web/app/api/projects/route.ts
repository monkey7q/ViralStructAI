import { NextResponse } from "next/server";
import { createProjectSchema } from "@attentioncut/shared";
import { createProject } from "@/server/services/projects";
import { toErrorResponse } from "@/server/utils/http";

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const input = createProjectSchema.parse(body);
    const project = await createProject(input);

    return NextResponse.json({ ok: true, data: { project } }, { status: 201 });
  } catch (error) {
    return toErrorResponse(error);
  }
}
