import {
    SiYoutube,
    SiTiktok,
    SiInstagram,
    SiFacebook,
    SiClaude,
    SiElevenlabs,
    SiModal,
    SiOpenrouter,
} from "react-icons/si";
import { RiOpenaiFill } from "react-icons/ri";
import { router } from "@inertiajs/react";
import { useState, type FormEvent } from "react";
import {
    Check,
    Search,
    ShieldCheck,
    Plus,
    Trash2,
    KeyRound,
    UserRound,
} from "lucide-react";
import { useStudio } from "../context";
import { ServiceAccess } from "../components/ServiceAccess";
import { SignIn } from "../components/SignIn";
import { YouTubeAccounts } from "./Manage";

const networks = [
    { id: "youtube", name: "YouTube", Icon: SiYoutube, kind: "Channels" },
    { id: "tiktok", name: "TikTok", Icon: SiTiktok, kind: "Creator accounts" },
    { id: "instagram", name: "Instagram", Icon: SiInstagram, kind: "Profiles" },
    {
        id: "facebook",
        name: "Facebook",
        Icon: SiFacebook,
        kind: "Pages and profiles",
    },
];
const providers = [
    {
        id: "openai",
        name: "OpenAI",
        Icon: RiOpenaiFill,
        kind: "Codex or OpenAI API",
    },
    {
        id: "anthropic",
        name: "Claude",
        Icon: SiClaude,
        kind: "Claude Code or Anthropic API",
    },
    {
        id: "openrouter",
        name: "OpenRouter",
        Icon: SiOpenrouter,
        kind: "OpenRouter API",
    },
    {
        id: "elevenlabs",
        name: "ElevenLabs",
        Icon: SiElevenlabs,
        kind: "Narration",
    },
    { id: "modal", name: "Modal", Icon: SiModal, kind: "Cloud rendering" },
];
const isService = (id: string) => id === "elevenlabs" || id === "modal";

