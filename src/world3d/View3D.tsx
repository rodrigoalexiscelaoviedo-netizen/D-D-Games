import { useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { Bloom, EffectComposer, N8AO, SMAA, ToneMapping, Vignette } from '@react-three/postprocessing';
import { ToneMappingMode } from 'postprocessing';
import * as THREE from 'three';
import type { Place } from './places';
import type { Layout } from './layout';
import { type FxEvent, Stage, type StageEvents, type StageView } from './stage';
import { type Quality, onLoadProgress } from './assets';
import { isTouch, supports3D, useViewSettings } from './settings';
import './world3d.css';

export interface View3DProps extends StageEvents {
  place: Place;
  layout: Layout;
  /** Cambia al entrar a otra escena: se arma el mundo de nuevo. */
  sceneId: string;
  view: Omit<StageView, 'camera' | 'sensitivity'>;
  events?: FxEvent[];
  /** Muestra la palanca táctil. */
  joystick?: boolean;
  /** El mundo de esa escena ya se ve. */
  onWorld?: (sceneId: string) => void;
  stageRef?: React.RefObject<Stage | null>;
  children?: React.ReactNode;
}

/** Luz ambiente para reflejos: un cielo mínimo, sin descargar nada. */
function useEnvironment(place: Place) {
  const { gl, scene } = useThree();
  useEffect(() => {
    const pm = new THREE.PMREMGenerator(gl), s = new THREE.Scene(), m = place.mood;
    const dome = new THREE.Mesh(new THREE.SphereGeometry(10, 24, 16), new THREE.ShaderMaterial({ side: THREE.BackSide, uniforms: { a: { value: new THREE.Color(m.ambient.sky) }, b: { value: new THREE.Color(m.ambient.ground) } }, vertexShader: 'varying vec3 p; void main(){p=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}', fragmentShader: 'uniform vec3 a,b; varying vec3 p; void main(){gl_FragColor=vec4(mix(b,a,smoothstep(-3.,4.,p.y)),1.);}' }));
    s.add(dome);
    for (let i = 0; i < 4; i++) { const p = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 3.4), new THREE.MeshBasicMaterial({ color: new THREE.Color(i % 2 ? m.sun.color : m.torch).multiplyScalar(i % 2 ? 3 : 4.5), side: THREE.DoubleSide })); p.position.set(Math.cos(i * 1.57) * 7, 2.5, Math.sin(i * 1.57) * 7); p.lookAt(0, 0, 0); s.add(p); }
    const rt = pm.fromScene(s, 0.035);
    scene.environment = rt.texture; scene.environmentIntensity = m.enclosed ? 0.5 : 0.62;
    pm.dispose();
    s.traverse((o) => { const x = o as THREE.Mesh; x.geometry?.dispose(); (x.material as THREE.Material | undefined)?.dispose(); });
    return () => { scene.environment = null; rt.dispose(); };
  }, [gl, scene, place]);
}

