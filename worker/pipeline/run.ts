import { randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { and, eq } from "drizzle-orm";
import type { z } from "zod";
import { codex, CodexError } from "../../server/codex.ts";
import { getSettings, secretFor } from "../../server/connections.ts";
import { db } from "../../server/db/index.ts";
import { video, videoFile, videoStep, type Video, type VideoStep } from "../../server/db/schema.ts";
import { creditCost, ElevenLabsError } from "../../server/elevenlabs.ts";
import { jobCost, jobReserve, modal } from "../../server/modal.ts";
import { reserve, settleCost } from "../../server/spending.ts";
import type { Stage, StepName } from "../../server/types.ts";
import { dataOf, enterStep, videoDir, type Check, type StepData } from "../../server/videos.ts";
import { receive } from "../steps.ts";
import { jsonSchema } from "./answers.ts";

/** Look again later. */
export class Wait extends Error { constructor(readonly seconds: number) { super("wait"); } }
/** Stop until `resumeAt`, or until an admin presses Continue. */
export class Pause extends Error { constructor(message: string, readonly resumeAt: Date | null = null) { super(message); } }
/** Stop and show a problem. `ask` says what the button does. */
export class Fail extends Error { constructor(message: string, readonly ask?: StepData["ask"]) { super(message); } }

const CHECK_EVERY = Number(process.env.WORKER_CHECK_SECONDS ?? 5);
/** Reserved for one Codex turn on the OpenAI key. The service does not report the real use, so this amount stays counted. */
export const OPENAI_TURN = 5_000_000;

export type JobFile = { name: string; sizeBytes: number; sha256: string };
export type JobResult = { id: string; result: Record<string, unknown>; files: JobFile[] };
type CodexTurn = { prompt: string; images?: string[]; search?: boolean; write?: boolean; minutes: number };
type ModalJob = { kind: "stills" | "voice" | "mix" | "finish"; bundle?: string; input: Record<string, unknown> };

/**
 * One round of one step. A step is a plain function that is run again from the top after every wait or restart.
 * Each phase below has a name and remembers its result in `video_step.data`, so finished phases are skipped and
 * outside jobs are found again by the id that was saved before they started.
 */
export class Run {
  readonly data: StepData;
  constructor(readonly video: Video, readonly step: VideoStep) { this.data = structuredClone(dataOf(step)); }
  get id() { return this.video.id; }
  get dir() { return videoDir(this.id); }
  get turn() { return this.data.turn ?? 1; }

  async save(tx: Pick<typeof db, "update"> = db) {
    await tx.update(videoStep).set({ data: this.data as Record<string, unknown> })
      .where(and(eq(videoStep.videoId, this.id), eq(videoStep.step, this.step.step), eq(videoStep.round, this.step.round)));
  }

  /** One short line for people about what is happening. */
  async say(activity: string) {
    if (this.video.activity === activity) return;
    this.video.activity = activity;
    await db.update(video).set({ activity: activity.slice(0, 200), updatedAt: new Date() }).where(and(eq(video.id, this.id), eq(video.state, "working")));
  }

  /** A phase that is free and safe to repeat. */
  async once<T>(name: string, work: () => Promise<T>): Promise<T> {
    const done = (this.data.done ??= {});
    if (!(name in done)) {
      done[name] = (await work()) ?? null;
      await this.save();
    }
    return done[name] as T;
  }

  /** The id is saved before the job starts, and the services never start the same id twice. */
  private async opened(name: string, on: "codex" | "modal", api = false) {
    const open = (this.data.open ??= {});
    if (!open[name]) {
      open[name] = { on, id: randomUUID(), ...(api ? { api } : {}) };
      await this.save();
    }
    return open[name];
  }

  private closed(name: string, result?: unknown) {
    delete this.data.open![name];
    if (result !== undefined) (this.data.done ??= {})[name] = result;
  }

  /** One Codex turn in the video's thread. Returns its last answer. */
  async codex<T>(name: string, schema: z.ZodType<T>, turn: () => Promise<CodexTurn>): Promise<T> {
    const known = this.data.done?.[name];
    if (known !== undefined) return known as T;
    const { createdBy: account } = this.video;
    if (!account) throw new Fail("The person who started this video no longer has an account, so Codex cannot go on with it.");
    const job = await this.opened(name, "codex");
    if (!job.sent) {
      const { minutes, ...input } = await turn();
      const settings = await getSettings();
      const apiKey = job.api ? (await secretFor("openai"))?.apiKey : undefined;
      if (job.api && !apiKey) { this.closed(name); await this.save(); throw new Pause("The OpenAI key was removed while Codex was working."); }
      if (job.api) await db.transaction((tx) => reserve(tx, { key: `openai:${job.id}`, service: "openai", micros: OPENAI_TURN, videoId: this.id }));
      try {
        await codex.startJob(job.id, { account, project: this.id, threadId: this.video.threadId ?? undefined, schema: jsonSchema(schema), model: settings.codexModel, timeoutSeconds: minutes * 60, ...input, ...(apiKey ? { apiKey } : {}) });
      } catch (error) {
        if (job.api && error instanceof CodexError && error.refused) await settleCost(`openai:${job.id}`, 0);
        throw error;
      }
      job.sent = true;
      await this.save();
    }
    let status;
    try { status = await codex.job(job.id); }
    catch (error) {
      // The service answers but does not know the job, for example because its disk was replaced.
      if (error instanceof CodexError && error.status === 404) return this.again(name, "Codex lost its work.");
      throw error;
    }
    if (status.threadId && status.threadId !== this.video.threadId) {
      this.video.threadId = status.threadId;
      await db.update(video).set({ threadId: status.threadId }).where(eq(video.id, this.id));
    }
    switch (status.state) {
      case "queued": await this.say("Waiting for Codex to finish another video"); throw new Wait(CHECK_EVERY);
      case "running": await this.say(status.activity || "Codex is working"); throw new Wait(CHECK_EVERY);
      case "limited": return this.limited(name, job.api === true, status.limitedUntil);
      case "signed_out": {
        this.closed(name); await this.save();
        throw new Pause("Codex is not signed in. Sign in again under Connections, then press Continue.");
      }
      case "failed": case "cancelled": return this.again(name, status.error ?? "Codex stopped before it was done.");
    }
    const parsed = schema.safeParse(status.output);
    if (!parsed.success) return this.again(name, "Codex gave an answer the app does not understand.");
    this.closed(name, parsed.data);
    await this.save();
    return parsed.data;
  }

  /** One more automatic try, then a person decides. */
  private async again(name: string, reason: string): Promise<never> {
    const tries = (this.data.tries ??= {});
    if ((tries[name] ?? 0) >= 1) throw new Fail(reason);
    tries[name] = 1;
    this.closed(name);
    await this.save();
    throw new Wait(CHECK_EVERY);
  }

  private async limited(name: string, api: boolean, until: string | Date | null): Promise<never> {
    this.closed(name);
    if (!api && (await getSettings()).useOpenaiKey && (await secretFor("openai"))) {
      await this.opened(name, "codex", true);
      throw new Wait(0);
    }
    await this.save();
    const soon = Date.now() + 5 * 60_000, given = until ? new Date(until).getTime() : NaN;
    throw new Pause(api ? "The OpenAI key has reached its limit." : "Your ChatGPT plan has reached its Codex limit.", new Date(Number.isFinite(given) ? Math.max(given, soon) : Date.now() + 60 * 60_000));
  }

  /** One job on Modal. A job that ran and failed returns `error` when `soft`, otherwise the step stops. */
  async job(name: string, make: () => Promise<ModalJob>, activity: string): Promise<JobResult>;
  async job(name: string, make: () => Promise<ModalJob>, activity: string, soft: true): Promise<JobResult | { error: string }>;
  async job(name: string, make: () => Promise<ModalJob>, activity: string, soft = false): Promise<JobResult | { error: string }> {
    const known = this.data.done?.[name];
    if (known !== undefined) return known as JobResult;
    const job = await this.opened(name, "modal"), key = `modal:${job.id}`;
    await this.say(activity);
    if (!job.sent) {
      const { kind, bundle, input } = await make();
      await db.transaction((tx) => reserve(tx, { key, service: "modal", micros: jobReserve(kind, input), videoId: this.id }));
      try { await modal.startJob({ id: job.id, kind, bundle, input }); }
      catch (error) {
        if ((error as { refused?: boolean }).refused) await settleCost(key, 0);
        throw error;
      }
      job.sent = true;
      await this.save();
    }
    const status = await modal.job(job.id);
    if (status.state === "queued" || status.state === "running") throw new Wait(CHECK_EVERY);
    await settleCost(key, jobCost(status));
    const result: JobResult | { error: string } = status.state === "done" ? { id: job.id, result: status.result ?? {}, files: status.files } : { error: status.error ?? "The job on Modal was stopped." };
    if ("error" in result && !soft) throw new Fail(result.error);
    this.closed(name, result);
    await this.save();
    return result;
  }

  /**
   * A paid ElevenLabs call. Repeating it would pay again, so "started" is saved first and the file is written before "done".
   * When neither tells how it ended, an admin decides.
   */
  async buy(name: string, file: string, micros: number, call: () => Promise<{ audio: Buffer; credits: number; extra?: Record<string, string> }>) {
    const paid = (this.data.paid ??= {}), entry = (paid[name] ??= { attempt: 1, state: "new" }), target = path.join(this.dir, file);
    if (entry.state === "done" || (entry.state === "new" && existsSync(target))) return;
    if (entry.state === "started" && !existsSync(target)) throw this.unknown(name);
    const key = `elevenlabs:${this.id}:${this.step.step}:${this.step.round}:${name}:${entry.attempt}`;
    if (entry.state === "new") {
      await db.transaction(async (tx) => {
        await reserve(tx, { key, service: "elevenlabs", micros, videoId: this.id });
        entry.state = "started";
        await this.save(tx);
      }).catch((error) => { entry.state = "new"; throw error; });
      let bought;
      try { bought = await call(); }
      catch (error) {
        if (!(error instanceof ElevenLabsError) || !error.unpaid) throw this.unknown(name);
        await settleCost(key, 0);
        paid[name] = { attempt: entry.attempt + 1, state: "new" };
        await this.save();
        throw error;
      }
      for (const [other, text] of Object.entries(bought.extra ?? {})) await this.write(other, text);
      await this.write(file, bought.audio);
      await settleCost(key, creditCost(bought.credits));
    }
    entry.state = "done";
    await this.save();
  }

  private unknown(name: string) {
    return new Fail(`ElevenLabs was asked for ${name.startsWith("effect") ? "a sound effect" : name === "music" ? "the music" : "the voice"}, but the answer got lost. It may already be paid. Trying again can pay for it a second time.`, "paid");
  }

  /* Files on our server */

  async write(name: string, body: Buffer | string) {
    const target = path.join(this.dir, name);
    await mkdir(path.dirname(target), { recursive: true });
    await writeFile(target + ".part", body);
    await rename(target + ".part", target);
  }
  read(name: string) { return readFile(path.join(this.dir, name)); }

  /** Copies one result file from Modal and checks it. With `kind` it also appears on the video's page. */
  async collect(job: JobResult, name: string, as: string, kind?: typeof videoFile.$inferInsert["kind"]) {
    const file = job.files.find((f) => f.name === name);
    if (!file) throw new Fail(`Modal finished without ${name}.`);
    await receive(await modal.jobFile(job.id, name), path.join(this.dir, as), file.sizeBytes, file.sha256);
    if (!kind) return;
    const values = { kind, sizeBytes: file.sizeBytes, sha256: file.sha256, createdAt: new Date() };
    await db.insert(videoFile).values({ videoId: this.id, name: as, ...values }).onConflictDoUpdate({ target: [videoFile.videoId, videoFile.name], set: values });
  }

  /** Pictures of older rounds are dropped; each round keeps only its overview sheet. */
  async forget(names: string[]) {
    for (const name of names) {
      await db.delete(videoFile).where(and(eq(videoFile.videoId, this.id), eq(videoFile.name, name)));
      await rm(path.join(this.dir, name), { force: true });
    }
  }

  /* Ends of a round. Each does nothing when the video was paused, cancelled or deleted meanwhile, and is then done later. */

  private async move(work: (tx: Parameters<Parameters<typeof db.transaction>[0]>[0], row: Video) => Promise<void>) {
    await db.transaction(async (tx) => {
      const [row] = await tx.select().from(video).where(eq(video.id, this.id)).for("update");
      if (row?.state === "working" && row.step === this.step.step && !row.cancelRequested) await work(tx, row);
    });
  }

  next(name: StepName, data: StepData = {}) { return this.move((tx, row) => enterStep(tx, row, name, data)); }

  ask(stage: Stage, shown: Partial<StepData> = {}) {
    Object.assign(this.data, shown);
    return this.move(async (tx) => {
      await this.save(tx);
      await tx.update(video).set({ state: "waiting", stage, activity: null, problem: null, updatedAt: new Date() }).where(eq(video.id, this.id));
    });
  }

  pause(reason: string, resumeAt: Date | null) {
    return this.move(async (tx) => { await tx.update(video).set({ state: "paused", problem: reason, resumeAt, activity: null, updatedAt: new Date() }).where(eq(video.id, this.id)); });
  }

  fail(reason: string, ask?: StepData["ask"]) {
    this.data.ask = ask;
    return this.move(async (tx) => {
      await this.save(tx);
      await tx.update(videoStep).set({ state: "failed", error: reason, finishedAt: new Date() }).where(and(eq(videoStep.videoId, this.id), eq(videoStep.step, this.step.step), eq(videoStep.round, this.step.round)));
      await tx.update(video).set({ state: "failed", problem: reason, activity: null, updatedAt: new Date() }).where(eq(video.id, this.id));
    });
  }
}

export const failing = (checks: Check[]) => checks.filter((check) => !check.ok);
export const checksOf = (result: Record<string, unknown>): Check[] => (Array.isArray(result.checks) ? (result.checks as Check[]) : []);