export function Directory({ ai }: { ai: boolean }) {
    const { brand, delivery, connectionsList = [] } = useStudio();
    const choices = ai ? providers : networks;
    const [selected, select] = useState(choices[0]);
    const [query, search] = useState("");
    const matches = choices.filter((item) =>
        (item.name + " " + item.kind)
            .toLowerCase()
            .includes(query.trim().toLowerCase()),
    );
    const current = matches.includes(selected) ? selected : matches[0];
    const youtube =
        delivery?.accounts.filter((a) => a.state === "connected").length ?? 0;
    return (
        <div className="directory">
            <div className="directory-intro">
                <div>
                    <h2>{ai ? "AI providers" : "Social accounts"}</h2>
                    <p>
                        {ai
                            ? "Set up subscriptions and API keys"
                            : "Manage publishing profiles and channel access"}{" "}
                        for {brand.name}.
                    </p>
                </div>
                <label className="platform-search">
                    <Search size={16} aria-hidden="true" />
                    <input
                        type="search"
                        aria-label={ai ? "Find a provider" : "Find a platform"}
                        placeholder={
                            ai ? "Find a provider…" : "Find a platform…"
                        }
                        value={query}
                        onChange={(e) => search(e.target.value)}
                    />
                </label>
            </div>
            {!current ? (
                <p aria-live="polite" className="no-match">
                    No matches. Try a different name.
                </p>
            ) : (
                <div className="directory-body">
                    <div className="directory-menu" data-ai={ai}>
                        {matches.map((item) => {
                            const tool = subscriptionTool(item.id);
                            const profiles = connectionsList.filter(
                                (row) => row.platform === tool,
                            ).length;
                            const count = connectionsList.filter(
                                (row) => row.platform === item.id,
                            ).length;
                            const channels =
                                item.id === "youtube" ? youtube : 0;
                            return (
                                <button
                                    key={item.id}
                                    data-platform={item.id}
                                    aria-pressed={current === item}
                                    onClick={() => select(item)}
                                >
                                    <span className="directory-icon">
                                        <item.Icon
                                            size={24}
                                            aria-hidden="true"
                                        />
                                    </span>
                                    <span>
                                        {item.name}
                                        <small>
                                            {[
                                                profiles &&
                                                    (profiles === 1
                                                        ? "1 profile"
                                                        : profiles +
                                                          " profiles"),
                                                channels &&
                                                    channels + " connected",
                                                count &&
                                                    (isService(item.id)
                                                        ? "Saved"
                                                        : `${count} ${ai ? "key" : "profile"}${count === 1 ? "" : "s"}`),
                                            ]
                                                .filter(Boolean)
                                                .join(" · ") || "Not set up"}
                                        </small>
                                    </span>
                                    {current === item && (
                                        <span className="chosen">
                                            <Check size={13} strokeWidth={3} />
                                        </span>
                                    )}
                                </button>
                            );
                        })}
                    </div>
                    <section key={current.id} className="directory-detail">
                        <div className="directory-heading">
                            <h2>{current.name}</h2>
                            <p>
                                {ai
                                    ? current.kind
                                    : current.id === "youtube" &&
                                        delivery?.available
                                      ? "Save a channel for manual posting or manage Google access below."
                                      : "Post directly in " +
                                        current.name +
                                        " using your saved " +
                                        current.kind.toLowerCase() +
                                        "."}
                            </p>
                            <span className="access-note">
                                <ShieldCheck size={16} />
                                {ai
                                    ? subscriptionTool(current.id)
                                        ? "Keys are encrypted. Sign-ins stay on your server."
                                        : "Keys are encrypted"
                                    : current.id === "youtube" &&
                                        delivery?.available
                                      ? delivery.simulated
                                          ? "Simulated Google sign-in"
                                          : "Google sign-in available"
                                      : "Manual publishing"}
                            </span>
                        </div>
                        <div className="directory-controls">
                            {isService(current.id) ? (
                                <ServiceAccess
                                    key={brand.id}
                                    platform={
                                        current.id as "elevenlabs" | "modal"
                                    }
                                />
                            ) : ai && subscriptionTool(current.id) ? (
                                <ProviderAccess
                                    platform={current.id}
                                    name={current.name}
                                />
                            ) : (
                                <Entries
                                    ai={ai}
                                    platform={current.id}
                                    name={current.name}
                                />
                            )}
                        </div>
                        {current.id === "youtube" && delivery && (
                            <YouTubeAccounts delivery={delivery} />
                        )}
                    </section>
                </div>
            )}
        </div>
    );
}

type WriterRow = NonNullable<
    ReturnType<typeof useStudio>["connectionsList"]
>[number] & {
    writer?: {
        reason: string | null;
        saved: boolean;
        used?: number;
        cap?: number;
    };
};