function Runner({ stage, onStage, props, labels, quality, onReady, onError }: { stage: React.RefObject<Stage | null>; onStage: (s: Stage | null) => void; props: View3DProps; labels: React.RefObject<HTMLDivElement | null>; quality: Quality; onReady: () => void; onError: () => void }) {
  const { scene, camera } = useThree();
  const settings = useViewSettings();
  const { place, layout, sceneId, view, events } = props;
  useEnvironment(place);
  const full: StageView = { ...view, camera: settings.camera, sensitivity: settings.sensitivity };
  const latest = useRef(full); latest.current = full;
  const fx = useRef(events); fx.current = events;

  useEffect(() => {
    const s = new Stage(scene as THREE.Scene, camera as THREE.PerspectiveCamera, labels.current!, layout);
    stage.current = s;
    if (import.meta.env.DEV) (window as unknown as { stage: Stage }).stage = s;
    onStage(s);
    // Al entrar no se repiten los golpes que ya pasaron.
    if (fx.current?.length) s.skipFx(fx.current[fx.current.length - 1].n);
    let alive = true;
    Promise.all([s.load(place, quality), s.setView(latest.current)]).then(() => alive && onReady()).catch((e) => { console.error('No se pudo armar el mundo 3D', e); if (alive) onError(); });
    return () => { alive = false; s.dispose(); stage.current = null; onStage(null); };
    // El mundo se arma una vez por escena y calidad.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sceneId, quality, place, layout]);

  const key = JSON.stringify(full);
  useEffect(() => { stage.current?.setView(latest.current).catch((e) => console.error(e)); }, [key, stage]);
  useEffect(() => { if (events?.length) stage.current?.play(events); }, [events, stage]);
  useFrame((_, dt) => stage.current?.update(dt));
  return null;
}

function Effects({ quality }: { quality: Quality }) {
  if (quality === 'low') return null;
  return quality === 'high' ? (
    <EffectComposer multisampling={0}>
      <N8AO aoRadius={0.9} intensity={2.2} distanceFalloff={0.7} quality="performance" halfRes />
      <Bloom mipmapBlur intensity={0.75} luminanceThreshold={1} luminanceSmoothing={0.25} />
      <ToneMapping mode={ToneMappingMode.ACES_FILMIC} />
      <Vignette offset={0.28} darkness={0.62} />
      <SMAA />
    </EffectComposer>
  ) : (
    <EffectComposer multisampling={2}>
      <Bloom mipmapBlur intensity={0.65} luminanceThreshold={1} luminanceSmoothing={0.25} />
      <ToneMapping mode={ToneMappingMode.ACES_FILMIC} />
      <Vignette offset={0.3} darkness={0.55} />
    </EffectComposer>
  );
}

function Joystick({ stage }: { stage: React.RefObject<Stage | null> }) {
  const [knob, setKnob] = useState({ x: 0, y: 0 });
  const base = useRef<HTMLDivElement>(null);
  const move = (e: React.PointerEvent) => {
    const r = base.current!.getBoundingClientRect(), R = r.width / 2;
    let x = (e.clientX - r.left - R) / R, y = (e.clientY - r.top - R) / R;
    const d = Math.hypot(x, y); if (d > 1) { x /= d; y /= d; }
    setKnob({ x, y });
    if (stage.current) { stage.current.input.x = x; stage.current.input.y = -y; }
  };
  const end = () => { setKnob({ x: 0, y: 0 }); if (stage.current) stage.current.input.x = stage.current.input.y = 0; };
  return (
    <div ref={base} className="w3-stick" aria-hidden="true"
      onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); move(e); }}
      onPointerMove={(e) => { if (e.currentTarget.hasPointerCapture(e.pointerId)) move(e); }}
      onPointerUp={end} onPointerCancel={end}>
      <i style={{ transform: `translate(${knob.x * 34}px, ${knob.y * 34}px)` }} />
    </div>
  );
}

