# Local HyperFrames worker

The Laravel bridge is off by default. Set `HYPERFRAMES_ENABLED=true` only on hosts provisioned for offline rendering. This switch has no effect on the original 12 s HTML fixture. See [queue settings](#queue-settings) before starting the queue worker. The same worker can run on [Modal](../modal/README.md) instead of this server.

Use a non-root Linux user, Landlock ABI 3 or later, libseccomp2, Python 3 at `/usr/bin/python3`, Node 22.24.0 at `/usr/local/bin/node`, Chromium at `/usr/lib/chromium/chromium`, FFmpeg and ffprobe. See the Dockerfile for native package pins. Install the worker dependencies from the lockfile at provisioning time with `npm --prefix workers/hyperframes ci --ignore-scripts`. The renderer uses a local font, speech synthesizer and original SVG compositions. No account credentials or external media are required.

Run from the project root after installing the Laravel and worker dependencies.

```sh
npm --prefix workers/hyperframes test
python3 -I workers/hyperframes/tests/limits.py
npm --prefix workers/hyperframes run matrix
HYPERFRAMES_MATRIX=1 php artisan test --filter='HyperFramesContractTest|StoryboardTest'
```

The matrix renders five 15 s videos, including two silent generative takes that must have identical MP4 hashes. It also compares randomly sought frames to sequential playback before encoding. Hashes are only comparable on the same build and platform. The Laravel tests exercise private ingestion and replay in isolated test storage. For a separate image check, build the worker directory as `studio-hyperframes:0.10.40` and run `sh tests/image.sh` from that directory.

For each attempt the bridge sends a validated manifest and single-use signing secret through stdin. The supervisor bounds resources, then the launcher checks the read and network barriers before starting Node. Run only through the supervisor. A failed isolation check stops the job. The bridge validates the result signature, fence, authorization, file hashes and stream properties before accepting private media, then removes the attempt directory.

## Shorts production

The local workflow adapts short caption phrases and pre-render safe-area review from
[Claude Shorts Skills](https://github.com/fahniazz/claude-shorts-skills). In voiced template previews
and scheduled masters, the worker locks the scene audio first, splits narration into up to three
words per cue (one in word mode), and estimates cue boundaries from speech activity in the final PCM.
This is local timing estimation. It does not perform word-level forced alignment.

Before encoding, Chromium checks every planned caption at its render position. The signed report
records the text and frame interval painted in the video. Laravel verifies that the track preserves all
narration and fits the shot boundaries. Scheduled masters export the same track as private WebVTT
and include it in manual delivery packages. Drafts continue to export scene-level cues.

This integration uses the existing original studio compositions and HyperFrames. The upstream
Remotion and Minecraft engines, and the After Effects green-screen export, are outside this integration.

## Build `hf-0.10.40-v4`

New renders use build v3. The worker still accepts v1 and v2 manifests, with their earlier mix and one picture per scene.

**Pictures.** The manifest lists when the picture changes inside each scene. The studio aims for a new picture every 2 to 4 seconds (`Storyboards::VISUAL_MS`) and reports scenes that fall outside that range as suggestions.

**Cartoon motion.** The character holds still, pulls back slightly, moves quickly and then holds the new pose. The timing is 10, 8 and 5 frames at 30 fps, set in `compositions/cartoon.mjs`. There is no constant sway. During a hold, only the mouth follows the voice and the eyes blink.

**Loudness.** `src/audio.mjs` masters the whole voice track to -14 LUFS. The worker then measures the finished MP4 and stops the job unless the voice is within 1 LU of -14 and the true peak is at or below -1 dBTP. Laravel checks the signed figures again. Any music must sit 15 to 19 LU below the voice. No music source is connected yet, so current videos have no music and that part of the rule has nothing to measure. A template that requires licensed music is refused.

**Voices.** A template uses local narration, ElevenLabs or silence. ElevenLabs audio is bought and fitted to each scene by Laravel (`App\Services\External\ElevenLabs`). The worker receives finished PCM with its SHA-256 digest and never sees the key. Enable it with `ELEVENLABS_ENABLED=true`, a saved connection in AI providers and paid work turned on in Settings. `ELEVENLABS_MONTHLY_CHARACTERS` caps new narration.

**Stalled browser.** Chromium's compositor can stop answering under heavy load. A call that takes over a minute gets a fresh browser, which paints the same frame, up to four browsers per job. `node --test workers/hyperframes/tests/stall.test.mjs` freezes a browser and checks the frames stay identical.

## Queue settings

A render job may run for 1840 seconds, whether it renders here or on Modal. Start the queue worker with a higher timeout, and make the retry interval higher again. If it is lower, a second worker can pick up a job that is still running.

```sh
DB_QUEUE_RETRY_AFTER=1960   # in .env; the default is 90
php artisan queue:work --queue=workflows,probes,analysis,default,renders --timeout=1900
```
