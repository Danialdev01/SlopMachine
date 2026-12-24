import { useEffect, useRef, useState } from "react";
import { data, Form, Link, useNavigation, useRevalidator } from "react-router";
import { Check, Copy, ExternalLink } from "lucide-react";
import { requireAdmin } from "../../server/auth.ts";
import { codex, CodexError } from "../../server/codex.ts";
import { getConnection, getSettings, saveSettings } from "../../server/connections.ts";
import { env } from "../../server/env.ts";
import { workerHealth } from "../../server/renders.ts";
import { connectElevenLabs, connectModal, connectOpenai, disconnect, reinstallPack, removePack, requestSetup, testElevenLabs, view, type Answer } from "../../server/setup.ts";
import { useRefresh } from "../components/refresh";
import type { Route } from "./+types/connections";

export const meta = () => [{ title: "Connections · SlopMachine" }];

async function codexState(account: string) {
  let timer: NodeJS.Timeout | undefined;
  try {
    // A slow Codex service must not keep the other connections from showing.
    const late = new Promise<never>((_, fail) => { timer = setTimeout(() => fail(new CodexError("The Codex service is slow to answer.")), 12_000); });
    const [person, login] = await Promise.race([Promise.all([codex.account(account), codex.login(account)]), late]);
    return { problem: null, ...person, login };
  } catch (error) {
    return { problem: error instanceof CodexError ? error.message : "The Codex service cannot be reached.", state: "signed_out" as const, limits: [], login: null };
  } finally { clearTimeout(timer); }
}

export async function loader({ request }: Route.LoaderArgs) {
  const me = await requireAdmin(request);
  const [pack, elevenlabs, openai, modal, settings, worker, account] = await Promise.all([
    getConnection("pack"), getConnection("elevenlabs"), getConnection("openai"), getConnection("modal"), getSettings(), workerHealth(), codexState(me.id),
  ]);
  return {
    canStore: Boolean(env.ENCRYPTION_KEY), workerAlive: worker.alive, useOpenaiKey: settings.useOpenaiKey,
    pack: view(pack), elevenlabs: view(elevenlabs), openai: view(openai), modal: view(modal), codex: account,
  };
}

type Part = "pack" | "codex" | "openai" | "elevenlabs" | "modal";

async function run(intent: string, form: FormData, me: { id: string }): Promise<[Part, Answer] | null> {
  switch (intent) {
    case "pack-again": return ["pack", await reinstallPack(me.id)];
    case "pack-remove": return ["pack", await removePack()];
    case "codex-connect": await codex.startLogin(me.id); return ["codex", { done: "" }];
    case "codex-stop": await codex.cancelLogin(me.id); return ["codex", { done: "" }];
    case "codex-sign-out": await codex.signOut(me.id); return ["codex", { done: "Codex is signed out, and its sign-in is removed from this server." }];
    case "openai-connect": return ["openai", await connectOpenai(form, me.id)];
    case "openai-remove": return ["openai", await disconnect("openai")];
    case "openai-switch": {
      const on = form.get("on") === "yes";
      if (on && !(await getConnection("openai"))?.secret) return ["openai", { error: "Add an OpenAI key first." }];
      await saveSettings({ useOpenaiKey: on });
      return ["openai", { done: on ? "The OpenAI key takes over when your ChatGPT limit is reached." : "The OpenAI key is not used." }];
    }
    case "elevenlabs-connect": return ["elevenlabs", await connectElevenLabs(form, me.id)];
    case "elevenlabs-test": return ["elevenlabs", await testElevenLabs()];
    case "elevenlabs-remove": return ["elevenlabs", await disconnect("elevenlabs")];
    case "modal-connect": return ["modal", await connectModal(form, me.id)];
    case "modal-deploy": return ["modal", await requestSetup("modal-deploy")];
    case "modal-probe": return ["modal", await requestSetup("modal-probe")];
    case "modal-remove": return ["modal", await disconnect("modal")];
    default: return null;
  }
}

