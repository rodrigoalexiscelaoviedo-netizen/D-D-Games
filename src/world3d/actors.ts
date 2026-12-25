// Personajes del mundo 3D: se arman combinando cuerpo, ropa, pelo, armas y colores
// sobre un mismo esqueleto, y comparten las mismas animaciones.

import * as THREE from 'three';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';
import { loadAnims, loadModel, hashText } from './assets';

export type WeaponKind = 'sword' | 'dagger' | 'axe' | 'mace' | 'hammer' | 'staff' | 'bow' | 'spear' | 'scimitar' | 'lute';
type Special = 'skeleton' | 'armor' | 'ghoul' | 'gargoyle' | 'kobold';

export interface Look {
  body: 'm' | 'f' | 'wolf' | 'rat';
  outfit?: 'peasant' | 'ranger';
  hood?: boolean;
  /** Color que tiñe la ropa. */
  cloth?: string;
  skin?: string;
  hair?: string | null;
  beard?: boolean;
  hairColor?: string;
  weapon?: WeaponKind;
  shield?: boolean;
  plate?: boolean;
  cape?: string;
  scale?: number;
  width?: number;
  special?: Special;
  /** Color de ojos brillantes. */
  eyes?: string;
  pointyEars?: boolean;
}

const LIGHT = '#ffd9bd', TAN = '#f0b890', BROWN = '#b98058', DARK = '#8a5a3c';

export const HERO_LOOKS: Record<string, Look> = {
  lyra: { body: 'f', outfit: 'ranger', cloth: '#8f9fc4', skin: LIGHT, hair: 'Hair_Buns', hairColor: '#5a3420', weapon: 'sword', shield: true, plate: true, cape: '#27406e' },
  elowen: { body: 'f', outfit: 'peasant', cloth: '#7c86d8', skin: LIGHT, hair: 'Hair_Long', hairColor: '#d9c9a0', weapon: 'staff', cape: '#3a2a6e', pointyEars: true },
  brannoc: { body: 'm', outfit: 'ranger', cloth: '#d8c9a4', skin: TAN, hair: 'Hair_Buzzed', beard: true, hairColor: '#9a4f22', weapon: 'mace', shield: true, plate: true, scale: 0.8, width: 1.22 },
  pip: { body: 'm', outfit: 'ranger', hood: true, cloth: '#5f7a58', skin: TAN, hair: null, hairColor: '#4a2f1c', weapon: 'dagger', scale: 0.68, width: 1.08, cape: '#2c3a2a' },
  grumm: { body: 'm', outfit: 'peasant', cloth: '#a5734d', skin: '#8fae74', hair: 'Hair_Long', hairColor: '#17130f', weapon: 'axe', scale: 1.1, width: 1.16 },
  aldric: { body: 'm', outfit: 'ranger', cloth: '#e6dfcf', skin: LIGHT, hair: 'Hair_SimpleParted', beard: true, hairColor: '#8a6a3c', weapon: 'sword', shield: true, plate: true, cape: '#8a1f28', scale: 1.03 },
  sylva: { body: 'f', outfit: 'ranger', cloth: '#7ba06a', skin: BROWN, hair: 'Hair_Buns', hairColor: '#2a1a12', weapon: 'bow', cape: '#30452c', pointyEars: true },
  tilo: { body: 'm', outfit: 'peasant', cloth: '#c9695c', skin: BROWN, hair: 'Hair_Long', hairColor: '#2f1d14', weapon: 'lute', cape: '#5a2348' },
  // Aspectos de las clases que no tienen un héroe precargado.
  brujo: { body: 'm', outfit: 'ranger', cloth: '#5a4a78', skin: LIGHT, hair: 'Hair_Long', hairColor: '#17130f', weapon: 'staff', cape: '#2a1138' },
  hechicero: { body: 'f', outfit: 'peasant', cloth: '#b8563c', skin: TAN, hair: 'Hair_Long', hairColor: '#8a2f1c', weapon: 'dagger', cape: '#6e2316' },
  monje: { body: 'm', outfit: 'peasant', cloth: '#c98a3c', skin: DARK, hair: 'Hair_Buzzed', hairColor: '#17130f', weapon: 'staff' },
  artificiero: { body: 'f', outfit: 'ranger', cloth: '#8a7a5a', skin: BROWN, hair: 'Hair_BuzzedFemale', hairColor: '#5a3420', weapon: 'hammer', plate: true },
  druida: { body: 'f', outfit: 'ranger', cloth: '#6f7f4a', skin: TAN, hair: 'Hair_Long', hairColor: '#7a4a28', weapon: 'staff', cape: '#3c4a24' },
};

const CLASS_LOOKS: Record<string, string> = { Guerrero: 'lyra', Mago: 'elowen', Hechicero: 'hechicero', Brujo: 'brujo', Druida: 'druida', Artificiero: 'artificiero', Clérigo: 'brannoc', Pícaro: 'pip', Bárbaro: 'grumm', Paladín: 'aldric', Explorador: 'sylva', Monje: 'monje', Bardo: 'tilo' };

