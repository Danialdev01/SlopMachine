import { useEffect, useState } from "react";
import { Form } from "react-router";
import type { Script } from "../../../server/types.ts";
import { Checks } from "./parts";

const words = (text: string) => text.trim().split(/\s+/).filter(Boolean).length;
const place = (id: string) => id.replaceAll("_", " ");

export function Facts({ script }: { script: Script }) {
  return (
    <section className="facts">
      <h2>Facts and sources</h2>
      <ol>
        {script.facts.map((fact, i) => (
          <li key={i}>
            <p>{fact.claim}</p>
            <ul>{fact.sources.map((source, n) => <li key={n}>{/^https:\/\//.test(source.url) ? <a href={source.url} target="_blank" rel="noreferrer">{source.title || source.url}</a> : source.title}</li>)}</ul>
          </li>
        ))}
      </ol>
      <details><summary>Plan for the pictures</summary><p className="plan">{script.plan}</p></details>
      <p className="quiet">Place: {place(script.world)}. Characters: {script.cast.map(place).join(", ")}.</p>
    </section>
  );
}

/** The parent gives this a new `key` when the stored script changes, so saved text and typed text never mix. */
export function ScriptEditor({ script, round, stamp, problems, busy, notes, setNotes }: {
  script: Script; round: number; stamp: string; problems: string[]; busy: boolean; notes: string; setNotes: (text: string) => void;
}) {
  const [lines, setLines] = useState(() => script.lines.map((line) => line.text));
  const count = lines.reduce((sum, line) => sum + words(line), 0), dirty = lines.some((line, i) => line !== script.lines[i]?.text);
  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    addEventListener("beforeunload", warn);
    return () => removeEventListener("beforeunload", warn);
  }, [dirty]);
  return (
    <Form method="post" className="script" preventScrollReset>
      <input type="hidden" name="stage" value="script" /><input type="hidden" name="round" value={round} /><input type="hidden" name="stamp" value={stamp} />
      <p className="length"><strong>{Math.round((count / 240) * 60)}</strong><span>seconds, {count} words</span></p>
      <ol className="lines">
        {lines.map((line, i) => (
          <li key={i}>
            <textarea name="line" rows={1} value={line} aria-label={`Line ${i + 1}`} maxLength={500} spellCheck
              onKeyDown={(event) => { if (event.key === "Enter") event.preventDefault(); }}
              onChange={(event) => setLines(lines.map((old, n) => (n === i ? event.target.value.replace(/\n/g, " ") : old)))} />
          </li>
        ))}
      </ol>
      <p className="quiet">Empty a line to remove it. {dirty && "You have changes that are not saved yet."}</p>
      <Checks checks={[]} problems={problems} />
      <div className="actions">
        <button className="button" name="intent" value="approve" disabled={busy}>{dirty ? "Save and approve" : "Approve script"}</button>
        <button className="button second" name="intent" value="save" disabled={busy || !dirty}>Save changes</button>
      </div>
      <p className="quiet">After this the voice is recorded, which costs money. The text cannot be changed later.</p>
      <div className="ask">
        <label>What should Codex change?<textarea name="notes" rows={3} maxLength={4000} value={notes} onChange={(event) => setNotes(event.target.value)} /></label>
        <div className="actions">
          <button className="button second" name="intent" value="changes" disabled={busy || !notes.trim()}>Ask for changes</button>
          <button className="plain" name="intent" value="recheck" disabled={busy}>Check the facts again</button>
        </div>
      </div>
    </Form>
  );
}
