import { z } from "zod";

const projectTagSchema = z.string().trim().min(1).max(32);

export const createProjectSchema = z.object({
  name: z.string().trim().min(1).max(120),
  description: z.string().trim().max(2000).optional().default(""),
  coverUrl: z.string().trim().url().nullable().optional().default(null),
  tags: z.array(projectTagSchema).max(12).optional().default([]),
});

export type CreateProjectInput = z.infer<typeof createProjectSchema>;

export const updateProjectSchema = z
  .object({
    name: z.string().trim().min(1).max(120).optional(),
    description: z.string().trim().max(2000).nullable().optional(),
    coverUrl: z.string().trim().url().nullable().optional(),
    tags: z.array(projectTagSchema).max(12).optional(),
  })
  .refine((value) => Object.values(value).some((item) => item !== undefined), {
    message: "at least one field must be provided",
  });

export type UpdateProjectInput = z.infer<typeof updateProjectSchema>;