export default function View3D(props: View3DProps) {
  const own = useRef<Stage | null>(null);
  const stage = props.stageRef ?? own;
  const labels = useRef<HTMLDivElement>(null);
  const { quality, qualityFixed, setQuality } = useViewSettings();
  const [ready, setReady] = useState('');
  const [failed, setFailed] = useState(false);
  const [progress, setProgress] = useState(0);
  const world = `${props.sceneId}|${quality}`;
  const touch = useMemo(isTouch, []);
  useEffect(() => onLoadProgress((p) => setProgress((q) => Math.max(q, p))), []);

  // Los avisos usan siempre la última versión de las funciones de la pantalla.
  const cb = useRef(props); cb.current = props;
  const connect = (s: Stage | null) => {
    if (!s) return;
    s.events = {
      onNear: (id) => cb.current.onNear?.(id), onInteract: (id) => cb.current.onInteract?.(id), onCell: (c) => cb.current.onCell?.(c), onActor: (id) => cb.current.onActor?.(id),
      onFps: (fps) => {
        const st = useViewSettings.getState();
        if (!st.qualityFixed && fps < 24 && st.quality !== 'low') setQuality(st.quality === 'high' ? 'medium' : 'low', false);
      },
    };
  };
  void qualityFixed;

  useEffect(() => {
    const typing = (e: KeyboardEvent) => /^(INPUT|TEXTAREA|SELECT)$/.test((e.target as HTMLElement).tagName);
    const down = (e: KeyboardEvent) => {
      if (typing(e) || e.ctrlKey || e.metaKey || e.altKey) return;
      // Con el foco en un botón, Enter es del botón.
      if (e.code === 'Enter' && (e.target as HTMLElement).tagName === 'BUTTON') return;
      if (e.code.startsWith('Arrow')) e.preventDefault();
      if (!e.repeat) stage.current?.key(e.code, true);
    };
    const up = (e: KeyboardEvent) => stage.current?.key(e.code, false);
    const blur = () => stage.current?.releaseKeys();
    addEventListener('keydown', down); addEventListener('keyup', up); addEventListener('blur', blur);
    return () => { removeEventListener('keydown', down); removeEventListener('keyup', up); removeEventListener('blur', blur); };
  }, [stage]);

  const pointers = useRef(new Map<number, { x: number; y: number; moved: number }>());
  const onDown = (e: React.PointerEvent) => { e.currentTarget.setPointerCapture(e.pointerId); pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY, moved: 0 }); };
  const onMove = (e: React.PointerEvent) => {
    const p = pointers.current.get(e.pointerId);
    if (!p) return;
    const dx = e.clientX - p.x, dy = e.clientY - p.y;
    if (pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()], before = Math.hypot(a.x - b.x, a.y - b.y);
      p.x = e.clientX; p.y = e.clientY; p.moved = 99;
      stage.current?.zoomBy(before / Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)));
      return;
    }
    p.moved += Math.abs(dx) + Math.abs(dy); p.x = e.clientX; p.y = e.clientY;
    if (p.moved > 6) stage.current?.look(dx * (touch ? 1.5 : 1), dy * (touch ? 1.5 : 1));
  };
  const onUp = (e: React.PointerEvent) => {
    const p = pointers.current.get(e.pointerId); pointers.current.delete(e.pointerId);
    if (!p || p.moved > 9 || e.type === 'pointercancel') return;
    const r = e.currentTarget.getBoundingClientRect();
    stage.current?.tap(new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1));
  };

  if (!supports3D()) return <div className="w3-root w3-message"><p>Este navegador no puede mostrar gráficos 3D. Probá con Chrome, Edge o Safari actualizados.</p>{props.children}</div>;
  return (
    <div className="w3-root">
      <div className="w3-canvas" onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp} onWheel={(e) => stage.current?.zoomBy(e.deltaY > 0 ? 1.08 : 0.93)} onContextMenu={(e) => e.preventDefault()}>
        <Canvas shadows={quality !== 'low'} dpr={quality === 'low' ? [0.8, 1.1] : quality === 'medium' ? [1, 1.5] : [1, 2]} camera={{ fov: 58, near: 0.08, far: 320 }}
          gl={{ antialias: quality === 'low', powerPreference: 'high-performance', toneMapping: quality === 'low' ? THREE.ACESFilmicToneMapping : THREE.NoToneMapping, toneMappingExposure: 1.15 }} key={quality}>
          <Runner stage={stage} onStage={connect} props={props} labels={labels} quality={quality} onReady={() => { setReady(world); props.onWorld?.(props.sceneId); }} onError={() => setFailed(true)} />
          <Effects quality={quality} />
        </Canvas>
      </div>
      <div className="w3-labels" ref={labels} aria-hidden="true" />
      {ready !== world && (
        <div className="w3-loading" role="status">
          {failed ? <><strong>No se pudo cargar el mundo 3D</strong><p>Revisá la conexión y volvé a intentar.</p><button className="w3-btn is-main" onClick={() => location.reload()}>Reintentar</button></>
            : <><strong>{props.place.label}</strong><i><b style={{ width: `${Math.round(progress * 100)}%` }} /></i><p>Preparando el lugar…</p></>}
        </div>
      )}
      {touch && props.joystick && ready === world && <Joystick stage={stage} />}
      {props.children}
    </div>
  );
}
