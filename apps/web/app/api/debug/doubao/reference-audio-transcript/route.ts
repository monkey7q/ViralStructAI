import { debugReferenceAudioTranscriptSchema } from "@attentioncut/shared";
import { promises as fs } from "node:fs";
import path from "node:path";
import { transcribeAudioWithDoubao } from "@/server/clients/doubao";
import { getReferenceVideoById } from "@/server/services/uploads";
import { toErrorResponse, toSuccessResponse } from "@/server/utils/http";
import { getReferenceVideoDerivedDir } from "@/server/utils/storage";

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const input = debugReferenceAudioTranscriptSchema.parse(body);
    const referenceVideo = await getReferenceVideoById(
      input.projectId,
      input.referenceVideoId,
    );

    if (!referenceVideo) {
      throw new Error("REFERENCE_VIDEO_NOT_FOUND");
    }

    const audioPath = path.join(
      getReferenceVideoDerivedDir(input.projectId, input.referenceVideoId),
      "audio.wav",
    );

    try {
      await fs.access(audioPath);
    } catch {
      throw new Error("AUDIO_NOT_FOUND");
    }

    const result = await transcribeAudioWithDoubao({ audioPath });

    return toSuccessResponse(result);
  } catch (error) {
    return toErrorResponse(error);
  }
}
