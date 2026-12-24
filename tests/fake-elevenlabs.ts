import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, renameSync } from "node:fs";
import http from "node:http";
import { fileURLToPath } from "node:url";

export const GOOD_KEY = "sk_" + "a1b2c3d4".repeat(6), OTHER_KEY = "sk_" + "e5f6a7b8".repeat(6);
type Mode = "ok" | "bad-key" | "no-permission" | "no-credits" | "no-plan" | "busy" | "broken" | "silent" | "hang-up";
const voice = (voice_id: string, name: string, accent: string, preview = true) => ({
  voice_id, name, category: "generated", labels: { accent, gender: "male", descriptive: "calm" }, preview_url: preview ? `/preview/${voice_id}.mp3` : null, available_for_tiers: [], high_quality_base_model_ids: [],
});

/** Stands in for api.elevenlabs.io: same addresses, headers and errors, no cost. */
export class FakeElevenLabs {
  keys = new Set([GOOD_KEY, OTHER_KEY]);
  /** Applies to every call, or only to the paid ones when `paidOnly` is set. */
  mode: Mode = "ok";
  paidOnly = false;
  /** Milliseconds before each answer. */
  delay = 0;
  tier = "creator";
  used = 1000;
  limit = 121_000;
  /** Every paid request that reached the service, also those it refused. */
  paid: { kind: "speech" | "music" | "effect"; body: Record<string, unknown> }[] = [];
  /** How many of them it accepted, so how many cost money. */
  charged = 0;
  /** Keys in the order in which requests arrived. */
  seen: string[] = [];
  voices = [voice("JBFqnCBsd6RMkjVDRZzb", "George", "british"), voice("abcdefghij1234567890", "Studio voice", "american"), voice("nosample901234567890", "Silent sam", "irish", false)];
  shared = [voice("6WwXjDDEMyNmFG95zycZ", "Eldrin - Crisp British Baritone", "british"), voice("fnYMz3F5gMEDGMWcH1ex", "Finley - Articulate Anchor", "british"), voice("8dEUmyPMdDdK91vboYih", "Sawyer - Midnight Storyteller", "american")];
  private base = "";
  private server = http.createServer((q, r) => void this.answer(q, r).catch(() => r.destroy()));

  listen(port: number) { this.base = `http://127.0.0.1:${port}`; return new Promise<void>((ok) => this.server.listen(port, "127.0.0.1", ok)); }
  close() { this.server.closeAllConnections(); return new Promise((ok) => this.server.close(ok)); }
  reset() { this.mode = "ok"; this.paidOnly = false; this.delay = 0; this.tier = "creator"; this.used = 1000; this.paid = []; this.charged = 0; this.seen = []; this.keys = new Set([GOOD_KEY, OTHER_KEY]); }