function Entries({
    ai,
    platform,
    name,
}: {
    ai: boolean;
    platform: string;
    name: string;
}) {
    const { brand, connectionsList = [], notify } = useStudio();
    const rows = (connectionsList as WriterRow[]).filter(
        (row) => row.platform === platform,
    );
    const [adding, setAdding] = useState(false);
    const [replacing, setReplacing] = useState<WriterRow>();
    const [errors, setErrors] = useState<Record<string, string>>({});
    const claude = platform === "claude-code";
    const usage = rows[0]?.writer;
    const [busy, setBusy] = useState(false);
    const [removing, setRemoving] = useState("");
    const [signing, setSigning] = useState<{ id: string; label: string }>();
    const subscription = platform === "codex" || platform === "claude-code";
    const noun = ai ? "API key" : "profile";
    const options = {
        preserveScroll: true,
        preserveState: true,
        onStart: () => setBusy(true),
        onFinish: () => setBusy(false),
        onError: setErrors,
    };
    function open(row?: WriterRow) {
        setErrors({});
        setRemoving("");
        setReplacing(row);
        setAdding(true);
    }
    function save(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        setErrors({});
        const data = new FormData(event.currentTarget);
        const value = String(data.get("secret") ?? "").trim();
        router.post(
            "/studio-connections",
            {
                brand_id: brand.id,
                platform,
                label: String(data.get("label")).trim(),
                ...(value ? { secret: value } : {}),
                ...(replacing ? { replace: replacing.id } : {}),
            },
            {
                ...options,
                onSuccess: (page) => {
                    setAdding(false);
                    // The newest profile is first. Go straight on to its sign-in.
                    const saved = (page.props.connectionsList as WriterRow[]).find(
                        (row) => row.platform === platform,
                    );
                    if (subscription && !replacing && saved)
                        return setSigning(saved);
                    notify(name + " " + noun + " saved");
                },
            },
        );
    }
    const signedIn = (row: WriterRow) =>
        !!row.connected || (claude && !!row.writer?.saved);
    const signOut = (row: WriterRow) =>
        router.post(
            `/studio-connections/${row.id}/logout`,
            { brand_id: brand.id },
            { ...options, onSuccess: () => notify(row.label + " is signed out") },
        );
    return (
        <div className="directory-entries">
            <h3>
                {ai
                    ? "API keys"
                    : subscription
                      ? name + " profiles"
                      : "Manual profiles"}
            </h3>
            <p>
                {ai
                    ? "Used to write videos on the Create page. You pay the provider for each use, so paid work must be on in Settings."
                    : subscription
                      ? `Sign in with your own ${claude ? "Claude" : "ChatGPT"} plan to write videos. ${name} keeps the sign-in in a private folder on the studio server.`
                      : "Save a handle or page name for reference. SlopMachine can’t post through a manual profile."}
            </p>
            {rows.length > 0 && (
                <ul>
                    {rows.map((row) => (
                        <li key={row.id}>
                            {ai ? (
                                <KeyRound size={16} />
                            ) : (
                                <UserRound size={16} />
                            )}
                            <div>
                                {row.label}
                                <small data-planner={row.planner?.code}>
                                    {ai
                                        ? "Key saved · " +
                                          (row.writer?.reason ??
                                              "Ready to write")
                                        : !subscription
                                          ? "Manual"
                                          : row.connected
                                            ? `Signed in with ${claude ? "Claude" : "ChatGPT"}` +
                                              (row.writer?.reason
                                                  ? " · " + row.writer.reason
                                                  : "")
                                            : row.writer?.saved
                                              ? "Setup token · " +
                                                (row.writer.reason ??
                                                    "Ready to write")
                                              : "Not signed in"}
                                </small>
                            </div>
                            {removing === row.id ? (
                                <>
                                    <button
                                        disabled={busy}
                                        onClick={() => setRemoving("")}
                                    >
                                        Cancel
                                    </button>
                                    <button
                                        disabled={busy}
                                        className="remove-entry"
                                        onClick={() =>
                                            router.delete(
                                                "/studio-connections/" + row.id,
                                                {
                                                    ...options,
                                                    data: {
                                                        brand_id: brand.id,
                                                    },
                                                    onSuccess: () => {
                                                        setRemoving("");
                                                        notify(
                                                            name +
                                                                " " +
                                                                noun +
                                                                " removed",
                                                        );
                                                    },
                                                },
                                            )
                                        }
                                    >
                                        Confirm removal
                                    </button>
                                </>
                            ) : (
                                <>
                                    {ai && (
                                        <button
                                            disabled={busy}
                                            aria-label={
                                                "Replace key for " + row.label
                                            }
                                            onClick={() => open(row)}
                                        >
                                            Replace
                                        </button>
                                    )}
                                    {subscription && (
                                        <button
                                            disabled={busy}
                                            aria-label={
                                                (signedIn(row)
                                                    ? "Sign out of "
                                                    : "Sign in to ") + row.label
                                            }
                                            onClick={() =>
                                                signedIn(row)
                                                    ? signOut(row)
                                                    : setSigning(row)
                                            }
                                        >
                                            {signedIn(row)
                                                ? "Sign out"
                                                : "Sign in"}
                                        </button>
                                    )}
                                    <button
                                        disabled={busy}
                                        aria-label={"Remove " + row.label}
                                        onClick={() => setRemoving(row.id)}
                                    >
                                        <Trash2 size={16} />
                                    </button>
                                </>
                            )}
                        </li>
                    ))}
                </ul>
            )}
            {ai && usage?.cap !== undefined && (
                <p>
                    {(usage.used ?? 0).toLocaleString()} of{" "}
                    {usage.cap.toLocaleString()} tokens used this month.
                </p>
            )}
            {errors.connection && <p role="alert">{errors.connection}</p>}
            {adding ? (
                <form key={replacing?.id ?? "new"} onSubmit={save}>
                    <label>
                        {ai
                            ? "Key label"
                            : subscription
                              ? "Profile label"
                              : "Handle or page name"}
                        <input
                            name="label"
                            maxLength={100}
                            required
                            autoFocus={!replacing}
                            defaultValue={replacing?.label}
                            aria-invalid={errors.label ? true : undefined}
                            aria-describedby={
                                errors.label ? platform + "-label" : undefined
                            }
                            placeholder={
                                ai
                                    ? "Studio key"
                                    : subscription
                                      ? "Personal"
                                      : "@yourhandle"
                            }
                            autoComplete="off"
                        />
                    </label>
                    {errors.label && (
                        <small
                            className="service-error"
                            id={platform + "-label"}
                        >
                            {errors.label}
                        </small>
                    )}
                    {(ai || replacing) && (
                        <label>
                            {claude ? "Claude token" : "API key"}
                            <input
                                name="secret"
                                type="password"
                                autoComplete="new-password"
                                maxLength={4096}
                                required
                                autoFocus={!!replacing}
                                spellCheck={false}
                                aria-invalid={errors.secret ? true : undefined}
                                aria-describedby={
                                    [
                                        claude && platform + "-help",
                                        errors.secret && platform + "-secret",
                                    ]
                                        .filter(Boolean)
                                        .join(" ") || undefined
                                }
                            />
                        </label>
                    )}
                    {claude && replacing && (
                        <small id={platform + "-help"}>
                            Run <code>claude setup-token</code> on your
                            computer, sign in, then paste the token here.
                        </small>
                    )}
                    {errors.secret && (
                        <small
                            className="service-error"
                            id={platform + "-secret"}
                        >
                            {errors.secret}
                        </small>
                    )}
                    <div className="row">
                        <button className="save-entry" disabled={busy}>
                            {subscription && !replacing
                                ? "Continue to sign-in"
                                : replacing
                                  ? "Save new " + (claude ? "token" : "key")
                                  : "Save " + noun}
                        </button>
                        <button
                            type="button"
                            disabled={busy}
                            onClick={() => setAdding(false)}
                        >
                            Cancel
                        </button>
                    </div>
                </form>
            ) : (
                <button className="add-entry" onClick={() => open()}>
                    <Plus size={16} /> Add {rows.length ? "another " : ""}
                    {noun}
                </button>
            )}
            {signing && (
                <SignIn
                    key={signing.id}
                    id={signing.id}
                    label={signing.label}
                    codex={!claude}
                    close={() => setSigning(undefined)}
                    useToken={
                        claude
                            ? () => {
                                  const row = rows.find(
                                      (r) => r.id === signing.id,
                                  );
                                  setSigning(undefined);
                                  open(row);
                              }
                            : undefined
                    }
                />
            )}
        </div>
    );
}

