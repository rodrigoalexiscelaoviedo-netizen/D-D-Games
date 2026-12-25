// Descarga modelos y texturas CC0 de Poly Haven. Uso: node scripts/3d/download.mjs <carpeta-temporal>
import fs from 'node:fs/promises';
import path from 'node:path';
import { MODELS, TEXTURES } from './lists.mjs';
const out = process.argv[2];
const get = async (u) => { const r = await fetch(u); if (!r.ok) throw new Error(`${r.status} ${u}`); return r; };
const save = async (u, f) => { try { await fs.access(f); return; } catch {} await fs.mkdir(path.dirname(f), { recursive: true }); await fs.writeFile(f, Buffer.from(await (await get(u)).arrayBuffer())); };
const jobs = [];
for (const m of MODELS) jobs.push(async () => { const g = (await (await get(`https://api.polyhaven.com/files/${m}`)).json()).gltf['1k'].gltf; const d = path.join(out, 'models', m); await save(g.url, path.join(d, `${m}.gltf`)); await Promise.all(Object.entries(g.include).map(([k, v]) => save(v.url, path.join(d, k)))); });
for (const t of TEXTURES) jobs.push(async () => { const j = await (await get(`https://api.polyhaven.com/files/${t}`)).json(); const pick = { diff: j.Diffuse, nor: j.nor_gl, arm: j.arm }; await Promise.all(Object.entries(pick).map(([k, v]) => save(v['1k'].jpg.url, path.join(out, 'tex', `${t}_${k}.jpg`)))); });
let i = 0; const errs = [];
await Promise.all(Array.from({ length: 8 }, async () => { while (i < jobs.length) { const n = i++; try { await jobs[n](); } catch (e) { errs.push([...MODELS, ...TEXTURES][n] + ': ' + e.message); } } }));
console.log('listo', jobs.length, 'errores:', errs);