export async function action({ request }: Route.ActionArgs) {
  const me = await requireAdmin(request);
  const form = await request.formData(), intent = String(form.get("intent") ?? "");
  const reply = (part: Part, answer: Answer, status = 200) => data({ part, done: "done" in answer ? answer.done : null, error: "error" in answer ? answer.error : null }, { status });
  try {
    const result = await run(intent, form, me);
    if (!result) return reply("pack", { error: "Unknown action." }, 400);
    return reply(result[0], result[1], "error" in result[1] ? 400 : 200);
  } catch (error) {
    const part = (["pack", "codex", "openai", "elevenlabs", "modal"] as const).find((p) => intent.startsWith(p)) ?? "pack";
    // Known messages only: anything else could repeat what was typed.
    return reply(part, { error: error instanceof CodexError ? error.message : "That did not work. Try again." }, 502);
  }
}

type View = Route.ComponentProps["loaderData"]["modal"];
const LABEL = { off: "Not connected", checking: "Checking", ok: "Connected", problem: "Needs attention" } as const;
const TONE = { off: "off", checking: "running", ok: "done", problem: "failed" } as const;

function PartOf({ id, title, about, state, busy, children }: { id: Part; title: string; about: string; state: keyof typeof LABEL; /** Shown instead of the state while something is going on. */ busy?: string | false | null; children: React.ReactNode }) {
  return (
    <section className="link" aria-labelledby={`${id}-title`}>
      <header>
        <h2 id={`${id}-title`}>{title}</h2>
        <p className={`state ${busy ? "running" : TONE[state]}`} role="status">{busy || LABEL[state]}</p>
        <p className="quiet">{about}</p>
      </header>
      <div className="stack">{children}</div>
    </section>
  );
}

const Out = ({ href, children }: { href: string; children: React.ReactNode }) => <a className="out" href={href} target="_blank" rel="noreferrer">{children}<ExternalLink size={14} aria-hidden /><span className="unseen"> (opens in a new tab)</span></a>;

function Act({ intent, children, second, plain, sure, off, fields }: { intent: string; children: React.ReactNode; second?: boolean; plain?: boolean; sure?: string; off?: boolean; fields?: Record<string, string> }) {
  const nav = useNavigation(), mine = nav.formData?.get("intent") === intent;
  return (
    <Form method="post" preventScrollReset onSubmit={(e) => { if (sure && !confirm(sure)) e.preventDefault(); }}>
      {Object.entries(fields ?? {}).map(([name, value]) => <input key={name} type="hidden" name={name} value={value} />)}
      <button className={plain ? "plain" : second ? "button second" : "button"} name="intent" value={intent} disabled={off || nav.formMethod === "POST"}>{mine ? "One moment…" : children}</button>
    </Form>
  );
}

/** A key can be typed but never read back. */
const Key = ({ name, label, hint, off }: { name: string; label: string; hint: string; off: boolean }) => (
  <label>{label}<input name={name} type="password" required autoComplete="off" autoCapitalize="none" spellCheck={false} data-1p-ignore data-lpignore="true" placeholder={hint} disabled={off} /></label>
);

function KeyForm({ intent, view, off, button, children }: { intent: string; view: View; off: boolean; button: string; children: React.ReactNode }) {
  const nav = useNavigation(), mine = nav.formData?.get("intent") === intent;
  const form = (
    <Form method="post" className="stack" autoComplete="off" preventScrollReset key={view.version}>
      {children}
      <div><button className="button" name="intent" value={intent} disabled={off || nav.formMethod === "POST"}>{mine ? "Testing…" : button}</button></div>
    </Form>
  );
  return view.connected ? <details key={view.version}><summary>{intent === "modal-connect" ? "Replace the tokens" : "Replace the key"}</summary>{form}</details> : form;
}

const bytes = (n: number) => `${(n / 1024 / 1024).toFixed(1)} MB`;

