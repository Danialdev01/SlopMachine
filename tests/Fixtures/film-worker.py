import hashlib, json, os, subprocess, sys
r = json.load(sys.stdin)
if os.environ.get('APP_KEY') or os.listdir('.') not in ([], ['line-0.mp3']): sys.exit('Error: not isolated')
if r['film']['title'] == 'Break': sys.exit('Error: scene failed')
if r.get('backend') == 'explainer':
    # Stands in for the explainer-video engine: the scene must come with the request, and BROKEN fails like a page error.
    if not os.path.isfile(os.path.join(r['kit'], 'core/runtime/stage.js')) or len(r.get('scene') or '') < 50: sys.exit('Error: no scene or engine')
    if 'BROKEN' in r['scene']: sys.exit('Error: At 1.20 s: ReferenceError: BROKEN is not defined')
sha = lambda f: hashlib.sha256(open(f, 'rb').read()).hexdigest()
def jpg(name): subprocess.run(['/usr/bin/ffmpeg', '-v', 'error', '-f', 'lavfi', '-i', 'color=c=red:s=54x96', '-frames:v', '1', name], check=True)
if r['mode'] == 'stills':
    out = []
    for i in r['only']:
        jpg(f'shot-{i}.jpg')
        out.append({'shot': i, 'file': f'shot-{i}.jpg', 'sha256': sha(f'shot-{i}.jpg')})
    print(json.dumps({'ok': True, 'files': out}))
else:
    jpg('cover.jpg')
    subprocess.run(['/usr/bin/ffmpeg', '-v', 'error', '-f', 'lavfi', '-i', 'color=c=red:s=54x96:d=1', '-pix_fmt', 'yuv420p', 'film.mp4'], check=True)
    print(json.dumps({'ok': True, 'video': 'film.mp4', 'cover': 'cover.jpg', 'sha256': sha('film.mp4'), 'cover_sha256': sha('cover.jpg'), 'duration_ms': 1000, 'frames': 25, 'loudness': {'lufs': -14, 'true_peak': -1.5}}))
