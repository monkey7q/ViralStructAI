import { pingDoubao } from "@/server/clients/doubao";
import { toErrorResponse, toSuccessResponse } from "@/server/utils/http";

export async function POST() {
  try {
    const result = await pingDoubao();

    return toSuccessResponse(result);
  } catch (error) {
    return toErrorResponse(error);
  }
}
