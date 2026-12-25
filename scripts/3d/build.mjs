// Convierte las fuentes CC0 en modelos web livianos (public/3d).
// Uso: node scripts/3d/build.mjs <people|anims|props|tex> <carpeta-temporal>
import fs from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { dedup, prune, weld, simplify, resample, textureCompress, meshopt, mergeDocuments, unpartition, join, flatten } from '@gltf-transform/functions';
import { MeshoptEncoder, MeshoptDecoder, MeshoptSimplifier } from 'meshoptimizer';
import { MODELS, TEXTURES } from './lists.mjs';

const [what, tmp] = process.argv.slice(2);
const OUT = path.resolve('public/3d');
await Promise.all([MeshoptEncoder.ready, MeshoptDecoder.ready, MeshoptSimplifier.ready]);
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder });
const Q = path.join(tmp, 'q');
const OUTFIT = path.join(Q, 'quaternius-fantasy-outfits/Modular Character Outfits - Fantasy[Standard]/Exports/glTF (Godot-Unreal)/Outfits');
const BASE = path.join(Q, 'quaternius-base-characters/Universal Base Characters[Standard]/Base Characters/Godot - UE');
const HAIR = path.join(Q, 'quaternius-base-characters/Universal Base Characters[Standard]/Hairstyles/Rigged to Head Bone/glTF (Godot -Unreal)');
const kb = async (f) => `${path.basename(f)} ${((await fs.stat(f)).size / 1024) | 0} KB`;
const write = async (doc, name) => { const f = path.join(OUT, name); await fs.mkdir(path.dirname(f), { recursive: true }); await io.write(f, doc); console.log(await kb(f)); };

/** Copia del cuerpo que conserva solo la cabeza y el cuello (para usar con un atuendo encima). */
function extractHead(doc, bodyNode) {
  const skin = bodyNode.getSkin();
  const names = skin.listJoints().map((j) => j.getName());
  const isHead = names.map((n) => /^(Head|neck_01)/i.test(n));
  const mesh = doc.createMesh('Head');
  for (const p of bodyNode.getMesh().listPrimitives()) {
    const J = p.getAttribute('JOINTS_0'), W = p.getAttribute('WEIGHTS_0'), I = p.getIndices();
    const hw = new Float32Array(J.getCount());
    for (let v = 0; v < hw.length; v++) { const j = J.getElement(v, []), w = W.getElement(v, []); let s = 0; for (let k = 0; k < 4; k++) if (isHead[j[k]]) s += w[k]; hw[v] = s; }
    const src = I.getArray(), keep = [];
    for (let t = 0; t < src.length; t += 3) if (Math.max(hw[src[t]], hw[src[t + 1]], hw[src[t + 2]]) > 0.3) keep.push(src[t], src[t + 1], src[t + 2]);
    const np = p.clone();
    // Vértices propios: así "prune" puede descartar los que no se usan.
    const remap = new Map(); const order = [];
    const idx = new Uint16Array(keep.map((v) => { if (!remap.has(v)) { remap.set(v, order.length); order.push(v); } return remap.get(v); }));
    for (const sem of p.listSemantics()) { const a = p.getAttribute(sem); const n = a.getElementSize(); const Arr = a.getArray().constructor; const d = new Arr(order.length * n); const el = []; order.forEach((v, i) => { for (let k = 0; k < n; k++) d[i * n + k] = a.getArray()[v * n + k]; }); void el; np.setAttribute(sem, a.clone().setArray(d)); }
    np.setIndices(I.clone().setArray(idx));
    mesh.addPrimitive(np);
  }
  const node = doc.createNode('Head').setMesh(mesh).setSkin(skin);
  bodyNode.getParentNode().addChild(node);
}