export const NPC_LOOKS: Record<string, Look> = {
  'Mirela Sanz': { body: 'f', outfit: 'ranger', cloth: '#7a8a9a', skin: TAN, hair: 'Hair_Buns', hairColor: '#8d8780', cape: '#4a3226' },
  'Dunia Roca': { body: 'f', outfit: 'peasant', cloth: '#a5714a', skin: BROWN, hair: 'Hair_BuzzedFemale', hairColor: '#1d1512', weapon: 'hammer', width: 1.1 },
  'Ssnik el Remendador': { body: 'm', special: 'kobold', outfit: 'ranger', cloth: '#c9a24b', skin: '#b5683c', scale: 0.62, eyes: '#ffcf4a', hood: true, weapon: 'staff' },
  'Ilsabet Corvo': { body: 'f', outfit: 'ranger', cloth: '#5b5f6e', skin: LIGHT, hair: 'Hair_Long', hairColor: '#17130f', cape: '#20242e' },
  Bran: { body: 'm', outfit: 'peasant', cloth: '#8b7a5e', skin: LIGHT, hair: 'Hair_SimpleParted', hairColor: '#7a4a28', scale: 0.92 },
  'Rhoswen Garra': { body: 'f', outfit: 'ranger', cloth: '#a8423a', skin: TAN, hair: 'Hair_Long', hairColor: '#7d2416', weapon: 'scimitar', plate: true, cape: '#3a1414', scale: 1.04 },
  'Señor Aldric de Fuenteclara': { body: 'm', outfit: 'peasant', cloth: '#8a5fb0', skin: LIGHT, hair: 'Hair_SimpleParted', beard: true, hairColor: '#b8b0a4', cape: '#4a1f5c', width: 1.1 },
  'Velkan Oriel': { body: 'm', outfit: 'peasant', cloth: '#4e66a8', skin: LIGHT, hair: 'Hair_Long', beard: true, hairColor: '#e8e4dc', weapon: 'staff', cape: '#141f48', eyes: '#cfe4ff' },
  // Personajes de ejemplo de las herramientas del director.
  'Berta la Posadera': { body: 'f', outfit: 'peasant', cloth: '#a8683f', skin: LIGHT, hair: 'Hair_Buns', hairColor: '#8d8780', width: 1.14 },
  'Thorne Hierromano': { body: 'm', outfit: 'peasant', cloth: '#7d6a55', skin: TAN, hair: 'Hair_Buzzed', beard: true, hairColor: '#17130f', weapon: 'hammer', scale: 0.8, width: 1.24 },
  'Sylvara Susurroestelar': { body: 'f', outfit: 'peasant', cloth: '#5f7fc0', skin: LIGHT, hair: 'Hair_Long', hairColor: '#cfd3dc', weapon: 'staff', cape: '#1d2d5e', pointyEars: true },
  'Marcos el Bardo': { body: 'm', outfit: 'peasant', cloth: '#b84a55', skin: TAN, hair: 'Hair_Long', hairColor: '#5a3420', weapon: 'lute', cape: '#6e1f2c' },
  'Capitán Vex': { body: 'm', outfit: 'ranger', cloth: '#7f8794', skin: BROWN, hair: 'Hair_Buzzed', beard: true, hairColor: '#17130f', weapon: 'sword', shield: true, plate: true, cape: '#2b3550' },
  'Viejo Grimm': { body: 'm', outfit: 'peasant', cloth: '#6f6a5a', skin: LIGHT, hair: 'Hair_Long', beard: true, hairColor: '#e0dcd2', weapon: 'staff', cape: '#3a3a30' },
  'Lady Celestina': { body: 'f', outfit: 'peasant', cloth: '#b58ac0', skin: LIGHT, hair: 'Hair_Buns', hairColor: '#d9b26a', cape: '#5a2a66' },
  'Krayg Rompehuesos': { body: 'm', outfit: 'peasant', cloth: '#7a5a42', skin: '#7f9c66', hair: 'Hair_Buzzed', hairColor: '#17130f', weapon: 'axe', scale: 1.12, width: 1.2 },
  'Mira Pasosombra': { body: 'f', outfit: 'ranger', hood: true, cloth: '#4a4f5c', skin: BROWN, hair: null, hairColor: '#17130f', weapon: 'dagger', cape: '#1c1f28' },
  'Hermano Aldo': { body: 'm', outfit: 'peasant', cloth: '#cbb98e', skin: LIGHT, hair: 'Hair_Buzzed', beard: true, hairColor: '#7a4a28', weapon: 'mace' },
  'Céfiro Vientoveloz': { body: 'm', outfit: 'ranger', cloth: '#6d8f77', skin: TAN, hair: 'Hair_Long', hairColor: '#c9b37e', weapon: 'bow', cape: '#2f4a3c', pointyEars: true },
  'Duquesa Morgana': { body: 'f', outfit: 'ranger', cloth: '#4c2f55', skin: LIGHT, hair: 'Hair_Long', hairColor: '#17130f', weapon: 'staff', cape: '#1a0d1e' },
  'Grendak el Alquimista': { body: 'm', outfit: 'peasant', cloth: '#6f8a5a', skin: TAN, hair: 'Hair_SimpleParted', beard: true, hairColor: '#a35a2a', scale: 0.68, width: 1.08 },
  'Rayeth Dracónido': { body: 'm', outfit: 'ranger', cloth: '#c9a24b', skin: '#b06a45', hair: null, weapon: 'sword', shield: true, plate: true, cape: '#7a2a1c', scale: 1.08, width: 1.1 },
  'El Forastero Enmascarado': { body: 'm', outfit: 'ranger', hood: true, cloth: '#3a3f4a', skin: DARK, hair: null, weapon: 'scimitar', cape: '#15171c' },
};

/** Aspecto de un monstruo por su nombre (también sirve para los que inventa la IA). */
export function monsterLook(name: string): Look {
  const n = name.toLowerCase();
  if (/rata|roedor|comadreja/.test(n)) return { body: 'rat', scale: 17 };
  if (/lobo|perro|huargo|chacal|mast[ií]n|hiena|oso|jabal[ií]|le[oó]n|pantera/.test(n)) return { body: 'wolf', scale: /oso|huargo|le[oó]n/.test(n) ? 1.45 : 1 };
  if (/kobold|goblin|trasgo|duende|diablillo/.test(n)) return { body: 'm', special: 'kobold', outfit: 'ranger', hood: true, cloth: '#6f5138', skin: /goblin|trasgo/.test(n) ? '#7f9a4a' : '#a8502f', scale: 0.62, eyes: '#ffb02e', weapon: 'spear' };
  if (/esqueleto|huesos/.test(n)) return { body: 'm', special: 'skeleton', weapon: 'sword', eyes: '#7fd6ff' };
  if (/necr[oó]fago|zombi|ghoul|muerto|vampir|momia|espectro|fantasma/.test(n)) return { body: 'm', special: 'ghoul', outfit: 'peasant', cloth: '#4b5148', skin: '#9db49a', hair: null, eyes: '#c7ff5a' };
  if (/armadura|g[oó]lem|aut[oó]mata|guardi[aá]n/.test(n)) return { body: 'm', special: 'armor', weapon: 'sword', eyes: '#58a6ff', scale: 1.08, width: 1.1 };
  if (/g[aá]rgola|demonio|diablo|drag/.test(n)) return { body: 'm', special: 'gargoyle', skin: /drag/.test(n) ? '#8a3324' : /demon|diabl/.test(n) ? '#5e2320' : '#777b84', eyes: /drag|demon|diabl/.test(n) ? '#ffb02e' : '#4fa0ff', scale: 1.22, width: 1.2 };
  if (/capit|jefe|l[ií]der|rhoswen/.test(n)) return NPC_LOOKS['Rhoswen Garra'];
  if (/orco|ogro|trol|gigante/.test(n)) return { body: 'm', outfit: 'peasant', cloth: '#5d4632', skin: '#7f9c66', hair: 'Hair_Long', hairColor: '#17130f', weapon: 'axe', scale: /orco/.test(n) ? 1.12 : 1.4, width: 1.2 };
  if (/cultista|bruj|hechicer|mago|sacerdot/.test(n)) return { body: 'm', outfit: 'ranger', hood: true, cloth: '#4a2140', skin: LIGHT, weapon: 'staff', cape: '#1c0d1e' };
  return { body: hashText(name) % 3 ? 'm' : 'f', outfit: 'ranger', hood: hashText(name) % 2 === 0, cloth: '#6d5a4a', skin: TAN, hair: 'Hair_Buzzed', beard: hashText(name) % 2 === 1, hairColor: '#241812', weapon: 'scimitar', cape: '#2e2019' };
}

