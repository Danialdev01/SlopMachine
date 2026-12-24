import { requireAdmin } from "../../server/auth.ts";
import { elevenlabs, voiceSample } from "../../server/elevenlabs.ts";
import { SUGGESTED_VOICES } from "../voices";
import type { Route } from "./+types/connections.voice";

/** Plays the sample of a voice. The browser names a voice, never an address. */
export async function loader({ request, params }: Route.LoaderArgs) {
  await requireAdmin(request);
  const voice = await elevenlabs.voice(params.id, SUGGESTED_VOICES.find((v) => v.id === params.id)?.name).catch(() => null);
  const audio = voice && (await voiceSample(voice));
  if (!audio) return new Response("No sample", { status: 404 });
  return new Response(new Uint8Array(audio), { headers: { "content-type": "audio/mpeg", "content-length": String(audio.length), "cache-control": "private, max-age=3600", "x-content-type-options": "nosniff" } });
}
