import type { Stage, StepName, VideoState } from "../../../server/types.ts";

/** Texts for the steps, shared by the server and the pages, so this must not import server code. */
export const STEP_TEXT: { id: StepName; name: string; doing: string }[] = [
  { id: "script", name: "Script", doing: "Writing the script" },
  { id: "voice", name: "Voice", doing: "Recording the voice" },
  { id: "scenes", name: "Scenes", doing: "Building the scenes" },
  { id: "animate", name: "Movement", doing: "Animating the film" },
  { id: "sound", name: "Sound", doing: "Making the sound" },
  { id: "render", name: "Drawing", doing: "Drawing the film" },
  { id: "finish", name: "Finish", doing: "Joining picture and sound" },
];
export const stepNumber = (step: StepName) => STEP_TEXT.findIndex((s) => s.id === step);
const YOURS: Record<Stage, string> = { script: "Read the script", stills: "Look at the pictures", final: "Watch the video" };

type Row = { state: VideoState; step: StepName; stage: Stage | null; cancelRequested: boolean };
export function stateText({ state, step, stage, cancelRequested }: Row, isAdmin: boolean) {
  if (state === "done") return "Ready";
  if (state === "cancelled") return "Cancelled";
  if (cancelRequested) return "Cancelling";
  if (state === "working") return STEP_TEXT[stepNumber(step)]!.doing;
  if (!isAdmin) return state === "waiting" ? "Waiting for approval" : "Paused";
  return state === "waiting" ? YOURS[stage ?? "script"] : state === "paused" ? "Paused" : "Stopped";
}
/** Whether the page should look for news by itself. */
export const isMoving = ({ state, cancelRequested }: Pick<Row, "state" | "cancelRequested">) => state === "working" || (cancelRequested && state !== "cancelled" && state !== "done");