/** Aspecto de un personaje jugador creado por la persona. */
export function characterLook(c: { name: string; class?: string | null; race?: string | null }): Look {
  const known = HERO_LOOKS[c.name.trim().toLowerCase().split(' ')[0]];
  if (known) return known;
  const base = HERO_LOOKS[CLASS_LOOKS[c.class ?? ''] ?? 'lyra'];
  const race = (c.race ?? '').toLowerCase();
  const small = /enan/.test(race) ? { scale: 0.8, width: 1.22, beard: true } : /medi|gnom/.test(race) ? { scale: 0.68, width: 1.08 } : { scale: 1, width: 1 };
  const skin = /orc/.test(race) ? '#8fae74' : /tief/.test(race) ? '#c0574a' : /drac/.test(race) ? '#b06a45' : [LIGHT, TAN, BROWN, DARK][hashText(c.name) % 4];
  return { ...base, ...small, skin, pointyEars: /elf/.test(race), hairColor: ['#2a1a12', '#5a3420', '#d9c9a0', '#8a2f1c', '#17130f'][hashText(c.name + 'x') % 5] };
}

export function npcLook(name: string, role = ''): Look {
  if (NPC_LOOKS[name]) return NPC_LOOKS[name];
  if (/kobold|goblin|esqueleto|lobo|g[aá]rgola|orco/i.test(name + role)) return monsterLook(name + ' ' + role);
  const h = hashText(name);
  const female = /a$/i.test(name.split(' ')[0]);
  return { body: female ? 'f' : 'm', outfit: h % 3 ? 'peasant' : 'ranger', cloth: ['#8a6f52', '#5e7384', '#7d5a68', '#6b7a4e', '#9a8a68'][h % 5], skin: [LIGHT, TAN, BROWN, DARK][(h >> 3) % 4], hair: female ? ['Hair_Long', 'Hair_Buns'][(h >> 5) % 2] : ['Hair_SimpleParted', 'Hair_Buzzed', 'Hair_Long'][(h >> 5) % 3], beard: !female && (h >> 7) % 2 === 0, hairColor: ['#2a1a12', '#5a3420', '#8d8780', '#7a4a28'][(h >> 8) % 4] };
}

const metal = (color: string, roughness = 0.34) => new THREE.MeshStandardMaterial({ color, metalness: 0.95, roughness });
const leather = new THREE.MeshStandardMaterial({ color: '#3a2417', roughness: 0.8 });
const wood = new THREE.MeshStandardMaterial({ color: '#5b3b22', roughness: 0.72 });
const steel = metal('#c9ced6'), brass = metal('#c79a4a', 0.38), darkSteel = metal('#6f757f', 0.42);
const glow = (color: string, k = 3) => new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(k), toneMapped: false });
const add = (g: THREE.Object3D, geo: THREE.BufferGeometry, m: THREE.Material, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) => {
  const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.rotation.set(rx, ry, rz); o.castShadow = true; g.add(o); return o;
};

/** Hoja de espada con filo y punta, en el eje Y desde el origen. */
function blade(length: number, width: number, curve = 0) {
  const s = new THREE.Shape();
  s.moveTo(-width / 2, 0);
  s.quadraticCurveTo(-width / 2 + curve, length * 0.6, curve * 1.6 - width * 0.1, length * 0.9);
  s.lineTo(curve * 2, length);
  s.quadraticCurveTo(width / 2 + curve * 1.4, length * 0.7, width / 2, 0);
  const g = new THREE.ExtrudeGeometry(s, { depth: 0.004, bevelEnabled: true, bevelThickness: 0.006, bevelSize: 0.012, bevelSegments: 1, steps: 1 });
  return g.translate(0, 0, -0.002);
}

export async function makeWeapon(kind: WeaponKind): Promise<THREE.Object3D> {
  // Convención: la empuñadura queda en el origen y el arma sube por +Y.
  const g = new THREE.Group();
  const model = async (name: string, grip: number, scale = 1) => {
    const o = (await loadModel(`props/${name}`)).scene.clone(true);
    o.scale.setScalar(scale); o.position.y = -grip * scale;
    o.traverse((c) => { c.castShadow = true; });
    g.add(o);
  };
  switch (kind) {
    case 'sword':
    case 'scimitar': {
      const curved = kind === 'scimitar';
      add(g, blade(curved ? 0.72 : 0.84, curved ? 0.05 : 0.044, curved ? 0.05 : 0), steel, 0, 0.09);
      add(g, new THREE.CapsuleGeometry(0.014, curved ? 0.13 : 0.2, 4, 8), brass, 0, 0.085, 0, 0, 0, Math.PI / 2);
      add(g, new THREE.CylinderGeometry(0.016, 0.018, 0.17, 10), leather);
      add(g, new THREE.SphereGeometry(0.028, 14, 10), brass, 0, -0.1);
      break;
    }
    case 'dagger': await model('ornate_medieval_dagger', 0.0, 1.05); break;
    case 'axe': await model('wooden_axe_03', -0.05, 1.45); break;
    case 'mace': await model('ornate_medieval_mace', 0.03, 1.1); break;
    case 'hammer': await model('cross_pein_hammer', -0.02, 1.7); break;
    case 'spear':
      add(g, new THREE.CylinderGeometry(0.016, 0.02, 1.9, 8), wood, 0, 0.25);
      add(g, blade(0.26, 0.055), steel, 0, 1.18);
      add(g, new THREE.CylinderGeometry(0.024, 0.024, 0.09, 8), brass, 0, 1.17);
      break;
    case 'staff': {
      add(g, new THREE.CylinderGeometry(0.018, 0.024, 1.55, 9), wood, 0, 0.1);
      for (let i = 0; i < 4; i++) add(g, new THREE.TorusGeometry(0.075, 0.011, 6, 12, 2.3), brass, 0, 0.95, 0, 0, (i * Math.PI) / 2, 0.4);
      add(g, new THREE.OctahedronGeometry(0.06, 0), glow('#7fb4ff', 2.2), 0, 0.97).name = 'gem';
      break;
    }
    case 'bow': {
      const c = new THREE.QuadraticBezierCurve3(new THREE.Vector3(-0.12, 0.72, 0), new THREE.Vector3(0.18, 0, 0), new THREE.Vector3(-0.12, -0.72, 0));
      add(g, new THREE.TubeGeometry(c, 24, 0.016, 7), wood);
      add(g, new THREE.CylinderGeometry(0.002, 0.002, 1.44, 4), new THREE.MeshBasicMaterial({ color: '#e8dcc0' }), -0.12);
      add(g, new THREE.CylinderGeometry(0.022, 0.022, 0.14, 8), leather, 0.03);
      break;
    }
    case 'lute': {
      const b = add(g, new THREE.SphereGeometry(0.17, 20, 14), wood, 0, 0.16); b.scale.set(1, 1.25, 0.45);
      add(g, new THREE.CylinderGeometry(0.155, 0.155, 0.01, 24), new THREE.MeshStandardMaterial({ color: '#d9a866', roughness: 0.45 }), 0, 0.16, 0.055, Math.PI / 2);
      add(g, new THREE.CylinderGeometry(0.045, 0.045, 0.012, 18), leather, 0, 0.2, 0.06, Math.PI / 2);
      add(g, new THREE.BoxGeometry(0.045, 0.5, 0.03), leather, 0, 0.58, 0.03);
      break;
    }
  }
  return g;
}

