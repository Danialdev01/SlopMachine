// List the latest ElevenLabs history items (date, model, voice, first words). Usage: node tools/list_history.mjs [count]
import fs from 'node:fs';
import path from 'node:path';
const KEY = fs.readFileSync(path.resolve(import.meta.dirname, '../.env'), 'utf8').match(/ELEVENLABS_API_KEY\s*=\s*"?([^"\s]+)/)?.[1];
const r = await fetch(`https://api.elevenlabs.io/v1/history?page_size=${process.argv[2] ?? 10}`, { headers: { 'xi-api-key': KEY } });
const j = await r.json();
if (!r.ok) { console.log(r.status, JSON.stringify(j).slice(0, 300)); process.exit(1); }
console.log('items', j.history.length);
for (const x of j.history) console.log(new Date(x.date_unix * 1000).toISOString(), x.model_id, x.voice_id, x.history_item_id, (x.text ?? '').slice(0, 60));
