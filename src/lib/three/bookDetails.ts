import { makeCanvas } from "@/lib/client/textures";
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";

// Начало координат — кончик стержня, он остаётся под курсором при наклоне.
export function highlighter() {
  const group = new THREE.Group();
  const shell = new THREE.MeshStandardMaterial({ roughness: 0.24 });
  const collar = new THREE.MeshStandardMaterial({ roughness: 0.38 });
  const felt = new THREE.MeshStandardMaterial({ roughness: 0.95 });
  const profile = [
    [0.025, 0.072], [0.037, 0.076], [0.042, 0.084], [0.043, 0.095],
    [0.043, 0.624], [0.042, 0.635], [0.038, 0.642], [0.031, 0.648],
    [0.023, 0.651], [0, 0.652],
  ].map(([r, y]) => new THREE.Vector2(r, y));
  const body = new THREE.Mesh(new THREE.LatheGeometry(profile, 48), shell);
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.018, 0.055, 32), collar);
  neck.position.y = 0.048;
  const ring = new THREE.Mesh(new THREE.CylinderGeometry(0.039, 0.037, 0.012, 40), collar);
  ring.position.y = 0.077;
  const tip = new THREE.Mesh(new RoundedBoxGeometry(0.032, 0.029, 0.012, 2, 0.003), felt);
  tip.position.y = 0.014;
  for (const part of [body, ring, neck, tip]) {
    part.castShadow = true;
    group.add(part);
  }
  group.visible = false;
  return {
    group,
    tint(color: string) {
      shell.color.set(color).lerp(new THREE.Color("white"), 0.13);
      shell.emissive.copy(shell.color).multiplyScalar(0.2);
      collar.color.set(color);
      felt.color.set(color).multiplyScalar(0.63);
    },
  };
}

// Печатный узор на внутренней стороне крышки. Раппорт одинаков на обеих сторонах.
export function boardLining(width: number, height: number, color: string) {
  const c = makeCanvas(256, 128);
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = color;
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.fillStyle = "rgba(12, 21, 24, .62)";
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.strokeStyle = "rgba(229, 204, 151, .75)";
  ctx.lineWidth = 2.8;
  for (let row = 0; row <= 3; row++) {
    for (let col = -1; col <= 2; col++) {
      const x = col * 128 + (row % 2) * 64;
      const y = row * 64;
      for (let r = 8; r <= 64; r += 8) {
        ctx.beginPath();
        ctx.arc(x, y, r, Math.PI, 2 * Math.PI);
        ctx.stroke();
      }
    }
  }
  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(width * 9, height * 18);
  map.anisotropy = 8;
  const lining = new THREE.Mesh(new THREE.PlaneGeometry(width, height),
    new THREE.MeshStandardMaterial({ map, roughness: 0.87, bumpMap: map, bumpScale: 0.06 }));
  lining.receiveShadow = true;
  return lining;
}