const isMesh = (o: THREE.Object3D): o is THREE.SkinnedMesh => (o as THREE.Mesh).isMesh;

/** Cuelga un objeto de un hueso ubicándolo en coordenadas del cuerpo en reposo. */
function hang(root: THREE.Object3D, bone: THREE.Object3D, obj: THREE.Object3D) {
  root.add(obj);
  root.updateMatrixWorld(true);
  bone.attach(obj);
}

function buildSkeleton(root: THREE.Object3D, bones: Map<string, THREE.Object3D>) {
  const mat = new THREE.MeshStandardMaterial({ color: '#d8cdb2', roughness: 0.78 });
  const dark = new THREE.MeshStandardMaterial({ color: '#14100c', roughness: 1 });
  const pos = (n: string) => bones.get(n)!.getWorldPosition(new THREE.Vector3());
  const long = (from: string, to: string, r: number) => {
    const a = pos(from), b = pos(to), len = a.distanceTo(b);
    const pts = [[0, 0], [1.5, 0.02], [1.7, 0.06], [1, 0.14], [0.72, 0.35], [0.7, 0.65], [1, 0.86], [1.6, 0.95], [1.4, 0.99], [0, 1]].map(([x, y]) => new THREE.Vector2(x * r, y * len));
    const m = new THREE.Mesh(new THREE.LatheGeometry(pts, 9), mat);
    m.position.copy(a);
    m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize());
    m.castShadow = true;
    hang(root, bones.get(from)!, m);
  };
  for (const s of ['l', 'r']) {
    long(`upperarm_${s}`, `lowerarm_${s}`, 0.021); long(`lowerarm_${s}`, `hand_${s}`, 0.017);
    long(`thigh_${s}`, `calf_${s}`, 0.028); long(`calf_${s}`, `foot_${s}`, 0.023); long(`foot_${s}`, `ball_${s}`, 0.022);
    long(`clavicle_${s}`, `upperarm_${s}`, 0.012);
    for (const f of ['index', 'middle', 'ring', 'pinky', 'thumb']) { long(`${f}_01_${s}`, `${f}_02_${s}`, 0.0075); long(`${f}_02_${s}`, `${f}_03_${s}`, 0.0065); }
    long(`hand_${s}`, `middle_01_${s}`, 0.014);
  }
  const spine = ['pelvis', 'spine_01', 'spine_02', 'spine_03', 'neck_01', 'Head'];
  for (let i = 0; i < spine.length - 1; i++) {
    const a = pos(spine[i]), b = pos(spine[i + 1]);
    for (let k = 0; k < 4; k++) {
      const v = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.021, 0.024, 8), mat);
      v.position.lerpVectors(a, b, k / 4); v.position.z -= 0.02; v.castShadow = true;
      hang(root, bones.get(spine[i])!, v);
    }
  }
  const low = pos('spine_02'), top = pos('neck_01');
  for (let i = 0; i < 7; i++) {
    const t = i / 6, r = 0.105 + Math.sin((1 - t) * 2.2 + 0.4) * 0.035;
    const rib = new THREE.Mesh(new THREE.TorusGeometry(r, 0.0085, 6, 22, Math.PI * 1.72), mat);
    rib.position.lerpVectors(low, top, 0.08 + t * 0.8); rib.position.z += 0.03;
    rib.rotation.set(Math.PI / 2 + 0.22, 0, Math.PI / 2 + 0.44); rib.scale.set(1.18, 0.86, 1); rib.castShadow = true;
    hang(root, bones.get(t < 0.4 ? 'spine_02' : 'spine_03')!, rib);
  }
  const p = pos('pelvis');
  const hip = new THREE.Mesh(new THREE.TorusGeometry(0.095, 0.032, 8, 18), mat);
  hip.position.set(p.x, p.y - 0.01, p.z); hip.rotation.x = Math.PI / 2 - 0.3; hip.scale.set(1.2, 0.8, 1.3); hip.castShadow = true;
  hang(root, bones.get('pelvis')!, hip);
  const skull = new THREE.Group(); const h = pos('Head');
  skull.position.set(h.x, h.y + 0.095, h.z + 0.015);
  const cr = add(skull, new THREE.SphereGeometry(0.098, 22, 16), mat); cr.scale.set(0.86, 0.98, 1.08);
  const face = add(skull, new THREE.SphereGeometry(0.07, 16, 12), mat, 0, -0.055, 0.045); face.scale.set(0.82, 0.9, 0.85);
  const jaw = add(skull, new THREE.TorusGeometry(0.045, 0.013, 7, 16, Math.PI), mat, 0, -0.108, 0.035, Math.PI / 2 + 0.2); jaw.scale.set(1, 1.35, 1);
  for (const x of [-0.034, 0.034]) add(skull, new THREE.SphereGeometry(0.024, 12, 10), dark, x, -0.018, 0.088);
  add(skull, new THREE.ConeGeometry(0.012, 0.03, 3), dark, 0, -0.056, 0.106);
  for (let i = -3; i <= 3; i++) for (const y of [-0.088, -0.103]) add(skull, new THREE.BoxGeometry(0.009, 0.013, 0.008), mat, i * 0.0108, y, 0.096 - Math.abs(i) * 0.005);
  hang(root, bones.get('Head')!, skull);
}

