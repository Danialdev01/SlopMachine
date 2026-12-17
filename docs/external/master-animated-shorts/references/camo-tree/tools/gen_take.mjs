// One ElevenLabs take with character timestamps. Usage: node tools/gen_take.mjs ../voice/script_directed.txt ../voice/take_v1
// Optional adapter. Reads ELEVENLABS_API_KEY and ELEVENLABS_VOICE_ID from the .env in the project root. Refuses to overwrite an existing take, so a rerun never charges twice by accident.
import fs from 'node:fs';
import path from 'node:path';
const envPath = path.resolve(import.meta.dirname, '../.env');
const env = fs.readFileSync(envPath, 'utf8');
const KEY = env.match(/ELEVENLABS_API_KEY\s*=\s*"?([^"\s]+)/)?.[1];
if (!KEY) { console.error('No ELEVENLABS_API_KEY in', envPath); process.exit(1); }
const VOICE = env.match(/ELEVENLABS_VOICE_ID\s*=\s*"?([^"\s]+)/)?.[1];
if (!VOICE) { console.error('No ELEVENLABS_VOICE_ID in', envPath, '(the voice from brand.json)'); process.exit(1); }
const [inp, out, model = 'eleven_v3'] = process.argv.slice(2);
if (fs.existsSync(out + '.mp3')) { console.log('exists, refusing to regenerate'); process.exit(1); }
const text = fs.readFileSync(inp, 'utf8').replace(/\r?\n/g, ' ');
const r = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${VOICE}/with-timestamps?output_format=mp3_44100_128`, {
  method: 'POST', headers: { 'xi-api-key': KEY, 'Content-Type': 'application/json' },
  body: JSON.stringify({ text, model_id: model, voice_settings: { stability: 0.5, similarity_boost: 0.75 } }),
});
if (!r.ok) { console.error(r.status, (await r.text()).slice(0, 500)); process.exit(1); }
const j = await r.json();
fs.writeFileSync(out + '.mp3', Buffer.from(j.audio_base64, 'base64'));
delete j.audio_base64;
fs.writeFileSync(out + '_align.json', JSON.stringify(j));
console.log('ok', j.alignment?.characters?.length, j.alignment?.character_end_times_seconds?.at(-1));
