import { usePage } from "@inertiajs/react";
import { clock } from "./create/types";
import "./ModalBudget.css";

type Budget = {
    paid_limit: number | null;
    credits: number | null;
    used: number | null;
    reserved: number | null;
    remaining: number | null;
    average_video_cost: number | null;
    estimated_video_cost: number | null;
    videos_remaining: number | null;
    last_hardware: string | null;
    last_render_seconds?: number | null;
    last_fallback?: string | null;
};

const dollars = new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 4,
});
const money = (value: number | null) =>
    value == null ? "—" : dollars.format(value);

export function ModalBudget() {
    const { modalBudget: budget } = usePage<{ modalBudget?: Budget | null }>().props;
    if (!budget) return null;

    const count = budget.videos_remaining;
    const figures = [
        ["Spent", money(budget.used)],
        ["Reserved", money(budget.reserved)],
        ["Remaining", money(budget.remaining)],
        ["Credits", money(budget.credits)],
        ["Paid limit", money(budget.paid_limit)],
        ["Average per video", money(budget.average_video_cost)],
    ];
    return (
        <section className="modal-budget" aria-label="Modal budget">
            <strong>Modal budget · USD</strong>
            <div className="modal-estimate">
                {budget.estimated_video_cost == null
                    ? "Video estimate unavailable"
                    : `About ${money(budget.estimated_video_cost)} per video`}
                {count != null && ` · ~${count} more ${count === 1 ? "video" : "videos"}`}
            </div>
            <dl>
                {figures.map(([label, value]) => (
                    <div key={label}>
                        <dt>{label}</dt>
                        <dd>{value}</dd>
                    </div>
                ))}
            </dl>
            {budget.last_hardware && <div>Last render on {budget.last_hardware}
                {budget.last_render_seconds != null && ` in ${clock(budget.last_render_seconds)}`}
            </div>}
            {budget.last_fallback && <div>Fallback reason · {budget.last_fallback}</div>}
        </section>
    );
}
