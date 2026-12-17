# Plan 2 report: schedule (PLAN2-25..28)

## Progress checklist (for restart)
- [x] Read coordination briefs and plan2 sections 3, 4, 5, 8, 9, 10
- [x] PLAN2-25 (planner + weekly count migration, multi-account, preview DST over HTTP, upcoming-only preview)
- [x] PLAN2-26 (ScheduledDeliveryTest 4 pass; stale quote covered in GenerationTest + PlanStorageTest)
- [x] PLAN2-27 (tests/Browser/calendar.mjs passes; screenshots reviewed)
- [x] PLAN2-28 (tests/Integration/schedule.php passes 3/3 on PG16)
- [x] Full suite, typecheck, build, pint, diff --check, studio.mjs

All four: **READY TO TICK**. All delivery and masters in these checks are simulated fixtures.

## PLAN2-25 — READY TO TICK
 Evidence: App\Services\Scheduling (+Scheduling/{Calendar,Deliveries,Notices}), components/schedules/{ScheduleForm,ScheduleActivity}, migrations 2027_08_01_000000 and _000100, routes/console.php; tests/Feature/ScheduleOccurrenceTest 6 pass — the section 8 example yields two distinct reserved topics and six delivery intents (2 API, 4 labelled manual) pinned in immutable snapshots; preview returns local and UTC slots and lists only upcoming ones; two accounts block only their own delivery and a foreign account is 404; daily count, weekdays and a Monday-to-Sunday weekly limit are enforced; America/New_York and Europe/London clock changes skip the nonexistent time with a notice and use the first repeated time once. ScheduleNoticeTest 3 pass — failure notification settings are saved, validated and version-checked, each failure or pause reason appears once in the brand's studio activity feed, a muted schedule records nothing, and email stays unsent unless SCHEDULE_FAILURE_EMAIL is on and outbound work is not paused.

| PLAN2-25 | 2026-12-13 | local SQLite in-memory | ScheduleOccurrenceTest (6), ScheduleNoticeTest (3) | Pass | Non-local planners hold the slot; email delivery needs a real mailer and the owner switching it on |

## PLAN2-26 — READY TO TICK
 Evidence: Publications::scheduledGate and Publications::scheduledBlock are the one place for mode, manual-connection, outbound/work/spending freeze, public-release, account and stale-approval gates (used by Scheduling, Scheduling\Deliveries and Publishing\EpisodeDelivery), with Spend job binding; tests/Feature/ScheduledDeliveryTest 6 pass (simulated fixtures) — draft mode saves script and storyboard with no render or release; review mode needs an exact-digest approval per destination, sends an approved release once at its publish time and leaves a late approval for the owner's Send now; automatic mode sends once inside a 15 minute window after rechecking every gate and marks a passed window missed; manual profiles only receive export packages; a changed output withdraws the approval; GenerationTest shows a grant cannot pay for a changed job input or route and PlanStorageTest rejects a confirm with a changed digest.

| PLAN2-26 | 2026-12-13 | local SQLite in-memory, ffmpeg fixtures | ScheduledDeliveryTest (6), GenerationTest, PlanStorageTest | Pass | Live adapters, credentials and paid routes; delivery is simulated only |


## PLAN2-27 — READY TO TICK
 Evidence: resources/js/pages/Calendar.tsx (wired in Studio.tsx; Dashboard keeps only the shortcut); tests/Browser/calendar.mjs passes — real generation, review and simulated publication states; keyboard create, preview, pause, resume, notification settings, typed rescheduling, skip and cancel; studio activity with Show release; time, schedule and status filters; past releases keep their own snapshot; per-destination approval, package download and Send now for a late approval; no horizontal overflow at 1440, 820 and 390 px, 44 px targets and a visible focus ring at 390 px; screenshots reviewed; tests/Browser/studio.mjs still passes.

| PLAN2-27 | 2026-12-13 | built app, Chromium, temp SQLite | tests/Browser/calendar.mjs, studio.mjs, screenshots | Pass | No live publication states |

## PLAN2-28 — READY TO TICK
 Evidence: studio:dispatch-schedules and studio:produce-occurrences (routes/console.php, every minute, without overlapping); tests/Integration/schedule.php passes three runs on PostgreSQL 16 — two scheduler processes give one occurrence per slot and one reservation; a spending freeze holds slots with its reason in Calendar; a failed and a SIGKILLed dispatch leave no claim, topic or intent and replay exactly once; a disconnected account blocks only API deliveries with a reason; a paused schedule shows its pause reason; releases that passed are skipped and never backfilled or created late. ScheduleOccurrenceTest proves one failing slot no longer blocks other due slots.

| PLAN2-28 | 2026-12-13 | PG16 private cluster | tests/Integration/schedule.php (3 runs) | Pass | Real cron/VPS scheduler, heartbeat monitoring, Redis/Horizon |

## schema.md
No new tables. New columns:
- template_schedules: planner_kind (default local_script), planner_profile_id (nullable), weekly_count (nullable), notifications (json, nullable: {in_app, email})
- studio_events: detail (string 500, nullable), dedupe_key (char 64, nullable, unique)
(spend_authorizations.job_digest and occurrence_deliveries approval/receipt columns come from 2027_06_01_000000.)
New env key: SCHEDULE_FAILURE_EMAIL=false (in .env.example).

## Files
New: app/Services/Scheduling/Notices.php, app/Mail/ScheduleFailureNotice.php, migration 2027_08_01_000100, components/schedules/ScheduleActivity.tsx, tests/Feature/ScheduleNoticeTest.php, tests/Browser/calendar.mjs, tests/Integration/schedule.php (replaces schedules.php).
Changed: Publications.php (scheduled gates), Publishing/EpisodeDelivery.php (small edits: gate call, approve allows missed, notices), Scheduling.php, Scheduling/{Calendar,Deliveries}.php, ProduceOccurrences, DispatchSchedules, ScheduleController, config/studio.php, .env.example, Calendar.tsx, ScheduleForm.tsx, calendar.css, Schedule* tests.
Behaviour fixes: an unchanged held slot no longer bumps its version every tick; approved review releases are now dispatched (nothing sent them before); a failing slot no longer stops the tick.

## Verification (final)
- `LARAVEL_STORAGE_PATH=<private> php artisan test`: 217 passed, 6 skipped, 1 failed (.agent/session/schedule-full.log). The failure is DestinationDeliveryTest "export packages and simulated private receipt": the zip now also holds subtitles.ms.vtt (episode subtitle work, not schedule) and the test expects four files. Its owner needs to update line 119.
- Run the suite with no other suite in flight, or with a private storage path: all runs share storage/framework/testing/disks.
- typecheck, build, pint --test on touched PHP, git diff --check: pass
- tests/Integration/schedule.php: 5 stages pass on PG16 (3/3 earlier, 1/1 after these changes; cluster removed)
- tests/Browser/calendar.mjs and studio.mjs: exit 0; 1440 and 390 screenshots read

## Outstanding
- Email is implemented behind a switch and tested with Mail::fake only.
- Scheduled generation with a non-local planner is held with a visible reason.