function subscriptionTool(platform: string) {
    return platform === "openai"
        ? "codex"
        : platform === "anthropic"
          ? "claude-code"
          : null;
}

function ProviderAccess({
    platform,
    name,
}: {
    platform: string;
    name: string;
}) {
    const { connectionsList = [] } = useStudio();
    const tool = subscriptionTool(platform)!;
    const codex = tool === "codex";
    const [api, setApi] = useState(
        connectionsList.some((row) => row.platform === platform) &&
            !connectionsList.some((row) => row.platform === tool),
    );
    const profiles = connectionsList.filter((row) => row.platform === tool);
    const [selected, select] = useState("");
    const active = profiles.find((row) => row.id === selected) ?? profiles[0];
    return (
        <>
            <div
                className="access-choice"
                role="group"
                aria-label="Connection method"
            >
                <button aria-pressed={!api} onClick={() => setApi(false)}>
                    {codex ? "Codex" : "Claude Code"} subscription
                </button>
                <button aria-pressed={api} onClick={() => setApi(true)}>
                    API key
                </button>
            </div>
            {api ? (
                <Entries key={platform} ai platform={platform} name={name} />
            ) : (
                <>
                    <Entries
                        key={tool}
                        ai={false}
                        platform={tool}
                        name={codex ? "Codex" : "Claude Code"}
                    />
                    {active && (
                        <div className="subscription">
                            {profiles.length > 1 && (
                                <label>
                                    Use profile
                                    <select
                                        value={active.id}
                                        onChange={(e) => select(e.target.value)}
                                    >
                                        {profiles.map((row) => (
                                            <option key={row.id} value={row.id}>
                                                {row.label}
                                            </option>
                                        ))}
                                    </select>
                                </label>
                            )}
                            {active.planner && (
                                <PlannerReadiness
                                    state={active.planner}
                                    label={active.label}
                                />
                            )}
                            <BriefAssistant
                                key={active.id}
                                id={active.id}
                                codex={codex}
                                connected={!!active.connected}
                            />
                        </div>
                    )}
                </>
            )}
        </>
    );
}

