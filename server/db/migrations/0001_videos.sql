ALTER TYPE "public"."quality" ADD VALUE 'balanced' BEFORE 'final';--> statement-breakpoint
CREATE TABLE "approval" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"video_id" uuid NOT NULL,
	"stage" text NOT NULL,
	"approved" boolean NOT NULL,
	"notes" text,
	"by" text,
	"at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "connection" (
	"id" text PRIMARY KEY NOT NULL,
	"secret" text,
	"state" text DEFAULT 'off' NOT NULL,
	"problem" text,
	"info" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"version" integer DEFAULT 0 NOT NULL,
	"updated_by" text,
	"checked_at" timestamp with time zone,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "setting" (
	"id" text PRIMARY KEY NOT NULL,
	"value" jsonb NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "video" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"topic" text NOT NULL,
	"title" text,
	"state" text DEFAULT 'working' NOT NULL,
	"step" text DEFAULT 'script' NOT NULL,
	"stage" text,
	"problem" text,
	"resume_at" timestamp with time zone,
	"activity" text,
	"cancel_requested" boolean DEFAULT false NOT NULL,
	"script" jsonb,
	"sound" jsonb,
	"thread_id" text,
	"seconds" real,
	"created_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"finished_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "video_file" (
	"video_id" uuid NOT NULL,
	"name" text NOT NULL,
	"kind" text NOT NULL,
	"size_bytes" bigint NOT NULL,
	"sha256" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "video_file_video_id_name_pk" PRIMARY KEY("video_id","name")
);
--> statement-breakpoint
CREATE TABLE "video_step" (
	"video_id" uuid NOT NULL,
	"step" text NOT NULL,
	"round" integer NOT NULL,
	"state" text DEFAULT 'running' NOT NULL,
	"data" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"error" text,
	"started_at" timestamp with time zone DEFAULT now() NOT NULL,
	"finished_at" timestamp with time zone,
	CONSTRAINT "video_step_video_id_step_round_pk" PRIMARY KEY("video_id","step","round")
);
--> statement-breakpoint
ALTER TABLE "cost" DROP CONSTRAINT "cost_render_id_render_id_fk";
--> statement-breakpoint
ALTER TABLE "cost" ALTER COLUMN "render_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "cost" ADD COLUMN "key" text;--> statement-breakpoint
UPDATE "cost" SET "key" = 'render:' || "render_id";--> statement-breakpoint
ALTER TABLE "cost" ALTER COLUMN "key" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "cost" ADD COLUMN "video_id" uuid;--> statement-breakpoint
ALTER TABLE "render" ADD COLUMN "video_id" uuid;--> statement-breakpoint
ALTER TABLE "render" ADD COLUMN "bundle" text;--> statement-breakpoint
ALTER TABLE "render" ADD COLUMN "part_count" integer;--> statement-breakpoint
ALTER TABLE "approval" ADD CONSTRAINT "approval_video_id_video_id_fk" FOREIGN KEY ("video_id") REFERENCES "public"."video"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "approval" ADD CONSTRAINT "approval_by_user_id_fk" FOREIGN KEY ("by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "connection" ADD CONSTRAINT "connection_updated_by_user_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "video" ADD CONSTRAINT "video_created_by_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "video_file" ADD CONSTRAINT "video_file_video_id_video_id_fk" FOREIGN KEY ("video_id") REFERENCES "public"."video"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "video_step" ADD CONSTRAINT "video_step_video_id_video_id_fk" FOREIGN KEY ("video_id") REFERENCES "public"."video"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "approval_video" ON "approval" USING btree ("video_id","at");--> statement-breakpoint
CREATE INDEX "video_created" ON "video" USING btree ("created_at");--> statement-breakpoint
ALTER TABLE "cost" ADD CONSTRAINT "cost_video_id_video_id_fk" FOREIGN KEY ("video_id") REFERENCES "public"."video"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cost" ADD CONSTRAINT "cost_render_id_render_id_fk" FOREIGN KEY ("render_id") REFERENCES "public"."render"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "render" ADD CONSTRAINT "render_video_id_video_id_fk" FOREIGN KEY ("video_id") REFERENCES "public"."video"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "cost_created" ON "cost" USING btree ("created_at");--> statement-breakpoint
ALTER TABLE "cost" ADD CONSTRAINT "cost_key_unique" UNIQUE("key");