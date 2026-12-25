// El escenario en movimiento: personajes, cámara, controles, señales y efectos.
// No sabe nada de reglas ni de la base de datos: recibe qué mostrar y avisa qué se tocó.

import * as THREE from 'three';
import type { Place } from './places';
import { CELL, type Cell, type Hotspot, type Layout, type Vec2, findPath, idx, toCell, toWorld, walkable } from './layout';
import { type Actor, type Look, createActor } from './actors';
import { type Held, createHeld } from './firstperson';
import { type Quality, noise3 } from './assets';
import { type World, buildWorld } from './world';
import type { CameraMode } from './settings';

export interface ActorView {
  id: string;
  look: Look;
  name: string;
  cell: Cell;
  side: 'hero' | 'enemy' | 'npc';
  hp?: number;
  hpMax?: number;
  pose?: 'idle' | 'talk' | 'combat' | 'down' | 'dead';
  /** Lo mueve otra persona desde su aparato (ver remote). */
  player?: boolean;
  /** Radianes; si falta, mira al grupo o al rival más cercano. */
  facing?: number;
}

export interface FxEvent { n: number; kind: 'attack' | 'heal' | 'buff' | 'move' | 'save' | 'info'; actor: string; target?: string; hit?: boolean; crit?: boolean; amount?: number }

export interface StageView {
  actors: ActorView[];
  /** A quién sigue la cámara. */
  focus: string;
  /** Exploración: el foco se mueve libre y los demás héroes lo siguen. */
  explore: boolean;
  hotspots: (Hotspot & { done?: boolean })[];
  /** Combate: casillas a las que se puede ir y rivales que se pueden atacar. */
  reach: Cell[];
  targets: string[];
  active?: string;
  camera: CameraMode;
  sensitivity: number;
  /** Pausa los controles (diálogos abiertos). */
  frozen?: boolean;
}

export interface StageEvents {
  onNear?(id: string | null): void;
  onInteract?(id: string): void;
  onCell?(cell: Cell): void;
  onActor?(id: string): void;
  onFps?(fps: number): void;
}

interface Body {
  view: ActorView; actor: Actor | null; pos: THREE.Vector3; yaw: number; path: Vec2[]; speed: number;
  label: HTMLDivElement; bar: HTMLElement; shownHp: number; look: string; hpHold: number;
}

const COLORS = { npc: '#e3bd63', check: '#8fc7ff', handout: '#f0dfb8', treasure: '#ffcf4a', exit: '#7fe0a0' } as const;
const RADIUS = 0.34;
const angleTo = (from: number, to: number) => Math.atan2(Math.sin(to - from), Math.cos(to - from));

const ENEMY = new THREE.Color('#ff4a38').multiplyScalar(1.3), ALLY = new THREE.Color('#6fc7ff');

export class Stage {
  readonly scene: THREE.Scene;
  readonly camera: THREE.PerspectiveCamera;
  readonly input = { x: 0, y: 0, run: false };
  world: World | null = null;
  /** Encuadre fijo sobre un personaje (retratos y revisión). */
  photo: { id: string; dist: number; angle: number; height: number; fov: number; drop?: number } | null = null;
  events: StageEvents = {};
  private labels: HTMLElement;
  private layout: Layout;
  private bodies = new Map<string, Body>();
  private view: StageView | null = null;
  private yaw = 0;
  private pitch = 0.12;
  /** Hacia dónde gira sola la cámara al empezar un combate o al cambiar de héroe. */
  private aim: number | null = null;
  private zoom = 1;
  private camPos = new THREE.Vector3();
  private camLook = new THREE.Vector3();
  private snap = true;
  private keys = new Set<string>();
  private trail: Vec2[] = [];
  private near: string | null = null;
  private goal: string | null = null;
  private time = 0;
  private shake = 0;
  private lastFx = -1;
  private timers: { at: number; run: () => void }[] = [];
  private sparks: { points: THREE.Points; vel: Float32Array; life: number; gravity: number }[] = [];
  private shots: { mesh: THREE.Object3D; from: THREE.Vector3; to: THREE.Vector3; t: number; dur: number; done: () => void }[] = [];
  private markers = new THREE.Group();
  private marks = new Map<string, { group: THREE.Group; label: HTMLDivElement; base: number }>();
  private tiles: THREE.InstancedMesh;
  private ring: THREE.Mesh;
  /** Relleno para la vista táctica: desde arriba hay que ver bien todo el tablero. */
  private fill = new THREE.HemisphereLight('#e8dcc8', '#8d8070', 0);
  private frames = { n: 0, t: 0, warm: 0 };
  private disposed = false;
  private held: Held | null = null;
  private heldLook = '';
  private readonly tmp = new THREE.Vector3();
  /** Aro a los pies: celeste los propios, rojo los enemigos. */
  private readonly feet: THREE.InstancedMesh;
  private readonly m4 = new THREE.Matrix4();

