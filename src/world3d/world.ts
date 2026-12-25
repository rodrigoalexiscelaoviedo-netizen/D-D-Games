// Construye un lugar en 3D a partir de su mapa: suelos, paredes, muebles, árboles,
// casas, agua, fuego, cielo y luces. Todo sale del mismo dato que usa el mapa 2D.

import * as THREE from 'three';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { FeatureKind, FloorKind, MapFeature } from '../content/modules/types';
import type { Place } from './places';
import { CELL, type Layout, idx, inside } from './layout';
import { type Quality, type Surface, type SurfaceName, at, box, cyl, hashText, loadModel, loadSurface, mergeParts, noise3, planarUV, seededRandom } from './assets';

export interface World {
  group: THREE.Group;
  /** Vigas y techos que estorban en la vista desde arriba. */
  roof: THREE.Group;
  /** Casillas con algo alto que tapa la cámara. */
  tall: boolean[];
  sun: THREE.DirectionalLight;
  update(time: number, dt: number, focus: THREE.Vector3): void;
  dispose(): void;
}

const FLOOR: Record<FloorKind, { tex: SurfaceName; metres: number; color?: string }> = {
  stone: { tex: 'monastery_stone_floor', metres: 3 }, wood: { tex: 'wood_floor_worn', metres: 2.6 }, grass: { tex: 'forrest_ground_01', metres: 3.4 },
  dirt: { tex: 'brown_mud_leaves_01', metres: 3 }, water: { tex: 'rock_ground_02', metres: 3, color: '#5f7272' }, cave: { tex: 'rock_ground_02', metres: 3.2 }, tile: { tex: 'old_mosaic_floor', metres: 2.6 },
};
const WALL: Record<Place['mood']['wall'], { tex: SurfaceName; metres: number }> = {
  brick: { tex: 'castle_brick_07', metres: 2.6 }, rock: { tex: 'rock_wall_10', metres: 3.6 }, wood: { tex: 'medieval_wood', metres: 2.4 }, plaster: { tex: 'plastered_stone_wall', metres: 3 },
};
const TALL: ReadonlySet<FeatureKind> = new Set(['house', 'tower', 'pillar', 'bookshelf', 'tent']);
const MODELS: Partial<Record<FeatureKind, string[]>> = {
  barrel: ['wine_barrel_01'], crate: ['wooden_crate_02'], table: ['wooden_table_02', 'wooden_stool_01', 'brass_candleholders', 'brass_goblets', 'book_encyclopedia_set_01'], door: ['large_castle_door'],
  rock: ['boulder_01'], rubble: ['boulder_01'], altar: ['brass_candleholders'], fire: ['stone_fire_pit'], bed: ['GothicBed_01'], chest: ['treasure_chest'], statue: ['gothic_statue'],
  bookshelf: ['wooden_bookshelf_worn'], well: ['wooden_bucket_01'], bar: ['wine_bottles_01', 'brass_goblets'], wagon: ['wooden_crate_02', 'wine_barrel_01'], tent: ['wooden_lantern_01'],
};

const canvasTexture = (w: number, h: number, draw: (c: CanvasRenderingContext2D) => void, srgb = true) => {
  const el = document.createElement('canvas'); el.width = w; el.height = h;
  draw(el.getContext('2d')!);
  const t = new THREE.CanvasTexture(el);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
};

/** Rama de conífera dibujada con agujas. */
const branchTexture = () => canvasTexture(256, 256, (c) => {
  const r = seededRandom(7);
  c.lineCap = 'round';
  const twig = (x: number, y: number, a: number, len: number, w: number, depth: number) => {
    const ex = x + Math.cos(a) * len, ey = y + Math.sin(a) * len;
    c.strokeStyle = '#3d2d1e'; c.lineWidth = w; c.beginPath(); c.moveTo(x, y); c.lineTo(ex, ey); c.stroke();
    const n = Math.floor(len / 2.3);
    for (let i = 2; i < n; i++) for (const s of [-1, 1]) {
      const t = i / n, px = x + (ex - x) * t, py = y + (ey - y) * t, na = a + s * (0.65 + r() * 0.35), nl = (depth ? 15 : 12) * (1 - t * 0.35) * (0.8 + r() * 0.4);
      const g = 70 + r() * 62; c.strokeStyle = `rgb(${g * 0.72},${g},${g * 0.64})`; c.lineWidth = 1.9;
      c.beginPath(); c.moveTo(px, py); c.lineTo(px + Math.cos(na) * nl, py + Math.sin(na) * nl); c.stroke();
    }
    if (depth) for (let i = 1; i < 9; i++) { const t = i / 9; for (const s of [-1, 1]) twig(x + (ex - x) * t, y + (ey - y) * t, a + s * 0.75, len * 0.44 * (1 - t * 0.62), 2, 0); }
  };
  twig(128, 252, -Math.PI / 2, 236, 5, 1);
});
/** Lomo de libro: cuero claro (lo tiñe cada ejemplar) con nervios y filetes dorados. */
function spineTexture() {
  const c = document.createElement('canvas'); c.width = 32; c.height = 128;
  const g = c.getContext('2d')!;
  g.fillStyle = '#d8d0c4'; g.fillRect(0, 0, 32, 128);
  for (const y of [14, 40, 88, 112]) { g.fillStyle = '#8e867a'; g.fillRect(0, y + 4, 32, 2); g.fillStyle = '#fff6df'; g.fillRect(0, y, 32, 4); }
  g.fillStyle = '#fff0c4'; g.fillRect(6, 52, 20, 3); g.fillRect(9, 60, 14, 2); g.fillRect(6, 78, 20, 3);
  const e = g.createLinearGradient(0, 0, 32, 0); e.addColorStop(0, 'rgba(0,0,0,.45)'); e.addColorStop(0.3, 'rgba(0,0,0,0)'); e.addColorStop(0.7, 'rgba(0,0,0,0)'); e.addColorStop(1, 'rgba(0,0,0,.45)');
  g.fillStyle = e; g.fillRect(0, 0, 32, 128);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}

const grassTexture = () => canvasTexture(128, 128, (c) => {
  const r = seededRandom(3);
  for (let i = 0; i < 40; i++) {
    const x = 10 + r() * 108, h = 42 + r() * 78, lean = (r() - 0.5) * 46, g = 104 + r() * 72;
    c.fillStyle = `rgb(${g * 0.88},${g},${g * 0.5})`;
    c.beginPath(); c.moveTo(x - 1.9, 128); c.quadraticCurveTo(x + lean * 0.3, 128 - h * 0.6, x + lean, 128 - h); c.quadraticCurveTo(x + lean * 0.4 + 3, 128 - h * 0.5, x + 1.9, 128); c.fill();
  }
});
const leafTexture = () => canvasTexture(256, 256, (c) => {
  const r = seededRandom(11);
  for (let i = 0; i < 330; i++) {
    const a = r() * 7, d = Math.sqrt(r()) * 112, g = 62 + r() * 72;
    c.save(); c.translate(128 + Math.cos(a) * d, 128 + Math.sin(a) * d); c.rotate(r() * 7);
    c.fillStyle = `rgb(${g * 0.62},${g},${g * 0.36})`; c.beginPath(); c.ellipse(0, 0, 11, 4.6, 0, 0, 7); c.fill(); c.restore();
  }
});
const webTexture = () => canvasTexture(256, 256, (c) => {
  c.strokeStyle = 'rgba(235,238,245,.8)'; c.lineWidth = 1.3;
  for (let i = 0; i < 14; i++) { const a = (i / 14) * 6.283; c.beginPath(); c.moveTo(128, 128); c.lineTo(128 + Math.cos(a) * 126, 128 + Math.sin(a) * 126); c.stroke(); }
  for (let k = 1; k < 10; k++) { c.beginPath(); for (let i = 0; i <= 14; i++) { const a = (i / 14) * 6.283, d = k * 12.5; c.lineTo(128 + Math.cos(a) * d, 128 + Math.sin(a) * d); } c.stroke(); }
});
const waterNormals = () => {
  const n = 128, t = canvasTexture(n, n, (c) => {
    const im = c.createImageData(n, n), P = Math.PI * 2;
    const h = (x: number, y: number) => { const u = (x / n) * P, v = (y / n) * P; return Math.sin(u * 3 + v * 2) + Math.sin(u * 5 - v * 4 + 1) * 0.6 + Math.sin(u * 2 - v * 7 + 2) * 0.5 + Math.sin(u * 11 + v * 9) * 0.22 + Math.sin(-u * 13 + v * 6) * 0.2; };
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const dx = h(x + 1, y) - h(x - 1, y), dy = h(x, y + 1) - h(x, y - 1), i = (y * n + x) * 4; im.data[i] = 128 + dx * 120; im.data[i + 1] = 128 + dy * 120; im.data[i + 2] = 255; im.data[i + 3] = 255; }
    c.putImageData(im, 0, 0);
  }, false);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
};

const NOISE_GLSL = `
float h2(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float n2(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h2(i),h2(i+vec2(1,0)),f.x),mix(h2(i+vec2(0,1)),h2(i+vec2(1,1)),f.x),f.y);}
float fbm(vec2 p){float a=.5,s=0.;for(int i=0;i<4;i++){s+=a*n2(p);p=p*2.03+7.;a*=.5;}return s;}`;

