import type { CreateProjectInput, UpdateProjectInput } from "@attentioncut/shared";
import { db } from "@/server/db";

function parseTagsJson(value: string | null | undefined) {
  if (!value) {
    return [] as string[];
  }

  try {
    const parsed = JSON.parse(value) as unknown;
    if (!Array.isArray(parsed)) {
      return [];
    }

    return parsed
      .filter((item): item is string => typeof item === "string")
      .map((item) => item.trim())
      .filter(Boolean);
  } catch {
    return [];
  }
}

function stringifyTags(tags: string[] | undefined) {
  if (!tags) {
    return undefined;
  }

  const normalized = Array.from(
    new Set(tags.map((item) => item.trim()).filter(Boolean)),
  );
  return JSON.stringify(normalized);
}

function normalizeDescription(value: string | null | undefined) {
  if (typeof value !== "string") {
    return value ?? null;
  }

  const trimmed = value.trim();
  return trimmed ? trimmed : null;
}

function normalizeProjectRecord(record: {
  id: string;
  name: string;
  status: string;
  description: string | null;
  coverUrl: string | null;
  tagsJson: string | null;
  createdAt: Date;
  updatedAt: Date;
}) {
  return {
    id: record.id,
    name: record.name,
    status: record.status,
    description: record.description,
    coverUrl: record.coverUrl,
    tags: parseTagsJson(record.tagsJson),
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
  };
}

export async function createProject(input: CreateProjectInput) {
  const record = await db.project.create({
    data: {
      name: input.name,
      status: "draft",
      description: normalizeDescription(input.description),
      coverUrl: input.coverUrl ?? null,
      tagsJson: stringifyTags(input.tags) ?? JSON.stringify([]),
    },
  });

  return normalizeProjectRecord(record);
}

export async function updateProject(projectId: string, input: UpdateProjectInput) {
  const record = await db.project.update({
    where: { id: projectId },
    data: {
      ...(input.name !== undefined ? { name: input.name } : {}),
      ...(input.description !== undefined
        ? { description: normalizeDescription(input.description) }
        : {}),
      ...(input.coverUrl !== undefined ? { coverUrl: input.coverUrl } : {}),
      ...(input.tags !== undefined ? { tagsJson: stringifyTags(input.tags) } : {}),
    },
  });

  return normalizeProjectRecord(record);
}

export async function listProjects() {
  const records = await db.project.findMany({
    orderBy: { createdAt: "desc" },
  });

  return records.map(normalizeProjectRecord);
}

export async function getProjectById(projectId: string) {
  const record = await db.project.findUnique({
    where: { id: projectId },
  });

  return record ? normalizeProjectRecord(record) : null;
}
