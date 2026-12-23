import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import { Readable } from "node:stream";
import { requireUser } from "../../server/auth.ts";
import { getRender, videoPath } from "../../server/renders.ts";
import type { Route } from "./+types/video";

/** Sends a finished video to signed-in people only. Supports ranges, which players need for seeking. */
export async function loader({ request, params }: Route.LoaderArgs) {
  await requireUser(request);
  const found = await getRender(params.id);
  const file = found?.render.state === "done" ? videoPath(found.render.id) : null;
  const size = file ? (await stat(file).catch(() => null))?.size : undefined;
  if (!file || !size) return new Response("Not found", { status: 404 });
  const headers = new Headers({ "content-type": "video/mp4", "accept-ranges": "bytes", "cache-control": "private, max-age=3600", "x-content-type-options": "nosniff" });
  if (new URL(request.url).searchParams.has("download")) headers.set("content-disposition", `attachment; filename="slopmachine-${params.id.slice(0, 8)}.mp4"`);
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
