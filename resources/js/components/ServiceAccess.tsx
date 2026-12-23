import { ModalBudget } from "./ModalBudget";
import { router } from "@inertiajs/react";
import { useState, type FormEvent } from "react";
import { useStudio } from "../context";

type Service = {
    blocked: string | null;
    unit: string;
    used: number;
    cap: number;
    settings: {
        voice_id?: string;
        model_id?: string;
        endpoint?: string;
        token_id?: string;
        checked?: { ok: boolean; message: string; at: string };
    };
};
export type ServiceRow = { id: string; label: string; service?: Service };

const text = {
    elevenlabs: {
        secret: "API key",
        intro: "Used by templates whose voice is set to ElevenLabs. Each line is bought once and reused in tests and the final video.",
        usage: "Characters this month",
    },
    modal: {
        secret: "Token secret",
        intro: "Renders videos on Modal instead of this server. Deploy the render app first, then paste its address and a proxy auth token from Modal → Settings → Proxy Auth Tokens (ID wk-…, secret ws-…). API tokens (ak-…) do not work here.",
        usage: "Render seconds this month",
    },
};

/** One connection per service and brand. Keys are write-only; saving again replaces the connection. */
export function ServiceAccess({ platform }: { platform: "elevenlabs" | "modal" }) {
    const { brand, connectionsList = [], serviceOptions, notify } = useStudio();
    const row = connectionsList.find((r) => r.platform === platform) as
        | ServiceRow
        | undefined;
    const service = row?.service;
    const copy = text[platform];
    const [editing, setEditing] = useState(false);
    const [removing, setRemoving] = useState(false);
    const [busy, setBusy] = useState("");
    const [errors, setErrors] = useState<Record<string, string>>({});
    const options = (task: string, done: string) => ({
        preserveScroll: true,
        preserveState: true,
        onStart: () => {
            setBusy(task);
            setErrors({});
        },
        onFinish: () => setBusy(""),
        onError: setErrors,
        onSuccess: () => {
            setEditing(false);
            setRemoving(false);
            notify(done);
        },
    });
    function save(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        const data = new FormData(event.currentTarget);
        const value = (name: string) => String(data.get(name) ?? "").trim();
        router.post(
            "/studio-connections",
            {
                brand_id: brand.id,
                platform,
                label: platform === "modal" ? "Modal" : "ElevenLabs",
                secret: value("secret"),
                settings:
                    platform === "modal"
                        ? {
                              endpoint: value("endpoint").replace(/\/+$/, ""),
                              token_id: value("token_id"),
                          }
                        : {
                              voice_id: value("voice_id"),
                              model_id: value("model_id"),
                          },
            },
            options("save", "Connection saved"),
        );
    }
    const field = (name: string, key = "settings." + name) => ({
        name,
        required: true,
        autoComplete: "off",
        spellCheck: false,
        "aria-invalid": errors[key] ? true : undefined,
        "aria-describedby": errors[key] ? platform + "-" + name : undefined,
    });
    const problem = (name: string, key = "settings." + name) =>
        errors[key] && (
            <small className="service-error" id={platform + "-" + name}>
                {errors[key]}
            </small>
        );
    const open = editing || !row;
    return (
        <div className="directory-entries service-access">
            <h3>Connection</h3>
            <p>{copy.intro}</p>
            {platform === "modal" && <ModalBudget />}
            {row && service && (
                <section
                    className="planner-readiness"
                    data-tone={service.blocked ? "warn" : "ok"}
                    aria-label="Service status"
                >
                    <h3>{service.blocked ? "Not running" : "Ready"}</h3>
                    {service.blocked && <p>{service.blocked}</p>}
                    <dl>
                        {platform === "elevenlabs" ? (
                            <>
                                <div>
                                    <dt>Voice ID</dt>
                                    <dd>{service.settings.voice_id}</dd>
                                </div>
                                <div>
                                    <dt>Model</dt>
                                    <dd>
                                        {serviceOptions?.voice_models[
                                            service.settings.model_id ?? ""
                                        ] ?? service.settings.model_id}
                                    </dd>
                                </div>
                            </>
                        ) : (
                            <div>
                                <dt>Address</dt>
                                <dd>{service.settings.endpoint}</dd>
                            </div>
                        )}
                        <div>
                            <dt>{copy.usage}</dt>
                            <dd>
                                {service.used.toLocaleString()} of{" "}
                                {service.cap.toLocaleString()}
                            </dd>
                        </div>
                    </dl>
                    {service.settings.checked && (
                        <small>
                            {service.settings.checked.message} · checked{" "}
                            <time dateTime={service.settings.checked.at}>
                                {new Date(
                                    service.settings.checked.at,
                                ).toLocaleString()}
                            </time>
                        </small>
                    )}
                </section>
            )}
            {errors.connection && <p role="alert">{errors.connection}</p>}
            {row && !editing && (
                <div className="row service-actions">
                    <button
                        className="save-entry"
                        disabled={!!busy}
                        onClick={() =>
                            router.post(
                                "/studio-connections/" + row.id + "/check",
                                { brand_id: brand.id },
                                options("check", "Connection works"),
                            )
                        }
                    >
                        {busy === "check" ? "Checking…" : "Check connection"}
                    </button>
                    <button disabled={!!busy} onClick={() => setEditing(true)}>
                        Replace
                    </button>
                    {removing ? (
                        <>
                            <button
                                disabled={!!busy}
                                onClick={() => setRemoving(false)}
                            >
                                Cancel
                            </button>
                            <button
                                className="remove-entry"
                                disabled={!!busy}
                                onClick={() =>
                                    router.delete(
                                        "/studio-connections/" + row.id,
                                        {
                                            data: { brand_id: brand.id },
                                            ...options(
                                                "remove",
                                                "Connection removed",
                                            ),
                                        },
                                    )
                                }
                            >
                                Confirm removal
                            </button>
                        </>
                    ) : (
                        <button
                            disabled={!!busy}
                            onClick={() => setRemoving(true)}
                        >
                            Remove
                        </button>
                    )}
                </div>
            )}
            {open && (
                <form onSubmit={save}>
                    {platform === "elevenlabs" ? (
                        <>
                            <label>
                                Voice ID
                                <input
                                    {...field("voice_id")}
                                    maxLength={64}
                                    defaultValue={service?.settings.voice_id}
                                />
                                {problem("voice_id")}
                            </label>
                            <label>
                                Model
                                <select
                                    {...field("model_id")}
                                    defaultValue={service?.settings.model_id}
                                >
                                    {Object.entries(
                                        serviceOptions?.voice_models ?? {},
                                    ).map(([id, name]) => (
                                        <option key={id} value={id}>
                                            {name}
                                        </option>
                                    ))}
                                </select>
                                {problem("model_id")}
                            </label>
                        </>
                    ) : (
                        <>
                            <label>
                                App address
                                <input
                                    {...field("endpoint")}
                                    type="url"
                                    maxLength={200}
                                    placeholder="https://workspace--slopmachine-render-web.modal.run"
                                    defaultValue={service?.settings.endpoint}
                                />
                                {problem("endpoint")}
                            </label>
                            <label>
                                Proxy token ID
                                <input
                                    {...field("token_id")}
                                    maxLength={103}
                                    placeholder="wk-…"
                                    defaultValue={service?.settings.token_id}
                                />
                                {problem("token_id")}
                            </label>
                        </>
                    )}
                    <label>
                        {copy.secret}
                        <input
                            {...field("secret", "secret")}
                            type="password"
                            autoComplete="new-password"
                            maxLength={4096}
                        />
                        {problem("secret", "secret")}
                    </label>
                    <div className="row">
                        <button className="save-entry" disabled={!!busy}>
                            {busy === "save" ? "Saving…" : "Save connection"}
                        </button>
                        {row && (
                            <button
                                type="button"
                                disabled={!!busy}
                                onClick={() => {
                                    setEditing(false);
                                    setErrors({});
                                }}
                            >
                                Cancel
                            </button>
                        )}
                    </div>
                </form>
            )}
        </div>
    );
}