function Upload({ replace }: { replace: boolean }) {
  const { revalidate } = useRevalidator();
  const [ready, setReady] = useState(false), [progress, setProgress] = useState<{ sent: number; total: number } | null>(null);
  const [result, setResult] = useState<{ done?: string; error?: string } | null>(null);
  const request = useRef<XMLHttpRequest | null>(null);
  useEffect(() => { setReady(true); return () => request.current?.abort(); }, []);

  function send(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget, file = (form.elements.namedItem("file") as HTMLInputElement).files?.[0];
    if (!file) return;
    if (file.size > 300 * 1024 * 1024) return setResult({ error: "The file is larger than 300 MB." });
    const xhr = (request.current = new XMLHttpRequest());
    setResult(null);
    setProgress({ sent: 0, total: file.size });
    xhr.upload.onprogress = (e) => setProgress({ sent: e.loaded, total: file.size });
    const end = (answer: { done?: string; error?: string }) => { setProgress(null); setResult(answer); if (answer.done) form.reset(); void revalidate(); };
    xhr.onload = () => {
      try { end(JSON.parse(xhr.responseText)); }
      catch { end({ error: xhr.status === 413 ? "A proxy in front of the app refused the size of this file." : "The upload did not work. Reload the page and try again." }); }
    };
    xhr.onerror = () => end({ error: "The connection was lost. Try again." });
    xhr.onabort = () => { setProgress(null); setResult({ error: "The upload was stopped." }); };
    xhr.open("PUT", "/connections/pack");
    xhr.setRequestHeader("content-type", "application/zip");
    xhr.setRequestHeader("x-own-licence", "yes");
    xhr.send(file);
  }

  const sending = progress && progress.sent < progress.total;
  return (
    <form onSubmit={send} className="stack">
      <label>{replace ? "New ZIP file" : "ZIP file"}<input name="file" type="file" accept=".zip,application/zip" required disabled={Boolean(progress)} /><small>Exactly as you downloaded it.</small></label>
      <label className="tick"><input type="checkbox" required disabled={Boolean(progress)} /><span>I bought this skill pack and my licence covers this use.</span></label>
      {progress && (
        <div className="going" role="status">
          <p>{sending ? `Uploading, ${bytes(progress.sent)} of ${bytes(progress.total)}` : "Checking and installing. This can take a minute."}</p>
          <progress aria-label="Upload" max={progress.total} value={sending ? progress.sent : undefined} />
        </div>
      )}
      {result?.done && <p className="note good" role="status">{result.done}</p>}
      {result?.error && <p className="note bad" role="alert">{result.error}</p>}
      <div className="actions tight">
        <button className="button" disabled={!ready || Boolean(progress)}>{progress ? "Working…" : "Upload and install"}</button>
        {sending && <button type="button" className="plain" onClick={() => request.current?.abort()}>Stop upload</button>}
      </div>
    </form>
  );
}

function CopyCode({ code }: { code: string }) {
  const [copied, setCopied] = useState(false);
  useEffect(() => { if (copied) { const t = setTimeout(() => setCopied(false), 2500); return () => clearTimeout(t); } }, [copied]);
  return (
    <div className="code">
      <code>{code}</code>
      <button type="button" className="button second" onClick={() => void navigator.clipboard?.writeText(code).then(() => setCopied(true), () => {})}>{copied ? <Check size={16} aria-hidden /> : <Copy size={16} aria-hidden />}<span aria-live="polite">{copied ? "Copied" : "Copy code"}</span></button>
    </div>
  );
}

