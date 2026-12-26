"use client";

import * as THREE from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { contactShadow, coverMaterial } from "./bookMaterials";
import type { BookMeta } from "@/lib/types";
import { cloth, frontCover, hashString, makeCanvas, pageEdges, spineCover } from "@/lib/client/textures";

interface ShelfBook {
  id: string;
  key: string;
  group: THREE.Group;
  shadow: ReturnType<typeof contactShadow>;
  w: number;
  h: number;
  th: number;
  x: number;
  z: number;
  ry: number;
}

const tex = (c: HTMLCanvasElement) => {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
};

export class ShelfScene {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(26, 1, 0.1, 50);
  private books: ShelfBook[] = [];
  private index = 0;
  private hover = -1;
  private pointer = new THREE.Vector2(0, 0);
  private raycaster = new THREE.Raycaster();
  private raf = 0;
  private last = performance.now();
  private observer: ResizeObserver;
  private drag: { x: number; start: number; moved: boolean } | null = null;
  private opening = 0;
  private opened = false;
  private lamp = new THREE.SpotLight("#ffe3b8", 2.2, 0, 0.5, 1, 0);
  private ambient = new THREE.AmbientLight("#cfd6ff", 1.15);
  private lampOn = true;
  private wheelAt = 0;

  constructor(
    private host: HTMLElement,
    private onSelect: (id: string) => void,
    private onOpen: (id: string) => void,
  ) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    const el = this.renderer.domElement;
    el.style.cssText = "display:block;width:100%;height:100%;touch-action:pan-y";
    host.appendChild(el);

    const key = new THREE.DirectionalLight("#c8deff", 1.28);
    key.position.set(-3, 1.7, 2);
    this.lamp.position.set(2.2, 2.1, 2.4);
    this.lamp.target.position.set(0, 0.6, 0);
    this.scene.add(this.ambient, key, this.lamp, this.lamp.target);

    const rim = new THREE.DirectionalLight("#ffc384", 1.45);
    rim.position.set(1.6, 2.7, -1);
    this.scene.add(rim);