/** Capa de tela: una malla que cuelga de los hombros y ondea según la velocidad. */
class Cape {
  readonly mesh: THREE.Mesh;
  private readonly length: number;
  private lift = 0;
  constructor(material: THREE.Material, length: number) {
    this.length = length;
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1, 14, 16), material);
    this.mesh.castShadow = true; this.mesh.receiveShadow = true; this.mesh.frustumCulled = false;
  }
  update(neck: THREE.Vector3, back: THREE.Vector3, k: number, speed: number, t: number, dt: number, lying: boolean) {
    this.lift += (speed - this.lift) * Math.min(1, dt * 4);
    const p = this.mesh.geometry.getAttribute('position') as THREE.BufferAttribute, uv = this.mesh.geometry.getAttribute('uv');
    const L = this.length;
    this.mesh.position.set(neck.x, neck.y - 0.035 * k, neck.z);
    const lean = (back.z - neck.z) * 0.4;
    for (let i = 0; i < p.count; i++) {
      const u = uv.getX(i) * 2 - 1, v = 1 - uv.getY(i);
      const flap = Math.sin(t * (3 + this.lift * 7) - v * 5 + u * 1.3) * (0.012 + this.lift * 0.055) * v;
      const w = 0.17 + Math.min(1, v * 5) * 0.045 + v * 0.13;
      const fold = Math.cos(u * 10) * 0.02 * Math.min(1, v * 2.5);
      const swing = this.lift * v * v * 0.62;
      p.setXYZ(i, u * w * k, lying ? -v * 0.1 : (-v * L * (1 - swing * 0.24) + (1 - u * u) * 0.03 * (1 - v)) * 1, lying ? -v * L : (-0.112 - (1 - u * u) * 0.055 - v * 0.09 - Math.min(1, v * 3) * 0.035 + fold + flap) * k - swing * L * 0.62 + lean * v);
    }
    p.needsUpdate = true;
    this.mesh.geometry.computeVertexNormals();
  }
}

export interface Actor {
  root: THREE.Group;
  /** Altura aproximada en metros (para etiquetas y cámara). */
  height: number;
  ranged: boolean;
  /** Estado continuo del cuerpo. */
  setBase(state: 'idle' | 'walk' | 'run' | 'talk' | 'combat' | 'down' | 'dead'): void;
  /** Gesto puntual que vuelve solo al estado continuo. */
  gesture(kind: 'attack' | 'cast' | 'hit' | 'interact' | 'drink' | 'block'): void;
  update(dt: number): void;
  dispose(): void;
}

export async function createActor(look: Look): Promise<Actor> {
  return look.body === 'rat' || look.body === 'wolf' ? createBeast(look) : createPerson(look);
}

async function createBeast(look: Look): Promise<Actor> {
  const gltf = await loadModel(`props/${look.body === 'rat' ? 'street_rat' : 'wolf'}`);
  const inner = SkeletonUtils.clone(gltf.scene) as THREE.Group;
  const root = new THREE.Group();
  const tilt = new THREE.Group();
  root.add(tilt); tilt.add(inner);
  inner.traverse((o) => { if (isMesh(o)) { o.castShadow = true; o.frustumCulled = false; } });
  const k = look.scale ?? 1;
  let mixer: THREE.AnimationMixer | null = null;
  let height = 0.85 * k;
  if (look.body === 'wolf') {
    // La escala del archivo es arbitraria: se normaliza a la altura real de un lobo.
    // Sin esto los huesos todavía no tienen posición y la medida sale cientos de veces más grande.
    inner.updateMatrixWorld(true);
    const b = new THREE.Box3().setFromObject(inner, true);
    const s = (0.95 * k) / Math.max(0.001, b.max.y - b.min.y);
    inner.scale.multiplyScalar(s);
    inner.position.y = -b.min.y * s;
    mixer = new THREE.AnimationMixer(inner);
    inner.traverse((o) => {
      if (!isMesh(o)) return;
      const m = (o.material as THREE.MeshStandardMaterial).clone();
      if (/eyes/i.test(m.name)) { m.color.set('#000'); m.emissive.set('#ffb02e'); m.emissiveIntensity = 2.5; } else m.color.multiplyScalar(0.62);
      o.material = m;
    });
  } else {
    inner.scale.setScalar(k);
    height = 0.75;
    inner.traverse((o) => { if (isMesh(o)) { const m = (o.material as THREE.MeshStandardMaterial).clone(); m.color.multiplyScalar(1.7); o.material = m; } });
  }
  const clip = (re: RegExp) => gltf.animations.find((c) => re.test(c.name));
  let base = '', time = Math.random() * 9, once = 0, onceKind = '', down = false;
  let current: THREE.AnimationAction | null = null;
  const to = (c?: THREE.AnimationClip, loop = true) => {
    if (!mixer || !c) return;
    const a = mixer.clipAction(c);
    if (a === current) return;
    a.reset().setLoop(loop ? THREE.LoopRepeat : THREE.LoopOnce, loop ? Infinity : 1);
    a.clampWhenFinished = true;
    a.fadeIn(0.18).play();
    current?.fadeOut(0.18);
    current = a;
  };
  const resume = () => { down = base === 'dead' || base === 'down'; to(clip(down ? /\|Death$/ : base === 'run' ? /\|Gallop$/ : base === 'walk' ? /\|Walk$/ : /\|Idle$/), !down); };
  const actor: Actor = {
    root, height, ranged: false,
    setBase(s) { if (s !== base) { base = s; if (once <= 0 || s === 'dead') resume(); } },
    gesture(g) {
      if (down) return;
      onceKind = g; once = g === 'attack' ? 0.8 : 0.5;
      if (mixer) to(clip(g === 'attack' ? /\|Attack$/ : /HitReact_Left/), false);
    },
    update(dt) {
      time += dt; mixer?.update(dt);
      if (once > 0) { once -= dt; if (once <= 0) resume(); }
      if (look.body === 'rat') {
        const moving = base === 'walk' || base === 'run';
        const target = down ? Math.PI : 0;
        tilt.rotation.z += (target - tilt.rotation.z) * Math.min(1, dt * 7);
        tilt.position.y = down ? 0.3 * Math.min(1, tilt.rotation.z / Math.PI) : Math.abs(Math.sin(time * (moving ? 15 : 2.2))) * (moving ? 0.05 : 0.008);
        tilt.rotation.x = moving ? Math.sin(time * 15) * 0.07 : 0;
        inner.rotation.y = moving ? Math.sin(time * 11) * 0.12 : Math.sin(time * 1.3) * 0.05;
        tilt.position.z = once > 0 && onceKind === 'attack' ? Math.sin((once / 0.8) * Math.PI) * 0.7 : 0;
      }
    },
    dispose() { mixer?.stopAllAction(); root.removeFromParent(); },
  };
  actor.setBase('idle');
  return actor;
}