async function people(sex) {
  const S = sex === 'm' ? 'Male' : 'Female';
  const doc = await io.read(path.join(BASE, `Superhero_${S}_FullBody.gltf`));
  const root = doc.getRoot();
  const scene = root.listScenes()[0];
  const body = root.listNodes().find((n) => n.getMesh() && /^super/i.test(n.getName())).setName('Body');
  const master = new Map(body.getSkin().listJoints().map((j) => [j.getName(), j]));
  const armature = body.getParentNode();
  extractHead(doc, body);
  const files = [path.join(OUTFIT, `${S}_Peasant.gltf`), path.join(OUTFIT, `${S}_Ranger.gltf`), ...(sex === 'm' ? ['Hair_Beard', 'Hair_Buzzed', 'Hair_SimpleParted', 'Hair_Long'] : ['Hair_Buns', 'Hair_BuzzedFemale', 'Hair_Long', 'Hair_SimpleParted']).map((h) => path.join(HAIR, `${h}.gltf`))];
  for (const f of files) {
    const other = await io.read(f);
    const map = mergeDocuments(doc, other);
    const os = map.get(other.getRoot().listScenes()[0]);
    for (const on of other.getRoot().listNodes().filter((n) => n.getMesh())) {
      const n = map.get(on);
      const sk = n.getSkin();
      const js = sk.listJoints();
      js.forEach((j) => sk.removeJoint(j));
      js.forEach((j) => { const m = master.get(j.getName()); if (!m) throw new Error(`hueso ${j.getName()}`); sk.addJoint(m); });
      sk.setSkeleton(null);
      n.setName(n.getName().replace(/^(Male|Female)_/, ''));
      armature.addChild(n);
    }
    os.listChildren().forEach((c) => os.removeChild(c));
    os.dispose();
  }
  root.setDefaultScene(scene);
  await doc.transform(unpartition(), dedup(), prune({ keepLeaves: true }), weld(),
    simplify({ simplifier: MeshoptSimplifier, ratio: 0.72, error: 0.0008 }),
    textureCompress({ encoder: sharp, targetFormat: 'webp', resize: [1024, 1024], quality: 80, slots: /baseColor/ }),
    textureCompress({ encoder: sharp, targetFormat: 'webp', resize: [1024, 1024], quality: 76, slots: /normal/ }),
    textureCompress({ encoder: sharp, targetFormat: 'webp', resize: [512, 512], quality: 72, slots: /(occlusion|metallic)/ }),
    meshopt({ encoder: MeshoptEncoder, level: 'medium' }));
  await write(doc, `people_${sex}.glb`);
}

const CLIPS = {
  1: ['Idle_Loop', 'Idle_Talking_Loop', 'Idle_Torch_Loop', 'Interact', 'Walk_Loop', 'Jog_Fwd_Loop', 'Death01', 'Hit_Chest', 'Spell_Simple_Shoot', 'Spell_Simple_Idle_Loop', 'Sword_Attack', 'Sword_Idle', 'Sitting_Idle_Loop', 'PickUp_Table', 'Fixing_Kneeling', 'Crouch_Idle_Loop'],
  2: ['Chest_Open', 'Idle_FoldArms_Loop', 'Idle_Lantern_Loop', 'Sword_Regular_Combo', 'Sword_Heavy_Combo', 'Sword_Block', 'Zombie_Idle_Loop', 'Zombie_Walk_Fwd_Loop', 'Zombie_Scratch', 'OverhandThrow', 'Consume', 'Hit_Knockback'],
};
/**
 * Animaciones en un binario compacto: anims.json (índice) + anims.bin.
 * Rotaciones en int16 a 15 cuadros por segundo; los dedos guardan una sola pose por clip.
 */
