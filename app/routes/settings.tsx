import { useEffect, useRef, useState } from "react";
import { data, Form, Link, useNavigation } from "react-router";
import { Play, Square } from "lucide-react";
import { requireAdmin } from "../../server/auth.ts";
import { getConnection, getSettings, saveSettings } from "../../server/connections.ts";
import { elevenlabs, ElevenLabsError } from "../../server/elevenlabs.ts";
import { spending, spendingBreakdown } from "../../server/spending.ts";
import type { Settings } from "../../server/types.ts";
import { dollars } from "../components/render";
import { SUGGESTED_VOICES } from "../voices";
import type { Route } from "./+types/settings";

export const meta = () => [{ title: "Settings · SlopMachine" }];

export async function loader({ request }: Route.LoaderArgs) {
  await requireAdmin(request);
  const search = (new URL(request.url).searchParams.get("voice") ?? "").trim().slice(0, 80);
  const [settings, money, breakdown, voice, modal] = await Promise.all([getSettings(), spending(), spendingBreakdown(), getConnection("elevenlabs"), getConnection("modal")]);
  let voices: { id: string; name: string; about: string }[] = [], voiceProblem: string | null = null;
  if (voice?.secret) {
    // Sample addresses stay on the server: the page asks for a sample by voice.
    try { voices = (await elevenlabs.voices(search)).map(({ id, name, about }) => ({ id, name, about })); }
    catch (error) { voiceProblem = error instanceof ElevenLabsError ? error.message : "The voices could not be loaded."; }
  }
  return { settings, money, breakdown, voices, voiceProblem, search, voiceReady: Boolean(voice?.secret), gpu: modal?.info.gpu === true };
}

const QUALITIES = ["preview", "balanced", "final"] as const;

export async function action({ request }: Route.ActionArgs) {
  await requireAdmin(request);
  const form = await request.formData(), intent = form.get("intent");
  const reply = (part: "making" | "voice", error: string | null, status = error ? 400 : 200) => data({ part, error }, { status });

  if (intent === "making") {
    const limit = String(form.get("limit") ?? "").trim(), model = String(form.get("model") ?? "").trim();
    const quality = QUALITIES.find((q) => q === form.get("quality"));
    if (!/^\d{1,5}(\.\d{1,2})?$/.test(limit) || Number(limit) > 10_000) return reply("making", "Enter a monthly limit from 0 to 10,000 dollars.");
    if (!quality) return reply("making", "Choose a quality.");
    if (!/^[a-z0-9][a-z0-9.-]{1,59}$/.test(model)) return reply("making", "Enter a model name such as gpt-6.3-astra, with small letters, numbers, dots and dashes.");
    if (quality === "final" && (await getSettings()).quality !== "final" && (await getConnection("modal"))?.info.gpu !== true) return reply("making", "Final quality needs a graphics card. Run the graphics test on the Connections page first.");
    const change: Partial<Settings> = { monthlyLimitUsd: Number(limit), stillsApproval: form.get("stills") === "on", quality, codexModel: model };
    await saveSettings(change);
    return reply("making", null);
  }
  if (intent === "voice") {
    const id = String(form.get("voice") ?? ""), suggested = SUGGESTED_VOICES.find((v) => v.id === id);
    try {
      const found = await elevenlabs.voice(id, suggested?.name);
      if (!found) return reply("voice", "ElevenLabs does not offer this voice to your account.");
      await saveSettings({ voiceId: found.id, voiceName: found.name.slice(0, 100) });
      return reply("voice", null);
    } catch (error) {
      return reply("voice", error instanceof ElevenLabsError ? error.message : "The voice could not be saved.", 502);
    }
  }
  return reply("making", "Unknown action.");
}

const SERVICE = { modal: "Modal", elevenlabs: "ElevenLabs", openai: "OpenAI" } as const;
const QUALITY = {
  preview: ["Preview", "Rough and quick, for trying things out"],
  balanced: ["Balanced", "Good quality on ordinary processors"],
  final: ["Final", "The best quality. Needs a graphics card at Modal"],
} as const;

