import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import http from "node:http";
import { fileURLToPath } from "node:url";
import type { JobKind, JobStatus, ModalStatus } from "../server/modal.ts";

const PASSED = ["frame", "camera", "look"].map((name) => ({ name, ok: true, text: "fine" }));

/** Stands in for modal/app.py: same addresses and answers, no rendering and no cost. */
export class FakeModal {
  starts: string[] = [];
  cancels: string[] = [];
  renders = new Map<string, ModalStatus & { quality: string }>();
  /** With graphics cards, final quality is offered and everything is drawn on them. */
  gpu = false;
  build = "fake";
  bundles = new Map<string, Buffer>();
  jobs = new Map<string, JobStatus & { input: Record<string, unknown>; results: Map<string, Buffer> }>();
  jobStarts: string[] = [];
  /** Answers of the checks in every stills job. */
  checks = PASSED;
  /** The next jobs of this kind fail. */
  failJob: { kind: JobKind; error: string; times: number } | null = null;
  /** Frames each part gains per check. */
  speed = 5;
  mode: "ok" | "down" | "reject" | "part-fails" | "corrupt" = "ok";
  video = sample();
  private server = http.createServer((q, r) => void this.answer(q, r));

  listen(port: number) { return new Promise<void>((ok) => this.server.listen(port, "127.0.0.1", ok)); }
  close() { this.server.closeAllConnections(); return new Promise((ok) => this.server.close(ok)); }
  reset() {
    this.starts = []; this.cancels = []; this.jobStarts = []; this.renders.clear(); this.jobs.clear(); this.bundles.clear();
    this.speed = 5; this.mode = "ok"; this.gpu = false; this.build = "fake"; this.checks = PASSED; this.failJob = null;
  }
  inputs(kind: JobKind) { return [...this.jobs.values()].filter((job) => job.kind === kind).map((job) => job.input); }
  /** Ids of everything that still costs money. */
  running() { return [...this.renders.values(), ...this.jobs.values()].filter((w) => ["queued", "running", "joining"].includes(w.state)).map((w) => w.id); }

