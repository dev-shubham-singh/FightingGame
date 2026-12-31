import * as THREE from 'three';
import type { CharId } from '@fg/shared';
import { HEAD, shapeHead } from './head';

/** Hand-painted anime faces, drawn once per expression onto a patch that hugs the head. */
export type Mood = 'calm' | 'blink' | 'fierce' | 'hurt' | 'happy';

interface Face { eye: string; eye2: string; brow: string; jaw: number; female?: boolean; sharp: number; lid: number; mask?: boolean; scar?: boolean; mark?: string; }
const FACES: Record<CharId, Face> = {
  raizen: { eye: '#1fb6ff', eye2: '#0a3f9a', brow: '#9fb4d8', jaw: 1, sharp: 0.55, lid: 0.82, mark: '#35c8ff' },
  kairu: { eye: '#ffa81f', eye2: '#a81c08', brow: '#a8260f', jaw: 0.75, sharp: 0.8, lid: 0.72, scar: true },
  marin: { eye: '#35c8ff', eye2: '#173a9c', brow: '#1d47a8', jaw: 1.1, female: true, sharp: 0.1, lid: 1.05 },
  torvak: { eye: '#e8a840', eye2: '#6a3a0c', brow: '#2c1e12', jaw: 0.4, sharp: 0.5, lid: 0.55 },
  zephra: { eye: '#3ff0a8', eye2: '#0c6a4c', brow: '#22a874', jaw: 1.1, female: true, sharp: 0.2, lid: 1.1 },
  isfrin: { eye: '#a8ecff', eye2: '#2a6ca8', brow: '#a8c8e0', jaw: 0.95, sharp: 0.45, lid: 0.68 },
  akane: { eye: '#ff5a72', eye2: '#780c28', brow: '#2c1c28', jaw: 1.05, female: true, sharp: 0.55, lid: 0.9 },
  vesper: { eye: '#c08aff', eye2: '#3c127c', brow: '#3a2458', jaw: 1, sharp: 0.85, lid: 0.66, mask: true },
};

const SIZE = 256;
/** Half angles covered by the face patch. */
const PHI = 1.05, TOP = 0.42, BOTTOM = -0.95;

