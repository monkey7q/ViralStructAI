import { db } from "@/server/db";

export async function getTaskById(taskId: string) {
  return db.task.findUnique({
    where: { id: taskId },
  });
}

export async function listProjectTasks(projectId: string) {
  return db.task.findMany({
    where: { projectId },
    orderBy: { createdAt: "desc" },
  });
}