  private async answer(q: http.IncomingMessage, r: http.ServerResponse) {
    const send = (status: number, body: unknown) => r.writeHead(status, { "content-type": "application/json" }).end(JSON.stringify(body));
    if (q.headers["modal-key"] !== "wk-test" || q.headers["modal-secret"] !== "ws-test") return send(401, { error: "missing credentials" });
    if (this.mode === "down") return q.socket.destroy();
    const [, area, id, file, name] = (q.url ?? "").split("/");
    if (area === "health") return send(200, { build: this.build, gpu: this.gpu, containers: 100, qualities: ["preview", "balanced", "final"] });
    if (area === "bundles") {
      const chunks: Buffer[] = [];
      for await (const chunk of q) chunks.push(chunk as Buffer);
      const data = Buffer.concat(chunks);
      if (createHash("sha256").update(data).digest("hex") !== id) return send(422, { error: "The bundle arrived damaged" });
      this.bundles.set(id!, data);
      return send(200, { sha256: id });
    }
    if (area === "jobs") return this.job(q, r, send, id, name);
    if (q.method === "POST") {
      let text = "";
      for await (const chunk of q) text += chunk;
      const body = JSON.parse(text) as { id: string; quality: string; scene: string; bundle?: string; frames?: number; parts?: number };
      if (this.mode === "reject") return send(422, { error: "This quality is not available." });
      if (body.scene === "episode" && !this.bundles.has(body.bundle ?? "")) return send(422, { error: "The bundle is not stored. Send it first" });
      const total = body.frames ?? 139, count = body.parts ?? 10;
      if (!this.renders.has(body.id)) {
        this.starts.push(body.id);
        this.renders.set(body.id, {
          id: body.id, quality: body.quality, state: "queued", hardware: this.gpu ? "T4" : "cpu", frames: 0, totalFrames: total, seconds: 0, error: null, sizeBytes: null, sha256: null,
          parts: Array.from({ length: count }, (_, index) => ({ index, state: "queued", frames: 0, total: Math.floor(total / count) + (index < total % count ? 1 : 0), seconds: 0 })),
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

  private async job(q: http.IncomingMessage, r: http.ServerResponse, send: (status: number, body: unknown) => unknown, id?: string, name?: string) {
    const show = ({ input: _, results: __, ...job }: JobStatus & { input: unknown; results: unknown }) => job;
    if (q.method === "POST") {
      let text = "";
      for await (const chunk of q) text += chunk;
      const body = JSON.parse(text) as { id: string; kind: JobKind; bundle?: string; input: Record<string, unknown> };
      if (this.mode === "reject") return send(422, { error: "This job is not available." });
      if (body.kind === "finish" ? this.renders.get(String(body.input.render))?.state !== "done" || this.jobs.get(String(body.input.mix))?.state !== "done" : !this.bundles.has(body.bundle ?? "")) return send(422, { error: "Something this job needs is missing." });
      if (!this.jobs.has(body.id)) {
        this.jobStarts.push(body.id);
        this.jobs.set(body.id, { id: body.id, kind: body.kind, input: body.input, state: "queued", seconds: 0, hardware: body.kind === "stills" ? "cpu" : "small", error: null, result: null, files: [], results: new Map() });
      }
      return send(202, show(this.jobs.get(body.id)!));
    }
    const job = this.jobs.get(id ?? "");
    if (!job) return send(404, { error: "Unknown job" });
    if (name) {
      const body = job.state === "done" ? job.results.get(name) : undefined;
      return body ? r.writeHead(200).end(this.mode === "corrupt" ? Buffer.alloc(body.length) : body) : send(404, { error: "Unknown file" });
    }
    if (q.method === "DELETE") { if (job.state === "queued" || job.state === "running") job.state = "cancelled"; }
    else if (job.state === "queued") Object.assign(job, { state: "running", seconds: 10 });
    else if (job.state === "running") {
      job.seconds = 30;
      if (this.failJob?.kind === job.kind && this.failJob.times-- > 0) Object.assign(job, { state: "failed", error: this.failJob.error });
      else {
        const { files, result } = this.make(job.kind, job.input);
        for (const [file, body] of Object.entries(files)) job.results.set(file, Buffer.from(body));
        Object.assign(job, { state: "done", result, files: [...job.results].map(([file, body]) => ({ name: file, sizeBytes: body.length, sha256: createHash("sha256").update(body).digest("hex") })) });
      }
    }
    return send(200, show(job));
  }

  private make(kind: JobKind, input: Record<string, unknown>): { files: Record<string, string | Buffer>; result: Record<string, unknown> } {
    const good = (name: string) => ({ name, ok: true, text: "fine" });
    if (kind === "stills") {
      const times = input.times as number[];
      return { files: { ...Object.fromEntries(times.map((t, i) => [`still-${String(i + 1).padStart(2, "0")}.jpg`, `picture at ${t}`])), "sheet.jpg": "sheet" }, result: { checks: this.checks } };
    }
    if (kind === "voice") {
      const each = 60 / (input.wordsPerMinute as number);
      const words = (input.lines as { id: string; text: string }[]).flatMap((line) => line.text.split(/\s+/).map((w) => ({ w, line: line.id }))).map((word, i) => ({ i, ...word, t0: i * each, t1: (i + 0.8) * each }));
      return { files: { "vo.wav": "wav", "vo.mp3": "mp3", "timeline.json": JSON.stringify({ dur: words.length * each, words }) }, result: { duration: words.length * each, checks: [good("rate")] } };
    }
    if (kind === "mix") return { files: { "mix.wav": "mix" }, result: { loudness: -14, peak: -2.4, checks: [good("loudness"), good("peak")] } };
    return { files: { "final.mp4": this.video, "thumbnail.jpg": "thumbnail" }, result: { checks: [good("size"), good("sound")] } };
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
