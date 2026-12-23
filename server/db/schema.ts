import { sql } from "drizzle-orm";
import type { ConnectionInfo, ServiceId, Settings, Script, Sound, Stage, StepName, StepState, VideoState } from "../types.ts";
import { bigint, boolean, index, integer, jsonb, pgEnum, pgTable, primaryKey, real, text, timestamp, uuid } from "drizzle-orm/pg-core";

const time = (name: string) => timestamp(name, { withTimezone: true });

/* Login tables. The property names are the ones Better Auth expects. */

export const user = pgTable("user", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  emailVerified: boolean("email_verified").notNull().default(false),
  image: text("image"),
  role: text("role").notNull().default("user"),
  banned: boolean("banned").notNull().default(false),
  banReason: text("ban_reason"),
  banExpires: time("ban_expires"),
  // New and reset accounts hold a temporary password, so the safe default is true.
  mustChangePassword: boolean("must_change_password").notNull().default(true),
  createdAt: time("created_at").notNull().defaultNow(),
  updatedAt: time("updated_at").notNull().defaultNow(),
});

export const session = pgTable("session", {
  id: text("id").primaryKey(),
  token: text("token").notNull().unique(),
  userId: text("user_id").notNull().references(() => user.id, { onDelete: "cascade" }),
  expiresAt: time("expires_at").notNull(),
  ipAddress: text("ip_address"),
  userAgent: text("user_agent"),
  impersonatedBy: text("impersonated_by"),
  createdAt: time("created_at").notNull().defaultNow(),
  updatedAt: time("updated_at").notNull().defaultNow(),
}, (t) => [index("session_user").on(t.userId)]);

export const account = pgTable("account", {
  id: text("id").primaryKey(),
  accountId: text("account_id").notNull(),
  providerId: text("provider_id").notNull(),
  userId: text("user_id").notNull().references(() => user.id, { onDelete: "cascade" }),
  accessToken: text("access_token"),
  refreshToken: text("refresh_token"),
  idToken: text("id_token"),
  accessTokenExpiresAt: time("access_token_expires_at"),
  refreshTokenExpiresAt: time("refresh_token_expires_at"),
  scope: text("scope"),
  password: text("password"),
  createdAt: time("created_at").notNull().defaultNow(),
  updatedAt: time("updated_at").notNull().defaultNow(),
}, (t) => [index("account_user").on(t.userId)]);

export const verification = pgTable("verification", {
  id: text("id").primaryKey(),
  identifier: text("identifier").notNull(),
  value: text("value").notNull(),
  expiresAt: time("expires_at").notNull(),
  createdAt: time("created_at").notNull().defaultNow(),
  updatedAt: time("updated_at").notNull().defaultNow(),
}, (t) => [index("verification_identifier").on(t.identifier)]);

export const signInFailure = pgTable("sign_in_failure", {
  id: bigint("id", { mode: "number" }).primaryKey().generatedAlwaysAsIdentity(),
  email: text("email").notNull(),
  ip: text("ip").notNull(),
  at: time("at").notNull().defaultNow(),
}, (t) => [index("sign_in_failure_at").on(t.at)]);

/* Renders */

export const quality = pgEnum("quality", ["preview", "balanced", "final"]);
export const renderState = pgEnum("render_state", ["queued", "running", "joining", "collecting", "done", "failed", "cancelled"]);

export const render = pgTable("render", {
  id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
  scene: text("scene").notNull(),
  // Only for scene "episode": the video it belongs to and the bundle it draws.
  videoId: uuid("video_id").references(() => video.id, { onDelete: "cascade" }),
  bundle: text("bundle"),
  partCount: integer("part_count"),
  quality: quality("quality").notNull(),
  state: renderState("state").notNull().default("queued"),
  hardware: text("hardware"),
  frames: integer("frames").notNull().default(0),
  totalFrames: integer("total_frames").notNull(),
  // Set just before the first request to Modal: from then on it may be costing money.
  submittedAt: time("submitted_at"),
  cancelRequested: boolean("cancel_requested").notNull().default(false),
  // Start of the current run of failed contacts with Modal; null while it answers.
  lostSince: time("lost_since"),
  error: text("error"),
  sizeBytes: bigint("size_bytes", { mode: "number" }),
  sha256: text("sha256"),
  createdBy: text("created_by").references(() => user.id, { onDelete: "set null" }),
  createdAt: time("created_at").notNull().defaultNow(),
  updatedAt: time("updated_at").notNull().defaultNow(),
  finishedAt: time("finished_at"),
}, (t) => [index("render_created").on(t.createdAt)]);

export const renderPart = pgTable("render_part", {
  renderId: uuid("render_id").notNull().references(() => render.id, { onDelete: "cascade" }),
  index: integer("index").notNull(),
  state: text("state").notNull(),
  frames: integer("frames").notNull(),
  total: integer("total").notNull(),
  seconds: real("seconds").notNull().default(0),
}, (t) => [primaryKey({ columns: [t.renderId, t.index] })]);

/* Spending: a reservation is made before a paid call and settled when its real use is known. Amounts are millionths of a dollar.
   `key` names the paid call, so the same call is never counted twice. */
