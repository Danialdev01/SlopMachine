# Master animated shorts: a Claude skill

Write, direct and build vertical animated shorts (40-65 s, up to 3 min) that turn one hidden mechanism, or an imagined "what if", into a tiny drama. Every short comes out in the same **locked look**: flat-paint characters with shaped heads and noodle limbs, in lit, detailed 3D worlds, filmed by a camera that never stops.

## What's inside

| Path | What it is |
|---|---|
| `SKILL.md` | The skill: story types, hooks, script voice, voiceover, the locked look, light, motion, overlap audit, camera, captions, sound, delivery and the final checklist |
| `brand.example.json` | The only part that is yours: channel, host character, voice, format, folders. The skill fills in `brand.json` on first use |
| `references/templates/` | Production brief (v4), set and environment template, Build Chain story template |
| `references/light-kit/` | Lighting code (`lightkit.tsx`) and how to use it |
| `references/acting/` | Face kit, acting rules, the motion study, and a head tracker to check stillness |
| `references/audit/` | Picture-based overlap audit, camera-in-set check, overlap check example |
| `references/nature/` | Grass, sky, clouds and trees: code and reference stills |
| `references/source/` | The worked example: a finished 14-second short ("The Lighthouse in Pyjamas") with all its code, its filled production brief, every check and a contact sheet (`demo_sheet.jpg`). No voice is included; bring your own |
| `references/camo-tree/` | Full code of a second film: depth of field, POV shots, nature, effects, plus the optional ElevenLabs voice adapter |

## Install

1. Unzip into your Claude skills folder, so the path is `~/.claude/skills/master-animated-shorts/SKILL.md` (Windows: `%USERPROFILE%\.claude\skills\master-animated-shorts\SKILL.md`).
2. Restart Claude Code (or open a new session).
3. Ask for a short, for example: *"Make a 60-second animated short about why ships have bulbous bows."*

## First run

On first use the skill asks you a few questions and saves your answers to `brand.json`:

- your channel or brand name and handle;
- whether you want a recurring host character, and if so their name, head shape, hero marker, costume and colours (built on the locked body plan);
- your text-to-speech provider, voice, accent and language, and whether your plan allows commercial use;
- resolution and frame rate (default 1080x1920, 30 fps);
- where projects and renders go.

Change an answer any time by editing `brand.json` or asking Claude to re-run the intake. Everything else (the look, light, motion, camera and captions) is locked and the same for every owner.

## What you need

- **Script and plan only:** just Claude Code. Every step up to the shot list and production brief works without anything else installed.
- **To build and render the video:**
  - Node.js 20 or later, and the example's dependencies (`npm install` in a copy of `references/source/`): Remotion 4, @remotion/three, react-three-fiber 9, three 0.180, React 19;
  - Python 3.10+ with `numpy`, `Pillow`, `opencv-python` and `faster-whisper` (sound, contact sheets, transcription, head tracking);
  - ffmpeg on the PATH;
  - a text-to-speech account (ElevenLabs works with the included adapter; others work by generating the take yourself);
  - a browser tool for Claude (used for the real-reference research each shot requires).
- **Optional:** an image-generation tool or texture library for photo texture plates, and an audio-analysis tool for checking sound effects.

## Keys and privacy

API keys never go in `brand.json` or in the skill. The voice adapter reads `ELEVENLABS_API_KEY` and `ELEVENLABS_VOICE_ID` from a `.env` file in your own project folder.

## Your responsibility

You are responsible for the rights to everything you publish: music, sound effects, texture images, the voice, and the facts and stories in your scripts. The skill's checklist reminds you to check each one.