function draw(id: CharId, mood: Mood) {
  const f = FACES[id];
  const c = document.createElement('canvas');
  c.width = c.height = SIZE;
  const g = c.getContext('2d')!;
  g.lineCap = g.lineJoin = 'round';
  const ink = '#1a0f1c';
  for (const s of [-1, 1]) {
    g.save();
    g.translate(128 + s * 47, 118);
    g.scale(s * 1.2, 1.3); // Draw as the right-hand eye and mirror.
    const w = f.female ? 31 : 29;
    const h = (f.female ? 27 : 21) * f.lid * (mood === 'fierce' ? 0.78 : 1);
    const tilt = f.sharp * 9;
    if (mood === 'blink' || mood === 'happy' || mood === 'hurt') {
      g.strokeStyle = ink;
      g.lineWidth = 7;
      g.beginPath();
      if (mood === 'hurt') { g.moveTo(-w * 0.8, -10); g.lineTo(w * 0.4, 0); g.lineTo(-w * 0.8, 11); }
      else { g.moveTo(-w, 2); g.quadraticCurveTo(0, mood === 'happy' ? -18 : 13, w, 0); }
      g.stroke();
    } else {
      const shape = () => {
        g.beginPath();
        g.moveTo(-w, 4);
        g.bezierCurveTo(-w * 0.7, -h * 1.05, w * 0.45, -h * 1.15 - tilt * 0.4, w, -tilt);
        g.bezierCurveTo(w * 0.8, h * 0.9, -w * 0.5, h, -w, 4);
        g.closePath();
      };
      shape();
      g.fillStyle = '#fbfbff';
      g.fill();
      g.save();
      g.clip();
      const ir = mood === 'fierce' ? 14 : f.female ? 20 : 17;
      const iris = g.createLinearGradient(0, -ir, 0, ir);
      iris.addColorStop(0, f.eye2);
      iris.addColorStop(1, f.eye);
      g.fillStyle = iris;
      g.beginPath();
      g.ellipse(-3, 0, ir * 0.82, ir * 1.12, 0, 0, 7);
      g.fill();
      g.strokeStyle = f.eye2;
      g.lineWidth = 2.5;
      g.stroke();
      g.fillStyle = ink;
      g.beginPath();
      g.ellipse(-3, 0, ir * 0.34, ir * 0.52, 0, 0, 7);
      g.fill();
      // Catch lights give the eyes life. Unmirrored so both point the same way.
      g.fillStyle = '#fff';
      g.beginPath();
      g.arc(-3 - s * ir * 0.36, -ir * 0.45, ir * 0.3, 0, 7);
      g.arc(-3 + s * ir * 0.34, ir * 0.5, ir * 0.15, 0, 7);
      g.fill();
      g.fillStyle = 'rgba(30,20,60,.28)';
      g.fillRect(-w - 4, -h * 1.6, w * 2 + 8, h * 0.95);
      g.restore();
      // Heavy upper lash line.
      g.strokeStyle = ink;
      g.lineWidth = f.female ? 9 : 7;
      g.beginPath();
      g.moveTo(-w, 3);
      g.bezierCurveTo(-w * 0.7, -h * 1.05, w * 0.45, -h * 1.15 - tilt * 0.4, w + 2, -tilt - 1);
      if (f.female) { g.lineTo(w + 9, -tilt - 8); g.moveTo(w, -tilt); g.lineTo(w + 10, -tilt + 1); }
      g.stroke();
      g.lineWidth = 2.5;
      g.beginPath();
      g.moveTo(-w * 0.2, h * 0.82);
      g.quadraticCurveTo(w * 0.45, h * 0.75, w * 0.85, h * 0.22);
      g.stroke();
    }
    // Brows slant inwards when fighting.
    const anger = mood === 'fierce' ? 15 : mood === 'hurt' ? -9 : f.sharp * 6 - 2;
    g.strokeStyle = f.brow;
    g.lineWidth = f.female ? 5 : id === 'torvak' ? 12 : 8;
    g.beginPath();
    g.moveTo(-w * 0.85, -h - 14 + anger);
    g.quadraticCurveTo(0, -h - 22, w, -h - 17 - anger * 0.35);
    g.stroke();
    g.restore();
  }
  if (!f.mask) {
    const y = 205;
    g.strokeStyle = '#8a3a3c';
    g.lineWidth = 4.5;
    g.beginPath();
    if (mood === 'fierce' || mood === 'hurt') {
      g.fillStyle = '#5c1620';
      g.ellipse(128, y + 2, mood === 'hurt' ? 9 : 15, mood === 'hurt' ? 11 : 9, 0, 0, 7);
      g.fill();
      if (mood === 'fierce') { g.fillStyle = '#fff'; g.fillRect(118, y - 6, 20, 5); }
    } else if (mood === 'happy') {
      g.moveTo(112, y - 3); g.quadraticCurveTo(128, y + 13, 144, y - 3); g.stroke();
    } else {
      g.moveTo(117, y); g.quadraticCurveTo(128, y + (f.female ? 4 : -1), 139, y); g.stroke();
    }
  }
  if (f.female) {
    g.fillStyle = 'rgba(255,110,120,.28)';
    for (const x of [68, 188]) { g.beginPath(); g.ellipse(x, 162, 20, 9, 0, 0, 7); g.fill(); }
  }
  if (f.scar) {
    g.strokeStyle = '#a84a38';
    g.lineWidth = 4;
    g.beginPath(); g.moveTo(178, 138); g.lineTo(204, 172); g.stroke();
  }
  if (f.mark) {
    g.strokeStyle = f.mark;
    g.lineWidth = 5;
    g.beginPath(); g.moveTo(64, 146); g.lineTo(76, 158); g.lineTo(70, 160); g.lineTo(82, 176); g.stroke();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

function patch(jaw: number) {
  const nx = 24, ny = 24;
  const pos: number[] = [], uv: number[] = [], index: number[] = [];
  for (let j = 0; j <= ny; j++) {
    const lat = BOTTOM + ((TOP - BOTTOM) * j) / ny;
    for (let i = 0; i <= nx; i++) {
      const lon = -PHI + (2 * PHI * i) / nx;
      const [x, y, z] = shapeHead(Math.sin(lon) * Math.cos(lat), Math.sin(lat), Math.cos(lon) * Math.cos(lat), jaw);
      pos.push(x * 1.012, y * 1.012 + HEAD.y, z * 1.012);
      uv.push(i / nx, j / ny);
    }
  }
  for (let j = 0; j < ny; j++) {
    for (let i = 0; i < nx; i++) {
      const a = j * (nx + 1) + i, b = a + nx + 1;
      index.push(a, a + 1, b, a + 1, b + 1, b);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(index);
  return g;
}

const textures = new Map<string, THREE.CanvasTexture>();
const geometries = new Map<number, THREE.BufferGeometry>();

export class FaceDecal {
  readonly mesh: THREE.Mesh;
  private mood: Mood = 'calm';
  private material: THREE.MeshBasicMaterial;

  constructor(private id: CharId) {
    const jaw = FACES[id].jaw;
    let geo = geometries.get(jaw);
    if (!geo) geometries.set(jaw, (geo = patch(jaw)));
    this.material = new THREE.MeshBasicMaterial({ map: this.texture('calm'), transparent: true, alphaTest: 0.05 });
    this.mesh = new THREE.Mesh(geo, this.material);
  }

  private texture(mood: Mood) {
    const key = `${this.id}|${mood}`;
    let t = textures.get(key);
    if (!t) textures.set(key, (t = draw(this.id, mood)));
    return t;
  }

  /** Textures and geometry are shared and kept; only this rig's material goes. */
  dispose() {
    this.material.dispose();
  }

  set(mood: Mood) {
    if (mood === this.mood) return;
    this.mood = mood;
    this.material.map = this.texture(mood);
  }
}