export const cost = pgTable("cost", {
  id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
  key: text("key").notNull().unique(),
  renderId: uuid("render_id").unique().references(() => render.id, { onDelete: "set null" }),
  videoId: uuid("video_id").references(() => video.id, { onDelete: "set null" }),
  service: text("service").notNull().$type<"modal" | "elevenlabs" | "openai">(),
  reservedMicros: bigint("reserved_micros", { mode: "number" }).notNull(),
  actualMicros: bigint("actual_micros", { mode: "number" }),
  createdAt: time("created_at").notNull().defaultNow(),
  settledAt: time("settled_at"),
}, (t) => [index("cost_created").on(t.createdAt)]);

/* Connections and settings */

export const connection = pgTable("connection", {
  id: text("id").primaryKey().$type<ServiceId>(),
  // Sealed by server/secrets.ts; null when nothing is stored.
  secret: text("secret"),
  state: text("state").notNull().$type<"off" | "checking" | "ok" | "problem">().default("off"),
  problem: text("problem"),
  info: jsonb("info").$type<ConnectionInfo>().notNull().default({}),
  // Changes when the secret changes, so a slow check of an old key cannot overwrite the new state.
  version: integer("version").notNull().default(0),
  updatedBy: text("updated_by").references(() => user.id, { onDelete: "set null" }),
  checkedAt: time("checked_at"),
  updatedAt: time("updated_at").notNull().defaultNow(),
});

export const setting = pgTable("setting", {
  id: text("id").primaryKey(), // always "main"
  value: jsonb("value").$type<Partial<Settings>>().notNull(),
  updatedAt: time("updated_at").notNull().defaultNow(),
});

/* Videos */

export const video = pgTable("video", {
  id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
  topic: text("topic").notNull(),
  title: text("title"),
  state: text("state").notNull().$type<VideoState>().default("working"),
  step: text("step").notNull().$type<StepName>().default("script"),
  // Set while state is "waiting".
  stage: text("stage").$type<Stage>(),
  // Why it is paused or failed, and when a paused video goes on by itself.
  problem: text("problem"),
  resumeAt: time("resume_at"),
  activity: text("activity"),
  cancelRequested: boolean("cancel_requested").notNull().default(false),
  script: jsonb("script").$type<Script>(),
  sound: jsonb("sound").$type<Sound>(),
  threadId: text("thread_id"),
  seconds: real("seconds"),
  createdBy: text("created_by").references(() => user.id, { onDelete: "set null" }),
  createdAt: time("created_at").notNull().defaultNow(),
  updatedAt: time("updated_at").notNull().defaultNow(),
  finishedAt: time("finished_at"),
}, (t) => [index("video_created").on(t.createdAt)]);

/* One row per step and round. `data` holds the ids of outside jobs, saved before those jobs start. */
export const videoStep = pgTable("video_step", {
  videoId: uuid("video_id").notNull().references(() => video.id, { onDelete: "cascade" }),
  step: text("step").notNull().$type<StepName>(),
  round: integer("round").notNull(),
  state: text("state").notNull().$type<StepState>().default("running"),
  data: jsonb("data").$type<Record<string, unknown>>().notNull().default({}),
  error: text("error"),
  startedAt: time("started_at").notNull().defaultNow(),
  finishedAt: time("finished_at"),
}, (t) => [primaryKey({ columns: [t.videoId, t.step, t.round] })]);

export const approval = pgTable("approval", {
  id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
  videoId: uuid("video_id").notNull().references(() => video.id, { onDelete: "cascade" }),
  stage: text("stage").notNull().$type<Stage>(),
  approved: boolean("approved").notNull(),
  notes: text("notes"),
  by: text("by").references(() => user.id, { onDelete: "set null" }),
  at: time("at").notNull().defaultNow(),
}, (t) => [index("approval_video").on(t.videoId, t.at)]);

/* Files kept on our server for a video. `name` is unique per video, for example "final.mp4" or "stills/r3-02.jpg". */
export const videoFile = pgTable("video_file", {
  videoId: uuid("video_id").notNull().references(() => video.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  kind: text("kind").notNull().$type<"voice" | "still" | "sheet" | "thumbnail" | "final" | "sample">(),
  sizeBytes: bigint("size_bytes", { mode: "number" }).notNull(),
  sha256: text("sha256").notNull(),
  createdAt: time("created_at").notNull().defaultNow(),
}, (t) => [primaryKey({ columns: [t.videoId, t.name] })]);

export const workerStatus = pgTable("worker_status", {
  id: text("id").primaryKey(),
  seenAt: time("seen_at").notNull(),
  // What the Modal renderer offers right now; empty when it cannot be reached.
  qualities: jsonb("qualities").$type<Quality[]>().notNull(),
  problem: text("problem"),
});

export type Quality = (typeof quality.enumValues)[number];
export type Render = typeof render.$inferSelect;
export type RenderPart = typeof renderPart.$inferSelect;
export type Video = typeof video.$inferSelect;
export type VideoStep = typeof videoStep.$inferSelect;
export type Connection = typeof connection.$inferSelect;