function Countdown({ until }: { until: string | number }) {
  const [left, setLeft] = useState<number | null>(null);
  useEffect(() => {
    const tick = () => setLeft(Math.max(0, Math.round((new Date(until).getTime() - Date.now()) / 1000)));
    tick();
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, [until]);
  if (left === null) return null;
  return <p className="quiet">{left ? <>The code works for another <span className="time">{Math.floor(left / 60)}:{String(left % 60).padStart(2, "0")}</span>.</> : "The code has run out."}</p>;
}

/** Same text on the server and in the browser. */
const when = (at: string | number | Date) => `${new Date(at).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "UTC" })} UTC`;
const whole = (n: number) => Math.round(n).toLocaleString("en-US");

export default function Connections({ loaderData: d, actionData }: Route.ComponentProps) {
  const { pack, codex: c, openai, elevenlabs: e, modal: m } = d;
  const waiting = c.login?.state === "waiting";
  useRefresh(waiting || Boolean(m.working) || m.state === "checking" || e.state === "checking", waiting ? 3 : 5);
  const message = (part: Part) => actionData?.part === part && (actionData.error ? <p className="note bad" role="alert">{actionData.error}</p> : actionData.done ? <p className="note good" role="status">{actionData.done}</p> : null);
  // The action's own message already says the same, so it is not shown twice.
  const problem = (part: Part, v: View) => v.problem && !(actionData?.part === part && actionData.error === v.problem) && <p className="note bad">{v.problem}</p>;
  const signedIn = c.state === "signed_in";
  const left = [!pack.connected || pack.state !== "ok" ? "skill pack" : "", !signedIn ? "Codex" : "", e.state !== "ok" ? "ElevenLabs" : "", m.state !== "ok" ? "Modal" : ""].filter(Boolean);
  return (
    <div className="links">
      <h1>Connections</h1>
      <p className="lead">{left.length ? `Still to do: ${left.join(", ")}. Work from top to bottom.` : m.working ? "Everything is connected. Modal is still working on something." : "Everything is connected."}</p>
      {!d.canStore && (
        <div className="note bad">
          <p><strong>ENCRYPTION_KEY is not set.</strong> The app needs it to store keys safely, so nothing can be connected with a key yet.</p>
          <p>Run <code>openssl rand -base64 32</code>, add the result as ENCRYPTION_KEY to the environment of the app, and deploy again. Keep a copy, because stored keys cannot be read without it.</p>
        </div>
      )}
      {!d.workerAlive && <p className="note bad">The background worker is not running, so Modal cannot be installed or tested. Check the worker container.</p>}

      <PartOf id="pack" title="Skill pack" about="The paid style and engine for the films." state={pack.state}>
        {problem("pack", pack)}
        {message("pack")}
        {pack.connected && (
          <>
            <p>Version {pack.info.packVersion} is on this server. Nobody can download it from here.</p>
            <div className="actions tight">
              {pack.state === "problem" && <Act intent="pack-again">Install again</Act>}
              <Act intent="pack-remove" plain sure="Remove the skill pack from this server? New videos cannot be made without it.">Remove</Act>
            </div>
          </>
        )}
        {pack.connected ? <details><summary>Upload another version</summary><Upload replace /></details> : <><p>Upload the ZIP you bought. It stays private: it goes to this server and to your own Modal account, and nobody can download it from here.</p><Upload replace={false} /></>}
      </PartOf>

      <PartOf id="codex" title="Codex" about="Writes the script and the scenes with your own ChatGPT plan. Each admin signs in with their own account." state={c.problem ? "problem" : signedIn ? "ok" : waiting ? "checking" : "off"} busy={!c.problem && waiting && "Waiting for you"}>
        {c.problem && <p className="note bad">{c.problem} Check the codex container, then reload this page.</p>}
        {message("codex")}
        {!c.problem && signedIn && (
          <>
            {c.limits.length > 0 ? (
              <ul className="limits">
                {c.limits.map((l) => (
                  <li key={l.name}>
                    <span>{l.name}</span><span>{Math.round(l.usedPercent)}% used</span>
                    <meter min={0} max={100} value={l.usedPercent} aria-label={`${l.name} used`}>{Math.round(l.usedPercent)}%</meter>
                    {l.resetsAt && <small>Starts again {when(l.resetsAt)}</small>}
                  </li>
                ))}
              </ul>
            ) : <p>You are signed in. Usage limits show up after the first use.</p>}
            <div><Act intent="codex-sign-out" plain sure="Sign out of Codex? Videos that are being written will stop.">Sign out</Act></div>
          </>
        )}
        {!c.problem && !signedIn && waiting && (c.login?.url && c.login.code ? (
          <>
            <ol className="guide">
              <li><span>Open <Out href={c.login.url}>OpenAI's sign-in page</Out> and sign in to ChatGPT.</span></li>
              <li><span>Enter this code there. Only use a code that you asked for yourself.</span><CopyCode code={c.login.code} /></li>
              <li><span>Come back here. This page notices it by itself.</span></li>
            </ol>
            {c.login.expiresAt && <Countdown until={c.login.expiresAt} />}
            <div><Act intent="codex-stop" plain>Stop</Act></div>
          </>
        ) : <p role="status">Asking OpenAI for a code…</p>)}
        {!c.problem && !signedIn && !waiting && (
          <>
            {c.login?.state === "expired" && <p className="note">The code has run out. Connect again for a new one.</p>}
            {c.login?.state === "failed" && <p className="note bad">{c.login.error ?? "The sign-in did not work."} Connect again for a new code.</p>}
            <p>First, open ChatGPT, go to Settings, then Security, and turn on <strong>device code login</strong>. In a company workspace, an administrator may have to allow it.</p>
            <div><Act intent="codex-connect">Connect</Act></div>
          </>
        )}
        <details className="extra" open={actionData?.part === "openai" || undefined}>
          <summary>OpenAI API key as a backup{openai.connected ? d.useOpenaiKey ? ", on" : ", off" : ""}</summary>
          <div className="stack">
            <p>Optional. When your ChatGPT limit is reached, Codex can go on with an API key. <strong>OpenAI bills this separately from your ChatGPT plan</strong>, by use.</p>
            {problem("openai", openai)}
            {message("openai")}
            {openai.connected && (
              <>
                <p>A key ending in {openai.info.hint} is stored.</p>
                <div className="switch">
                  <span id="openai-switch"><strong>Use the API key when the limit is reached</strong><small>{d.useOpenaiKey ? "On. Billed separately by OpenAI." : "Off. Videos wait until the limit starts again."}</small></span>
                  <Form method="post" preventScrollReset>
                    <input type="hidden" name="on" value={d.useOpenaiKey ? "no" : "yes"} />
                    <button role="switch" aria-checked={d.useOpenaiKey} aria-labelledby="openai-switch" name="intent" value="openai-switch"><i /></button>
                  </Form>
                </div>
                <div><Act intent="openai-remove" plain sure="Remove the OpenAI key from this app?">Remove key</Act></div>
              </>
            )}
            <KeyForm intent="openai-connect" view={openai} off={!d.canStore} button="Test and store">
              <Key name="apiKey" label="OpenAI API key" hint="sk-…" off={!d.canStore} />
              <p className="quiet">Create one at <Out href="https://platform.openai.com/api-keys">platform.openai.com</Out> and set a monthly budget there too.</p>
            </KeyForm>
          </div>
        </details>
      </PartOf>

      <PartOf id="elevenlabs" title="ElevenLabs" about="Speaks the script and makes the music and sound effects." state={e.state}>
        {problem("elevenlabs", e)}
        {message("elevenlabs")}
        {e.connected && (
          <>
            <dl className="facts">
              <div><dt>Key</dt><dd>Ends in {e.info.hint}</dd></div>
              {e.info.plan && <div><dt>Plan</dt><dd className="cap">{e.info.plan.replaceAll("_", " ")}</dd></div>}
              {e.info.creditsLeft !== undefined && <div><dt>Credits left</dt><dd>{whole(e.info.creditsLeft)} of {whole(e.info.creditsTotal ?? 0)}</dd></div>}
              {e.checkedAt && <div><dt>Last test</dt><dd>{when(e.checkedAt)}</dd></div>}
            </dl>
            {e.info.commercial === false && <p className="note bad">The free plan has no commercial licence, and it cannot make music through the API. Choose Starter or a higher plan at ElevenLabs before you make videos.</p>}
            <div className="actions tight">
              <Act intent="elevenlabs-test" second>Test</Act>
              <Act intent="elevenlabs-remove" plain sure="Remove the ElevenLabs key from this app?">Disconnect</Act>
            </div>
          </>
        )}
        <KeyForm intent="elevenlabs-connect" view={e} off={!d.canStore} button={e.connected ? "Test and replace" : "Test and connect"}>
          <div>
            <p>Create a key on the <Out href="https://elevenlabs.io/app/developers/api-keys">API keys page of ElevenLabs</Out>. Keep it restricted and allow only these:</p>
            <ul className="needs">
              <li>Text to Speech <code>text_to_speech</code></li>
              <li>Sound Effects <code>sound_generation</code></li>
              <li>Music <code>music_generation</code></li>
              <li>Voices, read <code>voices_read</code></li>
              <li>User, read <code>user_read</code></li>
            </ul>
          </div>
          <Key name="apiKey" label="ElevenLabs API key" hint="sk_…" off={!d.canStore} />
          <p className="quiet">The test costs nothing. It proves that the key may read your account and voices. A missing speech, sound or music permission shows up at the first use.</p>
        </KeyForm>
        <details className="extra">
          <summary>What your plan allows for music</summary>
          <p>Music through the API needs a paid plan. From Starter up, you may use it commercially in online videos without naming ElevenLabs. Film, TV, radio and large games need an Enterprise plan. Starter, Creator and Pro are for one person, Scale is for fewer than 10 employees and Business for fewer than 50. Read the <Out href="https://elevenlabs.io/music-terms">music terms</Out> before you publish.</p>
        </details>
      </PartOf>

      <PartOf id="modal" title="Modal" about="Draws the frames on rented machines in your own Modal account." state={m.state} busy={m.working && "Working"}>
        {problem("modal", m)}
        {message("modal")}
        {m.working && (
          <div className="going" role="status">
            <p>{m.working}. {d.workerAlive ? "You can leave this page. The first installation takes several minutes." : "This goes on when the background worker runs again."}</p>
            <progress aria-label={m.working} />
          </div>
        )}
        {m.connected && (
          <>
            <dl className="facts">
              <div><dt>Token</dt><dd>Ends in {m.info.hint}</dd></div>
              {m.info.workspace && <div><dt>Workspace</dt><dd>{m.info.workspace}</dd></div>}
              <div><dt>Renderer</dt><dd>{m.installed ? `Installed, build ${m.info.build!.slice(0, 12)}` : "Not installed yet"}</dd></div>
              <div><dt>Graphics card</dt><dd>{m.info.gpu === undefined ? "Not tested yet" : m.info.gpu ? "Works" : "Not usable, so videos are drawn on processors"}{m.info.gpuCheckedAt && `, tested ${when(m.info.gpuCheckedAt)}`}{m.info.gpuResult && <small>{m.info.gpuResult}</small>}</dd></div>
            </dl>
            <div className="actions tight">
              {!m.installed || m.state === "problem" ? <Act intent="modal-deploy" off={Boolean(m.working) || pack.state !== "ok"}>Install the renderer</Act> : <Link className="button second" to="/renders">Make a test render</Link>}
              {m.installed && <Act intent="modal-probe" second off={Boolean(m.working)}>Test graphics cards</Act>}
              <Act intent="modal-remove" plain sure="Remove the Modal tokens from this app? The renderer stays in your Modal account until you delete it there.">Disconnect</Act>
            </div>
            {m.installed && <p className="quiet">The graphics test rents machines at Modal for a few minutes, which costs a small amount. Final quality needs it.</p>}
            {m.installed && m.state !== "problem" && <details><summary>Install the renderer again</summary><p>Useful after an update of this app.</p><Act intent="modal-deploy" second off={Boolean(m.working)}>Install again</Act></details>}
          </>
        )}
        {!m.connected && pack.state !== "ok" && <p className="note">Upload the skill pack first. The renderer needs it.</p>}
        <KeyForm intent="modal-connect" view={m} off={!d.canStore} button={m.connected ? "Replace and install" : "Store and install"}>
          <fieldset className="stack">
            <legend>API token</legend>
            <p>Lets this app install the renderer. In Modal, open <Out href="https://modal.com/settings/tokens">Settings, API tokens</Out> and create a new token.</p>
            <div className="pair">
              <Key name="tokenId" label="Token ID" hint="ak-…" off={!d.canStore} />
              <Key name="tokenSecret" label="Token secret" hint="as-…" off={!d.canStore} />
            </div>
          </fieldset>
          <fieldset className="stack">
            <legend>Proxy token</legend>
            <p>Keeps strangers out of your renderer. Open <Out href="https://modal.com/settings/proxy-auth-tokens">Settings, Proxy auth tokens</Out> and create one. If your workspace uses roles, also give it access to the environment.</p>
            <div className="pair">
              <Key name="proxyId" label="Proxy token ID" hint="wk-…" off={!d.canStore} />
              <Key name="proxySecret" label="Proxy token secret" hint="ws-…" off={!d.canStore} />
            </div>
          </fieldset>
          <p className="quiet">Modal shows each secret only once. Also set a budget in Modal's own settings.</p>
        </KeyForm>
      </PartOf>
    </div>
  );
}