export async function buildWorld(place: Place, l: Layout, quality: Quality): Promise<World> {
  const { mood, map } = place;
  const low = quality === 'low';
  const kinds = new Set(map.features.map((f) => f.kind));
  const floors = new Set(l.floor.filter((f): f is FloorKind => f !== null));
  const surfaces = new Set<SurfaceName>([...floors].map((f) => FLOOR[f].tex));
  if (mood.enclosed) surfaces.add(WALL[mood.wall].tex); else surfaces.add('forrest_ground_01').add('cobblestone_floor_08');
  surfaces.add('medieval_wood').add('castle_brick_07');
  if (kinds.has('house') || kinds.has('tower') || kinds.has('well')) surfaces.add('plastered_stone_wall').add('thatch_roof_angled');
  if (kinds.has('tree') || mood.forest || kinds.has('scarecrow')) surfaces.add('bark_brown_02');
  const names = new Set([...kinds].flatMap((k) => MODELS[k] ?? []));
  const [surfaceList, modelList] = await Promise.all([
    Promise.all([...surfaces].map(async (n) => [n, await loadSurface(n)] as const)),
    Promise.all([...names].map(async (n) => [n, (await loadModel(`props/${n}`)).scene] as const)),
  ]);
  const surf = new Map<string, Surface>(surfaceList);
  const models = new Map<string, THREE.Object3D>(modelList);

  const group = new THREE.Group();
  const roof = new THREE.Group();
  group.add(roof);
  const trash: { dispose(): void }[] = [];
  const keep = <T extends { dispose(): void }>(x: T): T => { trash.push(x); return x; };
  const rnd = seededRandom(hashText(place.id));
  const W = l.cols * CELL, D = l.rows * CELL;

  const matCache = new Map<string, THREE.MeshStandardMaterial>();
  const mat = (name: SurfaceName, opt: { color?: string; vertex?: boolean; side?: THREE.Side; rough?: number } = {}) => {
    const key = name + JSON.stringify(opt);
    let m = matCache.get(key);
    if (!m) {
      const s = surf.get(name)!;
      m = keep(new THREE.MeshStandardMaterial({ map: s.map, normalMap: s.normalMap, color: new THREE.Color(opt.color ?? '#ffffff').multiplyScalar(name === 'plastered_stone_wall' ? 2.3 : name === 'castle_brick_07' ? 1.35 : 1), roughness: opt.rough ?? 1, vertexColors: !!opt.vertex, side: opt.side ?? THREE.FrontSide }));
      if (!low) { m.roughnessMap = s.arm; m.aoMap = s.arm; m.aoMapIntensity = 0.85; }
      if (name === 'castle_brick_07') {
        // El ladrillo original es muy rojo: se lleva a piedra gris cálida.
        m.onBeforeCompile = (sh) => { sh.fragmentShader = sh.fragmentShader.replace('#include <map_fragment>', '#include <map_fragment>\n float lb = dot(diffuseColor.rgb, vec3(.42,.42,.16)); diffuseColor.rgb = mix(vec3(lb) * vec3(1.5,1.42,1.32), diffuseColor.rgb, .16);'); };
        m.customProgramCacheKey = () => 'piedra';
      }
      if (name === 'brown_mud_leaves_01') calm(m, 0.45, 'barro');
      matCache.set(key, m);
    }
    return m;
  };
  /** Baja el rojo de una textura sin perder su detalle. */
  function calm(m: THREE.Material, keepColor: number, id: string) {
    m.onBeforeCompile = (sh) => { sh.fragmentShader = sh.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>\n float lc = dot(diffuseColor.rgb, vec3(.42,.42,.16)); diffuseColor.rgb = mix(vec3(lc) * vec3(1.12,1.06,.95), diffuseColor.rgb, ${keepColor.toFixed(2)});`); };
    m.customProgramCacheKey = () => id;
  }
  models.get('boulder_01')?.traverse((o) => { const x = o as THREE.Mesh; if (x.isMesh) { const c = keep((x.material as THREE.MeshStandardMaterial).clone()); calm(c, 0.18, 'roca'); x.material = c; } });
  models.get('wooden_table_02')?.traverse((o) => { const x = o as THREE.Mesh; if (x.isMesh) { const c = keep((x.material as THREE.MeshStandardMaterial).clone()); calm(c, 0.4, 'mesa'); c.color.multiplyScalar(0.8); x.material = c; } });
  const plain = (color: string, roughness = 0.8, metalness = 0) => {
    const key = `c${color}${roughness}${metalness}`;
    let m = matCache.get(key);
    if (!m) { m = keep(new THREE.MeshStandardMaterial({ color, roughness, metalness })); matCache.set(key, m); }
    return m;
  };
  const mesh = (g: THREE.BufferGeometry, m: THREE.Material, parent: THREE.Object3D = group, cast = true) => {
    const o = new THREE.Mesh(keep(g), m); o.castShadow = cast; o.receiveShadow = true; parent.add(o); return o;
  };

  // ── Luces: muchos fuegos, pocas luces reales que se mudan a los más cercanos ─────────
  const emitters: { pos: THREE.Vector3; color: THREE.Color; power: number; reach: number }[] = [];
  const flames: THREE.Vector4[] = [];
  const fireAt = (x: number, y: number, z: number, size: number, power = 1, light = true) => {
    flames.push(new THREE.Vector4(x, y, z, size));
    if (light) emitters.push({ pos: new THREE.Vector3(x, y + size * 0.5, z), color: new THREE.Color(mood.torch), power: 16 * power, reach: 11 });
  };

  const solid = (x: number, y: number) => !inside(l, { x, y }) || l.floor[y * l.cols + x] === null;
  /** Sombra suave junto a paredes y muebles, horneada en los vértices. */
  const occlusion = (px: number, pz: number) => {
    let k = 1;
    const cx = Math.floor(px / CELL), cy = Math.floor(pz / CELL);
    for (let y = cy - 1; y <= cy + 1; y++) for (let x = cx - 1; x <= cx + 1; x++) {
      const hard = mood.enclosed && solid(x, y), soft = inside(l, { x, y }) && l.blocked[idx(l, { x, y })];
      if (!hard && !soft) continue;
      const dx = Math.max(x * CELL - px, 0, px - (x + 1) * CELL), dz = Math.max(y * CELL - pz, 0, pz - (y + 1) * CELL);
      const d = Math.hypot(dx, dz);
      k = Math.min(k, hard ? 0.42 + Math.min(1, d / 1.1) * 0.58 : 0.58 + Math.min(1, d / 0.6) * 0.42);
    }
    return k;
  };

  // ── Suelo ────────────────────────────────────────────────────────────────────────────
  const floorGeometry = (cells: { x: number; y: number }[], metres: number, bump: number) => {
    const n = low ? 3 : 5, pos: number[] = [], uv: number[] = [], col: number[] = [], nor: number[] = [];
    const v = (x: number, z: number) => {
      const y = bump ? noise3(x * 0.8, 0, z * 0.8) * bump : 0;
      const o = occlusion(x, z) * (0.86 + noise3(x * 0.35, 3, z * 0.35) * 0.2);
      pos.push(x, y, z); uv.push(x / metres, z / metres); col.push(o, o, o); nor.push(0, 1, 0);
    };
    for (const c of cells) for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
      const x0 = (c.x + i / n) * CELL, x1 = (c.x + (i + 1) / n) * CELL, z0 = (c.y + j / n) * CELL, z1 = (c.y + (j + 1) / n) * CELL;
      v(x0, z0); v(x0, z1); v(x1, z1); v(x0, z0); v(x1, z1); v(x1, z0);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    return g;
  };
  const cellsOf = (k: FloorKind) => l.floor.flatMap((f, i) => (f === k ? [{ x: i % l.cols, y: Math.floor(i / l.cols) }] : []));

  /** Máscara con bordes irregulares para fundir caminos y agua con el pasto. */
  const maskFor = (cells: { x: number; y: number }[], ragged: number) => {
    const px = 10, m = 2, w = (l.cols + m * 2) * px, h = (l.rows + m * 2) * px;
    const set = new Set(cells.map((c) => idx(l, c)));
    const dist = (x: number, y: number) => {
      let d = 9;
      const cx = Math.floor(x), cy = Math.floor(y);
      for (let j = cy - 2; j <= cy + 2; j++) for (let i = cx - 2; i <= cx + 2; i++) {
        const cl = { x: Math.min(l.cols - 1, Math.max(0, i)), y: Math.min(l.rows - 1, Math.max(0, j)) };
        if (!set.has(idx(l, cl))) continue;
        d = Math.min(d, Math.hypot(Math.max(i - x, 0, x - i - 1), Math.max(j - y, 0, y - j - 1)));
      }
      return d;
    };
    const t = keep(canvasTexture(w, h, (c) => {
      const im = c.createImageData(w, h);
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const X = x / px - m, Y = y / px - m;
        const d = dist(X, Y) + noise3(X * 1.7, 1, Y * 1.7) * ragged;
        const a = Math.round(255 * THREE.MathUtils.clamp(1 - (d - 0.02) / 0.45, 0, 1)), i = (y * w + x) * 4;
        im.data[i] = im.data[i + 1] = im.data[i + 2] = a; im.data[i + 3] = 255;
      }
      c.putImageData(im, 0, 0);
    }, false));
    t.flipY = false;
    return { t, x: -m * CELL, z: -m * CELL, w: (l.cols + m * 2) * CELL, d: (l.rows + m * 2) * CELL };
  };
  const overlay = (cells: { x: number; y: number }[], ragged: number, y: number, metres: number) => {
    const m = maskFor(cells, ragged);
    const g = new THREE.PlaneGeometry(m.w, m.d).rotateX(-Math.PI / 2).translate(m.x + m.w / 2, y, m.z + m.d / 2);
    const p = g.getAttribute('position'), uv = g.getAttribute('uv'), uv1 = new Float32Array(p.count * 2);
    for (let i = 0; i < p.count; i++) { uv.setXY(i, p.getX(i) / metres, p.getZ(i) / metres); uv1[i * 2] = (p.getX(i) - m.x) / m.w; uv1[i * 2 + 1] = (p.getZ(i) - m.z) / m.d; }
    g.setAttribute('uv1', new THREE.BufferAttribute(uv1, 2));
    m.t.channel = 1;
    return { g, alpha: m.t };
  };

  const updates: ((t: number, dt: number, focus: THREE.Vector3) => void)[] = [];
  const waterMat = (alphaMap: THREE.Texture | null) => {
    const n = keep(waterNormals());
    n.repeat.set(1, 1);
    updates.push((t) => { n.offset.set(t * 0.02, t * 0.033); });
    return keep(new THREE.MeshStandardMaterial({ color: mood.enclosed ? '#0d2224' : '#2b4a4c', roughness: 0.16, metalness: 0.1, normalMap: n, normalScale: new THREE.Vector2(0.16, 0.16), transparent: true, opacity: 0.86, alphaMap, depthWrite: false }));
  };

  // Altura del terreno fuera de la zona de juego.
  const edge = (x: number, z: number) => Math.hypot(Math.max(-x, 0, x - W), Math.max(-z, 0, z - D));
  const ground = (x: number, z: number) => {
    const d = edge(x, z);
    if (d < 2) return 0;
    const k = THREE.MathUtils.smoothstep(d, 2, 30);
    return k * (5 + noise3(x * 0.05, 0, z * 0.05) * 5.5) + THREE.MathUtils.smoothstep(d, 34, 74) * (13 + noise3(x * 0.028, 4, z * 0.028) * 15) + noise3(x * 0.3, 8, z * 0.3) * 0.28 * k;
  };

  if (mood.enclosed) {
    for (const k of floors) mesh(floorGeometry(cellsOf(k), FLOOR[k].metres, k === 'cave' || k === 'dirt' ? 0.05 : 0), mat(FLOOR[k].tex, { vertex: true, color: FLOOR[k].color }), group, false);
    if (floors.has('water')) {
      const g = floorGeometry(cellsOf('water'), 5.2, 0); g.translate(0, 0.07, 0);
      const w = mesh(g, waterMat(null), group, false); w.renderOrder = 2;
    }
  } else {
    const n = low ? 70 : 120, size = Math.max(W, D) + 190;
    const g = new THREE.PlaneGeometry(size, size, n, n).rotateX(-Math.PI / 2).translate(W / 2, 0, D / 2);
    const p = g.getAttribute('position'), uv = g.getAttribute('uv'), col = new Float32Array(p.count * 3);
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), z = p.getZ(i), h = ground(x, z);
      p.setY(i, h - 0.02); uv.setXY(i, x / 3.4, z / 3.4);
      const v = 0.82 + noise3(x * 0.12, 5, z * 0.12) * 0.3, rock = THREE.MathUtils.smoothstep(h, 12, 26);
      col[i * 3] = v * (0.86 + rock * 0.3); col[i * 3 + 1] = v * (1.02 + rock * 0.1); col[i * 3 + 2] = v * (0.74 + rock * 0.5);
    }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.computeVertexNormals();
    mesh(g, mat('forrest_ground_01', { vertex: true }), group, false);
    let order = 1;
    for (const k of floors) {
      if (k === 'grass' || k === map.outside) continue;
      const water = k === 'water', tex: SurfaceName = k === 'stone' ? 'cobblestone_floor_08' : FLOOR[k].tex;
      const { g: og, alpha } = overlay(cellsOf(k), k === 'stone' || k === 'wood' ? 0.18 : 0.55, 0.012 * order, water ? 5.2 : 3);
      if (!surf.has(tex)) surf.set(tex, await loadSurface(tex));
      let m: THREE.Material;
      if (water) m = waterMat(alpha);
      else { const src = mat(tex), b = src.clone(); b.onBeforeCompile = src.onBeforeCompile; b.customProgramCacheKey = src.customProgramCacheKey; b.alphaMap = alpha; b.transparent = true; b.polygonOffset = true; b.polygonOffsetFactor = -order; b.depthWrite = false; m = keep(b); }
      const o = mesh(og, m, group, false); o.renderOrder = order++;
    }
  }

  // ── Paredes, techo y antorchas ───────────────────────────────────────────────────────
  const edges: { x: number; z: number; nx: number; nz: number; cx: number; cy: number }[] = [];
  if (mood.enclosed) {
    for (let y = 0; y < l.rows; y++) for (let x = 0; x < l.cols; x++) {
      if (solid(x, y)) continue;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (solid(x + dx, y + dy)) edges.push({ x: (x + 0.5 + dx / 2) * CELL, z: (y + 0.5 + dy / 2) * CELL, nx: -dx, nz: -dy, cx: x, cy: y });
    }
    const H = mood.wallHeight, rocky = mood.wall === 'rock', spec = WALL[mood.wall];
    const nu = rocky ? 5 : 3, nv = Math.round(H / (rocky ? 0.34 : 0.6)), pos: number[] = [], uv: number[] = [], col: number[] = [];
    // En cada esquina las dos paredes se corren igual: si no, se abre una grieta entre ellas.
    const lean = new Map<string, [number, number]>(), ck = (x: number, z: number) => `${Math.round(x / CELL)},${Math.round(z / CELL)}`;
    for (const e of edges) for (const t of [-0.5, 0.5]) { const k = ck(e.x + e.nz * t * CELL, e.z - e.nx * t * CELL), n = lean.get(k) ?? [0, 0]; lean.set(k, [n[0] + e.nx, n[1] + e.nz]); }
    const point = (e: (typeof edges)[number], u: number, v: number) => {
      const s = (u - 0.5) * CELL; let x = e.x + e.nz * s, y = v * H, z = e.z - e.nx * s;
      const tu = (e.nx ? z : x) / spec.metres, end = u === 0 || u === 1 ? lean.get(ck(x, z))! : [e.nx, e.nz], inX = Math.sign(end[0]), inZ = Math.sign(end[1]);
      if (rocky) {
        const a = 0.34 * (0.35 + Math.sin(v * Math.PI) * 0.65);
        const ox = noise3(x * 0.9, y * 0.8, z * 0.9) * a + noise3(x * 2.6, y * 2.4, z * 2.6) * 0.09, oz = noise3(x * 0.9 + 40, y * 0.8, z * 0.9) * a + noise3(x * 2.6 + 9, y * 2.4, z * 2.6) * 0.09;
        x += ox; z += oz;
        // La roca se cierra hacia arriba como una bóveda.
        x += inX * v * v * 0.42; z += inZ * v * v * 0.42;
      }
      pos.push(x, y, z); uv.push(tu, y / spec.metres);
      const shade = (0.52 + Math.min(1, v * H / 1.2) * 0.48) * (1 - v * v * 0.42) * (0.9 + noise3(x * 0.6, y * 0.6, z * 0.6) * 0.16);
      col.push(shade, shade, shade);
    };
    for (const e of edges) for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) {
      const a = i / nu, b = (i + 1) / nu, c = j / nv, d = (j + 1) / nv;
      point(e, a, c); point(e, b, c); point(e, b, d); point(e, a, c); point(e, b, d); point(e, a, d);
    }
    let g: THREE.BufferGeometry = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    if (rocky) {
      // Normales suaves: se calculan sobre vértices unidos por posición y se devuelven a la malla con UV.
      const only = new THREE.BufferGeometry(); only.setAttribute('position', g.getAttribute('position').clone());
      const m = mergeVertices(only, 0.002); m.computeVertexNormals();
      const mi = m.index!, mn = m.getAttribute('normal'), nn = new Float32Array(pos.length);
      for (let i = 0; i < mi.count; i++) { const k = mi.getX(i); nn[i * 3] = mn.getX(k); nn[i * 3 + 1] = mn.getY(k); nn[i * 3 + 2] = mn.getZ(k); }
      g.setAttribute('normal', new THREE.BufferAttribute(nn, 3)); m.dispose(); only.dispose();
    } else g.computeVertexNormals();
    g = mergeVertices(g);
    mesh(g, mat(spec.tex, { vertex: true }), group, false);

    if (!rocky) {
      // Zócalo y columnas en las esquinas: rompen la pared plana.
      const trim: THREE.BufferGeometry[] = edges.map((e) => at(box(e.nx ? 0.14 : CELL, 0.34, e.nx ? CELL : 0.14), e.x + e.nx * 0.05, 0.17, e.z + e.nz * 0.05));
      const corner = new Set<string>();
      for (const e of edges) for (const s of [-1, 1]) {
        const x = e.x + (e.nz ? (s * CELL) / 2 : 0), z = e.z + (e.nx ? (s * CELL) / 2 : 0), k = `${x.toFixed(2)},${z.toFixed(2)}`;
        const across = edges.some((o) => (e.nx ? o.nz : o.nx) && Math.abs(o.x - x) + Math.abs(o.z - z) < CELL * 0.52);
        if (across && !corner.has(k)) { corner.add(k); trim.push(at(box(0.42, H, 0.42), x, H / 2, z), at(box(0.54, 0.4, 0.54), x, 0.2, z), at(box(0.54, 0.24, 0.54), x, H - 0.12, z)); }
      }
      mesh(mergeParts(trim, 2.2), mat(mood.wall === 'wood' || mood.wall === 'plaster' ? 'medieval_wood' : 'castle_brick_07', { color: mood.wall === 'wood' ? '#a08b78' : '#cfc8c0' }));
      if (!mood.stars) {
        const beams: THREE.BufferGeometry[] = [];
        for (let y = 0; y < l.rows; y += 2) {
          let from = -1;
          for (let x = 0; x <= l.cols; x++) { const open = x < l.cols && !solid(x, y); if (open && from < 0) from = x; if (!open && from >= 0) { beams.push(at(box((x - from) * CELL, 0.3, 0.26), ((from + x) / 2) * CELL, H - 0.17, (y + 0.5) * CELL)); from = -1; } }
        }
        if (beams.length) mesh(mergeParts(beams, 2), mat('medieval_wood', { color: '#8d7a69' }), roof, false);
      }
    }
    if (!mood.stars) {
      const all = l.floor.flatMap((f, i) => (f ? [{ x: i % l.cols, y: Math.floor(i / l.cols) }] : []));
      const cg = floorGeometry(all, spec.metres, 0); const p = cg.getAttribute('position'), nr = cg.getAttribute('normal');
      for (let i = 0; i < p.count; i++) { p.setY(i, H + (rocky ? noise3(p.getX(i) * 0.7, 9, p.getZ(i) * 0.7) * 0.55 : 0)); nr.setXYZ(i, 0, -1, 0); }
      // Se invierte el orden: el techo solo se ve desde adentro.
      for (let i = 0; i < p.count; i += 3) for (const a of [p, cg.getAttribute('uv'), cg.getAttribute('color')] as THREE.BufferAttribute[]) for (let k = 0; k < a.itemSize; k++) { const q = a.getComponent(i + 1, k); a.setComponent(i + 1, k, a.getComponent(i + 2, k)); a.setComponent(i + 2, k, q); }
      if (rocky) cg.computeVertexNormals();
      mesh(cg, mat(mood.wall === 'brick' || rocky ? spec.tex : 'medieval_wood', { vertex: true, color: '#8b8580' }), group, false);
    }
    if (mood.torches > 0) {
      const taken: THREE.Vector3[] = []; const gap = 3.2 + (1 - mood.torches) * 6;
      const iron: THREE.BufferGeometry[] = [], stick: THREE.BufferGeometry[] = [];
      const doors = map.features.filter((f) => f.kind === 'door' || f.kind === 'bookshelf');
      for (const e of [...edges].sort((a, b) => hashText(`${a.x}${a.z}`) - hashText(`${b.x}${b.z}`))) {
        const p = new THREE.Vector3(e.x, 2.05, e.z);
        if (taken.some((t) => t.distanceTo(p) < gap) || doors.some((d) => Math.abs(d.x - e.cx) + Math.abs(d.y - e.cy) < 1)) continue;
        taken.push(p);
        const o = rocky ? 0.42 : 0.2, x = e.x + e.nx * o, z = e.z + e.nz * o;
        iron.push(at(box(0.09, 0.3, 0.09), e.x + e.nx * (o - 0.14), 1.86, e.z + e.nz * (o - 0.14)), at(new THREE.TorusGeometry(0.055, 0.012, 6, 14), x, 1.98, z, Math.PI / 2));
        stick.push(at(cyl(0.045, 0.026, 0.5, 8), x, 1.92, z, e.nz * 0.22, 0, -e.nx * 0.22));
        fireAt(x + e.nx * 0.05, 2.14, z + e.nz * 0.05, 0.42, 0.9);
      }
      if (iron.length) { mesh(mergeParts(iron, 1), plain('#26221f', 0.5, 0.85)); mesh(mergeParts(stick, 0.6), mat('medieval_wood')); }
    }
  }

  // ── Muebles y construcciones ─────────────────────────────────────────────────────────
  const place3d = (name: string, x: number, y: number, z: number, scale: number | [number, number, number] = 1, ry = 0, rx = 0) => {
    const src = models.get(name);
    if (!src) return null;
    const o = src.clone(true);
    const s: [number, number, number] = Array.isArray(scale) ? scale : [scale, scale, scale];
    o.scale.set(...s); o.position.set(x, y, z); o.rotation.set(rx, ry, 0);
    o.traverse((c) => { c.castShadow = true; c.receiveShadow = true; });
    group.add(o);
    return o;
  };
  /** Pared más cercana a una casilla: los muebles se apoyan contra ella. */
  const wallOf = (f: MapFeature): [number, number] | null => {
    for (const [dx, dy] of [[0, -1], [-1, 0], [1, 0], [0, 1]]) { const x = f.x + (dx > 0 ? (f.w ?? 1) : dx), y = f.y + (dy > 0 ? (f.h ?? 1) : dy); if (mood.enclosed && solid(x, y)) return [dx, dy]; }
    return null;
  };
  const candles = (x: number, y: number, z: number, k = 0.55) => { place3d('brass_candleholders', x, y, z, k); fireAt(x + 0.4 * k, y + 0.8 * k, z, 0.1, 0.35); fireAt(x, y + 0.375 * k, z, 0.07, 0, false); };

  const house = (cx: number, cz: number, w: number, d: number, i: number) => {
    const base = 0.45, h = 2.7, pitch = 0.95, along = w >= d, span = along ? d : w, len = along ? w : d;
    const g = new THREE.Group(); g.position.set(cx, 0, cz); if (!along) g.rotation.y = Math.PI / 2; group.add(g);
    mesh(mergeParts([at(box(len, base, span), 0, base / 2, 0)], 2.2), mat('castle_brick_07', { color: '#bdb6ae' }), g);
    const rise = (span / 2) * pitch;
    const gable = new THREE.Shape(); gable.moveTo(-span / 2 + 0.1, 0); gable.lineTo(span / 2 - 0.1, 0); gable.lineTo(0, rise);
    mesh(mergeParts([at(box(len - 0.16, h, span - 0.16), 0, base + h / 2, 0), new THREE.ExtrudeGeometry(gable, { depth: len - 0.2, bevelEnabled: false }).translate(0, 0, -(len - 0.2) / 2).rotateY(Math.PI / 2).translate(0, base + h, 0)], 2.8),
      mat('plastered_stone_wall', { color: ['#f1e4cb', '#e3cdae', '#dcd6c8'][i % 3] }), g);
    const T: THREE.BufferGeometry[] = [];
    const bx = (x: number, y: number, z: number, a: number, b: number, c: number, rz = 0) => T.push(at(box(a, b, c), x, y, z, 0, 0, rz));
    for (const s of [-1, 1]) {
      const z = (s * span) / 2;
      const posts = Math.max(3, Math.round(len / 1.5) + 1);
      for (let k = 0; k < posts; k++) bx(-len / 2 + 0.09 + (k * (len - 0.18)) / (posts - 1), base + h / 2, z, 0.17, h, 0.17);
      for (const y of [0.08, h * 0.5, h - 0.08]) bx(0, base + y, z, len, 0.15, 0.14);
      bx(-len / 2 + (len - 0.18) / (posts - 1) / 2 + 0.09, base + h * 0.25, z, Math.hypot(1.2, 1.2), 0.12, 0.1, 0.78); bx(len / 2 - (len - 0.18) / (posts - 1) / 2 - 0.09, base + h * 0.25, z, Math.hypot(1.2, 1.2), 0.12, 0.1, -0.78);
      T.push(at(box(0.15, 0.15, span), (s * len) / 2, base + h - 0.08, 0), at(box(0.15, 0.15, span), (s * len) / 2, base + h / 2, 0), at(box(0.15, h + rise - 0.1, 0.15), (s * len) / 2, base + (h + rise) / 2, 0));
      T.push(at(box(0.15, Math.hypot(span / 2, rise), 0.15), (s * len) / 2, base + h + rise / 2, -span / 4, Math.atan2(span / 2, rise)), at(box(0.15, Math.hypot(span / 2, rise), 0.15), (s * len) / 2, base + h + rise / 2, span / 4, -Math.atan2(span / 2, rise)));
    }
    bx(0.2, base + 0.98, span / 2 + 0.05, 0.98, 1.98, 0.1); bx(-0.2, base + 0.98, -span / 2 - 0.05, 0.98, 1.98, 0.1);
    mesh(mergeParts(T, 1.4), mat('medieval_wood', { color: '#7b6552' }), g);
    mesh(mergeParts([at(box(0.8, 1.86, 0.08), 0.2, base + 0.92, span / 2 + 0.09), at(box(0.8, 1.86, 0.08), -0.2, base + 0.92, -span / 2 - 0.09)], 1), mat('medieval_wood', { color: '#4e3a2a' }), g);
    const night = !!mood.stars || mood.sun.intensity < 2.5;
    const glass = keep(new THREE.MeshStandardMaterial({ color: '#2a2420', roughness: 0.2, emissive: new THREE.Color('#ffa03c'), emissiveIntensity: night ? 2.1 : 0.12 }));
    for (const s of [-1, 1]) for (const x of [-len / 2 + 0.95, len / 2 - 0.95]) {
      mesh(at(box(0.62, 0.72, 0.05), x, base + h * 0.72, s * (span / 2 + 0.02)), glass, g, false);
      const bars = [at(box(0.74, 0.08, 0.12), x, base + h * 0.72 + 0.38, s * (span / 2 + 0.04)), at(box(0.82, 0.09, 0.2), x, base + h * 0.72 - 0.4, s * (span / 2 + 0.06)), at(box(0.04, 0.72, 0.07), x, base + h * 0.72, s * (span / 2 + 0.04)), at(box(0.62, 0.04, 0.07), x, base + h * 0.72, s * (span / 2 + 0.04))];
      mesh(mergeParts(bars, 1), mat('medieval_wood', { color: '#5a4636' }), g);
    }
    if (night) { g.updateMatrixWorld(true); const p = g.localToWorld(new THREE.Vector3(-len / 2 + 0.95, base + h * 0.7, span / 2 + 0.6)); emitters.push({ pos: p, color: new THREE.Color('#ff9a45'), power: 7, reach: 7 }); }
    const over = 0.45, slope = Math.hypot(span / 2 + over, (span / 2 + over) * pitch), ang = Math.atan(pitch);
    const R: THREE.BufferGeometry[] = [];
    for (const s of [-1, 1]) for (let k = 0; k < 3; k++) {
      // Tres capas de paja superpuestas.
      const sl = slope / 3 + 0.12, c = slope * (k + 0.5) / 3;
      R.push(at(box(len + over * 1.5, 0.2 + (k === 2 ? 0.06 : 0), sl), 0, base + h + rise + 0.12 - Math.sin(ang) * c + (2 - k) * 0.02, s * Math.cos(ang) * c, s * (ang + 0.05)));
    }
    R.push(at(cyl(0.19, 0.19, len + over * 1.6, 10), 0, base + h + rise + 0.14, 0, 0, 0, Math.PI / 2));
    mesh(mergeParts(R, 1.8), mat('thatch_roof_angled', { color: '#d5c3a0' }), g);
    mesh(mergeParts([at(box(0.7, rise + 1.5, 0.7), len / 2 - 0.9, base + h + rise / 2 + 0.3, -span * 0.2), at(box(0.86, 0.16, 0.86), len / 2 - 0.9, base + h + rise + 1.02, -span * 0.2)], 1.6), mat('castle_brick_07', { color: '#a49c94' }), g);
  };

  const tower = (cx: number, cz: number, r: number) => {
    const h = place.id === 'colina' ? 17 : r * 4.4, n = 28;
    mesh(mergeParts([at(cyl(r * 0.86, r, h, n), cx, h / 2, cz), at(cyl(r * 1.06, r * 1.12, 0.7, n), cx, 0.35, cz), at(cyl(r * 1.02, r * 0.86, 0.6, n), cx, h - 0.3, cz), ...Array.from({ length: 10 }, (_, i) => { const a = (i / 10) * 6.283; return at(box(r * 0.32, 0.7, 0.3), cx + Math.cos(a) * r * 0.95, h + 0.3, cz + Math.sin(a) * r * 0.95, 0, -a + Math.PI / 2); })], 2.6),
      mat('plastered_stone_wall', { color: '#d9d3c8' }));
    if (place.id === 'colina') {
      const c = new THREE.MeshBasicMaterial({ color: new THREE.Color('#7fb0ff').multiplyScalar(2.6), toneMapped: false }); keep(c);
      mesh(new THREE.OctahedronGeometry(1, 0).scale(0.7, 1.5, 0.7).translate(cx, h + 2.2, cz), c, group, false);
      emitters.push({ pos: new THREE.Vector3(cx - r - 1.5, 4, cz), color: new THREE.Color('#6fa4ff'), power: 60, reach: 22 });
    } else mesh(planarUV(new THREE.ConeGeometry(r * 1.22, r * 1.9, n).translate(cx, h + r * 0.95 + 0.35, cz), 1.8), mat('thatch_roof_angled', { color: '#8d7f74' }));
    const door = [at(box(1.1, 2.2, 0.16), 0, 1.1, 0)]; const dm = mesh(mergeParts(door, 1), mat('medieval_wood', { color: '#6a5442' })); dm.position.set(cx - r * 0.995, 0, cz); dm.rotation.y = -Math.PI / 2;
    const lit = keep(new THREE.MeshStandardMaterial({ color: '#1a1512', emissive: new THREE.Color(place.id === 'colina' ? '#7fb0ff' : '#ffa03c'), emissiveIntensity: mood.stars ? 1.8 : 0.1 }));
    for (let i = 0; i < 6; i++) { const a = i * 1.9 + 2.6, y = 3 + i * ((h - 4) / 6), rr = r * (1 - 0.14 * (y / h)) + 0.005; const o = mesh(box(0.3, 0.9, 0.06), lit, group, false); o.position.set(cx + Math.cos(a) * rr, y, cz + Math.sin(a) * rr); o.rotation.y = -a + Math.PI / 2; }
  };

  const crystal = (cx: number, cz: number, size: number) => {
    const m = keep(new THREE.MeshPhysicalMaterial({ color: '#5f86cf', emissive: new THREE.Color('#2f6ae8'), emissiveIntensity: 0.5, roughness: 0.16, metalness: 0.05, clearcoat: 1, clearcoatRoughness: 0.1, flatShading: true, vertexColors: true }));
    // El núcleo es más claro que las puntas: da profundidad sin transparencias.
    m.onBeforeCompile = (sh) => { 
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vCr;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvCr = position;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
        varying vec3 vCr;
        float h3(vec3 p){ p = fract(p * .3183 + .1); p *= 17.; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
        float n3(vec3 x){ vec3 i = floor(x), f = fract(x); f = f*f*(3.-2.*f);
          return mix(mix(mix(h3(i),h3(i+vec3(1,0,0)),f.x),mix(h3(i+vec3(0,1,0)),h3(i+vec3(1,1,0)),f.x),f.y),mix(mix(h3(i+vec3(0,0,1)),h3(i+vec3(1,0,1)),f.x),mix(h3(i+vec3(0,1,1)),h3(i+vec3(1,1,1)),f.x),f.y),f.z); }`)
        .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        vec3 vd = normalize(vViewPosition); float rim = pow(1. - abs(dot(vd, normal)), 2.2);
        // Vetas y nubes que se corren con la mirada: parecen estar dentro de la piedra.
        vec3 q = vCr - vd * .22; q.y *= .38; float fog = n3(q * 4.5) * .55 + n3(q * 13.) * .45; fog = smoothstep(.2, .85, fog);
        float vein = smoothstep(.014, 0., abs(n3(q * vec3(3.4, 2.2, 3.4) + 4.) - .5)) * n3(q * 6.);
        totalEmissiveRadiance *= vColor.r * (.05 + fog * fog * 1.15 + rim * 1.9);
        totalEmissiveRadiance += vec3(.55, .8, 1.) * vein * vColor.r * .3;
        diffuseColor.rgb *= .35 + fog * .8;`); };
    m.customProgramCacheKey = () => 'cristal3';
    const g = new THREE.Group(); g.position.set(cx, 0, cz); group.add(g);
    const parts: THREE.BufferGeometry[] = [];
    for (let k = 0; k < 11; k++) {
      const a = k * 2.4, rad = k ? 0.26 + rnd() * 0.34 : 0, h = (k ? 0.5 + rnd() * 1.05 : 2.35) * size, w = (k ? 0.1 + rnd() * 0.09 : 0.29) * size, lean = k ? 0.28 + rnd() * 0.32 : 0.05;
      const geo = mergeParts([new THREE.CylinderGeometry(w, w * 0.72, h * 0.74, 6, 1).translate(0, h * 0.37, 0), new THREE.CylinderGeometry(0.012, w, h * 0.26, 6, 1).translate(0, h * 0.87, 0)], 1);
      const q = geo.getAttribute('position'), c = new Float32Array(q.count * 3);
      for (let n = 0; n < q.count; n++) c.fill(0.45 + (q.getY(n) / h) * 0.75, n * 3, n * 3 + 3);
      geo.setAttribute('color', new THREE.BufferAttribute(c, 3));
      parts.push(at(geo, Math.cos(a) * rad * size, -0.04, Math.sin(a) * rad * size, Math.sin(a) * lean, k, -Math.cos(a) * lean));
    }
    for (const geo of parts) mesh(geo, m, g);
    emitters.push({ pos: new THREE.Vector3(cx, 1.6, cz), color: new THREE.Color('#5a94ff'), power: 34 * size, reach: 14 });
    updates.push((t) => { m.emissiveIntensity = 0.85 + Math.sin(t * 1.6) * 0.3; });
  };

  const trees: { x: number; z: number; s: number }[] = [];
  const bushes: { x: number; z: number; s: number }[] = [];
  const doorPairs = new Set<string>();
  const books: THREE.Matrix4[] = [], bookTint: THREE.Color[] = [];
  /** Llena una biblioteca: hileras desparejas, huecos, libros inclinados y pilas acostadas. */
  const fillShelf = (cx: number, cz: number, ry: number) => {
    const base = new THREE.Matrix4().compose(new THREE.Vector3(cx, 0, cz), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, ry, 0)), new THREE.Vector3(1, 1, 1));
    const covers = ['#6e2a22', '#3e2a1c', '#27402f', '#263650', '#7a5a2c', '#4a2038', '#59442f', '#8a7650', '#2c2a2b'];
    const put = (x: number, y: number, z: number, w: number, h: number, d: number, lean = 0) => {
      books.push(base.clone().multiply(new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, lean)), new THREE.Vector3(w, h, d))));
      bookTint.push(new THREE.Color(covers[Math.floor(rnd() * covers.length)]).multiplyScalar(1.5 + rnd() * 1.1));
    };
    [0.1, 0.385, 0.655, 0.955, 1.27].forEach((b, row) => {
      const y = b * 1.12 + 0.004, top = ([0.385, 0.655, 0.955, 1.27, 1.65][row] - b) * 1.12 - 0.05;
      let x = -0.6;
      while (x < 0.56) {
        const dice = rnd();
        if (dice < 0.1) { x += 0.06 + rnd() * 0.16; continue; }
        if (dice < 0.17 && x < 0.36) { let py = y; for (let k = 0; k < 2 + Math.floor(rnd() * 3); k++) { const t = 0.03 + rnd() * 0.025; if (py + t > y + top) break; put(x + 0.12, py + t / 2, 0.06 + rnd() * 0.03, 0.2 + rnd() * 0.04, t, 0.27); py += t; } x += 0.27; continue; }
        const w = 0.024 + rnd() * 0.034, h = Math.min(top, 0.17 + rnd() * 0.13), d = 0.2 + rnd() * 0.08, lean = rnd() < 0.08 ? 0.16 : 0;
        put(x + w / 2 + lean * h * 0.5, y + h / 2, 0.17 - d / 2 + rnd() * 0.02, w, h, d, -lean);
        x += w + 0.002 + lean * h;
      }
    });
  };

  map.features.forEach((f, i) => {
    const w = (f.w ?? 1) * CELL, d = (f.h ?? 1) * CELL, x = f.x * CELL + w / 2, z = f.y * CELL + d / 2, wall = wallOf(f), turn = rnd() * 6.283;
    const facing = wall ? Math.atan2(-wall[0], -wall[1]) : 0;
    switch (f.kind) {
      case 'pillar': {
        const H = mood.enclosed ? mood.wallHeight : 3.4;
        mesh(mergeParts([at(box(1.05, 0.3, 1.05), x, 0.15, z), at(cyl(0.44, 0.5, 0.22, 16), x, 0.41, z), at(cyl(0.34, 0.39, H - 1.05, 16), x, H / 2, z), at(cyl(0.52, 0.36, 0.3, 16), x, H - 0.4, z), at(box(1.05, 0.26, 1.05), x, H - 0.13, z)], 2), mat('castle_brick_07', { color: '#d2ccc4' }));
        break;
      }
      case 'barrel': place3d('wine_barrel_01', x, 0, z, 1.12, turn); break;
      case 'crate': place3d('wooden_crate_02', x, 0, z, [0.95, 1.5, 0.72], turn * 0.12 + Math.PI / 2); if (i % 2) place3d('wooden_crate_02', x + 0.08, 0.68, z, [0.62, 0.95, 0.5], turn); break;
      case 'table': {
        const long = w >= d; place3d('wooden_table_02', x, 0, z, [Math.max(w, d) / 1.25, 1, 1.25], long ? 0 : Math.PI / 2);
        candles(x, 0.8, z, 0.5);
        place3d('book_encyclopedia_set_01', x + (long ? 0.35 : 0), 0.8, z + (long ? 0.1 : 0.35), 0.62, turn);
        for (const s of [-1, 1]) place3d('wooden_stool_01', x + (long ? s * 0.35 : s * 0.85), 0, z + (long ? s * 0.8 : s * 0.3), 1.05, turn);
        break;
      }
      case 'door': {
        // Una puerta de dos casillas es una sola puerta grande.
        const k = `${f.x},${f.y}`; if (doorPairs.has(k)) break;
        const twin = map.features.find((o) => o !== f && o.kind === 'door' && Math.abs(o.x - f.x) + Math.abs(o.y - f.y) === 1);
        if (twin) doorPairs.add(`${twin.x},${twin.y}`);
        const mx = twin ? ((f.x + twin.x + 1) / 2) * CELL : x, mz = twin ? ((f.y + twin.y + 1) / 2) * CELL : z;
        if (wall) place3d('large_castle_door', mx + wall[0] * CELL * 0.43, 0, mz + wall[1] * CELL * 0.43, twin ? [1.35, 1.1, 1.2] : [0.85, 0.95, 1], facing);
        else {
          const h = solid(f.x - 1, f.y) || solid(f.x + 1, f.y);
          const fr = [at(box(0.24, 2.7, 0.3), -0.72, 1.35, 0), at(box(0.24, 2.7, 0.3), 0.72, 1.35, 0), at(box(1.7, 0.28, 0.32), 0, 2.72, 0)];
          const o = mesh(mergeParts(fr, 1.4), mat('medieval_wood', { color: '#7b6552' })); o.position.set(x, 0, z); o.rotation.y = h ? 0 : Math.PI / 2;
        }
        break;
      }
      case 'tree': trees.push({ x, z, s: 0.85 + rnd() * 0.4 }); break;
      case 'bush': bushes.push({ x, z, s: 0.9 + rnd() * 0.4 }); break;
      case 'rock': place3d('boulder_01', x, -0.12, z, (Math.min(w, d) / CELL) * (0.8 + rnd() * 0.25), turn); break;
      case 'rubble': for (let k = 0; k < 6; k++) place3d('boulder_01', x + (rnd() - 0.5) * 1.1, -0.03, z + (rnd() - 0.5) * 1.1, 0.1 + rnd() * 0.2, rnd() * 6, rnd()); break;
      case 'altar': {
        mesh(mergeParts([at(box(w * 0.86, 0.18, d * 0.86), x, 0.09, z), at(box(w * 0.66, 0.76, d * 0.7), x, 0.5, z), at(box(w * 0.82, 0.14, d * 0.84), x, 0.95, z)], 1.6), mat('castle_brick_07', { color: '#ded8cf' }));
        candles(x, 1.02, z + (d > w ? d * 0.22 : 0), 0.62);
        break;
      }
      case 'stairs': {
        const steps: THREE.BufferGeometry[] = [], dir = wall ?? [1, 0], n = 4, run = dir[0] ? w : d, wide = dir[0] ? d : w;
        for (let k = 0; k < n; k++) { const h = 0.17 * (k + 1), o = -run / 2 + ((k + 0.5) * run) / n; steps.push(at(dir[0] ? box(run / n, h, wide * 0.94) : box(wide * 0.94, h, run / n), x + dir[0] * o, h / 2, z + dir[1] * o)); }
        mesh(mergeParts(steps, 2), mat('castle_brick_07', { color: '#c4beb6' }));
        break;
      }
      case 'fire': place3d('stone_fire_pit', x, 0.18, z, 0.92, turn); mesh(mergeParts(Array.from({ length: 5 }, (_, k) => at(cyl(0.05, 0.06, 0.62, 7), x + Math.cos(k * 1.257) * 0.13, 0.24, z + Math.sin(k * 1.257) * 0.13, Math.sin(k * 1.257) * -0.75, 0, Math.cos(k * 1.257) * 0.75)), 0.7), mat('medieval_wood', { color: '#5a463a' })); fireAt(x, 0.22, z, 1.05, 2.1); break;
      case 'bed': place3d('GothicBed_01', x, 0, z, Math.min(1, Math.max(w, d) / 2.4), d >= w ? 0 : Math.PI / 2); break;
      case 'chest': place3d('treasure_chest', x, 0, z, 1, facing); break;
      case 'statue': mesh(mergeParts([at(box(1.1, 0.5, 1.1), x, 0.25, z), at(box(0.92, 0.14, 0.92), x, 0.57, z)], 1.5), mat('castle_brick_07')); place3d('gothic_statue', x, 0.64, z + 0.35, 1.05, facing); break;
      case 'bell': {
        const s = Math.min(w, d) / 2.2, pts = [[0.04, 0.95], [0.3, 0.92], [0.4, 0.72], [0.46, 0.4], [0.58, 0.12], [0.72, 0], [0.64, 0.02], [0.42, 0.4], [0.33, 0.72], [0, 0.82]].map(([a, b]) => new THREE.Vector2(a * s, b * 1.25 * s));
        const swing = new THREE.Group(); swing.position.set(x, 2.15 * s + 0.45, z); group.add(swing);
        const bz = plain('#8a6430', 0.36, 0.95); mesh(new THREE.LatheGeometry(pts, 36).translate(0, -1.22 * s, 0), bz, swing);
        const iron = plain('#17161a', 0.3, 0.9); mesh(new THREE.SphereGeometry(0.13 * s, 14, 10).translate(0, -1.24 * s, 0), iron, swing); mesh(cyl(0.025, 0.03, 0.9 * s, 8).translate(0, -0.75 * s, 0), iron, swing);
        const F: THREE.BufferGeometry[] = [at(box(2.3 * s, 0.22, 0.24), x, 2.3 * s + 0.45, z)];
        for (const q of [-1, 1]) for (const r of [-1, 1]) F.push(at(box(0.18, 2.4 * s + 0.5, 0.18), x + q * 1.02 * s, 1.2 * s + 0.2, z + r * 0.36 * s, r * -0.24));
        mesh(mergeParts(F, 1.4), mat('medieval_wood', { color: '#8d7a69' }));
        updates.push((t) => { swing.rotation.z = Math.sin(t * 1.4) * 0.05; });
        break;
      }
      case 'wagon': {
        const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = w >= d ? 0.08 : Math.PI / 2 + 0.08; group.add(g);
        const L = Math.max(w, d) * 0.72, B = 1.25, P: THREE.BufferGeometry[] = [at(box(L, 0.1, B), 0, 0.72, 0), at(box(1.5, 0.08, 0.08), L / 2 + 0.7, 0.55, 0.34, 0, 0, -0.16), at(box(1.5, 0.08, 0.08), L / 2 + 0.7, 0.55, -0.34, 0, 0, -0.16)];
        for (const s of [-1, 1]) { P.push(at(box(L, 0.4, 0.06), 0, 0.98, (s * B) / 2, s * 0.12)); for (let k = 0; k < 4; k++) P.push(at(box(0.07, 0.56, 0.09), -L / 2 + 0.1 + (k * (L - 0.2)) / 3, 1, s * (B / 2 + 0.04), s * 0.12)); }
        P.push(at(box(0.06, 0.4, B), -L / 2, 0.98, 0), at(cyl(0.05, 0.05, B + 0.5, 8), -L * 0.24, 0.52, 0, Math.PI / 2), at(cyl(0.05, 0.05, B + 0.5, 8), L * 0.28, 0.52, 0, Math.PI / 2));
        for (const s of [-1, 1]) for (const px of [-L * 0.24, L * 0.28]) { P.push(at(new THREE.TorusGeometry(0.47, 0.05, 7, 26), px, 0.52, s * (B / 2 + 0.2)), at(cyl(0.1, 0.1, 0.16, 10), px, 0.52, s * (B / 2 + 0.2), Math.PI / 2)); for (let k = 0; k < 4; k++) P.push(at(box(0.9, 0.05, 0.05), px, 0.52, s * (B / 2 + 0.2), 0, 0, (k * Math.PI) / 4)); }
        mesh(mergeParts(P, 1.2), mat('medieval_wood', { color: '#a8917c' }), g);
        for (const [n, px, k] of [['wooden_crate_02', -L * 0.25, 0.75], ['wine_barrel_01', L * 0.2, 0.7]] as const) { const o = place3d(n, 0, 0, 0, k); if (o) { g.add(o); o.position.set(px, 0.77, 0); } }
        break;
      }
      case 'tent': {
        const h = 2.2, L = Math.max(w, d) * 0.9, B = Math.min(w, d) * 0.92, g = new THREE.Group(); g.position.set(x, 0, z); if (d > w) g.rotation.y = Math.PI / 2; group.add(g);
        const P: number[] = []; const n = 12; const q = (u: number, v: number, s: number) => { const sag = Math.sin(u * Math.PI) * 0.16 + Math.sin(v * Math.PI) * 0.14; return [(u - 0.5) * L, h * (1 - v) - sag * (1 - v * 0.4), s * (B / 2) * v - s * Math.sin(v * Math.PI) * 0.1] as const; };
        for (const s of [-1, 1]) for (let a = 0; a < n; a++) for (let b = 0; b < n; b++) { const A = q(a / n, b / n, s), Bq = q((a + 1) / n, b / n, s), C = q((a + 1) / n, (b + 1) / n, s), E = q(a / n, (b + 1) / n, s); P.push(...A, ...Bq, ...C, ...A, ...C, ...E); }
        const tg = new THREE.BufferGeometry(); tg.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); tg.computeVertexNormals();
        const cloth = plain(['#a08a62', '#8b6a52', '#7f7a5c'][i % 3], 0.95); cloth.side = THREE.DoubleSide; mesh(tg, cloth, g);
        const back = new THREE.Shape(); back.moveTo(-B / 2, 0); back.lineTo(B / 2, 0); back.lineTo(0, h - 0.06); mesh(new THREE.ShapeGeometry(back).rotateY(Math.PI / 2).translate(-L / 2 + 0.05, 0, 0), cloth, g);
        mesh(mergeParts([at(cyl(0.04, 0.05, h + 0.3, 8), L / 2, h / 2, 0), at(cyl(0.04, 0.05, h + 0.3, 8), -L / 2, h / 2, 0), at(cyl(0.035, 0.035, L, 8), 0, h, 0, 0, 0, Math.PI / 2)], 1), mat('medieval_wood'), g);
        const o = place3d('wooden_lantern_01', 0, 0, 0, 0.7); if (o) { g.add(o); o.position.set(L / 2 + 0.05, 1.35, 0.22); g.updateMatrixWorld(true); const p = o.getWorldPosition(new THREE.Vector3()); emitters.push({ pos: p.add(new THREE.Vector3(0, 0.15, 0)), color: new THREE.Color('#ffb060'), power: 7, reach: 7 }); }
        break;
      }
      case 'bookshelf': {
        const n = Math.max(1, Math.round(Math.max(w, d) / 1.4)), dir = wall ?? [0, -1];
        for (let k = 0; k < n; k++) { const o = (k - (n - 1) / 2) * 1.4, sx = x + (dir[1] ? o : dir[0] * (w / 2 - 0.34)), sz = z + (dir[1] ? dir[1] * (d / 2 - 0.34) : o), ry = Math.atan2(-dir[0], -dir[1]); place3d('wooden_bookshelf_worn', sx, 0, sz, [1, 1.12, 1], ry); fillShelf(sx, sz, ry); }
        break;
      }
      case 'well': {
        const P: THREE.BufferGeometry[] = []; for (let r = 0; r < 4; r++) for (let k = 0; k < 14; k++) { const a = ((k + (r % 2) * 0.5) / 14) * 6.283; P.push(at(box(0.36, 0.215, 0.24), x + Math.cos(a) * 0.78, 0.11 + r * 0.22, z + Math.sin(a) * 0.78, 0, -a + Math.PI / 2)); }
        mesh(mergeParts(P, 1.4), mat('castle_brick_07', { color: '#d5cfc7' }));
        mesh(new THREE.CircleGeometry(0.7, 24).rotateX(-Math.PI / 2).translate(x, 0.34, z), plain('#05090b', 0.05, 0.3), group, false);
        mesh(mergeParts([at(box(0.14, 2.3, 0.14), x - 0.8, 1.15, z), at(box(0.14, 2.3, 0.14), x + 0.8, 1.15, z), at(cyl(0.07, 0.07, 1.6, 10), x, 1.75, z, 0, 0, Math.PI / 2), at(cyl(0.012, 0.012, 0.6, 5), x, 1.45, z)], 1.2), mat('medieval_wood', { color: '#8d7a69' }));
        mesh(mergeParts([at(box(2.2, 0.1, 1.05), x, 2.5, z - 0.4, -0.66), at(box(2.2, 0.1, 1.05), x, 2.5, z + 0.4, 0.66)], 1.5), mat('thatch_roof_angled', { color: '#cbb894' }));
        place3d('wooden_bucket_01', x, 0.92, z, 0.55);
        break;
      }
      case 'bar': {
        mesh(mergeParts([at(box(w * 0.96, 1, d * 0.6), x, 0.5, z), at(box(w, 0.09, d * 0.78), x, 1.05, z)], 1.6), mat('medieval_wood', { color: '#a8917c' }));
        for (let k = 0; k < Math.max(1, Math.round(Math.max(w, d) / 1.6)); k++) { const o = -Math.max(w, d) / 2 + 0.7 + k * 1.6; place3d(k % 2 ? 'brass_goblets' : 'wine_bottles_01', x + (w >= d ? o : 0), 1.1, z + (w >= d ? 0 : o), 0.75, turn); }
        break;
      }
      case 'telescope': {
        const g = new THREE.Group(); g.position.set(x, 0, z); g.scale.setScalar(Math.min(w, d) / 1.7); group.add(g);
        const br = plain('#b98a3e', 0.28, 0.95);
        mesh(mergeParts([0, 1, 2].map((k) => at(cyl(0.035, 0.05, 1.5, 8), Math.cos(k * 2.09) * 0.3, 0.7, Math.sin(k * 2.09) * 0.3, Math.sin(k * 2.09) * -0.4, 0, Math.cos(k * 2.09) * 0.4)), 1), mat('medieval_wood'), g);
        const tube = new THREE.Group(); tube.position.y = 1.5; tube.rotation.set(0.7, 0.6, 0); g.add(tube);
        for (const [r, L, o] of [[0.19, 1.1, 0.5], [0.145, 0.8, -0.35], [0.1, 0.4, -0.85]]) { mesh(cyl(r, r, L, 24).translate(0, o, 0), br, tube); mesh(new THREE.TorusGeometry(r, 0.02, 8, 26).rotateX(Math.PI / 2).translate(0, o + L / 2, 0), br, tube); }
        mesh(new THREE.TorusGeometry(0.8, 0.02, 8, 50).translate(0, 1.5, 0), br, g); mesh(new THREE.TorusGeometry(0.72, 0.016, 8, 50).rotateY(1.1).translate(0, 1.5, 0), br, g);
        break;
      }
      case 'coffin': mesh(mergeParts([at(box(w * 0.72, 0.62, d * 0.88), x, 0.31, z), at(box(w * 0.8, 0.16, d * 0.94), x, 0.71, z, 0, i % 3 ? 0 : 0.16), at(box(w * 0.5, 0.07, d * 0.7), x, 0.82, z, 0, i % 3 ? 0 : 0.16)], 1.6), mat('castle_brick_07', { color: '#c9c4bd' })); break;
      case 'web': { const t = keep(webTexture()); const m = keep(new THREE.MeshBasicMaterial({ map: t, transparent: true, side: THREE.DoubleSide, depthWrite: false, opacity: 0.5 })); const o = mesh(new THREE.PlaneGeometry(1.5, 1.5), m, group, false); o.position.set(x, 1.7, z); o.rotation.set(-0.3, turn, 0.3); break; }
      case 'house': house(x, z, w * 0.94, d * 0.94, i); break;
      case 'tower': tower(x, z, Math.min(w, d) * 0.47); break;
      case 'anvil': {
        const s = new THREE.Shape(); s.moveTo(-0.42, 0.34); s.lineTo(0.2, 0.34); s.quadraticCurveTo(0.42, 0.33, 0.58, 0.25); s.quadraticCurveTo(0.3, 0.2, 0.16, 0.13); s.lineTo(0.12, 0.06); s.lineTo(0.24, 0); s.lineTo(-0.24, 0); s.lineTo(-0.12, 0.08); s.lineTo(-0.16, 0.18); s.lineTo(-0.42, 0.22);
        mesh(new THREE.ExtrudeGeometry(s, { depth: 0.2, bevelEnabled: true, bevelSize: 0.015, bevelThickness: 0.015, bevelSegments: 2 }).translate(0, 0, -0.1).rotateY(0.5).translate(x, 0.56, z), plain('#4a4c52', 0.34, 0.95));
        mesh(mergeParts([at(cyl(0.33, 0.37, 0.56, 16), x, 0.28, z)], 1), mat('medieval_wood'));
        break;
      }
      case 'crystal': crystal(x, z, Math.max(0.55, Math.min(w, d) / 1.8)); break;
      case 'scarecrow': {
        const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = turn; group.add(g);
        mesh(mergeParts([at(cyl(0.06, 0.09, 3.2, 8), 0, 1.6, 0), at(cyl(0.045, 0.06, 1.3, 8), 0.5, 3.05, 0, 0, 0, 1.35)], 1), mat('bark_brown_02'), g);
        const doll = new THREE.Group(); doll.position.set(0.95, 3.12, 0); g.add(doll);
        const straw = plain('#a58d58', 1), rag = plain('#5b4a3a', 1), red = plain('#7c2f28', 1);
        mesh(cyl(0.008, 0.008, 0.7, 5).translate(0, -0.35, 0), straw, doll); mesh(new THREE.SphereGeometry(0.13, 14, 10).scale(1, 1.2, 1).translate(0, -0.82, 0), rag, doll); mesh(new THREE.TorusGeometry(0.075, 0.03, 7, 16).rotateX(1.57).translate(0, -0.95, 0), red, doll);
        mesh(new THREE.CapsuleGeometry(0.16, 0.42, 5, 12).translate(0, -1.32, 0), rag, doll); for (const s of [-1, 1]) { mesh(at(cyl(0.05, 0.075, 0.5, 7), s * 0.25, -1.25, 0, 0, 0, s * 0.5), rag, doll); mesh(at(cyl(0.055, 0.08, 0.58, 7), s * 0.09, -1.85, 0, 0, 0, s * 0.08), straw, doll); }
        updates.push((t) => { doll.rotation.set(Math.sin(t * 0.8 + i) * 0.06, Math.sin(t * 0.37 + i) * 0.4, Math.cos(t * 0.9 + i) * 0.07); });
        break;
      }
    }
  });

  if (books.length) {
    const o = new THREE.InstancedMesh(keep(new THREE.BoxGeometry(1, 1, 1)), keep(new THREE.MeshStandardMaterial({ map: keep(spineTexture()), roughness: 0.62 })), books.length);
    books.forEach((m, i) => { o.setMatrixAt(i, m); o.setColorAt(i, bookTint[i]); });
    o.castShadow = !low; o.receiveShadow = true; o.frustumCulled = false; group.add(o);
  }

  // ── Vegetación ───────────────────────────────────────────────────────────────────────
  const wind = { value: 0 };
  const sway = (m: THREE.MeshStandardMaterial, amount: number) => {
    m.onBeforeCompile = (s) => {
      s.uniforms.uTime = wind;
      s.vertexShader = `uniform float uTime;\n${s.vertexShader}`.replace('#include <begin_vertex>', `#include <begin_vertex>
        vec4 wp0 = instanceMatrix * vec4(position, 1.); float k0 = uv.y * ${amount.toFixed(3)};
        transformed.x += sin(uTime * 1.7 + wp0.x * .6 + wp0.z * .4) * k0; transformed.z += cos(uTime * 1.3 + wp0.z * .7) * k0 * .7;`);
      // Las hojas se iluminan igual de los dos lados: si no, la mitad del pasto se ve negra.
      s.fragmentShader = s.fragmentShader.replace('#include <normal_fragment_begin>', 'vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal;');
    };
    m.customProgramCacheKey = () => `sway${amount}`;
  };
  if (!mood.enclosed) {
    const n = Math.round((low ? 60 : quality === 'medium' ? 120 : 190) * (mood.forest ?? 0));
    for (let i = 0, tries = 0; i < n && tries < n * 6; tries++) {
      const a = rnd() * 6.283, r = 3.4 + rnd() ** 1.5 * 44, x = W / 2 + Math.cos(a) * (W / 2 + r), z = D / 2 + Math.sin(a) * (D / 2 + r), d = edge(x, z);
      if (d < 5.4 || trees.some((t) => Math.hypot(t.x - x, t.z - z) < 2.3)) continue;
      // El camino sigue despejado al salir del mapa.
      const c = { x: Math.min(l.cols - 1, Math.max(0, Math.floor(x / CELL))), y: Math.min(l.rows - 1, Math.max(0, Math.floor(z / CELL))) };
      if (d < 26 && l.floor[idx(l, c)] !== 'grass' && (x < 0 || x > W ? z > 0 && z < D : x > 0 && x < W)) continue;
      trees.push({ x, z, s: 0.8 + rnd() * 0.75 }); i++;
    }
  }
  if (trees.length) {
    const H = 9, trunk = planarUV(new THREE.CylinderGeometry(0.05, 0.27, H, 9, 5).translate(0, H / 2, 0), 1.2);
    const pos: number[] = [], uv: number[] = [], nor: number[] = [];
    const v3 = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
    const layers = low ? 11 : 19;
    for (let i = 0; i < layers; i++) {
      const t = i / (layers - 1), y = 1.7 + t * (H - 1.9), r = ((1 - t) ** 0.85 * 2.35 + 0.34) * (0.86 + rnd() * 0.24), m = low ? 6 : 8;
      for (let k = 0; k < m; k++) {
        const a = (k / m) * 6.283 + i * 1.7 + rnd() * 0.4, dir = v3(Math.cos(a), 0, Math.sin(a)), side = v3(-dir.z, 0, dir.x), wd = r * 0.56, drop = r * (0.3 + rnd() * 0.32);
        const A = v3(0, y, 0).addScaledVector(side, -wd), B = v3(0, y, 0).addScaledVector(side, wd), C = dir.clone().multiplyScalar(r).add(v3(0, y - drop, 0)).addScaledVector(side, wd), E = dir.clone().multiplyScalar(r).add(v3(0, y - drop, 0)).addScaledVector(side, -wd);
        for (const [p, u, w] of [[A, 0, 0], [C, 1, 1], [B, 1, 0], [A, 0, 0], [E, 0, 1], [C, 1, 1]] as const) { pos.push(p.x, p.y, p.z); uv.push(u, w); const q = v3(p.x, 0.9 + (w ? 0.2 : 0), p.z).normalize(); nor.push(q.x, q.y, q.z); }
      }
    }
    const fol = new THREE.BufferGeometry(); fol.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); fol.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); fol.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    const fm = keep(new THREE.MeshStandardMaterial({ map: keep(branchTexture()), alphaTest: 0.35, side: THREE.DoubleSide, roughness: 0.95 })); sway(fm, 0.09);
    const it = new THREE.InstancedMesh(keep(trunk), mat('bark_brown_02'), trees.length), inf = new THREE.InstancedMesh(keep(fol), fm, trees.length);
    const M = new THREE.Matrix4(), q = new THREE.Quaternion(), c = new THREE.Color();
    trees.forEach((t, i) => {
      q.setFromEuler(new THREE.Euler((rnd() - 0.5) * 0.07, rnd() * 6.283, (rnd() - 0.5) * 0.07));
      M.compose(v3(t.x, ground(t.x, t.z) - 0.1, t.z), q, v3(t.s, t.s * (0.9 + rnd() * 0.35), t.s));
      it.setMatrixAt(i, M); inf.setMatrixAt(i, M); inf.setColorAt(i, c.setHSL(0.24 + rnd() * 0.07, 0.12 + rnd() * 0.16, 0.6 + rnd() * 0.24));
    });
    for (const o of [it, inf]) { o.castShadow = true; o.receiveShadow = true; o.frustumCulled = false; group.add(o); }
    trash.push({ dispose: () => { it.dispose(); inf.dispose(); } });
  }
  if (bushes.length || (!mood.enclosed && !low)) {
    if (!mood.enclosed) for (let i = 0; i < 26; i++) { const a = rnd() * 6.283, r = 1.6 + rnd() * 9; bushes.push({ x: W / 2 + Math.cos(a) * (W / 2 + r), z: D / 2 + Math.sin(a) * (D / 2 + r), s: 0.7 + rnd() * 0.7 }); }
    const parts: number[] = [], uv: number[] = [], nor: number[] = [];
    for (let k = 0; k < 12; k++) {
      const a = k * 2.4, y = 0.34 + (k % 3) * 0.17, r = 0.27, e = new THREE.Euler(-0.5 + (k % 4) * 0.3, a, 0), o = new THREE.Vector3(Math.cos(a) * r, y, Math.sin(a) * r);
      for (const [u, v] of [[0, 0], [1, 0], [1, 1], [0, 0], [1, 1], [0, 1]]) { const p = new THREE.Vector3(u - 0.5, v - 0.5, 0).multiplyScalar(0.98).applyEuler(e).add(o); parts.push(p.x, p.y, p.z); uv.push(u, v); const n = new THREE.Vector3(p.x, p.y * 0.9, p.z).normalize(); nor.push(n.x, n.y, n.z); }
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(parts, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    const m = keep(new THREE.MeshStandardMaterial({ map: keep(leafTexture()), alphaTest: 0.4, side: THREE.DoubleSide, roughness: 0.9 })); sway(m, 0.025);
    const o = new THREE.InstancedMesh(keep(g), m, bushes.length), M = new THREE.Matrix4();
    bushes.forEach((b, i) => { M.compose(new THREE.Vector3(b.x, ground(b.x, b.z), b.z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, rnd() * 6, 0)), new THREE.Vector3(b.s * 1.25, b.s, b.s * 1.25)); o.setMatrixAt(i, M); });
    o.castShadow = o.receiveShadow = true; o.frustumCulled = false; group.add(o);
  }
  if (!mood.enclosed && l.floor.includes('grass')) {
    const count = low ? 900 : quality === 'medium' ? 4200 : 9000;
    const q = new THREE.PlaneGeometry(0.62, 0.46).translate(0, 0.22, 0), g = new THREE.BufferGeometry(), pos: number[] = [], uv: number[] = [], nor: number[] = [];
    for (const a of [0, 1.05, 2.1]) { const c = q.clone().rotateY(a).toNonIndexed(); pos.push(...c.getAttribute('position').array); uv.push(...c.getAttribute('uv').array); for (let i = 0; i < 6; i++) nor.push(0, 1, 0); c.dispose(); }
    q.dispose();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    const m = keep(new THREE.MeshStandardMaterial({ map: keep(grassTexture()), alphaTest: 0.4, side: THREE.DoubleSide, roughness: 1 })); sway(m, 0.06);
    const o = new THREE.InstancedMesh(keep(g), m, count), M = new THREE.Matrix4(), c = new THREE.Color();
    let n = 0;
    for (let t = 0; t < count * 5 && n < count; t++) {
      const x = -9 + rnd() * (W + 18), z = -9 + rnd() * (D + 18), cl = { x: Math.floor(x / CELL), y: Math.floor(z / CELL) };
      if (inside(l, cl) && (l.floor[idx(l, cl)] !== 'grass' || l.blocked[idx(l, cl)])) continue;
      if (noise3(x * 0.3, 2, z * 0.3) < -0.12) continue;
      const s = 0.42 + rnd() * 0.5; M.compose(new THREE.Vector3(x, ground(x, z) - 0.02, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, rnd() * 6, 0)), new THREE.Vector3(s, s * (0.7 + rnd() * 0.5), s));
      o.setMatrixAt(n, M); o.setColorAt(n++, c.setHSL(0.17 + rnd() * 0.08, 0.32, 0.52 + rnd() * 0.24));
    }
    o.count = n; o.receiveShadow = true; o.frustumCulled = false; group.add(o);
  }

  // ── Fuego, cielo, partículas ─────────────────────────────────────────────────────────
  const time = { value: 0 };
  if (flames.length) {
    const g = new THREE.InstancedBufferGeometry(); const p = new THREE.PlaneGeometry(1, 1.5).translate(0, 0.62, 0);
    g.index = p.index; g.setAttribute('position', p.getAttribute('position')); g.setAttribute('uv', p.getAttribute('uv'));
    g.setAttribute('aPos', new THREE.InstancedBufferAttribute(new Float32Array(flames.flatMap((f) => [f.x, f.y, f.z, f.w])), 4)); g.instanceCount = flames.length;
    const c = new THREE.Color(mood.torch);
    const m = keep(new THREE.ShaderMaterial({
      uniforms: { uTime: time, uColor: { value: c } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false,
      vertexShader: `attribute vec4 aPos; varying vec2 vUv; varying float vS; void main(){ vUv=uv; vS=dot(aPos.xz,vec2(3.7,9.1)); vec4 c=viewMatrix*vec4(aPos.xyz,1.); vec3 up=(viewMatrix*vec4(0.,1.,0.,0.)).xyz; c.xyz+=vec3(1.,0.,0.)*position.x*aPos.w+up*position.y*aPos.w; gl_Position=projectionMatrix*c; }`,
      fragmentShader: `uniform float uTime; uniform vec3 uColor; varying vec2 vUv; varying float vS; ${NOISE_GLSL}
        void main(){ vec2 p=vUv; p.x=(p.x-.5)*2.; float t=uTime*1.9+vS; p.x+=(fbm(vec2(p.x*1.6+vS,p.y*2.4-t))-.47)*p.y*1.5; float w=mix(.52,.04,pow(p.y,.85)); float b=smoothstep(w,w*.15,abs(p.x))*smoothstep(0.,.09,vUv.y)*smoothstep(1.,.45,vUv.y); b*=.55+fbm(vec2(p.x*3.+vS,p.y*3.4-t*1.7))*.95; vec3 col=mix(uColor*1.1,vec3(1.,.93,.7)*1.7,smoothstep(.45,1.05,b)); gl_FragColor=vec4(col*b*2.1,b); }`,
    }));
    const o = new THREE.Mesh(keep(g as THREE.BufferGeometry), m); o.frustumCulled = false; o.renderOrder = 5; group.add(o);
  }
  const sunDir = new THREE.Vector3(...mood.sun.dir).normalize();
  {
    const m = keep(new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false,
      uniforms: { uTime: time, uTop: { value: new THREE.Color(mood.sky[0]) }, uHor: { value: new THREE.Color(mood.sky[1]) }, uFog: { value: new THREE.Color(mood.fog) }, uSun: { value: sunDir }, uSunC: { value: new THREE.Color(mood.sun.color) }, uStars: { value: mood.stars ? 1 : 0 } },
      vertexShader: 'varying vec3 vD; void main(){ vD=position; vec4 p=projectionMatrix*mat4(mat3(modelViewMatrix))*vec4(position,1.); gl_Position=p.xyww; }',
      fragmentShader: `uniform float uTime,uStars; uniform vec3 uTop,uHor,uFog,uSun,uSunC; varying vec3 vD; ${NOISE_GLSL}
        void main(){ vec3 d=normalize(vD); float h=max(d.y,0.); vec3 c=mix(uHor,uTop,pow(h,.55)); c=mix(uFog,c,smoothstep(.0,.2,d.y)); vec2 q=d.xz/(d.y+.16); float cl=smoothstep(.46,.8,fbm(q*1.15+uTime*.008))*smoothstep(.03,.3,d.y); c=mix(c,mix(uHor,uSunC,.35),cl*mix(.5,.22,uStars)); float s=dot(d,uSun); c+=uSunC*(smoothstep(.9988,.9993,s)*1.6+pow(max(s,0.),220.)*.35+pow(max(s,0.),12.)*.12); vec3 g=floor(d*170.); float r=fract(sin(dot(g,vec3(12.98,78.2,37.7)))*43758.5); c+=uStars*step(.9965,r)*(1.-cl)*smoothstep(.05,.35,d.y)*(.5+.5*sin(uTime*2.+r*900.))*.9; gl_FragColor=vec4(c,1.); #include <tonemapping_fragment>
        #include <colorspace_fragment>
        }`.replace('gl_FragColor=vec4(c,1.); #include', 'gl_FragColor=vec4(c,1.);\n#include'),
    }));
    const o = new THREE.Mesh(keep(new THREE.SphereGeometry(1, 32, 20)), m); o.frustumCulled = false; o.renderOrder = -10; group.add(o);
  }
  {
    const n = low ? 60 : 200, pos = new Float32Array(n * 3), seed = new Float32Array(n);
    for (let i = 0; i < n; i++) { pos[i * 3] = rnd() * 24 - 12; pos[i * 3 + 1] = rnd() * 5; pos[i * 3 + 2] = rnd() * 24 - 12; seed[i] = rnd(); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('aS', new THREE.BufferAttribute(seed, 1));
    const P = { dust: ['#ffdcae', 1.6, 0.05, 0.35], embers: ['#ff8a35', 2.6, 0.75, 1], mist: ['#dfe8ea', 2, 0.07, 0.2], motes: ['#ffe9b8', 2, 0.09, 0.5], fireflies: ['#cfff7a', 3.4, 0.12, 1] }[mood.particles] as [string, number, number, number];
    const center = { value: new THREE.Vector3() };
    const m = keep(new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uTime: time, uC: { value: new THREE.Color(P[0]) }, uSize: { value: P[1] }, uRise: { value: P[2] }, uA: { value: P[3] }, uCenter: center },
      vertexShader: 'attribute float aS; uniform float uTime,uSize,uRise; uniform vec3 uCenter; varying float vA; void main(){ vec3 p=position; p.y=mod(p.y+uTime*uRise*(.5+aS),5.); p.x+=sin(uTime*.4+aS*40.)*.6; p.z+=cos(uTime*.33+aS*60.)*.6; p.xz=mod(p.xz-uCenter.xz+12.,24.)-12.+uCenter.xz; vA=(.4+.6*sin(uTime*(1.+aS*2.)+aS*50.))*smoothstep(0.,.5,p.y)*smoothstep(5.,3.6,p.y); vec4 v=viewMatrix*vec4(p,1.); gl_Position=projectionMatrix*v; gl_PointSize=uSize*(9./max(1.,-v.z))*(.6+aS); }',
      fragmentShader: 'uniform vec3 uC; uniform float uA; varying float vA; void main(){ float d=length(gl_PointCoord-.5); gl_FragColor=vec4(uC,smoothstep(.5,.1,d)*vA*uA); }',
    }));
    const o = new THREE.Points(keep(g), m); o.frustumCulled = false; group.add(o);
    updates.push((_t, _d, f) => { center.value.copy(f); });
  }

  // ── Iluminación ──────────────────────────────────────────────────────────────────────
  const sun = new THREE.DirectionalLight(mood.sun.color, mood.sun.intensity);
  sun.castShadow = !mood.enclosed && !low;
  sun.shadow.mapSize.setScalar(quality === 'high' ? 2048 : 1024);
  const sc = sun.shadow.camera; sc.left = sc.bottom = -20; sc.right = sc.top = 20; sc.near = 1; sc.far = 90;
  sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.05;
  group.add(sun, sun.target, new THREE.HemisphereLight(mood.ambient.sky, mood.ambient.ground, mood.ambient.intensity * (mood.enclosed ? 1.7 : 1.25)));
  // Un farol tenue acompaña al grupo para que nunca se juegue a oscuras.
  const lamp = new THREE.PointLight(mood.torch, mood.enclosed ? 7 : mood.stars ? 4 : 0, 10, 1.7); group.add(lamp);
  const pool = Array.from({ length: Math.min(emitters.length, low ? 3 : quality === 'medium' ? 5 : 8) }, () => { const light = new THREE.PointLight('#fff', 0, 12, 1.8); group.add(light); return { light, target: null as (typeof emitters)[number] | null, k: 0 }; });
  if (quality === 'high' && mood.enclosed && pool[0]) { pool[0].light.castShadow = true; pool[0].light.shadow.mapSize.setScalar(512); pool[0].light.shadow.bias = -0.004; pool[0].light.shadow.normalBias = 0.04; }
  updates.push((t, dt, f) => {
    const near = [...emitters].sort((a, b) => a.pos.distanceToSquared(f) - b.pos.distanceToSquared(f)).slice(0, pool.length);
    const free = near.filter((e) => !pool.some((p) => p.target === e));
    pool.forEach((p, i) => {
      if (p.target && !near.includes(p.target)) { p.k -= dt * 3; if (p.k <= 0) p.target = null; }
      if (!p.target) { p.target = free.shift() ?? null; p.k = 0; if (p.target) { p.light.position.copy(p.target.pos); p.light.color.copy(p.target.color); p.light.distance = p.target.reach; } }
      else if (near.includes(p.target)) p.k = Math.min(1, p.k + dt * 3);
      p.light.intensity = p.target ? p.target.power * Math.max(0, p.k) * (0.9 + Math.sin(t * 11 + i * 9) * 0.05 + Math.sin(t * 23 + i * 5) * 0.05) : 0;
    });
    lamp.position.set(f.x, 2.3, f.z);
    // La sombra del sol sigue al grupo en pasos fijos, así no titila.
    const s = 1.25, cx = Math.round(f.x / s) * s, cz = Math.round(f.z / s) * s;
    sun.target.position.set(cx, 0, cz); sun.position.set(cx, 0, cz).addScaledVector(sunDir, 45);
  });

  const tall = l.blocked.map((_, i) => map.features.some((f) => TALL.has(f.kind) && i % l.cols >= f.x && i % l.cols < f.x + (f.w ?? 1) && Math.floor(i / l.cols) >= f.y && Math.floor(i / l.cols) < f.y + (f.h ?? 1)));
  return {
    group, roof, tall, sun,
    update(t, dt, focus) { time.value = t; wind.value = t; for (const u of updates) u(t, dt, focus); },
    dispose() { group.removeFromParent(); trash.forEach((x) => x.dispose()); sun.shadow.map?.dispose(); },
  };
}
