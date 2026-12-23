import type { Render } from "../server/db/schema.ts";

/** Shared by the server and the pages, so it must not import server code. */
export const ACTIVE: Render["state"][] = ["queued", "running", "joining", "collecting"];
export const isActive = (state: Render["state"]) => ACTIVE.includes(state);
