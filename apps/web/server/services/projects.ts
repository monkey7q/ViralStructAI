import type { CreateProjectInput } from "@attentioncut/shared";
import { db } from "@/server/db";

export async function createProject(input: CreateProjectInput) {
  return db.project.create({
    data: {
      name: input.name,
      status: "draft",
    },
  });
}

export async function getProjectById(projectId: string) {
  return db.project.findUnique({
    where: { id: projectId },
  });
}
