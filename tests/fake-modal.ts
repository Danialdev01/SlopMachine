import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import http from "node:http";
import { fileURLToPath } from "node:url";
import type { ModalStatus } from "../server/modal.ts";

/** Stands in for modal/app.py: same addresses and answers, no rendering and no cost. */
export class FakeModal {
  starts: string[] = [];
  cancels: string[] = [];
  renders = new Map<string, ModalStatus & { quality: string }>();
  qualities = ["preview"];
  /** Frames each part gains per check. */
  speed = 5;
  mode: "ok" | "down" | "reject" | "part-fails" | "corrupt" = "ok";
  video = sample();
  private server = http.createServer((q, r) => void this.answer(q, r));

  listen(port: number) { return new Promise<void>((ok) => this.server.listen(port, "127.0.0.1", ok)); }
  close() { this.server.closeAllConnections(); return new Promise((ok) => this.server.close(ok)); }
  reset() { this.starts = []; this.cancels = []; this.renders.clear(); this.speed = 5; this.mode = "ok"; this.qualities = ["preview"]; }

  private async answer(q: http.IncomingMessage, r: http.ServerResponse) {
    const send = (status: number, body: unknown) => r.writeHead(status, { "content-type": "application/json" }).end(JSON.stringify(body));
    if (q.headers["modal-key"] !== "wk-test" || q.headers["modal-secret"] !== "ws-test") return send(401, { error: "missing credentials" });
    if (this.mode === "down") return q.socket.destroy();
    const [, area, id, file] = (q.url ?? "").split("/");
    if (area === "health") return send(200, { build: "fake", qualities: this.qualities });
    if (q.method === "POST") {
      let text = "";
      for await (const chunk of q) text += chunk;
      const body = JSON.parse(text) as { id: string; quality: string };
      if (this.mode === "reject") return send(422, { error: "This quality is not available." });
      if (!this.renders.has(body.id)) {
        this.starts.push(body.id);
        this.renders.set(body.id, {
          id: body.id, quality: body.quality, state: "queued", hardware: "cpu", frames: 0, totalFrames: 139, seconds: 0, error: null, sizeBytes: null, sha256: null,
          parts: Array.from({ length: 10 }, (_, index) => ({ index, state: "queued", frames: 0, total: index < 9 ? 14 : 13, seconds: 0 })),
        });
      }
      return send(202, this.renders.get(body.id));
    }
    const render = this.renders.get(id ?? "");
    if (!render) return send(404, { error: "Unknown render." });
    if (file === "video") {
      if (render.state !== "done") return send(409, { error: "Not ready." });
      return r.writeHead(200, { "content-type": "video/mp4" }).end(this.mode === "corrupt" ? Buffer.alloc(this.video.length) : this.video);
    }
    if (q.method === "DELETE") {
      this.cancels.push(render.id);
      if (["queued", "running", "joining"].includes(render.state)) render.state = "cancelled";
      return send(200, render);
    }
    this.advance(render);
    return send(200, render);
  }

  private advance(render: ModalStatus) {
    if (render.state === "joining") Object.assign(render, { state: "done", sizeBytes: this.video.length, sha256: createHash("sha256").update(this.video).digest("hex") });
    if (render.state !== "queued" && render.state !== "running") return;
    render.state = "running";
    for (const part of render.parts) {
      part.frames = Math.min(part.total, part.frames + Math.max(1, this.speed - (part.index % 3)));
      part.seconds = 50 + part.frames * 22;
      part.state = part.frames === part.total ? "done" : "running";
    }
    render.frames = render.parts.reduce((n, p) => n + p.frames, 0);
    render.seconds = render.parts.reduce((n, p) => n + p.seconds, 0);
    if (this.mode === "part-fails") {
      render.parts[3]!.state = "failed";
      Object.assign(render, { state: "failed", error: "Part 4 could not be drawn." });
    } else if (render.frames === render.totalFrames) render.state = "joining";
  }
}

function sample() {
  const file = "/tmp/slopmachine-sample.mp4";
  if (!existsSync(file)) execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-f", "lavfi", "-i", "testsrc2=s=1080x1920:r=30", "-frames:v", "139", "-c:v", "libx264", "-preset", "ultrafast", "-pix_fmt", "yuv420p", "-movflags", "+faststart", file]);
  return readFileSync(file);
}

// Run directly to try the app by hand without Modal: node --import tsx tests/fake-modal.ts 55438
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const fake = new FakeModal();
  fake.speed = Number(process.env.FAKE_SPEED ?? 3);
  await fake.listen(Number(process.argv[2] ?? 55438));
  console.log("Fake Modal is listening.");
}