    el.addEventListener("pointerdown", this.down);
    el.addEventListener("pointermove", this.move);
    el.addEventListener("pointerup", this.up);
    el.addEventListener("pointerleave", this.leave);
    el.addEventListener("wheel", this.wheel, { passive: true });
    this.observer = new ResizeObserver(() => this.resize());
    this.observer.observe(host);
    this.resize();
    this.loop();
  }

  private build(b: BookMeta): ShelfBook {
    const seed = hashString(b.title);
    const h = 1.42 + (seed % 9) * 0.014;
    const w = h * 0.7;
    const th = THREE.MathUtils.clamp(0.09 + b.pageCount * 0.00045, 0.1, 0.3);
    const group = new THREE.Group();

    const clothCanvas = makeCanvas(256, 362);
    cloth(clothCanvas.getContext("2d")!, 256, 362, b.color, seed);
    const mat = (map: THREE.Texture, roughness = 0.82) => new THREE.MeshStandardMaterial({ map, roughness });
    const plain = mat(tex(clothCanvas));
    const art = coverMaterial(tex(frontCover(b.title, b.author, b.color)));
    const spine = coverMaterial(tex(spineCover(b.title, b.author, b.color, Math.round((th / h) * 1088), 1088)));
    const sides = mat(tex(pageEdges("#d9c59a", true)), 0.9);
    const tops = mat(tex(pageEdges("#d9c59a")), 0.9);

    const box = (sx: number, sy: number, sz: number, m: THREE.Material | THREE.Material[], x = 0, z = 0) => {
      const mesh = new THREE.Mesh(new RoundedBoxGeometry(sx, sy, sz, 2, sx < 0.03 ? 0.012 : 0.005), m);
      mesh.position.set(x, 0, z);
      mesh.userData.id = b.id;
      group.add(mesh);
    };
    box(w, h, 0.022, [plain, plain, plain, plain, art, plain], 0, th / 2 - 0.011);
    box(w, h, 0.022, plain, 0, -th / 2 + 0.011);
    box(w - 0.04, h - 0.045, th - 0.044, [sides, plain, tops, tops, plain, plain], -0.008);
    box(0.026, h, th + 0.002, [plain, spine, plain, plain, plain, plain], -w / 2 + 0.005);

    const shadow = contactShadow(w * 1.15, 0.59);
    shadow.material.opacity = 0.72;
    shadow.rotation.x = -Math.PI / 2;
    this.scene.add(group, shadow);
    return { id: b.id, key: `${b.id}|${b.title}|${b.author}|${b.color}`, group, shadow, w, h, th, x: 6, z: 0, ry: Math.PI / 2 };
  }

  private destroy(b: ShelfBook) {
    this.scene.remove(b.group, b.shadow);
    b.shadow.geometry.dispose();
    b.shadow.material.map?.dispose();
    b.shadow.material.dispose();
    b.group.traverse((o) => {
      const m = o as THREE.Mesh;
      m.geometry?.dispose();
      for (const mat of [m.material].flat().filter(Boolean)) {
        (mat as THREE.MeshStandardMaterial).map?.dispose();
        mat.dispose();
      }
    });
  }

  setBooks(list: BookMeta[], selected: string | null) {
    const old = new Map(this.books.map((b) => [b.key, b]));
    this.books = list.map((meta) => {
      const key = `${meta.id}|${meta.title}|${meta.author}|${meta.color}`;
      const found = old.get(key);
      if (found) {
        old.delete(key);
        return found;
      }
      return this.build(meta);
    });
    old.forEach((b) => this.destroy(b));
    if (!this.books.length) this.renderer.clear();
    this.select(selected);
  }

  select(id: string | null) {
    this.index = Math.max(0, this.books.findIndex((b) => b.id === id));
  }

  setLamp(on: boolean) {
    this.lampOn = on;
  }

  openSelected() {
    const b = this.books[this.index];
    if (b && !this.opening) this.opening = 0.001;
  }

  private step(d: number) {
    const next = THREE.MathUtils.clamp(this.index + d, 0, this.books.length - 1);
    if (next !== this.index) this.onSelect(this.books[next].id);
  }

  private pick(e: PointerEvent) {
    const r = this.renderer.domElement.getBoundingClientRect();
    this.pointer.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    this.raycaster.setFromCamera(this.pointer, this.camera);
    const [hit] = this.raycaster.intersectObjects(
      this.books.map((b) => b.group),
      true,
    );
    return hit ? this.books.findIndex((b) => b.id === hit.object.userData.id) : -1;
  }

  private down = (e: PointerEvent) => {
    this.drag = { x: e.clientX, start: this.index, moved: false };
  };

  private move = (e: PointerEvent) => {
    this.hover = this.pick(e);
    this.renderer.domElement.style.cursor = this.hover >= 0 ? "pointer" : "default";
    if (this.drag && Math.abs(e.clientX - this.drag.x) > 60) {
      this.step(e.clientX < this.drag.x ? 1 : -1);
      this.drag.x = e.clientX;
      this.drag.moved = true;
    }
  };

  private up = (e: PointerEvent) => {
    const d = this.drag;
    this.drag = null;
    if (!d || d.moved) return;
    const i = this.pick(e);
    if (i < 0) return;
    if (i === this.index) this.openSelected();
    else this.onSelect(this.books[i].id);
  };

  private leave = () => {
    this.hover = -1;
    this.pointer.set(0, 0);
    this.drag = null;
  };

  private wheel = (e: WheelEvent) => {
    const d = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
    if (Math.abs(d) < 8 || performance.now() - this.wheelAt < 220) return;
    this.wheelAt = performance.now();
    this.step(Math.sign(d));
  };

  private resize() {
    const w = this.host.clientWidth || 1;
    const h = this.host.clientHeight || 1;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  private loop = () => {
    this.raf = requestAnimationFrame(this.loop);
    const now = performance.now();
    const dt = Math.min((now - this.last) / 1000, 0.05);
    this.last = now;
    const k = 1 - Math.exp(-dt * 8);
    const sel = this.books[this.index];
    if (!sel) return;
    if (this.opening) this.opening = Math.min(1, this.opening + dt * 1.4);
    const o = this.opening * this.opening * (3 - 2 * this.opening);

    let left = sel ? -sel.w / 2 - 0.06 : 0;
    let right = sel ? sel.w / 2 + 0.06 : 0;
    const targets = this.books.map(() => ({ x: 0, z: 0.3, ry: 0 }));
    for (let i = this.index + 1; i < this.books.length; i++) {
      const b = this.books[i];
      targets[i] = { x: right + b.th / 2, z: 0.28 - b.w / 2, ry: Math.PI / 2 };
      right += b.th + 0.035;
    }
    for (let i = this.index - 1; i >= 0; i--) {
      const b = this.books[i];
      targets[i] = { x: left - b.th / 2, z: 0.28 - b.w / 2, ry: Math.PI / 2 };
      left -= b.th + 0.035;
    }

    this.books.forEach((b, i) => {
      const t = targets[i];
      const active = i === this.index;
      const lifted = !active && i === this.hover;
      b.x += (t.x - b.x) * k;
      b.z += (t.z + (lifted ? 0.12 : 0) + (active ? o * 1.6 : 0) - b.z) * k;
      const sway = active ? this.pointer.x * 0.22 + Math.sin(now / 2400) * 0.04 + 0.05 : 0;
      b.ry += (t.ry + sway * (1 - o) - b.ry) * k;
      const y = b.h / 2 + 0.004 + (lifted ? 0.04 : 0);
      const rx = active ? -this.pointer.y * 0.04 * (1 - o) : 0;
      b.group.position.set(b.x, y - (active ? o * 0.08 : 0), b.z);
      b.group.rotation.set(rx, b.ry, 0);
      b.shadow.position.set(b.x - 0.045, 0, b.z - 0.09);
      b.shadow.rotation.set(-Math.PI / 2, 0, b.ry);
      b.shadow.scale.y = active ? 1 : 0.48;
    });

    if (this.opening === 1 && !this.opened && sel) {
      this.opened = true;
      this.onOpen(sel.id);
    }

    this.lamp.intensity += ((this.lampOn ? 2.95 : 0.15) - this.lamp.intensity) * k;
    this.ambient.intensity += ((this.lampOn ? 1.15 : 0.5) - this.ambient.intensity) * k;

    const tan = Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2));
    const d = Math.max(2.3 / 2 / tan, (this.camera.aspect < 0.8 ? 1.55 : 2.2) / 2 / (tan * this.camera.aspect));
    this.camera.position.set(0, 1.05 - o * 0.25, d + 0.3);
    this.camera.lookAt(0, 0.68 + o * 0.1, 0);
    this.renderer.render(this.scene, this.camera);
  };

  dispose() {
    cancelAnimationFrame(this.raf);
    this.observer.disconnect();
    this.books.forEach((b) => this.destroy(b));
    this.renderer.dispose();
    this.renderer.forceContextLoss();
    this.renderer.domElement.remove();
  }
}