/** El hueso y la malla de la cabeza comparten nombre en el archivo: se separan una sola vez. */
async function loadPeople(sex: 'm' | 'f') {
  const gltf = await loadModel(`people_${sex}`);
  gltf.scene.traverse((o) => {
    if (!/^Head(_\d+)?$/.test(o.name)) return;
    o.name = (o as THREE.Bone).isBone ? 'Head' : 'HeadMesh';
  });
  return gltf;
}

/** Tiñe solo la tela (verde en la ropa de explorador, lino claro en la de campesino) y deja cuero y metal como están. */
function dye(m: THREE.MeshStandardMaterial, color: THREE.Color, ranger: boolean) {
  const uniform = { value: color };
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uDye = uniform;
    sh.fragmentShader = `uniform vec3 uDye;\n${sh.fragmentShader}`.replace('#include <map_fragment>', `#include <map_fragment>
      { vec3 c0 = diffuseColor.rgb; float l0 = dot(c0, vec3(.3,.59,.11));
        float k0 = ${ranger ? 'smoothstep(.004,.03, c0.g - max(c0.r, c0.b))' : 'smoothstep(.16,.34,l0)*smoothstep(.62,.5,c0.b/max(c0.r,.01)*.6)'};
        diffuseColor.rgb = mix(c0 * 1.25, uDye * ${ranger ? '(.16 + l0 * 5.2)' : '(.1 + l0 * 1.7)'}, k0); }`);
  };
  m.customProgramCacheKey = () => `dye${ranger}`;
}

