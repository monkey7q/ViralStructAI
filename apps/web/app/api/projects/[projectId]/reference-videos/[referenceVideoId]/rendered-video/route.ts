import { promises as fs } from "node:fs";
import { NextResponse } from "next/server";
import { getRenderedVideoFilePath } from "@/server/services/render-video";
import { toErrorResponse } from "@/server/utils/http";

export async function GET(
  request: Request,
  context: { params: Promise<{ projectId: string; referenceVideoId: string }> },
) {
  try {
    const { projectId, referenceVideoId } = await context.params;
    const generationVersionId = new URL(request.url).searchParams.get("generationVersionId") ?? undefined;
    const filePath = await getRenderedVideoFilePath(projectId, referenceVideoId, generationVersionId);
    const stat = await fs.stat(filePath);
    const fileSize = stat.size;
    const range = request.headers.get("range");

    if (range) {
      const match = range.match(/bytes=(\d+)-(\d*)/);
      if (!match) {
        return new NextResponse(null, {
          status: 416,
          headers: {
            "Content-Range": `bytes */${fileSize}`,
          },
        });
      }

      const start = Number.parseInt(match[1] ?? "0", 10);
      const requestedEnd = match[2] ? Number.parseInt(match[2], 10) : fileSize - 1;
      const end = Math.min(requestedEnd, fileSize - 1);

      if (!Number.isFinite(start) || !Number.isFinite(end) || start > end || start >= fileSize) {
        return new NextResponse(null, {
          status: 416,
          headers: {
            "Content-Range": `bytes */${fileSize}`,
          },
        });
      }

      const chunk = await fs.readFile(filePath);
      const sliced = chunk.subarray(start, end + 1);

      return new NextResponse(sliced, {
        status: 206,
        headers: {
          "Content-Type": "video/mp4",
          "Accept-Ranges": "bytes",
          "Content-Length": String(end - start + 1),
          "Content-Range": `bytes ${start}-${end}/${fileSize}`,
          "Cache-Control": "private, max-age=60",
        },
      });
    }

    const fileBuffer = await fs.readFile(filePath);

    return new NextResponse(fileBuffer, {
      status: 200,
      headers: {
        "Content-Type": "video/mp4",
        "Accept-Ranges": "bytes",
        "Content-Length": String(fileSize),
        "Cache-Control": "private, max-age=60",
      },
    });
  } catch (error) {
    return toErrorResponse(error);
  }
}
