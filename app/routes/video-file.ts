import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import path from "node:path";
import { Readable } from "node:stream";
import { and, eq } from "drizzle-orm";
import { requireUser } from "../../server/auth.ts";
import { db } from "../../server/db/index.ts";
import { video, videoFile } from "../../server/db/schema.ts";
import { isVideoId, videoDir } from "../../server/videos.ts";
import type { Route } from "./+types/video-file";

const TYPES: Record<string, string> = { ".mp4": "video/mp4", ".jpg": "image/jpeg", ".mp3": "audio/mpeg" };

/** Sends the files that are listed for a video. Members get only the finished video and its thumbnail. */
export async function loader({ request, params }: Route.LoaderArgs) {
  const person = await requireUser(request), { id, "*": name = "" } = params;
  const [row] = isVideoId(id) ? await db.select({ kind: videoFile.kind, state: video.state, title: video.title }).from(videoFile).innerJoin(video, eq(video.id, videoFile.videoId))
    .where(and(eq(videoFile.videoId, id), eq(videoFile.name, name))) : [];
  const type = TYPES[path.extname(name)], allowed = row && (person.isAdmin || (row.state === "done" && (row.kind === "final" || row.kind === "thumbnail")));
  const file = allowed && type ? path.join(videoDir(id), name) : null, size = file ? (await stat(file).catch(() => null))?.size : undefined;
  if (!file || !size) return new Response("Not found", { status: 404, headers: { "x-content-type-options": "nosniff" } });
  const headers = new Headers({ "content-type": type!, "accept-ranges": "bytes", "cache-control": "private, max-age=3600", "x-content-type-options": "nosniff" });
  if (new URL(request.url).searchParams.has("download")) {
    const nice = (row!.title ?? "video").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60) || "video";
    headers.set("content-disposition", `attachment; filename="${nice}${path.extname(name)}"`);
  }
  let start = 0, end = size - 1, status = 200;
  const range = /^bytes=(\d*)-(\d*)$/.exec(request.headers.get("range") ?? "");
  if (range && (range[1] || range[2])) {
    if (range[1]) { start = Number(range[1]); if (range[2]) end = Math.min(end, Number(range[2])); }
    else start = Math.max(0, size - Number(range[2]));
    if (start > end) return new Response(null, { status: 416, headers: { "content-range": `bytes */${size}` } });
    status = 206;
    headers.set("content-range", `bytes ${start}-${end}/${size}`);
  }
  headers.set("content-length", String(end - start + 1));
  const body = request.method === "HEAD" ? null : Readable.toWeb(createReadStream(file, { start, end, signal: request.signal })) as ReadableStream;
  return new Response(body, { status, headers });
}