async function createPerson(look: Look): Promise<Actor> {
  const sex = look.body as 'm' | 'f';
  const [gltf, clips, weapon, shield] = await Promise.all([
    loadPeople(sex), loadAnims(), look.weapon ? makeWeapon(look.weapon) : null, look.shield ? loadModel('props/kite_shield') : null,
  ]);
  const inner = SkeletonUtils.clone(gltf.scene) as THREE.Group;
  const root = new THREE.Group();
  root.add(inner);

  const sp = look.special;
  const wanted = new Set<string>();
  if (sp === 'armor' || sp === 'gargoyle') wanted.add('Body');
  else if (sp !== 'skeleton') {
    wanted.add('HeadMesh').add('Eyes');
    if (sp !== 'ghoul' && sp !== 'kobold') wanted.add('Eyebrows');
    for (const part of ['Arms', 'Body', 'Feet', 'Legs']) wanted.add(`${look.outfit === 'ranger' ? 'Ranger' : 'Peasant'}_${part}`);
    if (look.outfit === 'ranger') ['Ranger_Feet_Boots', 'Ranger_Body_Belt_1', 'Ranger_Body_Belt_2', 'Ranger_Arms_Bracer'].forEach((n) => wanted.add(n));
    if (look.plate) wanted.add('Ranger_Acc_Pauldron').add('Ranger_Acc_Pauldrons');
    if (look.hood) wanted.add('Ranger_Head_Hood');
    else if (look.hair) wanted.add(look.hair);
    if (look.beard) wanted.add('Hair_Beard');
  }

  const bones = new Map<string, THREE.Object3D>();
  const drop: THREE.Object3D[] = [];
  const owned: THREE.Material[] = [];
  const mats = new Map<THREE.Material, THREE.Material>();
  const cloth = new THREE.Color(look.cloth ?? '#ffffff');
  const skin = new THREE.Color(look.skin ?? LIGHT);
  const paint = (src: THREE.Material): THREE.Material => {
    const hit = mats.get(src);
    if (hit) return hit;
    const m = (src as THREE.MeshStandardMaterial).clone();
    owned.push(m);
    if (sp === 'gargoyle') { m.map = null; m.color.set(look.skin ?? '#777b84'); m.roughness = 0.95; m.metalness = 0; m.aoMap = null; m.roughnessMap = null; }
    else if (sp === 'armor') { m.map = null; m.color.set('#8d95a3'); m.metalness = 0.95; m.roughness = 0.36; m.roughnessMap = null; m.metalnessMap = null; }
    // La textura de piel del paquete es oscura: el color la multiplica por encima de 1 para lograr todos los tonos.
    else if (/Superhero|Regular/.test(m.name)) { m.color.copy(skin).multiply(new THREE.Color(0.94, 1.06, 1.3)).multiplyScalar(sp === 'ghoul' ? 1.1 : 1.32); m.roughness = 0.72; m.roughnessMap = null; }
    else if (/Hair/.test(m.name)) { m.color.set(look.hairColor ?? '#3a2417').multiplyScalar(1.8); m.side = THREE.DoubleSide; }
    else if (/Peasant|Ranger/.test(m.name)) dye(m, cloth, /Ranger/.test(m.name));
    mats.set(src, m);
    return m;
  };
  inner.traverse((o) => {
    if ((o as THREE.Bone).isBone) bones.set(o.name, o);
    if (!isMesh(o)) return;
    // Un nodo con varios materiales llega como grupo: cuenta el nombre del nodo padre.
    const name = wanted.has(o.name) ? o.name : (o.parent?.name ?? '');
    if (!wanted.has(name)) { drop.push(o); return; }
    o.castShadow = true; o.receiveShadow = true; o.frustumCulled = false;
    o.material = Array.isArray(o.material) ? o.material.map(paint) : paint(o.material);
  });
  drop.forEach((o) => o.removeFromParent());
  root.updateMatrixWorld(true);
  const wp = (n: string) => bones.get(n)!.getWorldPosition(new THREE.Vector3());
  const headTop = wp('Head').y + 0.2;

  if (sp === 'skeleton') buildSkeleton(root, bones);
  if (look.eyes) {
    const g = new THREE.Group(); const h = wp('Head');
    const e = glow(look.eyes, 2.6); owned.push(e);
    const z = sp === 'skeleton' ? 0.108 : sp === 'kobold' ? 0.12 : 0.112;
    const y = sp === 'skeleton' ? 0.078 : 0.082;
    for (const x of [-0.033, 0.033]) add(g, new THREE.SphereGeometry(0.0125, 10, 8), e, x, y, z).castShadow = false;
    g.position.copy(h);
    hang(root, bones.get('Head')!, g);
  }
  if (sp === 'kobold') {
    const m = new THREE.MeshStandardMaterial({ color: skin.clone(), roughness: 0.7 });
    const horn = new THREE.MeshStandardMaterial({ color: '#d8c9a4', roughness: 0.5 });
    owned.push(m, horn);
    const g = new THREE.Group(); g.position.copy(wp('Head'));
    const snout = add(g, new THREE.CapsuleGeometry(0.052, 0.12, 5, 12), m, 0, 0.035, 0.14, Math.PI / 2 + 0.12); snout.scale.set(1.05, 1, 0.72);
    for (const x of [-0.02, 0.02]) add(g, new THREE.SphereGeometry(0.008, 8, 6), leather, x, 0.05, 0.252);
    for (const s of [-1, 1]) {
      add(g, new THREE.ConeGeometry(0.02, 0.16, 8), horn, s * 0.07, 0.215, -0.02, -0.7, 0, -s * 0.35);
      add(g, new THREE.ConeGeometry(0.007, 0.022, 5), horn, s * 0.03, 0.012, 0.2, Math.PI);
    }
    hang(root, bones.get('Head')!, g);
    const tail = new THREE.CatmullRomCurve3([[0, 0, -0.08], [0, -0.18, -0.24], [0.05, -0.42, -0.42], [0.02, -0.55, -0.72]].map(([x, y, z]) => new THREE.Vector3(x, y, z)));
    const tg = new THREE.TubeGeometry(tail, 18, 0.05, 8), tp = tg.getAttribute('position');
    const pts = tail.getSpacedPoints(18);
    for (let i = 0; i <= 18; i++) for (let j = 0; j <= 8; j++) { const n = i * 9 + j, k = 1 - (i / 18) * 0.85; tp.setXYZ(n, pts[i].x + (tp.getX(n) - pts[i].x) * k, pts[i].y + (tp.getY(n) - pts[i].y) * k, pts[i].z + (tp.getZ(n) - pts[i].z) * k); }
    const t = new THREE.Group(); add(t, tg, m); t.position.copy(wp('pelvis'));
    hang(root, bones.get('pelvis')!, t);
  }
  if (look.pointyEars) {
    const m = new THREE.MeshStandardMaterial({ color: skin.clone().multiplyScalar(0.82), roughness: 0.6 }); owned.push(m);
    const g = new THREE.Group(); g.position.copy(wp('Head'));
    for (const s of [-1, 1]) add(g, new THREE.ConeGeometry(0.021, 0.12, 8), m, s * 0.1, 0.088, -0.012, -0.55, 0, -s * 0.95).scale.z = 0.5;
    hang(root, bones.get('Head')!, g);
  }
  if (sp === 'gargoyle') {
    const m = new THREE.MeshStandardMaterial({ color: '#666a73', roughness: 0.95, side: THREE.DoubleSide }); owned.push(m);
    for (const s of [-1, 1]) {
      const sh = new THREE.Shape(); sh.moveTo(0, 0); sh.quadraticCurveTo(0.25, 0.62, 0.95, 0.72); sh.quadraticCurveTo(0.82, 0.34, 0.9, 0.02); sh.quadraticCurveTo(0.62, 0.16, 0.56, -0.24); sh.quadraticCurveTo(0.34, 0, 0.22, -0.34); sh.lineTo(0, -0.12);
      const w = new THREE.Mesh(new THREE.ExtrudeGeometry(sh, { depth: 0.02, bevelEnabled: true, bevelSize: 0.012, bevelThickness: 0.012, bevelSegments: 1 }), m);
      const p = wp('spine_03'); w.position.set(p.x + s * 0.06, p.y + 0.06, p.z - 0.12); w.scale.x = s; w.rotation.y = s * 0.5; w.castShadow = true;
      hang(root, bones.get('spine_03')!, w);
      const g = new THREE.Group(); g.position.copy(wp('Head')); add(g, new THREE.ConeGeometry(0.026, 0.2, 8), m, s * 0.07, 0.22, -0.03, -0.6, 0, -s * 0.4); hang(root, bones.get('Head')!, g);
    }
  }
  if (sp === 'armor') {
    // Peto sobre el cuerpo.
    const c = wp('spine_03'); const f = sex === 'f' ? 0.9 : 1;
    const torso = new THREE.LatheGeometry([[0.135, -0.26], [0.15, -0.12], [0.178, 0.02], [0.172, 0.1], [0.12, 0.17], [0.075, 0.2]].map(([x, y]) => new THREE.Vector2(x * f, y)), 26);
    const g = new THREE.Group(); g.position.set(c.x, c.y + 0.01, c.z + 0.012);
    const cu = add(g, torso, darkSteel); cu.scale.set(1.12, 1, 0.82);
    (cu.material as THREE.Material).side = THREE.DoubleSide;
    add(g, new THREE.TorusGeometry(0.145 * f, 0.009, 6, 30), brass, 0, -0.255, 0, Math.PI / 2).scale.set(1.12, 0.82, 1);
    hang(root, bones.get('spine_03')!, g);
  }
  if (sp === 'armor') {
    const g = new THREE.Group(); g.position.copy(wp('Head')); g.position.y += 0.085;
    add(g, new THREE.SphereGeometry(0.135, 24, 16, 0, Math.PI * 2, 0, Math.PI * 0.62), darkSteel);
    add(g, new THREE.CylinderGeometry(0.128, 0.1, 0.16, 22), darkSteel, 0, -0.1);
    add(g, new THREE.BoxGeometry(0.17, 0.02, 0.02), new THREE.MeshBasicMaterial({ color: '#05070b' }), 0, 0.0, 0.128);
    add(g, new THREE.BoxGeometry(0.02, 0.24, 0.02), brass, 0, -0.06, 0.132);
    hang(root, bones.get('Head')!, g);
    for (const s of ['l', 'r'] as const) {
      const p = add(new THREE.Group(), new THREE.SphereGeometry(0.115, 18, 12, 0, Math.PI * 2, 0, Math.PI / 2), darkSteel);
      p.position.copy(wp(`upperarm_${s}`)); p.position.y += 0.02; hang(root, bones.get(`upperarm_${s}`)!, p);
    }
  }
  let cape: Cape | null = null;
  if (look.cape) {
    const m = new THREE.MeshStandardMaterial({ color: new THREE.Color(look.cape).lerp(new THREE.Color('#3a332e'), 0.28), roughness: 0.92, side: THREE.DoubleSide }); owned.push(m);
    cape = new Cape(m, wp('spine_03').y * 0.82);
    root.add(cape.mesh);
  }

  if (weapon) {
    const s = look.weapon === 'bow' || look.weapon === 'lute' ? 'l' : 'r';
    const hand = wp(`hand_${s}`), finger = wp(`middle_01_${s}`).sub(hand);
    const up = wp(`index_01_${s}`).sub(wp(`pinky_01_${s}`)).normalize();
    const f = finger.clone().normalize();
    up.addScaledVector(f, -up.dot(f)).normalize();
    const palm = new THREE.Vector3().crossVectors(up, f).multiplyScalar(s === 'r' ? 1 : -1).normalize();
    weapon.position.copy(hand).addScaledVector(finger, 0.86).addScaledVector(palm, 0.032);
    weapon.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(new THREE.Vector3().crossVectors(up, f).normalize(), up, f));
    // Un arma no se achica tanto como quien la lleva.
    weapon.scale.setScalar(Math.min(1.3, 1 / Math.sqrt(look.scale ?? 1)));
    hang(root, bones.get(`hand_${s}`)!, weapon);
  }
  let guard: THREE.Group | null = null;
  if (shield) {
    // El escudo sigue a la mano pero se mantiene vertical, como lo llevaría una persona.
    guard = new THREE.Group();
    const o = shield.scene.clone(true); o.scale.setScalar(0.62); o.traverse((x) => { x.castShadow = true; });
    guard.add(o); root.add(guard);
  }

  const k = look.scale ?? 1;
  root.scale.set(1, 1, 1);
  inner.scale.multiply(new THREE.Vector3(k * (look.width ?? 1), k, k * (look.width ?? 1)));

  const mixer = new THREE.AnimationMixer(inner);
  const seed = Math.random();
  const magic = look.weapon === 'staff';
  const melee = look.weapon && !['staff', 'bow', 'lute'].includes(look.weapon);
  const BASE: Record<Parameters<Actor['setBase']>[0], string> = {
    idle: sp === 'ghoul' ? 'Zombie_Idle_Loop' : 'Idle_Loop',
    walk: sp === 'ghoul' ? 'Zombie_Walk_Fwd_Loop' : 'Walk_Loop',
    run: sp === 'ghoul' ? 'Zombie_Walk_Fwd_Loop' : 'Jog_Fwd_Loop',
    talk: 'Idle_Talking_Loop',
    combat: sp === 'ghoul' ? 'Zombie_Idle_Loop' : magic ? 'Spell_Simple_Idle_Loop' : melee ? 'Sword_Idle' : 'Idle_Loop',
    down: 'Death01', dead: 'Death01',
  };
  const GESTURE: Record<Parameters<Actor['gesture']>[0], string> = {
    attack: sp === 'ghoul' || sp === 'gargoyle' ? 'Zombie_Scratch' : magic ? 'Spell_Simple_Shoot' : look.weapon === 'bow' ? 'OverhandThrow' : 'Sword_Attack',
    cast: 'Spell_Simple_Shoot', hit: 'Hit_Chest', interact: 'Interact', drink: 'Consume', block: melee ? 'Sword_Block' : 'Hit_Chest',
  };
  let base = '', state: Parameters<Actor['setBase']>[0] = 'idle', once = 0;
  let current: THREE.AnimationAction | null = null;
  const play = (name: string, loop: boolean, fade: number, speed = 1) => {
    const c = clips.get(name);
    if (!c) return 0;
    const a = mixer.clipAction(c);
    if (a !== current) current?.fadeOut(fade);
    a.reset().setLoop(loop ? THREE.LoopRepeat : THREE.LoopOnce, loop ? Infinity : 1);
    a.clampWhenFinished = true;
    a.timeScale = speed;
    if (loop) a.time = seed * c.duration;
    a.fadeIn(fade).play();
    current = a;
    return c.duration / speed;
  };
  const boneAt = (n: string, out: THREE.Vector3) => root.worldToLocal(bones.get(n)!.getWorldPosition(out));
  const v1 = new THREE.Vector3(), v2 = new THREE.Vector3();
  let clock = seed * 10;
  const actor: Actor = {
    root, height: headTop * k, ranged: look.weapon === 'bow' || look.weapon === 'staff',
    setBase(s) {
      state = s;
      const name = BASE[s];
      if (name === base) return;
      base = name;
      if (once > 0 && s !== 'dead' && s !== 'down') return;
      once = 0;
      play(name, name !== 'Death01', name === 'Death01' ? 0.12 : 0.22);
    },
    gesture(g) {
      if (state === 'dead' || state === 'down') return;
      once = play(GESTURE[g], false, 0.1, g === 'attack' ? 1.25 : 1.1) - 0.12;
    },
    update(dt) {
      mixer.update(dt);
      clock += dt;
      if (once > 0) { once -= dt; if (once <= 0) play(base, base !== 'Death01', 0.2); }
      if (!cape && !guard) return;
      root.updateMatrixWorld(true);
      const lying = state === 'down' || state === 'dead';
      if (cape) { boneAt('neck_01', v1); boneAt('spine_02', v2); cape.update(v1, v2, k, state === 'run' ? 1 : state === 'walk' ? 0.42 : 0, clock, dt, lying); }
      if (guard) {
        boneAt('hand_l', v1); boneAt('lowerarm_l', v2); v1.lerp(v2, 0.42);
        guard.position.copy(v1).add(v2.set(0.055, 0, 0.075).multiplyScalar(k));
        if (lying) { guard.position.y = 0.05; guard.rotation.set(-Math.PI / 2, 0, 0.4); } else guard.rotation.set(-0.08, 0.62, 0.05);
        guard.scale.setScalar(Math.max(0.78, k));
      }
    },
    dispose() { mixer.stopAllAction(); owned.forEach((m) => m.dispose()); root.removeFromParent(); },
  };
  actor.setBase('idle');
  mixer.update(0);
  return actor;
}
