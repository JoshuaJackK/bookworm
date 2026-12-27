import * as THREE from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { librarySpine } from "@/lib/client/binding";
import { makeCanvas } from "@/lib/client/textures";
import type { BookMeta } from "@/lib/types";

type Volume = { group: THREE.Group; material: THREE.MeshStandardMaterial; lift: number };
const grain = (canvas: HTMLCanvasElement) => {
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  return map;
};

function spineShape() {
  const face = new THREE.PlaneGeometry(1, 1, 12, 32);
  const p = face.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = 2 * p.getX(i);
    const cord = Math.abs(p.getY(i)) === .40625 ? .04 : 0;
    p.setZ(i, (1 - x * x) * (.14 + cord));
  }
  face.computeVertexNormals();
  return face;
}

// One perspective camera and one WebGL context for the entire scrollable cabinet.
// A CSS pixel is one world unit at the front edge of a shelf (z = 0).
export class BookcaseScene {
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(35, 1, 1, 16000);
  private volumes = new Map<string, Volume>();
  private rows: THREE.Group[] = [];
  private box = new RoundedBoxGeometry(1, 1, 1, 1, .035);
  private face = spineShape();
  private walnut: THREE.Texture;
  private wood: THREE.MeshStandardMaterial;
  private trim = new THREE.MeshStandardMaterial({ color: "#b7884e", metalness: .2 });
  private binding = new THREE.MeshStandardMaterial({ color: "#281613" });
  private paper = new THREE.MeshStandardMaterial({ color: "#af9572" });
  private light = new THREE.DirectionalLight();
  private ambient = new THREE.HemisphereLight("#ffe6ca", "#c6946b", 1.4);
  private observer: ResizeObserver;
  private motion = window.matchMedia("(prefers-reduced-motion: reduce)");
  private frame = 0;
  private disposed = false;
  private lit = true;
  private last = 0;

  constructor(private renderer: THREE.WebGLRenderer, private host: HTMLElement, private books: Map<string, BookMeta>) {
    this.walnut = new THREE.TextureLoader().load((process.env.NEXT_PUBLIC_BOOKWORM_PATH || "") + "/walnut.png", this.wake);
    this.walnut.colorSpace = THREE.SRGBColorSpace;
    this.walnut.wrapS = THREE.MirroredRepeatWrapping;
    this.walnut.repeat.set(2.5, .19);
    this.walnut.anisotropy = 4;
    this.wood = new THREE.MeshStandardMaterial({ map: this.walnut, roughness: .55 });
    this.light.position.set(-.72, .75, 1);
    this.scene.add(this.light, this.ambient);
    this.observer = new ResizeObserver(this.wake);
    this.observer.observe(host);
    host.addEventListener("scroll", this.wake);
    host.addEventListener("pointerover", this.wake);
    host.addEventListener("pointerout", this.wake);
    host.addEventListener("focusin", this.wake);
    host.addEventListener("focusout", this.wake);
    this.wake();
  }

  setLamp(on: boolean) {
    this.lit = on;
    this.wake();
  }

  private board() {
    const row = new THREE.Group();
    for (const [height, depth, y, z] of [[38, 132, 0, -62], [7, 13, 15, 5], [6, 12, -15, 5], [1.5, 4, 10, 6], [1.5, 4, -10, 6]]) {
      const piece = new THREE.Mesh(this.box, height < 2 ? this.trim : this.wood);
      piece.scale.set(1, height, depth);
      piece.position.set(0, y, z);
      row.add(piece);
    }
    this.scene.add(row);
    this.rows.push(row);
    return row;
  }

  private build(book: BookMeta): Volume {
    // Smaller textures than the close-up, with no downloads or cover decoding.
    const canvas = makeCanvas(100, 384);
    const ctx = canvas.getContext("2d")!;
    ctx.drawImage(librarySpine(book.title, book.author, book.color, 238), 0, 0, canvas.width, canvas.height);
    const map = grain(canvas);
    const material = new THREE.MeshStandardMaterial({ map, bumpMap: map, bumpScale: .22, roughness: .68 });
    const group = new THREE.Group();
    const spine = new THREE.Mesh(this.face, material);
    group.add(spine);
    const block = new THREE.Mesh(this.box, this.binding);
    block.scale.set(.98, 1, 96);
    block.position.z = -48;
    group.add(block);
    const pages = new THREE.Mesh(this.box, this.paper);
    pages.scale.set(.78, 1.002, 86);
    pages.position.z = -49;
    group.add(pages);
    this.scene.add(group);
    const entry = { group, material, lift: 0 };
    this.volumes.set(book.id, entry);
    return entry;
  }

