import type { FormEvent } from "react";

type Group = "motion" | "audio" | "captions";
export type Turn = {
    id: string;
    base_id: string;
    state: string;
    message: string | null;
    changes: { path: string; before: unknown; after: unknown }[];
    scenes: { index: number; status: string }[];
    ignored: string[];
    global: string[];
};
export type StudioData = {
    revision: { id: string; digest: string; status: string; version: number };
    approved: boolean;
    cover: string | null;
    approval: { duration_ms: number } | null;
    editable: boolean;
    locked_reason: string | null;
    subject: string;
    planner: { examples: string[] };
    checks: { code: string; scene: number; message: string }[];
    session: { turns: Turn[] } | null;
    spec: {
        style: string;
        name: string;
        story?: string;
        hook: string;
        beats: string[];
        language: string;
        design: { palette: string[] };
    } & Record<Group, Record<string, string>>;
    options: Record<Group, Record<string, string[]>> & {
        story: { id: string; label: string; about: string }[];
    };
    evidence: {
        source: {
            platform: string;
            provenance: string;
            expires_on: string;
        } | null;
        items: {
            kind: string;
            basis: string;
            evidence_key: string;
            start_ms: number | null;
        }[];
    };
    draft: {
        scenes: {
            beat: string;
            narration: string;
            start_ms: number;
            end_ms: number;
        }[];
    };
};
export type Proposal =
    | { message: string }
    | { patch: { op: "set"; path: string; value: unknown }[] };
export function Inspector({
    data,
    propose,
}: {
    data: StudioData;
    propose: (p: Proposal) => void;
}) {
    const { spec, options } = data;
    function submit(e: FormEvent<HTMLFormElement>) {
        e.preventDefault();
        const form = new FormData(e.currentTarget);
        const patch = [];
        for (const [path, raw] of form) {
            const [group, key] = path.split(".");
            const prev = key
                ? (spec[group as Group] as Record<string, unknown>)[key]
                : path === "story"
                  ? (spec.story ?? "neutral")
                  : spec[group as keyof typeof spec];
            const value =
                path === "design.palette"
                    ? String(raw).trim().split(/\s+/)
                    : raw;
            if (JSON.stringify(prev) !== JSON.stringify(value))
                patch.push({ op: "set" as const, path, value });
        }
        propose({ patch });
    }
    return (
        <form onSubmit={submit}>
            <h3>Settings</h3>
            <label>
                Story structure
                <select name="story" defaultValue={spec.story ?? "neutral"}>
                    {options.story.map((s) => (
                        <option key={s.id} value={s.id} title={s.about}>
                            {s.label}
                        </option>
                    ))}
                </select>
            </label>
            <label>
                Opening hook
                <textarea required name="hook" defaultValue={spec.hook} />
            </label>
            <label>
                Language
                <select name="language" defaultValue={spec.language}>
                    <option value="en">English</option>
                    <option value="ms">Bahasa Melayu</option>
                </select>
            </label>
            <label>
                Palette · hex colours
                <input
                    name="design.palette"
                    required
                    defaultValue={spec.design.palette.join(" ")}
                />
            </label>
            <div className="ref-swatches">
                {spec.design.palette.map((color, i) => (
                    <span key={i} style={{ backgroundColor: color }} />
                ))}
            </div>
            {(["motion", "captions", "audio"] as Group[]).map((group) => (
                <details key={group}>
                    <summary>
                        {group === "audio"
                            ? "Voice and music"
                            : group === "captions"
                              ? "Captions"
                              : "Motion"}
                    </summary>
                    {Object.entries(options[group]).map(([key, values]) => (
                        <label key={key}>
                            {key[0].toUpperCase() +
                                key.slice(1).replaceAll("_", " ")}
                            <select
                                name={group + "." + key}
                                defaultValue={spec[group][key]}
                            >
                                {values.map((value) => (
                                    <option key={value} value={value}>
                                        {value === "licensed_voice"
                                            ? "ElevenLabs"
                                            : value === "owner_narration"
                                              ? "local narration"
                                              : value.replaceAll("_", " ")}
                                    </option>
                                ))}
                            </select>
                        </label>
                    ))}
                </details>
            ))}
            <button type="submit">Review edits</button>
        </form>
    );
}
