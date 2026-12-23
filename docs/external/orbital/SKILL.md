---
name: orbital
description: Remix the Orbital 3D short featuring five flying CRT televisions, a satellite slalom and a transforming astronaut. Use to edit the screen text, animation, timing, audio or MP4 exports of this Three.js project.
---

# Orbital

Copy the contents of assets into a working folder. Open Preview.html in a desktop browser with WebGL 2 for offline playback. Use the timeline to inspect a pose. The export adds temporal sampling, depth of field and smoother edges.

## Write for the screens

Edit words.json in the working folder. Write five short words for the opening, three questions and a punch line, then four beats for the astronaut. A vertical bar breaks a label onto two lines. Keep action on one line. The final keyword must have four letters, one per TV. Compare the copy in the first shot and the ending before rendering.

## Direct the camera

In film.js edit tvSet for the cabinets, flight for the opening and slalom for the pass through the ice rings. The first shot pulls out at 1.65 seconds. The satellite pass starts at 2.52 seconds. In astronaut the spotlight, lens and speakers attach to the wrists. The camera circles the jet pack at 6.5 seconds and catches the first TV again at 12.7. Preserve the final camera position if you want to loop. Calculate poses from time so that scrubbing backward gives the same frame.

## Preview and render

With Node.js 24, npm, desktop Chrome and FFmpeg on the path, run `npm ci --ignore-scripts` in the working folder. CHROME_PATH may point to a custom Chrome executable. Run `npm run preview` to rebuild Preview.html, then `npm run check` to inspect six frames. To replace the sound, put your own 12.7-second mix in music.mp3 before rebuilding. To regenerate score.wav, run synth.py with Python 3, NumPy and FFmpeg.

- Make a vertical draft with `node render.mjs 360 2 film draft`.
- Render at 1080 × 1920 with `npm run render`.
- For 1920 × 1080 set the environment variable WIDE to 1 and run `node render.mjs 1920 16 film wide`.

Use a fresh output name for revisions. Check 381 frames, 30 fps and stereo audio. Review the first words, the astronaut's tools and the four-letter ending in the intended aspect ratio. Return the MP4 and the rebuilt offline preview.