export default function SettingsPage({ loaderData: d, actionData }: Route.ComponentProps) {
  const nav = useNavigation(), busy = nav.formMethod === "POST";
  const { settings: s, money } = d;
  const [playing, setPlaying] = useState<string | null>(null), [silent, setSilent] = useState<string | null>(null);
  const audio = useRef<HTMLAudioElement>(null);
  useEffect(() => { const player = audio.current; return () => player?.pause(); }, []);
  function toggle(id: string) {
    const player = audio.current!;
    setSilent(null);
    if (playing === id) { player.pause(); return setPlaying(null); }
    player.src = `/settings/voice/${id}`;
    setPlaying(id);
    // Starting another sample ends this promise with an error too, so only the newest one counts.
    player.play().catch((error: Error) => { if (error.name !== "AbortError") { setPlaying(null); setSilent(id); } });
  }
  const saved = (part: "making" | "voice", text: string) => actionData?.part === part && !busy && (actionData.error ? <p className="note bad" role="alert">{actionData.error}</p> : <p className="note good" role="status">{text}</p>);
  const row = (v: { id: string; name: string; about: string }) => (
    <li key={v.id}>
      <button type="button" className="play" onClick={() => toggle(v.id)} disabled={!d.voiceReady} aria-label={playing === v.id ? `Stop ${v.name}` : `Play a sample of ${v.name}`}>{playing === v.id ? <Square size={16} aria-hidden /> : <Play size={16} aria-hidden />}</button>
      <span className="what"><strong>{v.name}</strong><span>{silent === v.id ? "This voice has no sample to play." : v.about}</span></span>
      {s.voiceId === v.id ? <span className="state done">Chosen</span> : (
        <Form method="post" preventScrollReset><input type="hidden" name="voice" value={v.id} /><button className="button second" name="intent" value="voice" disabled={busy || !d.voiceReady} aria-label={`Use ${v.name}`}>Use</button></Form>
      )}
    </li>
  );
  const suggested = new Set(SUGGESTED_VOICES.map((v) => v.id));
  const others = d.voices.filter((v) => d.search || !suggested.has(v.id));
  return (
    <div className="desk settings">
      <div>
        <h1>Settings</h1>
        <Form method="post" className="stack making">
          <h2>Making videos</h2>
          <label>Monthly spending limit in US dollars<input name="limit" inputMode="decimal" required defaultValue={s.monthlyLimitUsd} aria-describedby="limit-help" /><small id="limit-help">Counts Modal, ElevenLabs and the OpenAI key. Work that could go over it waits. Your ChatGPT plan is not part of it.</small></label>
          <fieldset>
            <legend>Quality of finished videos</legend>
            {QUALITIES.map((q) => {
              const off = q === "final" && !d.gpu && s.quality !== "final";
              return <label key={q} className="pick"><input type="radio" name="quality" value={q} defaultChecked={s.quality === q} disabled={off} /><span><strong>{QUALITY[q][0]}</strong><span>{QUALITY[q][1]}{off && ". Run the graphics test on the Connections page first"}</span></span></label>;
            })}
          </fieldset>
          <label className="tick"><input type="checkbox" name="stills" defaultChecked={s.stillsApproval} /><span><strong>Ask me to approve the still pictures</strong><small>When this is off, a video goes on to the animation by itself. You always approve the script and the finished video.</small></span></label>
          <label>Codex model<input name="model" required defaultValue={s.codexModel} autoComplete="off" autoCapitalize="none" spellCheck={false} aria-describedby="model-help" /><small id="model-help">Must be a model that your ChatGPT plan offers in Codex.</small></label>
          {saved("making", "Settings saved.")}
          <div><button className="button" name="intent" value="making" disabled={busy}>{busy && nav.formData?.get("intent") === "making" ? "Saving…" : "Save settings"}</button></div>
        </Form>

        <section className="narrator" aria-labelledby="narrator">
          <h2 id="narrator">Narrator</h2>
          <p>{s.voiceId ? <>Your videos are spoken by <strong>{s.voiceName ?? "the chosen voice"}</strong>.</> : "No voice is chosen yet. Listen to these and choose one."}</p>
          {!d.voiceReady && <p className="note">Connect ElevenLabs on the <Link to="/connections">Connections page</Link> to listen and choose.</p>}
          {saved("voice", "Narrator saved.")}
          <audio ref={audio} onEnded={() => setPlaying(null)} preload="none" />
          <h3>Suggested</h3>
          <ul className="voices">{SUGGESTED_VOICES.map(row)}</ul>
          {d.voiceReady && (
            <>
              <h3>Your ElevenLabs voices</h3>
              <Form className="find" role="search" preventScrollReset>
                <label><span className="unseen">Search your voices</span><input type="search" name="voice" defaultValue={d.search} placeholder="Name, accent or style" maxLength={80} /></label>
                <button className="button second">Search</button>
              </Form>
              {d.voiceProblem ? <p className="note bad">{d.voiceProblem}</p> : others.length ? <ul className="voices">{others.map(row)}</ul> : <p className="quiet">{d.search ? `No voice in your account fits "${d.search}".` : "No other voices yet. Add some from the Voice Library at ElevenLabs."}</p>}
            </>
          )}
        </section>
      </div>

      <aside className="start">
        <h2>This month</h2>
        <div className="money first">
          <div><span>Used</span><span>{dollars(money.usedMicros)} of {dollars(money.limitMicros)}</span></div>
          <meter min={0} max={money.limitMicros || 1} value={money.usedMicros} aria-label="Used this month">{dollars(money.usedMicros)}</meter>
        </div>
        {d.breakdown.services.length === 0 ? <p className="quiet">Nothing has been spent this month.</p> : (
          <>
            <div className="money">
              <h3>By service</h3>
              {d.breakdown.services.map((x) => <div key={x.service}><span>{SERVICE[x.service]}{x.open > 0 && <small> {dollars(x.open)} reserved</small>}</span><span>{dollars(x.micros)}</span></div>)}
            </div>
            <div className="money">
              <h3>By video</h3>
              {d.breakdown.videos.map((x) => <div key={x.id ?? "none"}>{x.id ? <Link to={`/videos/${x.id}`}>{x.title}</Link> : <span>Tests and deleted videos</span>}<span>{dollars(x.micros)}</span></div>)}
            </div>
          </>
        )}
        <p className="quiet">Estimated from listed prices. Running work counts at its highest possible cost. ElevenLabs credits count at the Starter price of $0.20 per 1,000. The month follows UTC.</p>
      </aside>
    </div>
  );
}