  private release(volume: Volume) {
    this.scene.remove(volume.group);
    volume.material.map?.dispose();
    volume.material.dispose();
  }

  wake = () => {
    if (!this.disposed && !this.frame) this.frame = requestAnimationFrame(this.draw);
  };

  private draw = (now: number) => {
    this.frame = 0;
    const { width, height } = this.renderer.domElement.getBoundingClientRect();
    const area = this.host.getBoundingClientRect();
    const first = this.host.firstElementChild as HTMLElement | null;
    const distance = Math.max(1250, width * 1.35);
    this.camera.fov = THREE.MathUtils.radToDeg(2 * Math.atan(height / (2 * distance)));
    this.camera.position.z = distance;
    this.camera.aspect = width / height;
    this.camera.far = distance + 500;
    this.camera.updateProjectionMatrix();
    this.light.color.set(this.lit ? "#ffda9f" : "#b7d6ff");
    this.light.intensity = this.lit ? 2.9 : 1.65;
    this.ambient.color.set(this.lit ? "#ffebdc" : "#97b8f5");
    this.ambient.groundColor.set(this.lit ? "#e2b799" : "#6979a1");
    const k = this.motion.matches ? 1 : 1 - Math.exp(-Math.min(80, now - this.last) * .018);
    this.last = now;
    let moving = false, used = 0;
    const live = new Set<string>();
    const pitch = first?.offsetHeight || 1;
    const start = Math.max(0, Math.floor(this.host.scrollTop / pitch) - 1);
    const end = Math.min(this.host.children.length, start + Math.ceil(area.height / pitch) + 3);
    for (let i = start; i < end; i++) {
      const row = this.host.children[i];
      const rect = row.getBoundingClientRect();
      const board = this.rows[used++] ?? this.board();
      board.visible = true;
      board.position.y = height / 2 - rect.bottom + 19;
      board.scale.x = width + 50;
      for (const el of row.querySelectorAll<HTMLElement>("[data-volume]")) {
        const book = this.books.get(el.dataset.volume!);
        if (!book) continue;
        live.add(book.id);
        const v = this.volumes.get(book.id) ?? this.build(book);
        const r = el.getBoundingClientRect();
        const target = Number(el.matches(":hover, :focus-visible"));
        v.lift = THREE.MathUtils.lerp(v.lift, target, k);
        if (Math.abs(v.lift - target) > .003) moving = true;
        const w = r.width - 1;
        v.group.scale.set(w, r.height, 1);
        v.group.children[0].scale.z = w;
        v.group.position.set(r.left + r.width / 2 - width / 2,
          height / 2 - r.bottom + r.height / 2 + 11 * v.lift, 9 + 36 * v.lift);
        v.group.rotation.x = -.085 * v.lift;
        v.material.emissive.setRGB(.055 * v.lift, .033 * v.lift, .012 * v.lift);
      }
    }
    this.rows.slice(used).forEach(row => { row.visible = false; });
    for (const [id, v] of this.volumes) {
      if (live.has(id)) continue;
      this.release(v);
      this.volumes.delete(id);
    }
    this.renderer.render(this.scene, this.camera);
    if (moving) this.wake();
  };

  dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.frame);
    this.observer.disconnect();
    this.host.removeEventListener("scroll", this.wake);
    this.host.removeEventListener("pointerover", this.wake);
    this.host.removeEventListener("pointerout", this.wake);
    this.host.removeEventListener("focusin", this.wake);
    this.host.removeEventListener("focusout", this.wake);
    this.volumes.forEach(v => this.release(v));
    this.walnut.dispose();
    this.box.dispose();
    this.face.dispose();
    for (const m of [this.wood, this.trim, this.binding, this.paper]) m.dispose();
  }
}
