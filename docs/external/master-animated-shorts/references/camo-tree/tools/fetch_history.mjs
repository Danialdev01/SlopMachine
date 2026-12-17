// Download the latest ElevenLabs speech-history takes that match this script (no new generation, no credits).
// Usage: node tools/fetch_history.mjs ../voice [count]
import fs from 'node:fs';
import path from 'node:path';
const envPath = path.resolve(import.meta.dirname, '../.env');
const KEY = fs.readFileSync(envPath, 'utf8').match(/ELEVENLABS_API_KEY\s*=\s*"?([^"\s]+)/)?.[1];
if (!KEY) { console.error('No ELEVENLABS_API_KEY in', envPath); process.exit(1); }
const [outDir, count = '6'] = process.argv.slice(2);
const h = await fetch(`https://api.elevenlabs.io/v1/history?page_size=${count}`, { headers: { 'xi-api-key': KEY } });
if (!h.ok) { console.error(h.status, (await h.text()).slice(0, 300)); process.exit(1); }
const items = (await h.json()).history.filter((x) => (x.text ?? '').includes('safest room in Berlin'));
console.log('matching takes:', items.length);
for (const it of items) {
  const out = path.join(outDir, `history_${it.history_item_id}.mp3`);
  if (fs.existsSync(out)) { console.log('have', out); continue; }
  const a = await fetch(`https://api.elevenlabs.io/v1/history/${it.history_item_id}/audio`, { headers: { 'xi-api-key': KEY } });
  if (!a.ok) { console.error('audio', it.history_item_id, a.status); continue; }
  fs.writeFileSync(out, Buffer.from(await a.arrayBuffer()));
  console.log('wrote', out, new Date(it.date_unix * 1000).toISOString(), it.model_id);
}
