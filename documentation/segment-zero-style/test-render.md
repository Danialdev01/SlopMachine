# Test render on our Linux server

Tested on 2026-12-23 with version 1.2.1 of the skill.

## Result

**The engine works on Linux, but this server is far too slow to make videos.** It has no graphics card, so the processor draws everything.

## The server

Six processor cores, 11.7 GB of memory, no graphics card. Debian 12, Chromium 156, Node 26, Python 3.11, ffmpeg 5.1.

## What was tested

| Test | Result |
|---|---|
| Setup checker | Nothing missing, 6 warnings. The main ones are Linux and having less than 16 GB of memory |
| Simple 2-second graphics test | Passed: 60 frames at 0.35 s each |
| Demo scene, quarter size | Drew correctly: 11–27 s per frame |
| Demo scene, preview quality, 3 stills | Drew correctly: 32–69 s per frame. Passed the skill's look check |
| Demo scene, final quality | Works, but one frame took 881 s (almost 15 minutes) |
| 4.6-second demo, preview quality | Stopped by choice after the first second: 30 frames, 29 s per frame, correct picture. The rest would not have changed the conclusion |

At quarter size and preview quality, the first frame of each run was the slowest. Loading the demo scene took about 50 seconds at preview quality and 127 seconds at final quality.

These times are slightly high, because small background jobs ran at the same time. For about 90 seconds of the final-quality frame, a second render was also running by mistake. The processor was already 97–99% busy, so running several renders at once here would not help.

## What a 60-second video would take

A 60-second video has 1,800 frames.

| Where | Quality | Time | Basis |
|---|---|---|---|
| This server | Preview | About 14–15 hours | Measured over 30 frames |
| This server | Final | About 18 days | One measured frame, so a rough figure |
| Your own Mac or PC with a good graphics card | Final | About 15–60 minutes | Estimate from the skill's figures |
| Rented graphics card (L4) | Final | About 30–90 minutes, roughly $0.40–$1.90 | Estimate, not tested. Needs a provider that allows graphics on its cards |

## Changes needed for Linux

- `scripts/chromium-soft.sh` starts Chromium with software graphics and without its sandbox, which this container does not allow.
- `render.mjs` needs `--allow-soft`.
- At final quality the scene takes longer to load than the 2 minutes `render.mjs` allows. `scripts/sz-probe.mjs` has no such limit.
- No file in the pack was changed.

## Recommendation

**The owner has decided to use only Modal for now.** This server never renders videos. It can still do the research, scripts, voice, sound, scheduling and publishing.

[Modal's documentation](https://modal.com/docs/guide/gpu) says graphics is not enabled on its GPUs by default, and points Enterprise customers to support. This probably explains why Chromium failed to start on a T4 card in the earlier version of this project, but that is not proven. L4 cards also never became available then.

So the app works in this order:

1. **Test GPU graphics on Modal first.** Render a few demo frames, then check the picture, the graphics card name and the seconds per frame.
2. **If it works,** use Modal's GPUs for previews and final videos.
3. **If it fails,** render previews on Modal's ordinary processors. Final quality waits.

| 60-second video on Modal's ordinary processors | Very rough cost |
|---|---|
| Preview quality | $7 |
| Final quality | $220 |

Both costs are estimates, not tested.

**The fallback is your own computer or another GPU provider.** An Apple silicon Mac or a PC with a dedicated graphics card should be fast enough, costs nothing extra, and is what the skill supports. For a rented machine, the AWS `g6.xlarge` with an NVIDIA L4 card was about $0.81 an hour when checked.

To test a fallback machine, render the 4.6-second demo at final quality on it:

```bash
node tools/render.mjs engine/index.html --q "s=2&mb=6&mbmax=32&sh=.7" --out qc/demo/demo.mp4
```

It prints the graphics card and the seconds per frame. At 2 seconds or less, a 60-second video takes about an hour.

## Where the pictures are

They stay on this server in `workspace/sz-test/qc/` and are not in git: `smoke/` has the stills. Only the first second of the demo exists, in `demo/parts/p1.mp4`.

## Sources

- [AWS g6.xlarge price](https://instances.vantage.sh/aws/ec2/g6.xlarge?region=us-east-1)
- [Modal GPU documentation](https://modal.com/docs/guide/gpu)
- [Modal prices](https://modal.com/pricing)
- [Chrome graphics on Linux servers](https://developer.chrome.com/blog/supercharge-web-ai-testing)
