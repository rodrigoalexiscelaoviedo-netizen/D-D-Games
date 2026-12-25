// /dev/retratos — fotografía a los personajes 3D para usarlos como retrato en toda la app.
// Manda cada imagen al puerto 5199 (scripts/3d/guardar-retratos.mjs), que la guarda en disco.

import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { createActor, HERO_LOOKS, monsterLook, NPC_LOOKS, type Look } from '../world3d/actors';

interface Shot { name: string; look: Look; glow: string; pose?: 'idle' | 'combat' }
const slug = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-');
const SHOTS: Shot[] = [
  ...Object.entries(HERO_LOOKS).map(([id, look]) => ({ name: `heroes_${id}`, look, glow: look.cape ?? look.cloth ?? '#6a4a2a' })),
  ...Object.entries(NPC_LOOKS).map(([id, look]) => ({ name: `npc_${slug(id)}`, look, glow: '#6b5236' })),
  { name: 'bestiario_celestial', look: { body: 'f', outfit: 'ranger', cloth: '#f6efdd', skin: '#ffd9bd', hair: 'Hair_Long', hairColor: '#f0dfb0', plate: true, cape: '#e9dcc0', eyes: '#ffe9a8' }, glow: '#c9a24b' },
  ...([['constructo', 'armadura'], ['demonio', 'demonio'], ['dragon', 'dragón'], ['esqueleto', 'esqueleto'], ['gigante', 'ogro'], ['humanoide', 'bandido']] as const).map(([id, m]) => ({ name: `bestiario_${id}`, look: monsterLook(m), glow: '#5a2a1c', pose: 'combat' as const })),
  ...['kobold', 'goblin', 'rata', 'lobo', 'necrofago', 'esqueleto', 'armadura', 'gargola', 'bandido', 'orco', 'cultista'].map((m) => ({ name: `monstruo_${m}`, look: monsterLook(m === 'necrofago' ? 'necrófago' : m), glow: '#5a2a1c', pose: 'combat' as const })),
];

export const Portraits = () => {
  const box = useRef<HTMLDivElement>(null);
  const [state, setState] = useState('Empezando');
  useEffect(() => {
    let alive = true;
    void (async () => {
      const W = 600, H = 760, r = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
      r.setSize(W, H); r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = 1.05; r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFSoftShadowMap;
      const env = new THREE.PMREMGenerator(r).fromScene(new RoomEnvironment(), 0.04).texture, only = new URLSearchParams(location.search).get('solo');
      for (const s of SHOTS.filter((x) => !only || x.name.includes(only))) {
        if (!alive) break;
        const scene = new THREE.Scene(); scene.environment = env; scene.environmentIntensity = 0.28;
        const c = document.createElement('canvas'); c.width = 300; c.height = 380;
        const g = c.getContext('2d')!, glow = new THREE.Color(s.glow).lerp(new THREE.Color('#6b5236'), 0.35);
        const grad = g.createRadialGradient(170, 130, 10, 150, 190, 270); grad.addColorStop(0, `#${glow.clone().multiplyScalar(1.1).getHexString()}`); grad.addColorStop(0.55, `#${glow.clone().multiplyScalar(0.28).getHexString()}`); grad.addColorStop(1, '#0c0907');
        g.fillStyle = grad; g.fillRect(0, 0, 300, 380);
        const bg = new THREE.CanvasTexture(c); bg.colorSpace = THREE.SRGBColorSpace; scene.background = bg;
        const actor = await createActor(s.look); scene.add(actor.root); actor.setBase(s.pose ?? 'idle');
        const beast = s.look.body === 'wolf' || s.look.body === 'rat', h = actor.height, w = Math.max(1, s.look.width ?? 1);
        const light = (color: string, k: number, x: number, y: number, z: number, shadow = false) => { const l = new THREE.DirectionalLight(color, k); l.position.set(x, y * h, z); l.target.position.set(0, h * 0.8, 0); l.castShadow = shadow; l.shadow.mapSize.set(2048, 2048); l.shadow.bias = -0.0004; l.shadow.normalBias = 0.02; const q = l.shadow.camera; q.left = q.bottom = -1.4; q.right = q.top = 1.4; scene.add(l, l.target); };
        light('#ffe2bd', 3.4, 1.9, 1.7, 2.2, true); light('#8fb0ff', 2.6, -2.2, 1.5, -1.6); light('#ffb070', 0.7, -2, 0.7, 1.6);
        for (let i = 0; i < 70; i++) actor.update(1 / 60);
        scene.updateMatrixWorld(true);
        // El centro del encuadre es la cabeza real, también agachada en guardia.
        let head: THREE.Vector3 | null = null; actor.root.traverse((o) => { if ((o as THREE.Bone).isBone && o.name === 'Head') head = o.getWorldPosition(new THREE.Vector3()); });
        const at = (head as THREE.Vector3 | null) ?? new THREE.Vector3(0, h * 0.88, 0);
        const cam = new THREE.PerspectiveCamera(24, W / H, 0.05, 30), a = beast ? 0.72 : 0.36, d = (beast ? 3.3 : 2.05) * (beast ? 1 : Math.max(0.72, h / 1.75)) * (1 + (w - 1) * 0.6), y = at.y - 0.13 * (h / 1.75);
        cam.position.set(at.x + Math.sin(a) * d, y + 0.04, at.z + Math.cos(a) * d); cam.lookAt(at.x, y, at.z);
        // Los animales van enteros y arriba, dentro del recorte redondo que usan las listas.
        r.toneMappingExposure = s.look.body === 'wolf' ? 2.6 : 1.05;
        if (beast) { const bd = s.look.body === 'rat' ? 5.6 : 7.4, by = h * 0.5 - 0.09 * bd; cam.position.set(Math.sin(a) * bd, by + 0.5, Math.cos(a) * bd); cam.lookAt(0, by, 0); }
        r.render(scene, cam); r.render(scene, cam);
        const url = r.domElement.toDataURL('image/png');
        const img = new Image(); img.src = url; img.width = 150; img.title = s.name; box.current?.append(img);
        await fetch(`http://localhost:5199/${s.name}`, { method: 'POST', body: url }).catch(() => undefined);
        actor.dispose(); setState(s.name);
        await new Promise((ok) => setTimeout(ok, 0));
      }
      r.dispose(); setState('Listo');
    })();
    return () => { alive = false; };
  }, []);
  return <main style={{ padding: 12, background: '#0c0907', color: '#ede4d3', minHeight: '100vh' }}><p>{state}</p><div ref={box} style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }} /></main>;
};
