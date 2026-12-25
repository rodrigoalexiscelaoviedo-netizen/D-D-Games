// Lo que se ve de uno mismo en primera persona: la mano enguantada con el arma.
import * as THREE from 'three';
import { makeWeapon, type Look } from './actors';

export interface Held {
  group: THREE.Group;
  /** Golpe o disparo propio. */
  swing(): void;
  update(camera: THREE.PerspectiveCamera, dt: number, moving: boolean): void;
  dispose(): void;
}

// A media escala y a mitad de distancia se ve igual, pero no atraviesa las paredes cercanas.
const SHRINK = 0.5;

export async function createHeld(look: Look): Promise<Held | null> {
  if (!look.weapon) return null;
  const weapon = await makeWeapon(look.weapon);
  const group = new THREE.Group(), arm = new THREE.Group();
  group.add(arm); group.scale.setScalar(SHRINK);
  const glove = new THREE.MeshStandardMaterial({ color: '#4a2f1e', roughness: 0.72 });
  const sleeve = new THREE.MeshStandardMaterial({ color: new THREE.Color(look.cloth ?? '#6a5a48').multiplyScalar(0.62), roughness: 0.95 });
  const owned: THREE.BufferGeometry[] = [];
  const add = (g: THREE.BufferGeometry, m: THREE.Material, p: [number, number, number], r: [number, number, number] = [0, 0, 0]) => {
    const o = new THREE.Mesh(g, m); o.position.set(...p); o.rotation.set(...r); arm.add(o); owned.push(g); return o;
  };
  // Puño cerrado alrededor de la empuñadura, que pasa por el origen a lo largo de Y.
  add(new THREE.SphereGeometry(0.046, 18, 14), glove, [0.03, 0, 0.022]).scale.set(0.72, 1.05, 0.95);
  for (let i = 0; i < 4; i++) add(new THREE.TorusGeometry(0.029, 0.0125, 8, 14, 4.2), glove, [0, 0.034 - i * 0.0225, 0], [Math.PI / 2, 0, -0.9]);
  add(new THREE.CapsuleGeometry(0.0135, 0.036, 5, 10), glove, [-0.016, 0.046, -0.014], [0.5, 0, 1.1]);
  // Muñequera y manga hacia el cuerpo.
  const wrist = new THREE.Vector3(0.05, -0.02, 0.05), dir = new THREE.Vector3(0.28, -0.42, 0.86).normalize(), q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
  const along = (g: THREE.BufferGeometry, m: THREE.Material, d: number) => { const o = add(g, m, [0, 0, 0]); o.position.copy(wrist).addScaledVector(dir, d); o.quaternion.copy(q); };
  along(new THREE.CylinderGeometry(0.047, 0.036, 0.13, 18), glove, 0.055);
  along(new THREE.TorusGeometry(0.046, 0.007, 8, 22).rotateX(Math.PI / 2), glove, 0.115);
  along(new THREE.CylinderGeometry(0.075, 0.05, 0.42, 18), sleeve, 0.31);
  arm.add(weapon);
  group.traverse((o) => { o.castShadow = false; o.frustumCulled = false; });

  const far = look.weapon === 'staff' || look.weapon === 'bow' || look.weapon === 'lute';
  let time = 0, hit = 0, walk = 0;
  return {
    group,
    swing() { hit = 1; },
    update(camera, dt, moving) {
      time += dt; hit = Math.max(0, hit - dt * 2.1); walk += ((moving ? 1 : 0) - walk) * Math.min(1, dt * 7);
      group.position.copy(camera.position); group.quaternion.copy(camera.quaternion);
      const half = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * 0.8;
      // En pantallas angostas la mano se acerca al centro para no salirse.
      const x = Math.min(0.36, half * camera.aspect * 0.8), t = 1 - hit, k = hit > 0 ? Math.sin(Math.min(1, t * 1.15) * Math.PI) : 0;
      const sway = Math.sin(time * 9) * 0.012 * walk, breath = Math.sin(time * 1.7) * 0.004;
      arm.position.set(x + Math.cos(time * 4.5) * 0.01 * walk - (far ? 0.05 : 0.2) * k, -half * 0.8 + sway + breath + (far ? 0.05 : 0.1) * k, -0.8 - (far ? 0.16 : 0.12) * k);
      arm.rotation.set((far ? -0.3 : -0.72) - (far ? 0.35 : 1.0) * k, 0, 0.06 + (far ? 0 : 0.85) * k);
    },
    dispose() { group.removeFromParent(); owned.forEach((g) => g.dispose()); glove.dispose(); sleeve.dispose(); },
  };
}
