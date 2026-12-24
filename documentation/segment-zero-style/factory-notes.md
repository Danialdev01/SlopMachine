# Notes for the video factory

Findings behind the design. The design itself is in [architecture](../architecture.md).

## Agreed direction

- A completely new app. Nothing is restored from the old one.
- Three approvals: the script, the still pictures (can be turned off) and the finished video.
- Only the owner uses the skill. Each extra person who uses it needs their own purchase.
- Rendering runs only on Modal for now.
- Videos remix the skill's ready worlds and characters: true stories from history and science, in English, 45 to 60 seconds. The owner uploads them.

## What the seller's website says (read 2026-12-23)

- [The skill works with Codex](https://codedshorts.com/skill/) and a paid ChatGPT plan. The seller tests every update in Claude Code first and names GPT-6.3 Astra as the model for Codex.
- The first Short takes about a week with setup, later ones 4 to 8 hours. A 90-second film took 3 h 46 min on the seller's Mac. Most of that is building scenes, which faster rendering does not shorten.
- [Coded Shorts Studio](https://codedshorts.com/studio/) is the seller's own app, part of the Full pack. It runs on your own Mac or Windows computer.
- [The licence](https://codedshorts.com/licence/) is for one person, forbids sharing with team members and forbids building a competing product.

## What can run by itself

| Step | Automatic? | What it needs |
|---|---|---|
| Find and score topics | Yes | Web research, and two sources for each fact |
| Write the script | Yes, then **approval 1** | The skill's story rules, and a script checker we write |
| Voice and word timing | Yes | ElevenLabs and a timing script we write |
| Reference images | Yes, with a Gemini key | Otherwise someone makes them by hand, or we use only the pack's images |
| Build and animate scenes | Mostly | Claude Code, the catalog and the automatic checks |
| Render | Yes, once tested | Modal. Graphics is [not enabled on its GPUs by default](https://modal.com/docs/guide/gpu), so we test that first; see [test render](test-render.md) |
| Music, sounds and mix | Mostly | A licensed library and a mixing script we write |
| Title, thumbnail and description | Yes | Shown together with the finished video |
| Publish | Only after **approval 2** | A YouTube connection. Upload as private first |

## Where this differs from the skill

The skill also expects a person to approve the voice test, the style image, the look frame with the camera plan, the animatic, the opening and each later part. With two approvals, automatic checks and an AI review have to cover those stops.

That is the biggest quality risk. A sensible trial is to keep all the skill's stops for the first two or three videos, record every note given, and remove a stop only once the checks catch the same problems.

The skill also forbids merging the look frame, animatic and final picture stops, even for a one-shot film. The factory needs its own instructions that replace that rule.

## Licence question about Modal

The pack's licence speaks of "your own computers" and does not mention cloud services. **Ask the seller before using Modal regularly.**

## Rules to keep

- Set a spending limit per video before any paid voice or image.
- Start from catalog places. New worlds cost the most time.
- Run one final render at a time on each machine.
- Keep the pack out of git, and out of anything other people can reach.