type Readiness = NonNullable<
    NonNullable<ReturnType<typeof useStudio>["connectionsList"]>[number]["planner"]
>;
const readinessTone: Record<string, string> = {
    ready: "ok",
    quota_unknown: "ok",
    manual_import: "ok",
    quota_exhausted: "warn",
    login_missing: "warn",
    cli_absent: "stop",
    unsupported_capability: "stop",
    disabled: "stop",
    paid_disabled: "stop",
};

/** Clone analysis readiness for one profile. A reset time appears only when the planner reported one. */
function PlannerReadiness({ state, label }: { state: Readiness; label: string }) {
    return (
        <section
            className="planner-readiness"
            data-tone={readinessTone[state.code] ?? "stop"}
            aria-label={"Clone analysis status for " + label}
        >
            <h3>Clone analysis · {state.label}</h3>
            <p>{state.remedy}</p>
            <dl>
                <div>
                    <dt>Text evidence</dt>
                    <dd>{state.capabilities.text ? "Supported" : "Unavailable"}</dd>
                </div>
                <div>
                    <dt>Frames</dt>
                    <dd>
                        {state.capabilities.vision
                            ? "Supported"
                            : "Not sent · no visual claims accepted"}
                    </dd>
                </div>
                {state.reset_at && (
                    <div>
                        <dt>Usage resets</dt>
                        <dd>
                            <time dateTime={state.reset_at}>
                                {new Date(state.reset_at).toLocaleString()}
                            </time>
                        </dd>
                    </div>
                )}
                {state.checked_at && (
                    <div>
                        <dt>Last checked</dt>
                        <dd>
                            <time dateTime={state.checked_at}>
                                {new Date(state.checked_at).toLocaleString()}
                            </time>
                        </dd>
                    </div>
                )}
            </dl>
            <small>
                Uses this profile only. A limit or sign-in problem pauses the
                work; it never switches to another profile or a paid API key.
            </small>
        </section>
    );
}

function CopyText({ text, label }: { text: string; label: string }) {
    const [message, setMessage] = useState("");
    return (
        <div className="copy-text">
            <textarea
                aria-label={label}
                readOnly
                value={text}
                rows={text.length > 150 ? 5 : 2}
                onFocus={(e) => e.target.select()}
            />
            <button
                type="button"
                className="add-entry"
                onClick={async () => {
                    try {
                        await navigator.clipboard.writeText(text);
                        setMessage("Copied");
                    } catch {
                        setMessage(
                            "Select the text above and copy it manually.",
                        );
                    }
                }}
            >
                {label}
            </button>{" "}
            <small aria-live="polite">{message}</small>
        </div>
    );
}

