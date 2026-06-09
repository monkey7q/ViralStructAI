import { NextResponse } from "next/server";
import { createProjectSchema } from "@attentioncut/shared";
import { createProject, listProjects } from "@/server/services/projects";
import { toErrorResponse, toSuccessResponse } from "@/server/utils/http";

export async function GET() {
  try {
    const projects = await listProjects();

    return toSuccessResponse({ projects });
  } catch (error) {
    return toErrorResponse(error);
  }
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const input = createProjectSchema.parse(body);
    const project = await createProject(input);

    return toSuccessResponse({ project }, { status: 201 });
  } catch (error) {
    return toErrorResponse(error);
  }
}
