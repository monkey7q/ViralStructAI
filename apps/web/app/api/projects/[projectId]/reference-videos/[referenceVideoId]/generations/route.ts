import { z } from "zod";
import {
  getSupportedMultiGenerationStrategies,
  listGenerationVersions,
  triggerMultiGenerationVersions,
} from "@/server/services/generation";
import { toErrorResponse, toSuccessResponse } from "@/server/utils/http";

const triggerGenerationVersionsSchema = z.object({
  strategies: z
    .array(z.enum(["balanced", "reuse_first", "conversion_first"]))
    .min(1)
    .max(3)
    .optional(),
});

export async function GET(
  _request: Request,
  context: { params: Promise<{ projectId: string; referenceVideoId: string }> },
) {
  try {
    const { projectId, referenceVideoId } = await context.params;
    const generationVersions = await listGenerationVersions(projectId, referenceVideoId);

    return toSuccessResponse({
      generationVersions,
      supportedStrategies: getSupportedMultiGenerationStrategies(),
    });
  } catch (error) {
    return toErrorResponse(error);
  }
}

export async function POST(
  request: Request,
  context: { params: Promise<{ projectId: string; referenceVideoId: string }> },
) {
  try {
    const { projectId, referenceVideoId } = await context.params;
    const body = await request.json().catch(() => ({}));
    const input = triggerGenerationVersionsSchema.parse(body);
    const task = await triggerMultiGenerationVersions(
      projectId,
      referenceVideoId,
      input.strategies,
    );

    return toSuccessResponse({ task }, { status: 202 });
  } catch (error) {
    return toErrorResponse(error);
  }
}