function BriefAssistant({
    id,
    codex,
    connected,
}: {
    id: string;
    codex: boolean;
    connected: boolean;
}) {
    const { brand, controls, outboundPaused, subscriptionPrompt, notify } =
        useStudio();
    const [direction, setDirection] = useState("");
    const [result, setResult] = useState("");
    const [waiting, setWaiting] = useState(false);
    const [error, setError] = useState("");
    const [approved, approve] = useState(false);
    const paused =
        outboundPaused || controls.work_paused || controls.spending_frozen;
    const client = codex ? "Codex" : "Claude Code";
    async function generate() {
        setWaiting(true);
        setError("");
        approve(false);
        try {
            const token = document.cookie
                .split("; ")
                .find((part) => part.startsWith("XSRF-TOKEN="))
                ?.slice(11);
            const response = await fetch(
                "/studio-connections/" + id + "/brief",
                {
                    method: "POST",
                    headers: {
                        "Content-Type": "application/json",
                        Accept: "application/json",
                        "X-XSRF-TOKEN": decodeURIComponent(token ?? ""),
                    },
                    body: JSON.stringify({
                        brand_id: brand.id,
                        direction,
                        confirm: true,
                    }),
                },
            );
            const data = await response.json();
            if (!response.ok || typeof data.document !== "string")
                setError(
                    data.errors?.connection?.[0] ??
                        "Request failed. Check the account and reload before trying again.",
                );
            else setResult(data.document);
        } catch {
            setError("Response unavailable. Check usage before trying again.");
        } finally {
            setWaiting(false);
        }
    }
    return (
        <div className="subscription-brief">
            <h3>Create a 12-second Oyen brief</h3>
            <label>
                Creative direction (optional)
                <textarea
                    rows={2}
                    maxLength={600}
                    placeholder="Give the roti stall scene a surprise ending"
                    value={direction}
                    onChange={(e) => setDirection(e.target.value)}
                />
            </label>
            {codex && connected ? (
                <>
                    <p>
                        Send the Oyen brief prompt and your direction to Codex.
                        No API key fallback. Check your plan and credit settings
                        before running.
                    </p>
                    {paused ? (
                        <p>Outbound work or spending is paused.</p>
                    ) : (
                        <>
                            <label className="approve">
                                <input
                                    type="checkbox"
                                    checked={approved}
                                    disabled={waiting}
                                    onChange={(e) => approve(e.target.checked)}
                                />
                                Use my ChatGPT plan for this request
                            </label>
                            <button
                                className="save-entry"
                                disabled={!approved || waiting || !!result}
                                onClick={generate}
                            >
                                {waiting
                                    ? "Generating…"
                                    : "Generate with Codex"}
                            </button>
                            {error && <p role="alert">{error}</p>}
                        </>
                    )}
                </>
            ) : (
                <>
                    <p>
                        Copy this prompt into your signed-in {client} session.
                        Review the JSON response, then paste it below. Usage
                        follows your plan.
                    </p>
                    <CopyText
                        text={subscriptionPrompt + "\n" + direction}
                        label="Copy prompt"
                    />
                </>
            )}
            <form
                onSubmit={(e) => {
                    e.preventDefault();
                    router.post(
                        "/v1/briefs",
                        {
                            brand_id: brand.id,
                            tool: codex ? "codex" : "claude",
                            document: result,
                        },
                        {
                            preserveScroll: true,
                            onStart: () => setWaiting(true),
                            onFinish: () => setWaiting(false),
                            onSuccess: () => {
                                setResult("");
                                notify("Brief imported. Find it on Overview.");
                            },
                        },
                    );
                }}
            >
                <label>
                    Review brief JSON
                    <textarea
                        required
                        rows={5}
                        value={result}
                        disabled={waiting}
                        onChange={(e) => setResult(e.target.value)}
                    />
                </label>
                <button
                    className="save-entry"
                    disabled={waiting || !result.trim()}
                >
                    Validate and import
                </button>
            </form>
        </div>
    );
}
