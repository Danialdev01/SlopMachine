import { useState } from "react";
import { planApi } from "../../planApi";

type Quote = {
    id: string;
    digest: string;
    expires_at: string;
    max_minor: number;
    currency: string;
};
export function Covers({
    brand,
    revision,
    cover,
    run,
    refresh,
    durationMs,
}: {
    brand: string;
    revision: string;
    cover: string | null;
    run: (task: () => Promise<void>) => void;
    refresh: () => Promise<void>;
    durationMs?: number;
}) {
    const [quote, setQuote] = useState<Quote>();
    const [prompt, setPrompt] = useState("");
    const body = { brand_id: brand };
    const url = "/v1/templates/" + revision;
    const handoff = "/v1/production-quotes/" + quote?.id;
    function frame(ms?: number) {
        run(async () => {
            await planApi(url + "/cover", { ...body, timestamp_ms: ms });
            await refresh();
        });
    }
    return (
        <details>
            <summary>Cover image</summary>
            {cover && (
                <img
                    alt="Selected cover"
                    src={"/v1/plan-assets/" + cover}
                    width="108"
                />
            )}
            <button type="button" onClick={() => frame()}>
                Use automatic frame
            </button>
            <form
                onSubmit={(e) => {
                    e.preventDefault();
                    frame(
                        Math.round(
                            Number(new FormData(e.currentTarget).get("time")) *
                                1000,
                        ),
                    );
                }}
            >
                <label>
                    Frame time (seconds
                    {durationMs ? `, 0 to ${(durationMs - 1) / 1000}` : ""})
                    <input
                        type="number"
                        min="0"
                        max={durationMs ? (durationMs - 1) / 1000 : undefined}
                        step="0.001"
                        required
                        name="time"
                    />
                </label>
                <button>Use frame</button>
            </form>
            {!quote ? (
                <button
                    type="button"
                    onClick={() =>
                        run(async () =>
                            setQuote(
                                await planApi<Quote>(
                                    url + "/cover-quote",
                                    body,
                                ),
                            ),
                        )
                    }
                >
                    Quote a custom image
                </button>
            ) : (
                <>
                    <p>
                        Manual image import · {quote.currency}{" "}
                        {(quote.max_minor / 100).toFixed(2)}. Expires{" "}
                        {quote.expires_at} UTC. External image costs are
                        separate.
                    </p>
                    {!prompt ? (
                        <button
                            type="button"
                            onClick={() =>
                                run(async () =>
                                    setPrompt(
                                        (
                                            await planApi<{ prompt: string }>(
                                                handoff + "/confirm",
                                                {
                                                    ...body,
                                                    digest: quote.digest,
                                                    max_minor: quote.max_minor,
                                                    provider: "owner_handoff",
                                                },
                                            )
                                        ).prompt,
                                    ),
                                )
                            }
                        >
                            Confirm and get prompt
                        </button>
                    ) : (
                        <form
                            onSubmit={(e) => {
                                e.preventDefault();
                                const f = new FormData(e.currentTarget);
                                f.set("brand_id", brand);
                                run(async () => {
                                    await planApi(handoff + "/image", f);
                                    setPrompt("");
                                    setQuote(undefined);
                                    await refresh();
                                });
                            }}
                        >
                            <p>{prompt}</p>
                            <label>
                                Vertical PNG or JPEG
                                <input
                                    type="file"
                                    required
                                    name="image"
                                    accept="image/png,image/jpeg"
                                />
                            </label>
                            <label>
                                <input
                                    type="checkbox"
                                    required
                                    name="rights"
                                    value="1"
                                />{" "}
                                I have permission to use this image.
                            </label>
                            <button>Import cover</button>
                        </form>
                    )}
                    <button
                        type="button"
                        onClick={() =>
                            run(async () => {
                                await planApi(handoff + "/cancel", body);
                                setQuote(undefined);
                                setPrompt("");
                            })
                        }
                    >
                        Cancel image request
                    </button>
                </>
            )}
        </details>
    );
}