  constructor(scene: THREE.Scene, camera: THREE.PerspectiveCamera, labels: HTMLElement, layout: Layout) {
    this.scene = scene; this.camera = camera; this.labels = labels; this.layout = layout;
    this.yaw = layout.facing;
    const tg = new THREE.PlaneGeometry(CELL * 0.9, CELL * 0.9).rotateX(-Math.PI / 2);
    const tm = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, uniforms: { uT: { value: 0 }, uK: { value: 1 } },
      vertexShader: 'varying vec2 vUv; varying vec3 vC; void main(){ vUv=uv; vC=instanceColor; gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.); }',
      fragmentShader: 'uniform float uT, uK; varying vec2 vUv; varying vec3 vC; void main(){ vec2 p=abs(vUv-.5)*2.; float e=max(p.x,p.y); float b=smoothstep(.82,.94,e)*smoothstep(1.,.97,e); gl_FragColor=vec4(vC,(b*.75+.13+.04*sin(uT*3.))*uK); }',
    });
    this.tiles = new THREE.InstancedMesh(tg, tm, 400);
    this.tiles.setColorAt(0, new THREE.Color('#fff'));
    this.tiles.count = 0; this.tiles.frustumCulled = false; this.tiles.renderOrder = 8;
    this.ring = new THREE.Mesh(new THREE.RingGeometry(0.5, 0.6, 44).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: new THREE.Color('#ffd36a').multiplyScalar(1.6), transparent: true, opacity: 0.9, depthWrite: false, toneMapped: false }));
    this.ring.renderOrder = 9; this.ring.visible = false;
    this.feet = new THREE.InstancedMesh(new THREE.RingGeometry(0.44, 0.5, 36).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.8, depthWrite: false, toneMapped: false }), 40);
    this.feet.renderOrder = 8; this.feet.frustumCulled = false; this.feet.count = 0;
    scene.add(this.feet, this.tiles, this.ring, this.markers, this.fill);
  }

  async load(place: Place, quality: Quality) {
    const world = await buildWorld(place, this.layout, quality);
    if (this.disposed) { world.dispose(); return; }
    this.world = world;
    this.scene.add(world.group);
    const m = place.mood;
    this.scene.fog = new THREE.Fog(m.fog, m.fogFar * (m.enclosed ? 0.25 : 0.2), m.fogFar * (m.enclosed ? 1 : 1.5));
    this.scene.background = new THREE.Color(m.fog);
  }

  // ── Datos que llegan de la pantalla ───────────────────────────────────────────────────
  async setView(v: StageView) {
    const prev = this.view;
    this.view = v;
    if (prev && prev.camera !== v.camera) this.snap = v.camera === 'first' || prev.camera === 'first';
    const ids = new Set(v.actors.map((a) => a.id));
    for (const [id, b] of this.bodies) if (!ids.has(id)) { b.actor?.dispose(); b.label.remove(); this.bodies.delete(id); }
    const loading: Promise<void>[] = [];
    for (const a of v.actors) {
      const look = JSON.stringify(a.look);
      let b = this.bodies.get(a.id);
      const w = toWorld(a.cell);
      if (!b || b.look !== look) {
        b?.actor?.dispose(); b?.label.remove();
        const label = document.createElement('div'); label.className = `w3-label is-${a.side}`;
        label.innerHTML = '<span></span><i><b></b></i>';
        label.firstElementChild!.textContent = a.name;
        this.labels.append(label);
        const nb: Body = { view: a, actor: null, pos: new THREE.Vector3(w.x, 0, w.z), yaw: a.facing ?? this.layout.facing, path: [], speed: 3.4, label, bar: label.querySelector('b')!, shownHp: a.hp ?? 0, look, hpHold: 0 };
        this.bodies.set(a.id, nb); b = nb;
        loading.push(createActor(a.look).then((actor) => {
          if (this.disposed || this.bodies.get(a.id) !== nb) { actor.dispose(); return; }
          nb.actor = actor;
          actor.root.position.copy(nb.pos); actor.root.rotation.y = nb.yaw;
          if (nb.view.pose === 'dead' || nb.view.pose === 'down') { actor.setBase(nb.view.pose); actor.update(3); }
          this.scene.add(actor.root);
        }));
      } else if (!v.explore && (b.view.cell.x !== a.cell.x || b.view.cell.y !== a.cell.y)) {
        const path = findPath(this.layout, b.view.cell, a.cell);
        b.path = (path.length ? path : [a.cell]).map(toWorld);
      } else if (!v.explore && prev?.explore) b.path = [w];
      b.view = a;
      b.label.classList.toggle('is-active', v.active === a.id);
      b.label.classList.toggle('is-target', v.targets.includes(a.id));
      b.label.classList.toggle('has-hp', a.hpMax != null && !v.explore);
    }
    if (!v.explore && (!prev || prev.explore || prev.focus !== v.focus)) {
      this.aim = this.towardsRivals(v);
      if (!prev && this.aim != null) { this.yaw = this.aim; this.aim = null; }
    } else if (v.explore) this.aim = null;
    this.setTiles(v);
    this.setMarkers(v);
    await Promise.all(loading);
  }

  /** Ángulo desde el foco hacia el centro de los rivales en pie: los más cercanos pesan más. */
  private towardsRivals(v: StageView): number | null {
    const me = v.actors.find((a) => a.id === v.focus);
    if (!me) return null;
    const from = toWorld(me.cell);
    let x = 0, z = 0;
    for (const a of v.actors) {
      if (a.side === me.side || a.side === 'npc' || a.pose === 'dead' || a.pose === 'down') continue;
      const w = toWorld(a.cell), dx = w.x - from.x, dz = w.z - from.z, d = Math.max(0.5, Math.hypot(dx, dz));
      x += dx / (d * d); z += dz / (d * d);
    }
    return Math.hypot(x, z) < 1e-3 ? null : Math.atan2(x, z);
  }

  private setTiles(v: StageView) {
    const M = new THREE.Matrix4(), green = new THREE.Color('#6fc7ff'), red = new THREE.Color('#ff5a48'), heal = new THREE.Color('#7be08a');
    let n = 0;
    const put = (c: Cell, col: THREE.Color) => { if (n >= 400) return; const w = toWorld(c); this.tiles.setMatrixAt(n, M.makeTranslation(w.x, 0.1, w.z)); this.tiles.setColorAt(n++, col); };
    v.reach.forEach((c) => put(c, green));
    v.targets.forEach((id) => { const a = v.actors.find((x) => x.id === id); if (a) put(a.cell, a.side === 'enemy' ? red : heal); });
    this.tiles.count = n; this.tiles.instanceMatrix.needsUpdate = true;
    if (this.tiles.instanceColor) this.tiles.instanceColor.needsUpdate = true;
  }

  private setMarkers(v: StageView) {
    const want = new Map(v.hotspots.filter((h) => !h.done).map((h) => [h.id, h]));
    for (const [id, m] of this.marks) if (!want.has(id)) { this.markers.remove(m.group); m.label.remove(); this.marks.delete(id); if (this.near === id) { this.near = null; this.events.onNear?.(null); } }
    for (const h of want.values()) {
      if (this.marks.has(h.id)) continue;
      const w = toWorld(h.cell), g = new THREE.Group(), color = new THREE.Color(COLORS[h.kind]).multiplyScalar(1.7);
      g.position.set(w.x, 0, w.z);
      const mat = new THREE.MeshBasicMaterial({ color, toneMapped: false, transparent: true, opacity: 0.95 });
      const base = h.kind === 'npc' ? 2.25 : h.kind === 'exit' ? 1.9 : 1.15;
      const gem = new THREE.Mesh(new THREE.OctahedronGeometry(h.kind === 'npc' ? 0.09 : 0.13, 0).scale(1, 1.6, 1), mat); gem.name = 'gem'; gem.position.y = base; g.add(gem);
      const beam = new THREE.Mesh(new THREE.CylinderGeometry(h.kind === 'exit' ? 0.62 : 0.3, h.kind === 'exit' ? 0.62 : 0.3, h.kind === 'exit' ? 2.4 : 1.1, 26, 1, true), new THREE.ShaderMaterial({
        transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { c: { value: new THREE.Color(COLORS[h.kind]) } },
        vertexShader: 'varying float v; void main(){ v=uv.y; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }', fragmentShader: 'uniform vec3 c; varying float v; void main(){ gl_FragColor=vec4(c,pow(1.-v,2.2)*.42); }',
      }));
      beam.position.y = h.kind === 'exit' ? 1.2 : 0.55; if (h.kind !== 'npc') g.add(beam);
      this.markers.add(g);
      const label = document.createElement('div'); label.className = `w3-mark is-${h.kind}`; label.textContent = h.label; this.labels.append(label);
      this.marks.set(h.id, { group: g, label, base });
    }
  }

  /** Reproduce lo que pasó en el combate (golpes, curas, caídas). */
  play(events: FxEvent[]) {
    if (events.length && events[0].n === 0 && this.lastFx > events[events.length - 1].n) this.lastFx = -1;
    for (const e of events) {
      if (e.n <= this.lastFx) continue;
      this.lastFx = e.n;
      const a = this.bodies.get(e.actor), t = e.target ? this.bodies.get(e.target) : undefined;
      if (e.kind === 'attack' && a && t) {
        t.hpHold = 1.2;
        const wait = () => a.path.length > 0;
        this.when(wait, () => {
          a.yaw = Math.atan2(t.pos.x - a.pos.x, t.pos.z - a.pos.z);
          a.actor?.gesture('attack');
          if (a === this.bodies.get(this.view?.focus ?? '')) this.held?.swing();
          const land = () => this.impact(t, e);
          const far = a.pos.distanceTo(t.pos) > CELL * 2.2;
          if (a.actor?.ranged || far) this.after(0.38, () => this.shoot(a, t, land)); else this.after(0.42, land);
        });
      } else if (e.kind === 'heal') {
        const who = t ?? a;
        a?.actor?.gesture(t && t !== a ? 'cast' : 'drink');
        this.after(0.4, () => { if (who) { this.burst(who.pos, '#8dffb0', 34, 1.6, -0.6); this.float(who, `+${e.amount ?? 0}`, 'is-heal'); } });
      } else if (e.kind === 'buff' && a) { a.actor?.gesture('block'); this.burst(a.pos, '#ffd36a', 26, 1.3, -0.8); }
    }
  }

  skipFx(n: number) { this.lastFx = n; }

  private impact(t: Body, e: FxEvent) {
    t.hpHold = 0;
    if (e.hit) {
      t.actor?.gesture('hit');
      this.burst(t.pos, e.crit ? '#ffd36a' : '#ff7a4a', e.crit ? 60 : 26, e.crit ? 4.2 : 2.7, 7);
      this.shake = e.crit ? 0.32 : 0.14;
      this.float(t, e.crit ? `¡${e.amount}!` : `${e.amount}`, e.crit ? 'is-crit' : 'is-hit');
    } else { t.actor?.gesture('block'); this.float(t, 'Falla', 'is-miss'); }
  }

  private shoot(a: Body, t: Body, done: () => void) {
    const magic = a.view.look.weapon === 'staff' || !!a.view.look.special;
    const mesh = magic
      ? new THREE.Mesh(new THREE.SphereGeometry(0.11, 14, 10), new THREE.MeshBasicMaterial({ color: new THREE.Color('#ff9a4a').multiplyScalar(4), toneMapped: false }))
      : new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.8, 6).rotateX(Math.PI / 2), new THREE.MeshStandardMaterial({ color: '#d9c49a' }));
    const from = a.pos.clone().setY((a.actor?.height ?? 1.7) * 0.72), to = t.pos.clone().setY((t.actor?.height ?? 1.7) * 0.6);
    mesh.position.copy(from); mesh.lookAt(to); this.scene.add(mesh);
    this.shots.push({ mesh, from, to, t: 0, dur: Math.max(0.12, from.distanceTo(to) / (magic ? 15 : 24)), done });
  }

  private burst(at: THREE.Vector3, color: string, n: number, force: number, gravity: number) {
    const pos = new Float32Array(n * 3), vel = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const a = Math.random() * 6.283, u = Math.random();
      pos.set([at.x + Math.cos(a) * 0.2, 0.6 + Math.random() * 0.8, at.z + Math.sin(a) * 0.2], i * 3);
      vel.set([Math.cos(a) * force * u, (0.4 + Math.random()) * force * (gravity < 0 ? 0.3 : 0.7), Math.sin(a) * force * u], i * 3);
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const points = new THREE.Points(g, new THREE.PointsMaterial({ color: new THREE.Color(color).multiplyScalar(2.4), size: 0.065, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }));
    points.frustumCulled = false; this.scene.add(points);
    this.sparks.push({ points, vel, life: 0.9, gravity });
  }

  private float(b: Body, text: string, cls: string) {
    const el = document.createElement('div'); el.className = `w3-float ${cls}`; el.textContent = text;
    b.label.append(el); setTimeout(() => el.remove(), 1500);
  }
  private after(s: number, run: () => void) { this.timers.push({ at: this.time + s, run }); }
  private when(busy: () => boolean, run: () => void) { if (busy()) this.after(0.1, () => this.when(busy, run)); else run(); }

  // ── Controles ─────────────────────────────────────────────────────────────────────────
  key(code: string, down: boolean) {
    if (down) this.keys.add(code); else this.keys.delete(code);
    if (down && (code === 'KeyE' || code === 'Enter') && this.near && !this.view?.frozen) this.events.onInteract?.(this.near);
  }
  releaseKeys() { this.keys.clear(); this.input.x = this.input.y = 0; }
  look(dx: number, dy: number) {
    const k = 0.0042 * (this.view?.sensitivity ?? 1);
    this.yaw -= dx * k;
    this.aim = null;
    this.pitch = THREE.MathUtils.clamp(this.pitch + dy * k * 0.8, this.view?.camera === 'first' ? -1.1 : -0.25, 1.15);
  }
  zoomBy(f: number) { this.zoom = THREE.MathUtils.clamp(this.zoom * f, 0.5, 1.9); }

  /** Toque o clic: personaje, punto de interés o suelo. */
  tap(ndc: THREE.Vector2) {
    const v = this.view;
    if (!v || v.frozen) return;
    const ray = new THREE.Raycaster(); ray.setFromCamera(ndc, this.camera);
    let hit: { id: string; d: number } | null = null;
    const test = (id: string, p: THREE.Vector3, h: number, r: number) => {
      const top = p.clone().setY(h), on = new THREE.Vector3(), d = Math.sqrt(ray.ray.distanceSqToSegment(p, top, on)), depth = on.distanceTo(ray.ray.origin);
      if (d < r && (!hit || depth < hit.d)) hit = { id, d: depth };
    };
    // En combate solo cuentan los enemigos y a quien se puede elegir: otro compañero cerca de la cámara taparía las casillas.
    for (const [id, b] of this.bodies) if (id !== v.focus && (v.explore || v.targets.includes(id) || b.view.side === 'enemy' && b.view.pose !== 'dead')) test(id, b.pos, b.actor?.height ?? 1.6, 0.5);
    for (const [id, m] of this.marks) test(id, m.group.position, m.base + 0.3, 0.6);
    const g = ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), new THREE.Vector3());
    const found = hit as { id: string; d: number } | null;
    if (found && (!g || found.d < g.distanceTo(ray.ray.origin) + 1)) {
      const mark = v.hotspots.find((h) => h.id === found.id || (h.kind === 'npc' && `npc:${h.index}` === found.id));
      if (v.explore && mark && !mark.done) { this.walkTo(mark.cell, mark.id); return; }
      if (!v.explore) { this.events.onActor?.(found.id); return; }
    }
    if (!g) return;
    const cell = toCell(g);
    if (!walkable(this.layout, cell)) return;
    if (v.explore) this.walkTo(cell); else this.events.onCell?.(cell);
  }

  /** Lleva al grupo hasta una casilla (y, si hay algo ahí, lo usa al llegar). */
  walkTo(cell: Cell, goal: string | null = null) {
    const b = this.view && this.bodies.get(this.view.focus);
    if (!b) return;
    b.path = findPath(this.layout, toCell(b.pos), cell).map(toWorld);
    this.goal = goal;
    if (goal && !b.path.length) { this.goal = null; this.events.onInteract?.(goal); }
  }

  /** Posición de otro jugador conectado. */
  remote(id: string, x: number, z: number) { const b = this.bodies.get(id); if (b?.view.player && this.free(x, z)) b.path = [{ x, z }]; }
  /** Dónde está quien juega en este aparato. */
  where() { const b = this.view && this.bodies.get(this.view.focus); return b ? { x: b.pos.x, z: b.pos.z } : null; }

  // ── Cada cuadro ───────────────────────────────────────────────────────────────────────
  update(rawDt: number) {
    const v = this.view;
    if (!v || !this.world) return;
    const dt = Math.min(rawDt, 0.05);
    this.time += dt;
    const due = this.timers.filter((t) => t.at <= this.time);
    if (due.length) { this.timers = this.timers.filter((t) => t.at > this.time); due.forEach((t) => t.run()); }
    const lead = this.bodies.get(v.focus);
    if (lead && v.explore) this.explore(lead, v, dt);
    for (const [id, b] of this.bodies) if (!(v.explore && id === v.focus)) this.follow(b, v, lead, dt);
    for (const b of this.bodies.values()) {
      if (!b.actor) continue;
      b.actor.root.position.copy(b.pos);
      b.actor.root.rotation.y += angleTo(b.actor.root.rotation.y, b.yaw) * Math.min(1, dt * 11);
      b.actor.update(dt);
      b.actor.root.visible = !(v.camera === 'first' && b === lead && b.view.pose !== 'down' && b.view.pose !== 'dead');
    }
    this.moveCamera(lead, v, dt);
    this.showHeld(lead, v, dt);
    if (this.photo) this.clearShot(); else if (lead && v.camera === 'third') this.clearView(lead, v);
    this.cutWall(lead, v);
    const f = lead?.pos ?? this.camLook;
    this.world.update(this.time, dt, f);
    this.world.roof.visible = v.camera !== 'tactical' && this.camera.position.y < 3 && (() => { const c = toCell(this.camera.position); return !this.layout.enclosed || (c.x >= 0 && c.y >= 0 && c.x < this.layout.cols && c.y < this.layout.rows && this.layout.floor[idx(this.layout, c)] !== null); })();
    const tu = (this.tiles.material as THREE.ShaderMaterial).uniforms; tu.uT.value = this.time; tu.uK.value = v.camera === 'tactical' ? 0.9 : 0.42;
    const act = v.active ? this.bodies.get(v.active) : undefined;
    let n = 0;
    if (!v.explore) for (const b of this.bodies.values()) { if (n >= 40 || b.view.pose === 'dead' || !b.actor?.root.visible) continue; this.feet.setMatrixAt(n, this.m4.makeTranslation(b.pos.x, 0.11, b.pos.z)); this.feet.setColorAt(n++, b.view.side === 'enemy' ? ENEMY : ALLY); }
    if (n || this.feet.count) { this.feet.count = n; this.feet.instanceMatrix.needsUpdate = true; if (this.feet.instanceColor) this.feet.instanceColor.needsUpdate = true; }
    this.ring.visible = !!act && !v.explore;
    if (act) { this.ring.position.set(act.pos.x, 0.12, act.pos.z); this.ring.scale.setScalar(1 + Math.sin(this.time * 4) * 0.05); }
    for (const m of this.marks.values()) { const g = m.group.getObjectByName('gem'); if (g) { g.position.y = m.base + Math.sin(this.time * 2.2) * 0.06; g.rotation.y = this.time * 1.4; } }
    this.fill.intensity += ((v.camera === 'tactical' ? (this.layout.enclosed ? 2.2 : 0.7) : 0) - this.fill.intensity) * Math.min(1, dt * 5);
    this.effects(dt);
    this.project(v);
    this.measure(rawDt);
  }

  /** Los compañeros que quedan pegados a la cámara no tapan a quien se maneja. */
  private clearView(lead: Body, v: StageView) {
    const c = this.camera.position, dx = lead.pos.x - c.x, dz = lead.pos.z - c.z, d = Math.hypot(dx, dz) || 1;
    for (const o of this.bodies.values()) {
      if (o === lead || !o.actor || (!v.explore && o.view.side !== 'hero')) continue;
      const ox = o.pos.x - c.x, oz = o.pos.z - c.z, t = (ox * dx + oz * dz) / d;
      if (t > -0.4 && t < d - 0.35 && Math.abs(ox * dz - oz * dx) / d < 0.5) o.actor.root.visible = false;
    }
  }

  /** Si la cámara queda detrás de una pared, no se dibuja lo que cuelga de ella (puertas, antorchas). */
  private cutWall(lead: Body | undefined, v: StageView) {
    const cam = this.camera, l = this.layout;
    let near = 0.05;
    if (lead && l.enclosed && v.camera !== 'tactical' && !this.photo) {
      const c = cam.position, dx = lead.pos.x - c.x, dz = lead.pos.z - c.z, d = Math.hypot(dx, dz), n = Math.ceil(d / 0.1);
      let wall = -1;
      for (let i = 0; i < n; i++) { const k = toCell({ x: c.x + (dx * i) / n, z: c.z + (dz * i) / n }); if (k.x < 0 || k.y < 0 || k.x >= l.cols || k.y >= l.rows || l.floor[idx(l, k)] === null) wall = i; }
      if (wall >= 0) {
        // El corte es un plano frente a la cámara: se mide la profundidad de lo que cuelga y la de la cabeza.
        const f = cam.getWorldDirection(this.tmp), flat = Math.hypot(f.x, f.z), depth = (along: number, y: number) => along * flat + (y - c.y) * f.y;
        near = Math.max(0.05, Math.min(depth((wall / n) * d + 0.42, 1.1), depth(d - 0.3, 1.45)));
      }
    }
    if (Math.abs(cam.near - near) > 0.01) { cam.near = near; cam.updateProjectionMatrix(); }
  }

  /** En un primer plano no queda nadie entre la cámara y quien habla. */
  private clearShot() {
    const b = this.bodies.get(this.photo!.id); if (!b) return;
    const c = this.camera.position, dx = b.pos.x - c.x, dz = b.pos.z - c.z, d2 = dx * dx + dz * dz;
    for (const o of this.bodies.values()) {
      if (o === b || !o.actor) continue;
      const t = THREE.MathUtils.clamp(((o.pos.x - c.x) * dx + (o.pos.z - c.z) * dz) / d2, 0, 1);
      if (Math.hypot(o.pos.x - c.x - dx * t, o.pos.z - c.z - dz * t) < 0.85 || o.pos.distanceTo(b.pos) < 0.7) o.actor.root.visible = false;
    }
  }

  private free(x: number, z: number) {
    // Círculo contra casillas: se puede rozar una esquina sin atravesarla.
    const c = toCell({ x, z });
    for (let j = c.y - 1; j <= c.y + 1; j++) for (let i = c.x - 1; i <= c.x + 1; i++) {
      if (walkable(this.layout, { x: i, y: j })) continue;
      const dx = Math.max(i * CELL - x, 0, x - (i + 1) * CELL), dz = Math.max(j * CELL - z, 0, z - (j + 1) * CELL);
      if (dx * dx + dz * dz < RADIUS * RADIUS) return false;
    }
    return true;
  }

  private explore(b: Body, v: StageView, dt: number) {
    const k = this.keys;
    let mx = this.input.x + (k.has('KeyD') ? 1 : 0) - (k.has('KeyA') ? 1 : 0), my = this.input.y + (k.has('KeyW') || k.has('ArrowUp') ? 1 : 0) - (k.has('KeyS') || k.has('ArrowDown') ? 1 : 0);
    this.yaw += ((k.has('ArrowLeft') ? 1 : 0) - (k.has('ArrowRight') ? 1 : 0)) * dt * 2.3;
    if (v.frozen) { mx = my = 0; }
    const len = Math.hypot(mx, my);
    let moving = false, run = k.has('ShiftLeft') || k.has('ShiftRight') || this.input.run || len > 0.92 && this.input.y !== 0;
    if (len > 0.12) {
      b.path = []; this.goal = null;
      const m = Math.min(1, len), a = this.yaw + Math.atan2(-mx, my), speed = (run ? 4.4 : 2.1) * m;
      const dx = Math.sin(a) * speed * dt, dz = Math.cos(a) * speed * dt;
      if (this.free(b.pos.x + dx, b.pos.z)) b.pos.x += dx;
      if (this.free(b.pos.x, b.pos.z + dz)) b.pos.z += dz;
      b.yaw = v.camera === 'first' ? this.yaw : a; moving = true;
    } else if (b.path.length && !v.frozen) {
      run = b.path.length > 3; moving = this.step(b, run ? 4.2 : 2.3, dt);
      if (v.camera !== 'tactical' && b.path.length) this.yaw += angleTo(this.yaw, b.yaw) * Math.min(1, dt * 1.8);
      if (!b.path.length && this.goal) { const g = this.goal; this.goal = null; this.events.onInteract?.(g); }
    } else if (v.camera === 'first') b.yaw = this.yaw;
    b.actor?.setBase(moving ? (run ? 'run' : 'walk') : (b.view.pose ?? 'idle'));
    const last = this.trail[0];
    if (!last || Math.hypot(last.x - b.pos.x, last.z - b.pos.z) > 0.3) { this.trail.unshift({ x: b.pos.x, z: b.pos.z }); this.trail.length = Math.min(this.trail.length, 40); }
    let near: string | null = null, nd = 2.1;
    for (const h of v.hotspots) { if (h.done) continue; const w = toWorld(h.cell), d = Math.hypot(w.x - b.pos.x, w.z - b.pos.z); if (d < nd) { nd = d; near = h.id; } }
    if (near !== this.near) { this.near = near; this.events.onNear?.(near); }
  }

  private step(b: Body, speed: number, dt: number) {
    const t = b.path[0], dx = t.x - b.pos.x, dz = t.z - b.pos.z, d = Math.hypot(dx, dz), s = speed * dt;
    if (d > 0.02) b.yaw = Math.atan2(dx, dz);
    if (d <= s) { b.pos.x = t.x; b.pos.z = t.z; b.path.shift(); } else { b.pos.x += (dx / d) * s; b.pos.z += (dz / d) * s; }
    return true;
  }

  private follow(b: Body, v: StageView, lead: Body | undefined, dt: number) {
    const pose = b.view.pose ?? 'idle';
    if (pose === 'dead' || pose === 'down') { if (b.hpHold <= 0) { b.path = []; b.actor?.setBase(pose); return; } }
    if (v.explore && b.view.player) {
      const t = b.path[0], d = t ? Math.hypot(t.x - b.pos.x, t.z - b.pos.z) : 0;
      if (t && d > 5) { b.pos.x = t.x; b.pos.z = t.z; b.path = []; } else if (t && d > 0.06) { this.step(b, Math.max(1.4, Math.min(5.2, d * 3.2)), dt); b.actor?.setBase(d > 1 ? 'run' : 'walk'); } else { b.path = []; b.actor?.setBase(pose); }
      return;
    }
    if (v.explore && b.view.side === 'hero' && lead) {
      const order = v.actors.filter((a) => a.side === 'hero' && !a.player && a.id !== v.focus).findIndex((a) => a.id === b.view.id);
      const t = this.trail[Math.min(this.trail.length - 1, 4 + order * 4)];
      const d = t ? Math.hypot(t.x - b.pos.x, t.z - b.pos.z) : 0;
      if (t && this.trail.length > 4 + order * 2 && d > (b.path.length ? 0.15 : 0.9)) { b.path = [t]; this.step(b, d > 2 ? 4.8 : d > 1 ? 3 : 1.9, dt); b.actor?.setBase(d > 1.6 ? 'run' : 'walk'); }
      else { b.path = []; b.actor?.setBase(pose); }
      return;
    }
    if (b.path.length) { this.step(b, 3.6, dt); b.actor?.setBase('run'); return; }
    b.actor?.setBase(pose === 'dead' || pose === 'down' ? 'combat' : pose);
    if (b.view.facing != null) { b.yaw = b.view.facing; return; }
    let target: THREE.Vector3 | null = null;
    if (b.view.side === 'npc' && lead && lead.pos.distanceTo(b.pos) < 14) target = lead.pos;
    else if (!v.explore) { let bd = Infinity; for (const o of this.bodies.values()) { if (o.view.side === b.view.side || o.view.pose === 'dead' || o.view.pose === 'down') continue; const d = o.pos.distanceTo(b.pos); if (d < bd) { bd = d; target = o.pos; } } }
    if (target) b.yaw = Math.atan2(target.x - b.pos.x, target.z - b.pos.z);
  }

  private moveCamera(lead: Body | undefined, v: StageView, dt: number) {
    // Teléfono apaisado: el panel ocupa la derecha, así que quien habla se corre a la izquierda.
    const w = this.labels.clientWidth, hh = this.labels.clientHeight, aside = !!this.photo && hh < 480 && w > hh * 1.3;
    if (aside) this.camera.setViewOffset(w, hh, w * 0.24, 0, w, hh); else if (this.camera.view) this.camera.clearViewOffset();
    if (this.photo) {
      const s = this.photo, b = this.bodies.get(s.id);
      if (b) { const y = (b.actor?.height ?? 1.7) * s.height, a = b.yaw + s.angle; this.camera.position.set(b.pos.x + Math.sin(a) * s.dist, y + 0.05, b.pos.z + Math.cos(a) * s.dist); this.camera.lookAt(b.pos.x, y - (aside ? 0.08 : s.drop ?? 0), b.pos.z); this.camera.fov = s.fov; this.camera.updateProjectionMatrix(); return; }
    }
    const cam = this.camera, p = lead?.pos ?? this.tmp.set((this.layout.cols * CELL) / 2, 0, (this.layout.rows * CELL) / 2), h = Math.max(0.9, lead?.actor?.height ?? 1.75);
    const down = lead?.view.pose === 'down' || lead?.view.pose === 'dead';
    const k = this.keys;
    if (!v.explore) this.yaw += ((k.has('ArrowLeft') || k.has('KeyA') ? 1 : 0) - (k.has('ArrowRight') || k.has('KeyD') ? 1 : 0)) * dt * 2;
    if (this.aim != null) {
      const left = angleTo(this.yaw, this.aim);
      this.yaw += left * Math.min(1, dt * 4);
      if (Math.abs(left) < 0.01 || k.size) this.aim = null;
    }
    const pos = new THREE.Vector3(), look = new THREE.Vector3();
    let fov = 58;
    if (v.camera === 'tactical') {
      const a = 0.93, d = (this.camera.aspect < 0.8 ? 17 : 13.5) * this.zoom;
      // El encuadre se corre un poco hacia el centro del mapa para no mostrar vacío en los bordes.
      const cx = THREE.MathUtils.lerp(p.x, (this.layout.cols * CELL) / 2, 0.3), cz = THREE.MathUtils.lerp(p.z, (this.layout.rows * CELL) / 2, 0.3);
      // En combate el panel ocupa la parte de abajo: el centro sube para que no tape a nadie.
      const up = v.explore ? 0.6 : d * 0.13, ox = cx - Math.sin(this.yaw) * up, oz = cz - Math.cos(this.yaw) * up;
      look.set(ox, 0.5, oz); pos.set(ox - Math.sin(this.yaw) * Math.cos(a) * d, Math.sin(a) * d, oz - Math.cos(this.yaw) * Math.cos(a) * d); fov = 45;
    } else if (v.camera === 'first' && !down) {
      const c = Math.cos(this.pitch), fwd = new THREE.Vector3(Math.sin(this.yaw) * c, -Math.sin(this.pitch), Math.cos(this.yaw) * c);
      const bob = lead && v.explore && (Math.abs(this.input.y) + Math.abs(this.input.x) > 0.1 || k.size || lead.path.length) ? Math.sin(this.time * 9) * 0.022 : 0;
      pos.set(p.x, h * 0.93 + bob, p.z).addScaledVector(fwd, 0.12); look.copy(pos).add(fwd); fov = 70;
    } else {
      const d = (v.explore ? 3.7 : 5.4) * this.zoom, pitch = Math.max(this.pitch + (v.explore ? 0.14 : 0.36), -0.1);
      let side = v.explore ? 0.42 : 0.5;
      const right = new THREE.Vector3(-Math.cos(this.yaw), 0, Math.sin(this.yaw));
      const head = new THREE.Vector3(p.x, h * 0.92 + 0.12, p.z);
      const axis = new THREE.Vector3(-Math.sin(this.yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(this.yaw) * Math.cos(pitch)).multiplyScalar(d), back = axis.clone().addScaledVector(right, side);
      // Junto a una pared la cámara puede quedar del otro lado: las paredes solo se dibujan por dentro y no tapan.
      let room = this.clear(head, back);
      // En un pasillo angosto la cámara se centra en vez de meterse en la pared del costado.
      if (room < 0.95) { const mid = this.clear(head, axis); if (mid > room + 0.08) { room = mid; side = 0; back.copy(axis); } }
      const s = Math.max(room, this.layout.enclosed ? Math.min(1, 2.4 / d) : 0);
      pos.copy(head).addScaledVector(back, s); look.copy(head).addScaledVector(right, side * s).addScaledVector(back, -0.6);
      if (!v.explore) look.y -= this.camera.aspect < 0.6 ? 0.45 : this.camera.aspect < 1 ? 0.3 : hh < 480 ? 0.4 : 0.85;
    }
    const f = this.snap || v.camera === 'first' ? 1 : 1 - Math.exp(-dt * (v.explore ? 13 : 5));
    if (this.snap && lead?.actor) this.snap = false;
    this.camPos.lerp(pos, f); this.camLook.lerp(look, f);
    cam.position.copy(this.camPos);
    if (this.shake > 0) { this.shake -= dt * 0.7; const q = Math.max(0, this.shake) * 0.35; cam.position.x += noise3(this.time * 24, 1, 0) * q; cam.position.y += noise3(this.time * 24, 2, 0) * q; }
    cam.lookAt(this.camLook);
    // En vertical se abre el ángulo para no perder los costados.
    const want = cam.aspect < 1 ? Math.min(82, fov + (1 - cam.aspect) * 26) : fov;
    if (Math.abs(cam.fov - want) > 0.1) { cam.fov += (want - cam.fov) * (this.snap ? 1 : Math.min(1, dt * 7)); cam.updateProjectionMatrix(); }
  }

  /** Mano y arma propias: solo en primera persona y de pie. */
  private showHeld(lead: Body | undefined, v: StageView, dt: number) {
    const on = !!lead?.actor && !this.photo && v.camera === 'first' && !lead.actor.root.visible;
    if (on && this.heldLook !== lead!.look) {
      const look = this.heldLook = lead!.look;
      this.held?.dispose(); this.held = null;
      void createHeld(lead!.view.look).then((h) => {
        if (!h) return;
        if (this.disposed || this.heldLook !== look) { h.dispose(); return; }
        this.held = h; h.group.visible = false; this.scene.add(h.group);
      }).catch(() => undefined);
    }
    if (!this.held) return;
    this.held.group.visible = on;
    if (on) this.held.update(this.camera, dt, !v.frozen && (this.keys.size > 0 || Math.hypot(this.input.x, this.input.y) > 0.1 || lead!.path.length > 0));
  }

  /** Cuánto se puede alejar la cámara antes de chocar con una pared. */
  private clear(from: THREE.Vector3, back: THREE.Vector3) {
    const n = 24, l = this.layout, tall = this.world!.tall, H = l.enclosed ? 3 : 99, m = 0.26;
    for (let i = 1; i <= n; i++) {
      const s = i / n, x = from.x + back.x * s, y = from.y + back.y * s, z = from.z + back.z * s;
      let bad = y > H || y < 0.25;
      for (const [ox, oz] of [[m, 0], [-m, 0], [0, m], [0, -m]]) {
        const c = toCell({ x: x + ox, z: z + oz }), out = c.x < 0 || c.y < 0 || c.x >= l.cols || c.y >= l.rows;
        if (l.enclosed ? out || l.floor[idx(l, c)] === null || (tall[idx(l, c)] && y < 2.6) : !out && tall[idx(l, c)]) bad = true;
      }
      if (bad) return Math.max(0.1, (i - 1) / n);
    }
    return 1;
  }

  private effects(dt: number) {
    this.sparks = this.sparks.filter((s) => {
      s.life -= dt;
      const p = s.points.geometry.getAttribute('position') as THREE.BufferAttribute;
      for (let i = 0; i < p.count; i++) { s.vel[i * 3 + 1] -= s.gravity * dt; p.setXYZ(i, p.getX(i) + s.vel[i * 3] * dt, Math.max(0.03, p.getY(i) + s.vel[i * 3 + 1] * dt), p.getZ(i) + s.vel[i * 3 + 2] * dt); }
      p.needsUpdate = true; (s.points.material as THREE.PointsMaterial).opacity = Math.max(0, s.life / 0.9);
      if (s.life > 0) return true;
      s.points.removeFromParent(); s.points.geometry.dispose(); (s.points.material as THREE.Material).dispose();
      return false;
    });
    this.shots = this.shots.filter((s) => {
      s.t += dt / s.dur; s.mesh.position.lerpVectors(s.from, s.to, Math.min(1, s.t)); s.mesh.position.y += Math.sin(Math.min(1, s.t) * Math.PI) * 0.25;
      if (s.t < 1) return true;
      s.mesh.removeFromParent(); s.done();
      return false;
    });
  }

  private project(v: StageView) {
    const w = this.labels.clientWidth, h = this.labels.clientHeight, q = this.tmp;
    const put = (el: HTMLElement, x: number, y: number, z: number, max: number, show: boolean) => {
      q.set(x, y, z); const d = q.distanceTo(this.camera.position); q.project(this.camera);
      const on = show && q.z < 1 && d < max && Math.abs(q.x) < 1.1 && Math.abs(q.y) < 1.1;
      el.style.visibility = on ? 'visible' : 'hidden';
      if (!on) return;
      el.style.transform = `translate(-50%,-100%) translate(${((q.x * 0.5 + 0.5) * w).toFixed(1)}px,${((-q.y * 0.5 + 0.5) * h).toFixed(1)}px) scale(${THREE.MathUtils.clamp(9 / d, 0.72, 1).toFixed(3)})`;
      el.style.zIndex = String(1000 - Math.round(d * 10));
    };
    for (const [id, b] of this.bodies) {
      const flat = b.view.pose === 'dead' || b.view.pose === 'down';
      const mine = id === v.focus;
      put(b.label, b.pos.x, flat ? 0.6 : (b.actor?.height ?? 1.8) + (b.view.side === 'npc' ? 0.42 : 0.14), b.pos.z, 30, !!b.actor && b.view.pose !== 'dead' && !(mine && (v.explore || v.camera === 'first')) && !(v.explore && b.view.side === 'hero' && !b.view.player));
      b.hpHold -= 0.016;
      if (b.view.hpMax && b.hpHold <= 0 && b.shownHp !== b.view.hp) { b.shownHp = b.view.hp ?? 0; }
      if (b.view.hpMax) { const r = Math.max(0, b.shownHp / b.view.hpMax); b.bar.style.width = `${r * 100}%`; b.bar.style.background = r > 0.5 ? '#7fc77a' : r > 0.25 ? '#e3bd63' : '#d9573f'; }
    }
    for (const [id, m] of this.marks) {
      const g = m.group.position; q.set(g.x, m.base * 0.7, g.z).project(this.camera);
      const behind = q.z > 1, off = v.explore && !v.frozen && (behind || Math.abs(q.x) > 0.96 || Math.abs(q.y) > 0.92);
      m.label.classList.toggle('is-off', off);
      if (!off) { put(m.label, g.x, m.base + 0.32, g.z, id === this.near ? 40 : 15, !id.startsWith('npc') && !v.frozen); continue; }
      // Fuera de cuadro: una señal en el borde dice hacia dónde girar.
      let x = behind ? -q.x : q.x, y = behind ? -1 : q.y; const k = Math.max(Math.abs(x) / 0.955, Math.abs(y) / 0.7, 0.001); if (behind || k > 1) { x /= k; y /= k; }
      m.label.style.visibility = 'visible'; m.label.style.zIndex = '1';
      m.label.style.transform = `translate(-50%,-50%) translate(${((x * 0.5 + 0.5) * w).toFixed(1)}px,${((-y * 0.5 + 0.5) * h).toFixed(1)}px)`;
    }
  }

  private measure(dt: number) {
    const f = this.frames; f.warm += dt; if (f.warm < 4 || document.hidden) return;
    f.n++; f.t += dt; if (f.t >= 3) { this.events.onFps?.(f.n / f.t); f.n = f.t = 0; }
  }

  /** Datos para comprobaciones automáticas. */
  debug() { const b = this.view && this.bodies.get(this.view.focus); return { pos: b?.pos.toArray(), cell: b && toCell(b.pos), near: this.near, bodies: this.bodies.size, ready: [...this.bodies.values()].every((x) => x.actor), yaw: this.yaw, pitch: this.pitch }; }
  setLook(yaw: number, pitch: number) { this.yaw = yaw; this.pitch = pitch; }

  dispose() {
    this.disposed = true;
    for (const b of this.bodies.values()) { b.actor?.dispose(); b.label.remove(); }
    for (const m of this.marks.values()) m.label.remove();
    this.held?.dispose();
    this.world?.dispose();
    this.tiles.removeFromParent(); this.tiles.dispose(); this.feet.removeFromParent(); this.feet.geometry.dispose(); (this.feet.material as THREE.Material).dispose(); this.feet.dispose(); this.ring.removeFromParent(); this.markers.removeFromParent(); this.fill.removeFromParent();
  }
}
