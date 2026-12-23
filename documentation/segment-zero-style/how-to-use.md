# How to use the Segment Zero skill

## Install in Claude Code

1. Unzip the pack into a permanent folder.
2. Add the folder as a plugin marketplace: `/plugin marketplace add <folder>`
3. Install it: `/plugin install segment-zero-style@segment-zero-style`
4. Restart Claude Code.
5. Make an empty folder for the channel, open it in Claude Code and type `/sz-start`.

If `/plugin` is not available, copy the seven folders in `plugin/skills/` to `~/.claude/skills/` and restart.

We have not installed the plugin on our server. The test ran the pack's scripts directly.

## The skills, in order

| Skill | What it does | You get |
|---|---|---|
| `/sz-start` | Finds where you are and sends you to the right step | A next step |
| `/sz-setup` | Usually started by `/sz-start`. Checks the computer, installs tools and the engine, renders a demo | A working channel folder |
| `/sz-niche` | Compares niches, then builds the channel's identity | `CHANNEL.md`, brand files, 20–30 topics |
| `/sz-story` | Topic, script, voice and word timing | Approved script, narration, `timeline.json` |
| `/sz-visual` | Reference images, characters, places, camera and animation | The full picture |
| `/sz-sound` | Music, background sound, effects and the mix | A mixed soundtrack |
| `/sz-publish` | Final checks, thumbnail, title and upload details | `final.mp4` and `UPLOAD.md` |

## Where it stops for you

| Stop | What you decide |
|---|---|
| Niche | Which of three proposals to use (once per channel) |
| Gate A | Is the script right? |
| Voice test | Does the narration sound right? |
| Style image | Which reference image sets the look? |
| Look frame and camera plan | Do the characters, place, camera and focus look right? |
| Animatic | Does the rough moving version work? |
| Gate B | Is the opening good enough at final quality, with sound? |
| Each later part | Any notes on this part of the film? |
| Gate C | Is the finished video ready to publish? |

It also asks before spending money, and never publishes without a clear yes.

## Make your first Short

Pick one of three starting points:

1. **Remix the demo.** Use one of four ready worlds with the demo's camera style. Change the story, voice, costumes and one prop. Easiest.
2. **Start from an example film** and replace the story step by step.
3. **Build from the catalog.** You choose everything, so expect more correction rounds.

Choose a topic that fits a place the catalog already has. Building a new world takes much longer.

## When a shot looks wrong

Say what is wrong in one sentence, with the time if you can: "At 6 seconds the lamp hides her face." A vague comment gives Claude nothing to fix.

| Problem | First thing to try |
|---|---|
| Something is broken | Say "check my setup". It writes `qc/doctor_report.md` |
| The scene never finishes loading | Close other renders and try a smaller preview |
| The renderer reports software graphics | It stops on purpose, because Chrome is not using a graphics card. Update the graphics driver and turn on hardware acceleration in Chrome |
| Still stuck after two tries | Email the seller with the report and a screenshot |

## Good habits

- Approve one opening shot before building the rest.
- Set the budget before the first paid voice or image.
- Run one final render at a time.
- Keep each episode in its own folder. It gets its own copy of the engine, so later updates do not change it.
