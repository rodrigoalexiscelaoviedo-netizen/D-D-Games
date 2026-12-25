// Carga y caché de modelos, animaciones y texturas del mundo 3D (public/3d).

import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import * as BufferGeometryUtils from 'three/examples/jsm/utils/BufferGeometryUtils.js';

export type Quality = 'low' | 'medium' | 'high';

const BASE = '/3d/';
const manager = new THREE.LoadingManager();
const gltfLoader = new GLTFLoader(manager).setMeshoptDecoder(MeshoptDecoder);
const texLoader = new THREE.TextureLoader(manager);

const progress = new Set<(p: number) => void>();
manager.onProgress = (_u, done, total) => progress.forEach((f) => f(total ? done / total : 1));
export const onLoadProgress = (f: (p: number) => void) => { progress.add(f); return () => { progress.delete(f); }; };

const cached = <T,>(make: (key: string) => Promise<T>) => {
  const all = new Map<string, Promise<T>>();
  return (key: string): Promise<T> => {
    let p = all.get(key);
    if (!p) {
      p = make(key);
      all.set(key, p);
      // Un fallo de red no queda guardado: el próximo intento vuelve a descargar.
      p.catch(() => all.delete(key));
    }
    return p;
  };
};

export const loadModel = cached<GLTF>((name) => gltfLoader.loadAsync(`${BASE}${name}.glb`));

interface ClipData { name: string; dur: number; tracks: [bone: string, kind: 'q' | 'p', frames: number, offset: number][] }

const animsOnce = cached<Map<string, THREE.AnimationClip>>(async () => {
  const get = async (f: string) => { const r = await fetch(BASE + f); if (!r.ok) throw new Error(`No se pudo cargar ${f}`); return r; };
  const [index, bin] = await Promise.all([get('anims.json').then((r) => r.json() as Promise<ClipData[]>), get('anims.bin').then((r) => r.arrayBuffer())]);
  return new Map(index.map((c) => {
    const tracks = c.tracks.map(([bone, kind, frames, offset]) => {
      const times = frames === 1 ? [0] : Array.from({ length: frames }, (_, i) => (i / (frames - 1)) * c.dur);
      if (kind === 'p') return new THREE.VectorKeyframeTrack(`${bone}.position`, times, new Float32Array(bin, offset, frames * 3));
      const raw = new Int16Array(bin, offset, frames * 4);
      return new THREE.QuaternionKeyframeTrack(`${bone}.quaternion`, times, Float32Array.from(raw, (v) => v / 32767));
    });
    return [c.name, new THREE.AnimationClip(c.name, c.dur, tracks)];
  }));
});
export const loadAnims = () => animsOnce('anims');

export type SurfaceName =
  | 'monastery_stone_floor' | 'wood_floor_worn' | 'forrest_ground_01' | 'brown_mud_leaves_01' | 'rock_ground_02' | 'old_mosaic_floor'
  | 'castle_brick_07' | 'rock_wall_10' | 'medieval_wood' | 'plastered_stone_wall' | 'thatch_roof_angled' | 'bark_brown_02' | 'cobblestone_floor_08';

export interface Surface { map: THREE.Texture; normalMap: THREE.Texture; arm: THREE.Texture }
export const loadSurface = cached<Surface>(async (name) => {
  const [map, normalMap, arm] = await Promise.all(['diff', 'nor', 'arm'].map((k) => texLoader.loadAsync(`${BASE}tex/${name}_${k}.webp`)));
  for (const t of [map, normalMap, arm]) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; }
  map.colorSpace = THREE.SRGBColorSpace;
  return { map, normalMap, arm };
});

/** UV en metros según la cara dominante: la textura no se estira en ninguna pieza. */
export function planarUV(source: THREE.BufferGeometry, metres = 2): THREE.BufferGeometry {
  const g = source.index ? source.toNonIndexed() : source;
  const p = g.getAttribute('position');
  const uv = new Float32Array(p.count * 2);
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  for (let i = 0; i < p.count; i += 3) {
    a.fromBufferAttribute(p, i); b.fromBufferAttribute(p, i + 1); c.fromBufferAttribute(p, i + 2);
    const n = b.clone().sub(a).cross(c.clone().sub(a));
    const ax = Math.abs(n.x), ay = Math.abs(n.y), az = Math.abs(n.z);
    [a, b, c].forEach((v, k) => {
      const [u, w] = ay >= ax && ay >= az ? [v.x, v.z] : ax >= az ? [v.z, v.y] : [v.x, v.y];
      uv[(i + k) * 2] = u / metres;
      uv[(i + k) * 2 + 1] = w / metres;
    });
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return g;
}

/** Une piezas ya ubicadas en una sola malla (menos llamadas de dibujo). */
export function mergeParts(parts: THREE.BufferGeometry[], metres = 2): THREE.BufferGeometry {
  const list = parts.map((g) => {
    const u = planarUV(g, metres);
    for (const k of Object.keys(u.attributes)) if (!['position', 'normal', 'uv'].includes(k)) u.deleteAttribute(k);
    return u;
  });
  const out = BufferGeometryUtils.mergeGeometries(list);
  if (!out) throw new Error('No se pudieron unir las piezas');
  return out;
}

export const at = (g: THREE.BufferGeometry, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0) =>
  g.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(1, 1, 1)));
export const box = (w: number, h: number, d: number) => new THREE.BoxGeometry(w, h, d);
export const cyl = (r1: number, r2: number, h: number, n = 14) => new THREE.CylinderGeometry(r1, r2, h, n);

/** Azar repetible: el mismo lugar se ve igual en todos los dispositivos. */
export const seededRandom = (seed: number) => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
export const hashText = (s: string) => [...s].reduce((h, c) => Math.imul(h ^ c.charCodeAt(0), 16777619), 2166136261) >>> 0;

const fract = (n: number) => n - Math.floor(n);
const h3 = (x: number, y: number, z: number) => fract(Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453);
export function noise3(x: number, y: number, z: number): number {
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z);
  const s = (t: number) => t * t * (3 - 2 * t);
  const u = s(x - xi), v = s(y - yi), w = s(z - zi);
  const l = THREE.MathUtils.lerp;
  const f = (k: number) => l(l(h3(xi, yi, zi + k), h3(xi + 1, yi, zi + k), u), l(h3(xi, yi + 1, zi + k), h3(xi + 1, yi + 1, zi + k), u), v);
  return l(f(0), f(1), w) * 2 - 1;
}