async function anims() {
  const src = { 1: 'quaternius-ual/Universal Animation Library[Standard]/Unreal-Godot/UAL1_Standard.glb', 2: 'quaternius-ual2/Universal Animation Library 2[Standard]/Unreal-Godot/UAL2_Standard.glb' };
  const FPS = 15, chunks = [], clips = []; let off = 0;
  const push = (arr) => { const at = off; const buf = Buffer.from(arr.buffer, arr.byteOffset, arr.byteLength); chunks.push(buf); off += buf.length; const pad = (4 - (off % 4)) % 4; if (pad) { chunks.push(Buffer.alloc(pad)); off += pad; } return at; };
  const sample = (s, t, el) => { const T = s.getInput().getArray(), O = s.getOutput(); let i = 0; while (i < T.length - 2 && T[i + 1] < t) i++; const k = T.length < 2 ? 0 : Math.min(1, Math.max(0, (t - T[i]) / (T[i + 1] - T[i] || 1))); const A = O.getElement(i, []), B = O.getElement(Math.min(i + 1, T.length - 1), []); if (el === 4) { const d = A[0] * B[0] + A[1] * B[1] + A[2] * B[2] + A[3] * B[3]; if (d < 0) for (let e = 0; e < 4; e++) B[e] *= -1; } const r = A.map((v, e) => v + (B[e] - v) * k); if (el === 4) { const l = Math.hypot(...r); return r.map((v) => v / l); } return r; };
  for (const n of [1, 2]) {
    const doc = await io.read(path.join(Q, src[n]));
    for (const a of doc.getRoot().listAnimations()) {
      if (!CLIPS[n].includes(a.getName())) continue;
      const ch = a.listChannels(); const dur = Math.max(...ch.map((c) => { const t = c.getSampler().getInput().getArray(); return t[t.length - 1]; }));
      const frames = Math.max(2, Math.round(dur * FPS) + 1); const tracks = [];
      for (const c of ch) {
        const bone = c.getTargetNode().getName(), p = c.getTargetPath();
        if (p === 'scale' || /_leaf_/.test(bone) || (p === 'translation' && bone !== 'pelvis')) continue;
        const finger = /^(thumb|index|middle|ring|pinky|ball)_/.test(bone); const nf = finger ? 1 : frames; const el = p === 'rotation' ? 4 : 3;
        const out = p === 'rotation' ? new Int16Array(nf * 4) : new Float32Array(nf * 3);
        for (let f = 0; f < nf; f++) { const v = sample(c.getSampler(), nf === 1 ? 0 : (f / (nf - 1)) * dur, el); v.forEach((x, e) => { out[f * el + e] = el === 4 ? Math.round(x * 32767) : x; }); }
        tracks.push([bone, el === 4 ? 'q' : 'p', nf, push(out)]);
      }
      clips.push({ name: a.getName(), dur: +dur.toFixed(4), tracks });
    }
  }
  await fs.writeFile(path.join(OUT, 'anims.bin'), Buffer.concat(chunks)); await fs.writeFile(path.join(OUT, 'anims.json'), JSON.stringify(clips));
  await fs.rm(path.join(OUT, 'anims.glb'), { force: true });
  console.log(await kb(path.join(OUT, 'anims.bin')), await kb(path.join(OUT, 'anims.json')), clips.length, 'clips');
}

const BIG = new Set(['large_castle_door', 'gothic_statue', 'treasure_chest', 'street_rat', 'boulder_01']);
async function props() {
  await Promise.all(MODELS.map(async (m) => {
    const doc = await io.read(path.join(tmp, 'ph/models', m, `${m}.gltf`));
    const tris = doc.getRoot().listMeshes().flatMap((x) => x.listPrimitives()).reduce((a, p) => a + (p.getIndices()?.getCount() ?? 0) / 3, 0);
    const target = BIG.has(m) ? 9000 : 5000;
    const px = BIG.has(m) ? 1024 : 512;
    await doc.transform(dedup(), flatten(), join(), weld(), ...(tris > target ? [simplify({ simplifier: MeshoptSimplifier, ratio: target / tris, error: 0.02 })] : []),
      textureCompress({ encoder: sharp, targetFormat: 'webp', resize: [px, px], quality: 78 }), prune(), meshopt({ encoder: MeshoptEncoder, level: 'medium' }));
    await write(doc, `props/${m}.glb`);
  }));
  const w = await io.read(path.join(tmp, 'wolf.glb'));
  await w.transform(resample(), dedup(), prune(), meshopt({ encoder: MeshoptEncoder, level: 'medium' }));
  await write(w, 'props/wolf.glb');
  console.log('lobo:', w.getRoot().listAnimations().map((a) => a.getName()).join(' '));
}

async function tex() {
  await fs.mkdir(path.join(OUT, 'tex'), { recursive: true });
  await Promise.all(TEXTURES.flatMap((t) => ['diff', 'nor', 'arm'].map(async (k) => {
    const f = path.join(OUT, 'tex', `${t}_${k}.webp`);
    await sharp(path.join(tmp, 'ph/tex', `${t}_${k}.jpg`)).resize(k === 'arm' ? 512 : 1024).webp({ quality: k === 'nor' ? 78 : 74 }).toFile(f);
  })));
  console.log('texturas', TEXTURES.length * 3);
}

if (what === 'people') await Promise.all([people('m'), people('f')]);
if (what === 'anims') await anims();
if (what === 'props') await props();
if (what === 'tex') await tex();
