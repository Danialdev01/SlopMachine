import type { Render, RenderPart } from "../../server/db/schema.ts";

export const dollars = (micros: number) => (micros > 0 && micros < 10_000 ? "under $0.01" : `$${(micros / 1e6).toFixed(2)}`);
export const QUALITY = { preview: "Preview", balanced: "Balanced", final: "Final" } as const;

const LABEL: Record<Render["state"], string> = {
  queued: "Waiting to start", running: "Drawing frames", joining: "Joining the parts", collecting: "Copying the video", done: "Ready", failed: "Failed", cancelled: "Cancelled",
};
export const stateLabel = (r: Pick<Render, "state" | "cancelRequested" | "frames">) =>
  r.cancelRequested && ["queued", "running", "joining"].includes(r.state) ? "Cancelling" : r.state === "running" && r.frames === 0 ? "Starting machines" : LABEL[r.state];

export const State = ({ render }: { render: Pick<Render, "state" | "cancelRequested" | "frames"> }) => <span className={`state ${render.state}`}>{stateLabel(render)}</span>;

/** One mark per frame, grouped by the machine that draws it. */
export function Strip({ parts, total, done }: { parts: Pick<RenderPart, "index" | "state" | "frames" | "total">[]; total: number; done: boolean }) {
  const groups = parts.length ? parts : [{ index: 0, state: "queued", frames: 0, total }];
  const drawn = done ? total : groups.reduce((n, p) => n + p.frames, 0);
  return (
    <div className="strip" role="progressbar" aria-label="Frames drawn" aria-valuemin={0} aria-valuemax={total} aria-valuenow={drawn}>
      {groups.map((part) => (
        <div key={part.index} className={part.state === "failed" ? "reel broken" : "reel"} style={{ flexGrow: part.total }}>
          {Array.from({ length: part.total }, (_, i) => <i key={i} className={done || i < part.frames ? "on" : undefined} />)}
        </div>
      ))}
    </div>
  );
}

/** Same text on the server and in the browser, whatever their time zones. */
export const When = ({ at }: { at: Date }) => (
  <time dateTime={at.toISOString()}>{at.toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "UTC" })} UTC</time>
);