  private async answer(q: http.IncomingMessage, r: http.ServerResponse) {
    const url = new URL(q.url ?? "/", this.base), chunks: Buffer[] = [];
    for await (const chunk of q) chunks.push(chunk as Buffer);
    const send = (status: number, body: unknown) => r.writeHead(status, { "content-type": "application/json" }).end(JSON.stringify(body));
    const refuse = (status: number, type: string, code: string, message: string) => send(status, { detail: { type, code, status: code, message, request_id: "fake" } });
    if (url.pathname.startsWith("/preview/")) return r.writeHead(200, { "content-type": "audio/mpeg" }).end(mp3("speech"));

    const key = String(q.headers["xi-api-key"] ?? "");
    this.seen.push(key);
    const speech = /^\/v1\/text-to-speech\/(\w+)\/with-timestamps$/.exec(url.pathname);
    const kind = q.method !== "POST" ? null : speech ? "speech" : url.pathname === "/v1/music" ? "music" : url.pathname === "/v1/sound-generation" ? "effect" : null;
    const body = kind ? JSON.parse(Buffer.concat(chunks).toString()) as Record<string, unknown> : {};
    if (kind) this.paid.push({ kind, body });
    if (this.delay) await new Promise((ok) => setTimeout(ok, this.delay));
    if (!this.keys.has(key)) return refuse(401, "authentication_error", "invalid_api_key", "Invalid API key");
    const mode = kind || !this.paidOnly ? this.mode : "ok";
    if (mode === "bad-key") return refuse(401, "authentication_error", "invalid_api_key", "Invalid API key");
    if (mode === "no-permission") return refuse(401, "authentication_error", "missing_permissions", `The API key you used is missing the permission ${kind === "music" ? "music_generation" : kind === "effect" ? "sound_generation" : kind ? "text_to_speech" : "user_read"} to execute this operation.`);
    if (mode === "no-credits") return refuse(401, "payment_required", "quota_exceeded", "This request exceeds your quota.");
    if (mode === "no-plan") return refuse(402, "payment_required", "paid_plan_required", "This feature needs a paid plan.");
    if (mode === "busy") return refuse(429, "rate_limit_error", "concurrent_limit_exceeded", "Too many concurrent requests.");
    if (mode === "broken") return refuse(500, "internal_error", "internal_error", "Something went wrong.");

    if (url.pathname === "/v1/user/subscription") return send(200, { tier: this.tier, character_count: this.used, character_limit: this.limit, status: "active" });
    if (url.pathname === "/v2/voices" || url.pathname === "/v1/shared-voices") {
      const ids = url.searchParams.getAll("voice_ids"), search = url.searchParams.get("search")?.toLowerCase() ?? "";
      const found = (url.pathname === "/v2/voices" ? this.voices : this.shared).filter((v) => (!ids.length || ids.includes(v.voice_id)) && JSON.stringify([v.name, v.labels]).toLowerCase().includes(search));
      return send(200, { voices: found.map((v) => ({ ...v, preview_url: v.preview_url && this.base + v.preview_url })), has_more: false, total_count: found.length });
    }
    if (!kind) return refuse(404, "not_found", "not_found", "Not found.");
    if (speech && ![...this.voices, ...this.shared].some((v) => v.voice_id === speech[1])) return refuse(404, "not_found", "voice_not_found", "Voice not found.");

    // From here on the call is accepted and costs money, whether or not the answer arrives.
    this.charged++;
    const text = String(body.text ?? ""), credits = kind === "speech" ? text.length : kind === "music" ? Math.ceil(Number(body.music_length_ms) / 1000 * 15) : Math.ceil(Number(body.duration_seconds) * 40);
    this.used += credits;
    if (mode === "hang-up") return void q.socket.destroy();
    if (mode === "silent") return void r.writeHead(200, { "content-type": "audio/mpeg", "character-cost": String(credits) }).end();
    if (kind !== "speech") return void r.writeHead(200, { "content-type": "audio/mpeg", "character-cost": String(credits) }).end(mp3(kind));
    const characters = [...text], each = 0.065, at = (i: number) => Number((i * each).toFixed(3));
    const alignment = { characters, character_start_times_seconds: characters.map((_, i) => at(i)), character_end_times_seconds: characters.map((_, i) => at(i + 1)) };
    r.writeHead(200, { "content-type": "application/json", "character-cost": String(credits) }).end(JSON.stringify({ audio_base64: mp3("speech").toString("base64"), alignment, normalized_alignment: alignment }));
  }
}

/** A short real MP3, made once per machine. */
export function mp3(kind: "speech" | "music" | "effect") {
  const file = `/tmp/slopmachine-sample-${kind}.mp3`, [hertz, seconds] = { speech: [220, 3], music: [330, 5], effect: [880, 1] }[kind];
  if (!existsSync(file)) {
    const partial = `/tmp/slopmachine-sample-${kind}-${process.pid}.mp3`;
    execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-f", "lavfi", "-i", `sine=f=${hertz}:d=${seconds}:r=44100`, "-b:a", "64k", partial]);
    renameSync(partial, file);
  }
  return readFileSync(file);
}

// Run directly to try the app by hand: node --import tsx tests/fake-elevenlabs.ts 55436
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  await new FakeElevenLabs().listen(Number(process.argv[2] ?? 55436));
  console.log(`Fake ElevenLabs is listening. Its key is ${GOOD_KEY}`);
}
