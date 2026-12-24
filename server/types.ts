/** Shapes shared by the database, the worker and the pages. No imports, so pages may use the types. */

export type ServiceId = "modal" | "elevenlabs" | "openai" | "pack";
/** Safe to show to admins. Never put a key in here. */
export type ConnectionInfo = {
  /** Last four characters of the key. */
  hint?: string;
  /** ElevenLabs */
  plan?: string; commercial?: boolean; creditsLeft?: number; creditsTotal?: number;
  /** Modal */
  workspace?: string; build?: string; gpu?: boolean; gpuCheckedAt?: string; gpuResult?: string; containers?: number; url?: string;
  /** What the worker is doing for this connection right now, for example "Installing the renderer". */
  working?: string;
  /** Skill pack */
  packVersion?: string; sha256?: string;
};

export type Settings = {
  monthlyLimitUsd: number;
  stillsApproval: boolean;
  /** Use the stored OpenAI key when a ChatGPT plan has reached its limit. */
  useOpenaiKey: boolean;
  codexModel: string;
  voiceId: string | null;
  voiceName: string | null;
  quality: "preview" | "balanced" | "final";
};
export const DEFAULT_SETTINGS: Settings = {
  monthlyLimitUsd: 100, stillsApproval: true, useOpenaiKey: false, codexModel: "gpt-6.3-astra", voiceId: null, voiceName: null, quality: "balanced",
};

export type Stage = "script" | "stills" | "final";
export const STEPS = ["script", "voice", "scenes", "animate", "sound", "render", "finish"] as const;
export type StepName = (typeof STEPS)[number];
export type StepState = "running" | "done" | "failed";
/** `paused` goes on by itself at `resumeAt`, or after an admin fixes the problem and presses Continue. */
export type VideoState = "working" | "waiting" | "paused" | "failed" | "cancelled" | "done";

export type Script = {
  title: string;
  lines: { id: string; text: string }[];
  /** Ready world and cast from the pack, in the pack's own names. */
  world: string;
  cast: string[];
  plan: string;
  facts: { claim: string; sources: { title: string; url: string }[] }[];
  publish: { titles: string[]; description: string; tags: string[]; thumbnailTime?: number };
};
export type Sound = {
  music: { prompt: string; startAt: number; dips: { word: number; seconds: number }[] };
  cues: { file: string; prompt: string; word: number; kind: "hit" | "whoosh" | "bed"; db: number; seconds?: number }[];
};
