"use client";

import * as THREE from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { contactShadow, coverMaterial, fibreMap, headbands, paperMaterial, silkRibbon } from "./bookMaterials";
import type { Annotation } from "@/lib/types";
import type { PageStore } from "@/lib/client/pageStore";
import { selectionData, rectsForRange, Word, wordAt } from "@/lib/client/pdf";
import { LIGHTS, PAPERS, ROOMS, Settings } from "@/lib/client/settings";
import { candleHolder, deskMaterial, fountainPen } from "./desk";
import { giltCover, jacket } from "@/lib/client/binding";
import { cloth, frontCover, makeCanvas, pageEdges } from "@/lib/client/textures";
import { inkAt, inkDistance, strokeData } from "@/lib/client/inkBounds";
import { beginStroke, playFlip, playSettle, playThud, toolTouch } from "@/lib/client/sound";

export type Tool = "hand" | "highlight" | "underline" | "pen" | "pencil" | "eraser" | "note";

export interface BookEvents {
  onSpread: (spread: number, page: number, single: boolean) => void;
  onNoteOpen: (a: Annotation, x: number, y: number) => void;
  onNotePlace: (page: number, px: number, py: number, x: number, y: number) => void;
  onCreate: (a: Pick<Annotation, "page" | "type" | "color" | "data">) => void;
  onErase: (id: string) => void;
  onTapCenter: () => void;
  onJump: (page: number) => void;
}

interface Hit {
  page: number;
  x: number;
  y: number;
}

interface Sheet {
  front: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
  back: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
  frontPage: number;
  backPage: number;
  dir: 1 | -1;
  t: number;
  grip: number;
  cornerLift: number;
  twist: number;
  lastMove: number;
  rustled: boolean;
  mode: "auto" | "drag" | "spring";
  from: number;
  to: number;
  elapsed: number;
  duration: number;
  vel: number;
}

const clamp = THREE.MathUtils.clamp;
const ease = (x: number) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);

const NX = 72;
const NY = 44;
const EDGE_LAYERS = 22;

// Общая поверхность для стопки и листа в момент касания.
function profile(s: number, th: number, v: number) {
  const arch = s * Math.exp(-5.2 * s);
  const corner = (2 * v) ** 6;
  const waviness = 0.0024 * Math.sin(14 * v + th * 44) + 0.0011 * Math.sin(33 * v + 6 * s);
  const looseEdge = s ** 5 * (waviness + 0.008 * corner + 0.003);
  const binding = (0.018 + th * 0.24) * (1 - Math.exp(-32 * s));
  return 0.004 + (th - 0.014) * (1 - Math.exp(-10 * s)) + binding + 0.77 * arch + looseEdge;
}

function grid(nx: number, ny: number) {
  const g = new THREE.BufferGeometry();
  const count = (nx + 1) * (ny + 1);
  g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(count * 3), 3));
  const uv = new Float32Array(count * 2);
  const index: number[] = [];
  for (let j = 0; j <= ny; j++)
    for (let i = 0; i <= nx; i++) {
      const k = j * (nx + 1) + i;
      uv[k * 2] = i / nx;
      uv[k * 2 + 1] = j / ny;
      if (i < nx && j < ny) index.push(k, k + 1, k + nx + 2, k, k + nx + 2, k + nx + 1);
    }
  g.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
  g.setIndex(index);
  return g;
}

function canvasTexture(c: HTMLCanvasElement) {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

export class BookScene {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(30, 1, 0.05, 60);
  private book = new THREE.Group();
  private leftGroup = new THREE.Group();
  private leftInner = new THREE.Group();
  private PH: number;
  private T: number;
  private spread: number;
  private shownLeft: number;
  private shownRight: number;
  private thL = 0.02;
  private thR = 0.02;
  private leftPage: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
  private rightPage: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
  private walls: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>[] = [];
  private sheets: Sheet[] = [];
  private preview: Sheet | null = null;
  private leftFold = new THREE.Vector4(0, 0, 0, 0);
  private rightFold = new THREE.Vector4(1, 0, 0, 0);
  private liftTarget = 0;
  private liftVelocity = 0;
  private flags = new THREE.Group();
  private bookmarks: Annotation[] = [];
  private annotations: Annotation[] = [];
  private fibres: THREE.CanvasTexture;
  private contact: THREE.Mesh;
  private ambient = new THREE.AmbientLight();
  private lamp = new THREE.SpotLight();
  private desk = deskMaterial();
  private pen = fountainPen();
  private candle = candleHolder();
  private edgeTex: THREE.CanvasTexture;
  private raycaster = new THREE.Raycaster();
  private clock = new THREE.Timer();
  private raf = 0;
  private time = 0;
  private open = 0;
  private openTarget = 1;
  private openDelay = 0.45;
  private onClosed: (() => void) | null = null;
  private thudded = false;
  private zoom = 1;
  private zoomTarget = 1;
  private zoomPivot?: { point: THREE.Vector3; ndc: THREE.Vector2 };
  private pan = new THREE.Vector2();
  private panTarget = new THREE.Vector2();
  private single = false;
  private focusRight: boolean;
  private focusX = 0;
  private pointerNorm = new THREE.Vector2();
  private pointers = new Map<number, { x: number; y: number }>();
  private gesture: null | {
    kind: "maybe" | "turn" | "select" | "draw" | "pan" | "pinch" | "erase";
    sx: number;
    sy: number;
    lx: number;
    ly: number;
    moved?: boolean;
    touch?: boolean;
    erased?: Set<string>;
    hit: Hit | null;
    sheet?: Sheet;
    anchor?: number;
    end?: number;
    words?: Word[];
    points?: [number, number][];
    pinch?: number;
    zoom?: number;
  } = null;
  private feedback?: ReturnType<typeof beginStroke>;
  private targetLine = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  private linePath = document.createElementNS("http://www.w3.org/2000/svg", "path");
  private lastTap?: { time: number; page: number; x: number; y: number };

  resetFocus() {
    if (this.zoomTarget <= 1.01) return false;
    this.zoomBy(0);
    return true;
  }

  private smartZoom(h: Hit) {
    const region = this.store.zoomRegion(h.page, h.x, h.y);
    const w = this.host.clientWidth, height = this.host.clientHeight;
    const available = Math.max(height * .5, height - this.insets.top - this.insets.bottom);
    const fit = Math.max((this.PH + .17) * height / available, (this.single ? 1.1 : 2.36) * height / w);
    const byWidth = fit * w / height / (region.width + .07);
    const byHeight = region.height ? fit * available / height / ((region.height + .06) * this.PH) : 3.5;
    this.zoomTarget = clamp(Math.min(byWidth, byHeight), 1.2, 4);
    const center = this.pagePoint(h.page, region.x, region.y);
    this.panTarget.set(center.x - this.focusX, center.y);
  }
  private insets = { top: 64, bottom: 150 };
  private insetNow = { top: 64, bottom: 150 };
  private tool: Tool = "hand";
  private color = "#f7d648";
  private width = 0.004;
  private observer: ResizeObserver;
  private disposables: { dispose: () => void }[] = [];

  constructor(
    private host: HTMLElement,
    private store: PageStore,
    private settings: Settings,
    private events: BookEvents,
    info: { title: string; author: string; color: string },
    startPage: number,
    artwork?: HTMLCanvasElement | null,
  ) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.shadowMap.autoUpdate = false;
    const el = this.renderer.domElement;
    el.style.cssText = "display:block;width:100%;height:100%;touch-action:none;outline:none";
    this.targetLine.style.cssText = "position:absolute;inset:0;width:100%;height:100%;pointer-events:none;display:none";
    this.targetLine.setAttribute("aria-hidden", "true");
    this.linePath.setAttribute("fill", "none");
    this.linePath.setAttribute("stroke-linecap", "round");
    this.targetLine.appendChild(this.linePath);
    host.append(el, this.targetLine);
    store.maxAnisotropy = this.renderer.capabilities.getMaxAnisotropy();

    this.PH = store.aspect;
    this.T = clamp(0.076 + store.count * 0.00036, 0.078, 0.145);
    this.spread = this.spreadOf(startPage);
    this.shownLeft = this.spread * 2;
    this.shownRight = this.spread * 2 + 1;
    this.focusRight = startPage % 2 === 1;
    [this.thL, this.thR] = this.thickness();

    const PH = this.PH;
    const paper = PAPERS[settings.paper];
    this.edgeTex = canvasTexture(pageEdges(paper.dark ? "#4a453d" : paper.paper));
    this.edgeTex.userData.paper = settings.paper;
    this.edgeTex.wrapS = this.edgeTex.wrapT = THREE.RepeatWrapping;

    this.fibres = fibreMap(PH);
    this.leftPage = new THREE.Mesh(grid(NX, NY), paperMaterial(this.fibres, THREE.FrontSide, undefined, this.leftFold));
    this.rightPage = new THREE.Mesh(grid(NX, NY), paperMaterial(this.fibres, THREE.FrontSide, undefined, this.rightFold));
    this.leftPage.receiveShadow = this.rightPage.receiveShadow = true;

    for (let i = 0; i < 6; i++) {
      const m = new THREE.Mesh(
        grid(i % 3 === 2 ? NY : NX, EDGE_LAYERS),
        new THREE.MeshStandardMaterial({
          map: this.edgeTex, roughness: 0.95, side: THREE.DoubleSide,
          emissiveMap: this.edgeTex, emissive: "#644f3b", vertexColors: true,
        }),
      );
      const count = m.geometry.getAttribute("position").count;
      m.geometry.setAttribute("color", new THREE.Float32BufferAttribute(new Float32Array(count * 3), 3));
      m.receiveShadow = true;
      this.walls.push(m);
    }

    // переплёт
    const clothCanvas = makeCanvas(512, 720);
    cloth(clothCanvas.getContext("2d")!, 512, 720, info.color, 5);
    const clothMap = canvasTexture(clothCanvas);
    const clothMat = new THREE.MeshStandardMaterial({ map: clothMap, bumpMap: clothMap, bumpScale: 0.48, roughness: 0.8 });
    const face = artwork ? jacket(artwork, info.color) : giltCover(info.title, info.author, info.color) ?? frontCover(info.title, info.author, info.color);
    const artMat = coverMaterial(canvasTexture(face));
    const M = 0.056;
    const boardGeo = new RoundedBoxGeometry(1 + M, PH + M * 2, 0.034, 3, 0.009);
    const rightBoard = new THREE.Mesh(boardGeo, clothMat);
    rightBoard.position.set((1 + M) / 2, 0, -0.018);
    const leftBoard = new THREE.Mesh(boardGeo, [clothMat, clothMat, clothMat, clothMat, clothMat, artMat]);
    leftBoard.position.set(-(1 + M) / 2, 0, -0.018);
    for (const b of [rightBoard, leftBoard]) b.castShadow = b.receiveShadow = true;
    const spine = new THREE.Mesh(new THREE.CylinderGeometry(0.037, 0.037, PH + M * 2, 28), clothMat);
    spine.position.z = -0.037;

    const ribbon = silkRibbon(PH);
    this.contact = contactShadow(2 * (1 + M), PH + M * 2);
    this.book.add(this.contact, headbands(PH));

    this.leftInner.add(leftBoard, this.leftPage, this.walls[0], this.walls[1], this.walls[2]);
    this.leftGroup.add(this.leftInner);
    this.book.add(this.leftGroup, rightBoard, this.rightPage, this.walls[3], this.walls[4], this.walls[5], spine, ribbon, this.flags);
    this.scene.add(this.book);

    const desk = new THREE.Mesh(new THREE.PlaneGeometry(24, 24), this.desk.material);
    desk.position.z = -0.04;
    desk.receiveShadow = true;
    this.scene.add(desk, this.pen, this.candle.group);

    this.lamp.castShadow = true;
    this.lamp.decay = 0;
    this.lamp.penumbra = 0.83;
    this.lamp.shadow.mapSize.set(1536, 1536);
    this.lamp.shadow.bias = -0.0004;
    this.lamp.shadow.normalBias = 0.003;
    this.lamp.shadow.radius = 8;
    this.lamp.shadow.intensity = 0.68;
    this.lamp.shadow.camera.near = 0.3;
    this.lamp.shadow.camera.far = 12;
    this.scene.add(this.ambient, this.lamp, this.lamp.target);

    this.applySettings(settings);
    this.rebuildStacks();
    this.showPages();

    el.addEventListener("pointerdown", this.down);
    el.addEventListener("pointermove", this.move);
    el.addEventListener("pointerup", this.up);
    el.addEventListener("pointerleave", this.leaveCorner);
    el.addEventListener("pointercancel", this.up);
    el.addEventListener("wheel", this.wheel, { passive: false });
    this.observer = new ResizeObserver(() => this.resize());
    this.observer.observe(host);
    this.resize(true);
    this.loop();
  }

  /* ---------- публичный API ---------- */

  private reportSpread(page = this.currentPage) {
    this.events.onSpread(this.spread, page, this.single);
  }

  get maxSpread() {
    return Math.floor(this.store.count / 2);
  }

  spreadOf(page: number) {
    return clamp(Math.floor(page / 2), 0, Math.floor(this.store.count / 2));
  }

  /** Номер страницы, который считается «текущим». */
  get currentPage() {
    const l = this.spread * 2;
    const r = l + 1;
    const page = this.single ? (this.focusRight ? r : l) : l || r;
    return clamp(page, 1, this.store.count);
  }

  applySettings(s: Settings) {
    this.renderer.shadowMap.needsUpdate = true;
    if (s.reducedMotion && !this.settings.reducedMotion) this.finishAll();
    if (this.preview && this.settings.paper !== s.paper) this.cancelPreview();
    this.settings = s;
    this.store.setPaper(s.paper);
    const paper = PAPERS[s.paper];
    if (this.edgeTex.userData.paper !== s.paper) {
      this.edgeTex.image = pageEdges(paper.dark ? "#4a453d" : paper.paper);
      this.edgeTex.userData.paper = s.paper;
      this.edgeTex.needsUpdate = true;
    }
    this.glow(this.leftPage.material);
    this.glow(this.rightPage.material);
    for (const sh of this.sheets) {
      this.glow(sh.front.material);
      this.glow(sh.back.material);
    }
    const l = LIGHTS[s.light];
    this.ambient.color.set(l.ambient);
    this.lamp.color.set(l.key);
    if (s.warmth) this.lamp.color.lerp(new THREE.Color(s.warmth > 0 ? "#ff8a2a" : "#8fbcff"), Math.abs(s.warmth) * 0.6);
    this.lamp.angle = l.spot;
    this.desk.update(s);
    this.scene.background = new THREE.Color(ROOMS[s.room].bg);
  }

  setTool(tool: Tool, color: string, width: number) {
    if (tool !== "hand") this.cancelPreview();
    if (this.tool !== tool) this.cancelInk();
    this.tool = tool;
    this.color = color;
    this.width = width;
    this.renderer.domElement.style.cursor = tool === "hand" ? "default" : "crosshair";
  }

  setReading(active: boolean) {
    if (active) {
      this.cancelInk();
      this.finishAll();
      this.gesture = null;
      this.pointers.clear();
      cancelAnimationFrame(this.raf);
      this.raf = 0;
    } else if (!this.raf) this.loop();
  }

  setAnnotations(list: Annotation[]) {
    this.annotations = list;
    this.store.setAnnotations(list);
    this.bookmarks = list.filter((a) => a.type === "bookmark").sort((a, b) => a.page - b.page);
    this.buildFlags();
  }

  /** Место, занятое панелями интерфейса: книга вписывается между ними. */
  setInsets(top: number, bottom: number) {
    this.insets = { top, bottom };
  }

  private focusZoom(x: number, y: number) {
    const ndc = this.ray(x, y).clone();
    const [hit] = this.raycaster.intersectObjects([this.leftPage, this.rightPage], false);
    this.zoomPivot = hit ? { point: hit.point, ndc } : undefined;
  }

  zoomBy(f: number) {
    if (this.marking()) return;
    this.leaveCorner();
    this.zoomPivot = undefined;
    this.zoomTarget = f === 0 ? 1 : clamp(this.zoomTarget * f, 1, 4);
    if (this.zoomTarget === 1) this.panTarget.set(0, 0);
  }

  close(done: () => void) {
    this.finishAll();
    this.zoomBy(0);
    this.openTarget = 0;
    this.openDelay = 0;
    this.onClosed = done;
  }

  next() {
    this.turn(1);
  }

  prev() {
    this.turn(-1);
  }

  goTo(page: number, instant = false) {
    this.cancelInk();
    page = clamp(Math.round(page), 1, this.store.count);
    const target = this.spreadOf(page);
    this.focusRight = page % 2 === 1;
    this.cancelPreview();
    if (instant || this.settings.reducedMotion) {
      this.finishAll();
      if (target !== this.spread) {
        if (!instant) playFlip(1);
        this.spread = target;
        this.shownLeft = target * 2;
        this.shownRight = this.shownLeft + 1;
        this.showPages();
        this.buildFlags();
      }
      this.reportSpread(page);
      return;
    }
    const diff = target - this.spread;
    if (!diff) return;
    this.finishAll();
    const dir = diff > 0 ? 1 : -1;
    const n = Math.min(Math.abs(diff), 6);
    const from = this.spread;
    this.spread = target;
    // «веер» из нескольких листов при дальнем переходе
    for (let i = 0; i < n; i++) {
      const firstFront = dir > 0 ? from * 2 + 1 : target * 2 + 1;
      const lastBack = dir > 0 ? target * 2 : from * 2;
      let frontPage = dir > 0 ? from * 2 + 1 + i * 2 : from * 2 - 1 - i * 2;
      let backPage = frontPage + 1;
      if (dir > 0) {
        if (i === 0) frontPage = firstFront;
        if (i === n - 1) backPage = lastBack;
      } else {
        if (i === 0) backPage = lastBack;
        if (i === n - 1) frontPage = firstFront;
      }
      const sheet = this.createSheet(dir, frontPage, backPage);
      sheet.elapsed = -i * 0.09;
      if (n > 1) sheet.duration *= 0.8;
    }
    if (dir > 0) this.shownRight = target * 2 + 1;
    else this.shownLeft = target * 2;
    this.showPages();
    this.reportSpread();
  }

  dispose() {
    cancelAnimationFrame(this.raf);
    this.cancelInk();
    this.targetLine.remove();
    this.observer.disconnect();
    this.scene.traverse((o) => {
      const m = o as THREE.Mesh;
      m.geometry?.dispose();
      for (const mat of [m.material].flat().filter(Boolean)) {
        (mat as THREE.MeshStandardMaterial).map?.dispose();
        mat.dispose();
      }
    });
    this.disposables.forEach((d) => d.dispose());
    this.fibres.dispose();
    this.lamp.shadow.dispose();
    this.edgeTex.dispose();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
    this.renderer.domElement.remove();
  }

  /* ---------- перелистывание ---------- */

  private turn(dir: 1 | -1) {
    this.cancelInk();
    if (this.open < 0.95) return;
    if (this.single && (this.currentPage + dir < 1 || this.currentPage + dir > this.store.count)) return;
    if (this.zoomTarget > 1.6) this.panTarget.set(0, dir > 0 ? this.panTarget.y : 0);
    if (this.settings.reducedMotion) {
      const target = this.spread + dir;
      if (this.single) this.goTo(this.currentPage + dir);
      else if (target >= 0 && target <= this.maxSpread) this.goTo(Math.max(1, target * 2));
      return;
    }
    if (this.single) {
      if (dir > 0 && !this.focusRight) {
        this.cancelPreview();
        this.focusRight = true;
        this.reportSpread();
        return;
      }
      if (dir < 0 && this.focusRight && this.spread > 0) {
        this.cancelPreview();
        this.focusRight = false;
        this.reportSpread();
        return;
      }
    }
    const sheet = this.beginTurn(dir);
    if (sheet && this.single) this.focusRight = dir < 0;
    if (sheet) this.reportSpread();
  }

  private beginTurn(dir: 1 | -1): Sheet | null {
    if ((dir > 0 && this.spread >= this.maxSpread) || (dir < 0 && this.spread <= 0)) return null;
    if (this.preview && this.preview.dir !== dir) this.cancelPreview();
    if (this.sheets.some((s) => s.dir !== dir) || this.sheets.length > 7) this.finishAll();
    const s = this.spread;
    const sheet = this.preview ?? this.createSheet(dir, s * 2 + dir, s * 2 + dir + 1);
    if (this.preview) {
      this.preview = null;
      this.sheets.push(sheet);
    }
    this.spread += dir;
    if (dir > 0) this.shownRight = this.spread * 2 + 1;
    else this.shownLeft = this.spread * 2;
    this.showPages();
    return sheet;
  }

  private createSheet(dir: 1 | -1, frontPage: number, backPage: number, preview = false): Sheet {
    const geo = grid(NX, NY);
    const backGeo = geo.clone();
    backGeo.setAttribute("position", geo.getAttribute("position"));
    geo.computeVertexNormals();
    backGeo.setAttribute("normal", geo.getAttribute("normal"));
    const uv = backGeo.getAttribute("uv") as THREE.BufferAttribute;
    for (let i = 0; i < uv.count; i++) uv.setX(i, 1 - uv.getX(i));
    const mat = (page: number, side: THREE.Side) => {
      const verso = this.store.texture(side === THREE.FrontSide ? backPage : frontPage);
      const material = paperMaterial(this.fibres, side, verso);
      material.map = this.store.texture(page);
      return material;
    };
    const front = new THREE.Mesh(geo, mat(frontPage, THREE.FrontSide));
    const back = new THREE.Mesh(backGeo, mat(backPage, THREE.BackSide));
    front.castShadow = true;
    front.frustumCulled = back.frustumCulled = false;
    const t = dir > 0 ? 0 : 1;
    const sheet: Sheet = {
      front,
      back,
      frontPage,
      backPage,
      dir,
      t,
      cornerLift: 0,
      grip: -0.72 - Math.random() * 0.22,
      twist: 0,
      lastMove: 0,
      rustled: false,
      mode: "auto",
      from: t,
      to: 1 - t,
      elapsed: 0,
      duration: (0.93 + Math.random() * 0.065) / this.settings.flipSpeed,
      vel: 0,
    };
    this.glow(front.material);
    this.glow(back.material);
    this.shapeSheet(sheet);
    this.book.add(front, back);
    if (!preview) this.sheets.push(sheet);
    return sheet;
  }

  private shapeSheet(sh: Sheet) {
    const geo = sh.front.geometry;
    const pos = geo.getAttribute("position") as THREE.BufferAttribute;
    const order = Math.max(0, this.sheets.indexOf(sh));
    const lift = 0.0013 + (this.sheets.length - order) * 0.0009;
    const progress = sh.dir === 1 ? sh.t : 1 - sh.t;
    const wave = Math.sin(Math.PI * progress);
    const th = THREE.MathUtils.lerp(this.thR, this.thL, sh.t);
    const speed = clamp(sh.dir * sh.vel, -1.5, 1.5);
    // Диагональ загиба проходит поперёк угла. Длина бумаги вдоль дуги сохраняется.
    const peel = sh.cornerLift * (1 - THREE.MathUtils.smoothstep(progress, 0, 0.22));
    const curvature = 13.4 * peel;
    const gripSide = Math.sign(sh.grip);
    const fold = sh.dir > 0 ? this.rightFold : this.leftFold;
    fold.y = gripSide > 0 ? 1 : 0;
    fold.z = this.PH;
    fold.w = peel * (1 - THREE.MathUtils.smoothstep(progress, 0, 0.11));
    const freeSpan = Math.min(0.236, this.PH * 0.26);
    for (let j = 0; j <= NY; j++) {
      const v = j / NY - 0.5;
      const lead = v * sh.grip;
      const phase = progress + wave * lead * 0.21;
      const bend = Math.sin(Math.PI * phase);
      const roll = (1.69 - 0.12 * speed) * Math.sqrt(bend);
      const angle = Math.PI * phase;
      const twist = wave * (sh.twist + 0.045 * sh.grip);
      let x = 0;
      let z = 0;
      for (let i = 0; i <= NX; i++) {
        const s = i / NX;
        if (i > 0) {
          // Интегрируем касательную по длине листа. При захвате сначала
          // сворачивается угол, после перевала распрямляется свободный край.
          const u = (i - 0.5) / NX;
          const corner = Math.max(0, 2.6 * (u - 0.68 + lead * 0.32));
          const lag = 0.22 * speed * bend * u ** 3;
          const curl = roll * (2 * u - 1) + corner * corner * bend * (1 - phase) - lag;
          const theta = clamp(angle + curl, 0, Math.PI);
          x += Math.cos(theta) / NX;
          z += Math.sin(theta) / NX;
        }
        let y = v * this.PH + s * s * twist;
        // При разной толщине блоков опираемся на тот, над которым находится точка.
        const support = sh.dir * x >= 0 ? this.thR : this.thL;
        const base = profile(Math.abs(x), support, v);
        const rise = Math.min(1, z * 12);
        let height = Math.max(base, THREE.MathUtils.lerp(base, profile(s, th, v), rise) + z) + lift;
        const arc = freeSpan - 0.8 * (1 - s) - 0.6 * this.PH * (0.5 - v * gripSide);
        let inset = 0;
        if (arc > 0 && curvature > 0.001) {
          const angle = arc * curvature;
          inset = arc - Math.sin(angle) / curvature;
          height += (1 - Math.cos(angle)) / curvature;
          y -= gripSide * 0.6 * inset;
        }
        pos.setXYZ(j * (NX + 1) + i, sh.dir * (x - 0.8 * inset), y, height);
      }
    }
    pos.needsUpdate = true;
    geo.computeVertexNormals();
    geo.computeBoundingSphere();
    sh.back.geometry.boundingSphere = geo.boundingSphere;
  }

  private leaveCorner = () => {
    this.targetLine.style.display = "none";
    this.liftTarget = 0;
  };

  private cancelPreview() {
    if (!this.preview) return;
    this.removeSheet(this.preview);
    this.preview = null;
    this.liftTarget = this.liftVelocity = 0;
    this.showPages();
    this.renderer.shadowMap.needsUpdate = true;
  }

  private previewCorner(hit: Hit | null) {
    this.leaveCorner();
    if (this.settings.reducedMotion) return;
    if (!hit || this.tool !== "hand" || this.sheets.length || this.open !== 1 || this.zoomTarget > 1.05) return;
    const dir = hit.page === this.shownRight ? 1 : -1;
    const grip = hit.y < 0.5 ? 1 : -1;
    if (this.spread + dir < 0 || this.spread + dir > this.maxSpread) return;
    if (this.single && this.focusRight !== (dir === 1)) return;
    const distance = Math.hypot(1 - this.edgeness(hit), Math.min(hit.y, 1 - hit.y) * this.PH);
    if (distance >= 0.21) return;
    if (this.preview && (this.preview.dir !== dir || this.preview.grip !== grip)) this.cancelPreview();
    if (!this.preview) {
      const front = this.spread * 2 + dir;
      this.preview = this.createSheet(dir, front, front + 1, true);
      this.preview.grip = grip;
      this.liftVelocity = 0;
      this.showPages();
    }
    this.liftTarget = 1 - THREE.MathUtils.smoothstep(distance, 0.02, 0.21);
  }

  private updatePreview(dt: number) {
    const sh = this.preview;
    if (!sh) return;
    const error = this.liftTarget - sh.cornerLift;
    if (Math.abs(error) < 0.001 && Math.abs(this.liftVelocity) < 0.01) {
      if (this.liftTarget === 0) this.cancelPreview();
      return;
    }
    const steps = Math.max(1, Math.ceil(dt * 120));
    const step = dt / steps;
    for (let i = 0; i < steps; i++) {
      this.liftVelocity += (360 * (this.liftTarget - sh.cornerLift) - 31 * this.liftVelocity) * step;
      sh.cornerLift = clamp(sh.cornerLift + this.liftVelocity * step, 0, 1);
    }
    this.shapeSheet(sh);
    this.renderer.shadowMap.needsUpdate = true;
  }

  private removeSheet(sh: Sheet) {
    (sh.dir > 0 ? this.rightFold : this.leftFold).w = 0;
    this.book.remove(sh.front, sh.back);
    sh.front.geometry.dispose();
    sh.back.geometry.dispose();
    sh.front.material.dispose();
    sh.back.material.dispose();
    this.sheets = this.sheets.filter((s) => s !== sh);
  }

  private land(sh: Sheet) {
    const completed = sh.to === (sh.dir > 0 ? 1 : 0);
    if (sh.to === 1) this.shownLeft = sh.backPage;
    else this.shownRight = sh.frontPage;
    this.removeSheet(sh);
    if (!completed) {
      this.spread -= sh.dir;
      this.reportSpread();
    }
    if (!this.sheets.length) {
      this.shownLeft = this.spread * 2;
      this.shownRight = this.spread * 2 + 1;
    }
    this.showPages();
    this.buildFlags();
  }

  private finishAll() {
    this.cancelPreview();
    for (const sh of [...this.sheets]) this.land(sh);
  }

  private updateSheets(dt: number) {
    for (const sh of [...this.sheets]) {
      const before = sh.t;
      if (sh.mode === "auto") {
        sh.elapsed += dt;
        const p = clamp(sh.elapsed / sh.duration, 0, 1);
        sh.t = THREE.MathUtils.lerp(sh.from, sh.to, p * p * (3 - 2 * p));
      } else if (sh.mode === "spring") {
        // Короткие подшаги сохраняют плавное приземление при низкой частоте кадров.
        const steps = Math.max(1, Math.ceil(dt * 100));
        const step = dt / steps * this.settings.flipSpeed;
        for (let i = 0; i < steps; i++) {
          sh.vel += ((sh.to - sh.t) * 92 - sh.vel * 16) * step;
          sh.t = clamp(sh.t + sh.vel * step, 0, 1);
        }
        sh.twist *= Math.exp(-9 * dt);
        if (sh.to === sh.from) sh.cornerLift *= Math.exp(-10 * dt);
      }
      if (sh.mode === "auto") sh.vel = (sh.t - before) / Math.max(dt, 0.001);
      if (sh.mode === "drag") sh.vel *= Math.exp(-dt * 10);
      if (!sh.rustled && Math.abs(sh.t - sh.from) > 0.035) {
        sh.rustled = true;
        playFlip(1 / Math.sqrt(this.sheets.length));
      }
      this.shapeSheet(sh);
      if (sh.mode !== "drag" && Math.abs(sh.t - sh.to) < 0.002) {
        sh.t = sh.to;
        if (sh.rustled) playSettle(1 / Math.sqrt(this.sheets.length));
        this.land(sh);
      }
    }
  }

  /* ---------- геометрия стопок ---------- */

  private thickness(): [number, number] {
    // Пока лист в воздухе, переносим его долю толщины постепенно.
    let settled = this.spread;
    for (const sh of this.sheets) settled -= (sh.dir > 0 ? 1 : 0) - sh.t;
    const p = this.maxSpread ? clamp(settled / this.maxSpread, 0, 1) : 0;
    return [0.012 + this.T * p, 0.012 + this.T * (1 - p)];
  }

  private rebuildStacks() {
    const PH = this.PH;
    for (const side of [-1, 1]) {
      const th = side < 0 ? this.thL : this.thR;
      const page = side < 0 ? this.leftPage : this.rightPage;
      const pos = page.geometry.getAttribute("position") as THREE.BufferAttribute;
      for (let j = 0; j <= NY; j++) {
        const v = j / NY - 0.5;
        for (let i = 0; i <= NX; i++) {
          const x = side < 0 ? -1 + i / NX : i / NX;
          pos.setXYZ(j * (NX + 1) + i, x, v * PH, profile(Math.abs(x), th, v));
        }
      }
      pos.needsUpdate = true;
      page.geometry.computeVertexNormals();
      page.geometry.computeBoundingSphere();

      const offset = side < 0 ? 0 : 3;
      for (let edge = 0; edge < 3; edge++) {
        const wall = this.walls[offset + edge];
        const p = wall.geometry.getAttribute("position") as THREE.BufferAttribute;
        const uv = wall.geometry.getAttribute("uv") as THREE.BufferAttribute;
        const tint = wall.geometry.getAttribute("color") as THREE.BufferAttribute;
        const segments = edge === 2 ? NY : NX;
        for (let layer = 0; layer <= EDGE_LAYERS; layer++) {
          const depth = layer / EDGE_LAYERS;
          // Листы собраны в тетради, с небольшим уступом между ними.
          const ridge = 0.0024 * Math.sin(layer * 4.3 + side) + 0.0013 * Math.sin(layer * 1.2);
          const step = layer % 5 === 0 ? -0.0028 : 0;
          const light = (0.54 + depth * 0.72) * (layer % 3 === 0 ? 0.61 : 1.15);
          const flare = (1 - depth) * Math.min(0.038, th * 0.65)
            + Math.sin(Math.PI * depth) * (0.004 + ridge + step);
          for (let i = 0; i <= segments; i++) {
            const along = i / segments;
            const s = edge === 2 ? 1 : along;
            const v = edge === 2 ? along - 0.5 : edge - 0.5;
            const idx = layer * (segments + 1) + i;
            const gather = Math.sin(depth * Math.PI) * (0.0013 * Math.sin(9 * v + 7 * s + layer * 0.8));
            const z = (profile(s, th, v) + gather) * depth;
            const outside = 1 - Math.exp(-10 * s);
            const tone = light * (0.35 + 0.65 * outside);
            tint.setXYZ(idx, tone, tone, tone);
            p.setXYZ(idx, side * s * (1 + flare), v * (PH + flare * 1.55 * outside), z);
            uv.setXY(idx, along, depth * th * 3.5);
          }
        }
        p.needsUpdate = uv.needsUpdate = tint.needsUpdate = true;
        wall.geometry.computeVertexNormals();
        wall.geometry.computeBoundingSphere();
      }
    }
    this.renderer.shadowMap.needsUpdate = true;
  }

  /** Тёмная бумага слегка светится, чтобы текст читался при любом освещении. */
  private glow(m: THREE.MeshStandardMaterial) {
    const dark = PAPERS[this.settings.paper].dark;
    const map = dark ? m.map : null;
    if (m.emissiveMap !== map) {
      if (!m.emissiveMap !== !map) m.needsUpdate = true;
      m.emissiveMap = map;
    }
    m.emissive.setScalar(dark ? 0.3 : 0);
  }

  private showPages() {
    const set = (m: THREE.MeshStandardMaterial, n: number) => {
      const t = this.store.texture(n);
      if (m.map !== t) {
        const fresh = !m.map;
        m.map = t;
        if (fresh) m.needsUpdate = true;
      }
      this.glow(m);
    };
    const left = this.shownLeft - (this.preview?.dir === -1 ? 2 : 0);
    const right = this.shownRight + (this.preview?.dir === 1 ? 2 : 0);
    const visible = [left, right];
    if (this.preview) visible.push(this.preview.frontPage, this.preview.backPage);
    for (const s of this.sheets) visible.push(s.frontPage, s.backPage);
    this.store.want(visible);
    set(this.leftPage.material, left);
    set(this.rightPage.material, right);
  }

  private buildFlags() {
    this.renderer.shadowMap.needsUpdate = true;
    for (const f of [...this.flags.children] as THREE.Mesh<THREE.PlaneGeometry, THREE.MeshStandardMaterial>[]) {
      f.geometry.dispose();
      f.material.map?.dispose();
      f.material.dispose();
      this.flags.remove(f);
    }
    const slots = new Map<number, number>();
    for (const b of this.bookmarks) {
      const side = b.page <= this.spread * 2 ? -1 : 1;
      const slot = slots.get(side) ?? 0;
      slots.set(side, slot + 1);
      if (slot > 9) continue;
      const c = makeCanvas(128, 72);
      const x = c.getContext("2d")!;
      x.fillStyle = b.color;
      x.fillRect(0, 0, 128, 72);
      x.fillStyle = "rgba(255,255,255,0.92)";
      x.font = "bold 34px 'PT Serif', serif";
      x.textAlign = "center";
      x.fillText(String(b.page), 70, 48);
      const flag = new THREE.Mesh(
        new THREE.PlaneGeometry(0.11, 0.064),
        new THREE.MeshStandardMaterial({ map: canvasTexture(c), roughness: 0.6, side: THREE.DoubleSide }),
      );
      const th = side < 0 ? this.thL : this.thR;
      flag.position.set(side * (1.045 + th * 0.2), this.PH / 2 - 0.1 - slot * 0.085, th * 0.55);
      flag.castShadow = true;
      flag.userData.page = b.page;
      this.flags.add(flag);
    }
  }

  /* ---------- кадр ---------- */

  private resize(initial = false) {
    const w = this.host.clientWidth || 1;
    const h = this.host.clientHeight || 1;
    this.cancelInk();
    this.zoomPivot = undefined;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    const single = w / h < 0.9;
    if (initial || this.single !== single) {
      this.cancelPreview();
      this.single = single;
      // A hidden scene must not change reading progress on rotation or fullscreen.
      if (initial || this.raf) this.reportSpread();
    }
  }

  private loop = () => {
    this.raf = requestAnimationFrame(this.loop);
    this.clock.update();
    const dt = Math.min(this.clock.getDelta(), 0.05);
    this.time += dt;

    // открытие обложки
    if (!this.settings.reducedMotion && this.openDelay > 0) this.openDelay -= dt;
    else if (this.open !== this.openTarget) {
      const d = this.openTarget - this.open;
      this.open += this.settings.reducedMotion ? d : Math.sign(d) * Math.min(Math.abs(d), dt / (this.openTarget ? 1.5 : 0.8));
      if (!this.thudded && this.openTarget === 1 && this.open > 0.85) {
        playThud();
        this.thudded = true;
      }
      if (this.open === 0 && this.onClosed) {
        const done = this.onClosed;
        this.onClosed = null;
        setTimeout(done, 80);
      }
    }
    const o = ease(this.open);
    if (this.leftGroup.rotation.y !== Math.PI * (1 - o)) this.renderer.shadowMap.needsUpdate = true;
    const pz = (this.thL + this.thR) * 0.6 + 0.05;
    this.leftGroup.position.z = pz;
    this.leftInner.position.z = -pz;
    this.leftGroup.rotation.y = Math.PI * (1 - o);
    this.flags.visible = this.open > 0.98;
    this.book.position.x = -0.5 * (1 - o);
    this.contact.scale.x = 0.5 + o * 0.5;
    this.contact.position.x = (1 - o) * 0.52;
    this.book.rotation.z = (1 - o) * -0.08;

    const [tl, tr] = this.thickness();
    if (Math.abs(tl - this.thL) > 0.0004) {
      const k = this.settings.reducedMotion ? 1 : Math.min(1, dt * 14);
      this.thL += (tl - this.thL) * k;
      this.thR += (tr - this.thR) * k;
      this.rebuildStacks();
    }

    if (this.sheets.length) this.renderer.shadowMap.needsUpdate = true;
    this.updatePreview(dt);
    this.updateSheets(dt);
    if (!this.marking()) this.updateCamera(dt);
    this.updateLight(dt);
    this.store.flush();
    this.renderer.render(this.scene, this.camera);
  };

  private updateCamera(dt: number) {
    const k = this.settings.reducedMotion ? 1 : Math.min(1, dt * 7);
    const single = this.single;
    this.zoom += (this.zoomTarget - this.zoom) * k;
    this.pan.lerp(this.panTarget, k);
    const fx = single ? (this.focusRight ? 0.51 : -0.51) : 0;
    this.focusX += (fx - this.focusX) * (this.settings.reducedMotion ? 1 : Math.min(1, dt * 4.5));
    const tan = Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2));
    const w = this.host.clientWidth || 1;
    const h = this.host.clientHeight || 1;
    this.insetNow.top += (this.insets.top - this.insetNow.top) * k;
    this.insetNow.bottom += (this.insets.bottom - this.insetNow.bottom) * k;
    const usable = Math.max(0.5, (h - this.insetNow.top - this.insetNow.bottom) / h);
    // смещаем кадр, чтобы центр книги оказался в свободной области
    this.camera.setViewOffset(w, h, 0, (this.insetNow.bottom - this.insetNow.top) / 2, w, h);
    const fitH = (this.PH + 0.17) / 2 / tan / usable;
    const fitW = (single ? 1.1 : 2.36) / 2 / (tan * this.camera.aspect);
    const d = (Math.max(fitH, fitW) / this.zoom) * (1 + (1 - ease(this.open)) * 0.12);
    const tilt = THREE.MathUtils.degToRad(this.settings.tilt) / Math.sqrt(this.zoom);
    const tx = this.focusX + this.pan.x;
    const ty = this.pan.y;
    this.camera.position.set(tx, ty - Math.sin(tilt) * d, Math.cos(tilt) * d + 0.05);
    this.camera.lookAt(tx, ty, 0.05);
    // При масштабировании удерживаем точку на самой бумаге под курсором
    // или между пальцами, включая изменение наклона камеры.
    const pivot = this.zoomPivot;
    if (pivot && this.zoomTarget > 1) {
      this.camera.updateMatrixWorld();
      this.raycaster.setFromCamera(pivot.ndc, this.camera);
      const ray = this.raycaster.ray;
      const p = ray.at((pivot.point.z - ray.origin.z) / ray.direction.z, new THREE.Vector3());
      this.panTarget.set(
        clamp(this.pan.x + pivot.point.x - p.x, -1, 1),
        clamp(this.pan.y + pivot.point.y - p.y, -this.PH / 2, this.PH / 2),
      );
      this.camera.position.x += this.panTarget.x - this.pan.x;
      this.camera.position.y += this.panTarget.y - this.pan.y;
      this.pan.copy(this.panTarget);
      if (Math.abs(this.zoom - this.zoomTarget) < 0.0001 && this.gesture?.kind !== "pinch")
        this.zoomPivot = undefined;
    }
    const roomAtSide = !single && this.settings.room !== "dark" && this.camera.aspect > 1.22;
    this.candle.group.visible = roomAtSide && this.settings.light === "candle";
    this.pen.visible = roomAtSide && !this.candle.group.visible;
    this.pen.position.x = this.settings.light === "fire" ? -1.39 : 1.39;
  }

  private updateLight(dt: number) {
    const l = LIGHTS[this.settings.light];
    const t = this.settings.reducedMotion ? 0 : this.time;
    const flick = l.flicker
      ? 1 + l.flicker * (Math.sin(t * 11) * 0.035 + Math.sin(t * 23.7) * 0.025 + Math.sin(t * 5.3) * 0.04)
      : 1;
    const target = new THREE.Vector3(l.pos[0], l.pos[1], l.pos[2]);
    if (this.settings.followLamp) target.set(this.pointerNorm.x * 1.6, this.pointerNorm.y * 1.3, 1.5);
    if (l.flicker) target.x += Math.sin(t * 9) * 0.012 * l.flicker;
    if (this.lamp.position.distanceToSquared(target) > 0.000001) {
      this.lamp.position.lerp(target, Math.min(1, dt * 4));
      this.renderer.shadowMap.needsUpdate = true;
    }
    if (this.candle.group.visible) this.candle.flicker(t, flick);
    this.lamp.intensity = l.keyI * this.settings.brightness * flick;
    this.ambient.intensity = l.ambientI * (0.4 + this.settings.brightness * 0.6);
  }

  /* ---------- ввод ---------- */

  private ray(clientX: number, clientY: number) {
    const r = this.renderer.domElement.getBoundingClientRect();
    const v = new THREE.Vector2(((clientX - r.left) / r.width) * 2 - 1, -((clientY - r.top) / r.height) * 2 + 1);
    this.raycaster.setFromCamera(v, this.camera);
    return v;
  }

  private hit(clientX: number, clientY: number): Hit | null {
    this.ray(clientX, clientY);
    const [i] = this.raycaster.intersectObjects([this.leftPage, this.rightPage], false);
    if (!i?.uv) {
      // Разрешаем ухватиться за видимый обрез чуть ниже верхнего листа.
      if (this.tool !== "hand" || this.open < 0.99) return null;
      const point = new THREE.Vector3();
      const surface = new THREE.Plane(new THREE.Vector3(0, 0, 1), -0.04);
      if (!this.raycaster.ray.intersectPlane(surface, point)) return null;
      const x = Math.abs(point.x);
      if (x < 0.81 || x > 1.045 || Math.abs(point.y) > this.PH / 2 + 0.045) return null;
      return {
        page: point.x < 0 ? this.shownLeft : this.shownRight,
        x: clamp(point.x < 0 ? 1 - x : x, 0, 1),
        y: clamp(0.5 - point.y / this.PH, 0, 1),
      };
    }
    const page = i.object === this.leftPage ? this.shownLeft : this.shownRight;
    return { page, x: i.uv.x, y: 1 - i.uv.y };
  }

  /** Горизонтальная координата указателя в плоскости книги. */
  private planeX(clientX: number, clientY: number) {
    this.ray(clientX, clientY);
    const p = new THREE.Vector3();
    this.raycaster.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 0, 1), -0.08), p);
    return p.x;
  }

  private inBook(h: Hit | null): h is Hit {
    return !!h && h.page >= 1 && h.page <= this.store.count;
  }

  private marking() {
    const k = this.gesture?.kind;
    return k === "draw" || k === "select" || k === "erase";
  }

  private stopFeedback() {
    this.feedback?.stop();
    this.feedback = undefined;
  }

  private cancelInk() {
    this.stopFeedback();
    this.targetLine.style.display = "none";
    if (this.marking()) {
      this.gesture = null;
      this.store.setDraft(null);
    }
  }

  // Обратное преобразование: из координат PDF на те же треугольники,
  // по которым raycaster нашёл точку контакта с изогнутой бумагой.
  private pagePoint(page: number, x: number, y: number) {
    const surface = page === this.shownLeft ? this.leftPage : this.rightPage;
    const pos = surface.geometry.getAttribute("position");
    const u = clamp(x, 0, 1) * NX, v = (1 - clamp(y, 0, 1)) * NY;
    const i = Math.min(NX - 1, Math.floor(u)), j = Math.min(NY - 1, Math.floor(v));
    const dx = u - i, dy = v - j;
    const a = j * (NX + 1) + i;
    const at = (k: number) => new THREE.Vector3().fromBufferAttribute(pos, k);
    return at(a).multiplyScalar(1 - Math.max(dx, dy))
      .addScaledVector(at(a + NX + 2), Math.min(dx, dy))
      .addScaledVector(at(a + (dx > dy ? 1 : NX + 1)), Math.abs(dx - dy))
      .applyMatrix4(surface.matrixWorld);
  }

  private project(page: number, x: number, y: number) {
    const p = this.pagePoint(page, x, y).project(this.camera);
    return new THREE.Vector2((1 + p.x) * this.host.clientWidth / 2, (1 - p.y) * this.host.clientHeight / 2);
  }

  private tolerance(h: Hit, pixels: number) {
    const { page, x, y } = h;
    const p = this.project(page, x, y);
    const px = this.project(page, x + (x > 0.5 ? -0.01 : 0.01), y);
    const py = this.project(page, x, y + (y > 0.5 ? -0.01 : 0.01));
    return [pixels * 0.01 / Math.max(0.1, p.distanceTo(px)), pixels * 0.01 / Math.max(0.1, p.distanceTo(py))] as const;
  }

  private pickWord(words: Word[], h: Hit, touch: boolean) {
    return wordAt(words, h.x, h.y, ...this.tolerance(h, touch ? 5 : 1.6));
  }

  private hint(x: number, y: number) {
    const h = this.hit(x, y);
    const words = this.inBook(h) ? this.store.cachedWords(h.page) : [];
    const index = h && !this.sheets.length ? this.pickWord(words, h, false) : null;
    this.renderer.domElement.style.cursor = index === null ? "crosshair" : "text";
    if (!h || index === null) {
      this.targetLine.style.display = "none";
      return;
    }
    const w = words[index];
    const path = [];
    for (let k = 0; k <= 8; k++) {
      const p = this.project(h.page, w.x + w.w * k / 8, w.y + w.h);
      path.push((k ? "L" : "M") + p.x + " " + p.y);
    }
    this.linePath.setAttribute("d", path.join(" "));
    this.linePath.setAttribute("stroke", this.color);
    this.linePath.setAttribute("stroke-width", this.tool === "highlight" ? "2.5" : "1.5");
    this.targetLine.style.display = "block";
  }

  private noteAt(h: Hit) {
    return this.annotations.find(a => a.page === h.page && a.type === "note" && inkDistance(a, h.x, h.y, this.PH) === 0);
  }

  private erase(h: Hit) {
    const tolerance = this.tolerance(h, this.gesture?.touch ? 6 : 2.5)[0];
    const found = inkAt(this.annotations, h.page, h.x, h.y, this.PH, tolerance);
    if (found && !this.gesture?.erased?.has(found.id)) {
      this.gesture?.erased?.add(found.id);
      this.events.onErase(found.id);
    }
  }

  private startSelect(h: Hit) {
    const g = this.gesture;
    if (!g) return false;
    const words = this.store.cachedWords(h.page);
    const anchor = this.pickWord(words, h, !!g.touch);
    if (anchor === null) return false;
    g.kind = "select";
    g.words = words;
    g.anchor = anchor;
    this.updateSelect(h);
    return true;
  }

  private updateSelect(h: Hit) {
    const g = this.gesture;
    if (!g?.words || g.anchor === undefined || !g.hit || h.page !== g.hit.page) return;
    const end = this.pickWord(g.words, h, !!g.touch);
    if (end === null || end === g.end) return;
    const rects = rectsForRange(g.words, g.anchor, end);
    g.end = end;
    this.store.setDraft({
      id: "draft",
      page: h.page,
      type: this.tool === "underline" ? "underline" : "highlight",
      color: this.color,
      data: { rects },
      createdAt: "",
    });
  }

  private draftStroke(page: number, points: [number, number][]) {
    return {
      page,
      type: this.tool as "pen" | "pencil" | "highlight" | "underline",
      color: this.color,
      data: strokeData(this.tool, points, this.width),
    };
  }

  private down = (e: PointerEvent) => {
    if (this.open < 0.95 || e.button > 0 || (this.tool !== "hand" && this.sheets.length)) return;
    this.targetLine.style.display = "none";
    this.zoomPivot = undefined;
    this.renderer.domElement.setPointerCapture(e.pointerId);
    this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (this.pointers.size > 2) return;
    if (this.pointers.size === 2) {
      this.stopFeedback();
      this.cancelPreview();
      this.releaseSheet();
      this.store.setDraft(null);
      const [a, b] = [...this.pointers.values()];
      this.focusZoom((a.x + b.x) / 2, (a.y + b.y) / 2);
      this.gesture = {
        kind: "pinch",
        sx: 0,
        sy: 0,
        lx: 0,
        ly: 0,
        hit: null,
        pinch: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)),
        zoom: this.zoomTarget,
      };
      return;
    }
    const hit = this.hit(e.clientX, e.clientY);
    this.previewCorner(hit);
    this.gesture = { kind: "maybe", sx: e.clientX, sy: e.clientY, lx: e.clientX, ly: e.clientY, hit };

    this.gesture.touch = e.pointerType === "touch";

    // поймать летящую страницу
    const flying = this.sheets.length
      ? this.raycaster.intersectObjects(this.sheets.flatMap((s) => [s.front, s.back]), false)[0]
      : undefined;
    const caught = flying && this.sheets.find((s) => s.front === flying.object || s.back === flying.object);
    if (caught && this.sheets.length === 1) {
      caught.mode = "drag";
      this.gesture.kind = "turn";
      this.gesture.sheet = caught;
      return;
    }

    if (!this.inBook(hit)) return;
    if (this.tool !== "hand" && this.tool !== "note") {
      this.feedback = beginStroke(this.tool);
      if (this.settings.haptics && this.gesture.touch) navigator.vibrate?.(8);
    }
    if (this.tool === "pen" || this.tool === "pencil") {
      this.gesture.kind = "draw";
      this.gesture.points = [[hit.x, hit.y]];
    } else if (this.tool === "eraser") {
      this.gesture.kind = "erase";
      this.gesture.erased = new Set();
      if (!this.gesture.touch) this.erase(hit);
    } else if (this.tool === "highlight" || this.tool === "underline") {
      if (!this.startSelect(hit)) {
        this.gesture.kind = "draw";
        this.gesture.points = [[hit.x, hit.y]];
      }
    }
  };

  private move = (e: PointerEvent) => {
    const v = this.ray(e.clientX, e.clientY);
    this.pointerNorm.copy(v);
    if (this.pointers.has(e.pointerId)) this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const g = this.gesture;
    if (!g) {
      if (this.tool === "hand" && e.pointerType === "mouse") this.hover(e.clientX, e.clientY);
      else if ((this.tool === "highlight" || this.tool === "underline") && e.pointerType !== "touch")
        this.hint(e.clientX, e.clientY);
      return;
    }
    if (g.kind === "pinch") {
      if (this.pointers.size < 2) return;
      const [a, b] = [...this.pointers.values()];
      if (this.zoomPivot) this.zoomPivot.ndc.copy(this.ray((a.x + b.x) / 2, (a.y + b.y) / 2));
      this.zoomTarget = clamp((g.zoom! * Math.hypot(a.x - b.x, a.y - b.y)) / g.pinch!, 1, 4);
      if (this.zoomTarget === 1) this.panTarget.set(0, 0);
      return;
    }
    const travel = Math.hypot(e.clientX - g.lx, e.clientY - g.ly);
    if (travel > 0) this.feedback?.move(travel, e.pressure || 0.5);
    const dx = e.clientX - g.sx;
    const dy = e.clientY - g.sy;

    if (g.kind === "maybe" && this.tool !== "hand") {
      if (Math.hypot(dx, dy) > 7) g.moved = true;
      return;
    }
    if (g.kind === "maybe" && Math.hypot(dx, dy) > 7) {
      g.moved = true;
      const h = g.hit;
      const fromEdge = !!h && this.edgeness(h) > 0.8;
      if (this.zoomTarget > 1.05 && !fromEdge) g.kind = "pan";
      else if (Math.abs(dx) > Math.abs(dy) * 0.6) {
        const dir = dx < 0 ? 1 : -1;
        if (this.settings.reducedMotion) {
          if (Math.abs(dx) < 32) return;
          this.turn(dir);
          this.gesture = null;
          return;
        }
        if (this.single && ((dir > 0 && !this.focusRight) || (dir < 0 && this.focusRight && this.spread > 0))) {
          this.turn(dir);
          this.gesture = null;
          return;
        }
        if (this.sheets.length) this.finishAll();
        const sheet = this.beginTurn(dir);
        if (sheet) {
          sheet.mode = "drag";
          sheet.grip = h ? 1 - h.y * 2 : 0;
          g.kind = "turn";
          g.sheet = sheet;
        }
      }
    }

    if (g.kind === "turn" && g.sheet) {
      const sheet = g.sheet;
      const x = clamp(this.planeX(e.clientX, e.clientY), -1, 1);
      const t = 0.5 - x * 0.5;
      const now = performance.now();
      const dt = clamp((now - sheet.lastMove) / 1000, 0.008, 0.08);
      const prev = sheet.t;
      // Компенсируем опережение угла, за который держат лист.
      const lead = sheet.dir * sheet.grip ** 2 * 0.067 * Math.sin(t * Math.PI);
      sheet.t = clamp(t - lead, 0, 1);
      sheet.vel = THREE.MathUtils.lerp(sheet.vel, clamp((sheet.t - prev) / dt, -3, 3), 0.5);
      sheet.twist = clamp(-dy / this.host.clientHeight, -0.13, 0.13);
      sheet.lastMove = now;
    } else if (g.kind === "pan") {
      const scale = (2.3 / this.host.clientWidth) * (this.single ? 0.5 : 1) / this.zoom;
      this.panTarget.x = clamp(this.panTarget.x - (e.clientX - g.lx) * scale, -1, 1);
      this.panTarget.y = clamp(this.panTarget.y + (e.clientY - g.ly) * scale, -this.PH / 2, this.PH / 2);
    } else {
      const h = this.hit(e.clientX, e.clientY);
      if (h && g.hit && h.page === g.hit.page) {
        if (g.kind === "select") {
          g.lx = e.clientX;
          g.ly = e.clientY;
          this.updateSelect(h);
          return;
        }
        if (g.kind === "draw" && g.points) {
          const last = g.points[g.points.length - 1];
          if (Math.hypot(h.x - last[0], (h.y - last[1]) * this.PH) > 0.00065 && g.points.length < 6000) {
            g.points.push([+h.x.toFixed(5), +h.y.toFixed(5)]);
            this.store.setDraft({ id: "draft", createdAt: "", ...this.draftStroke(h.page, g.points) });
          }
        }
        if (g.kind === "erase") this.erase(h);
      }
    }
    g.lx = e.clientX;
    g.ly = e.clientY;
  };

  /** 0 — у корешка, 1 — у внешнего края. */
  private edgeness(h: Hit) {
    return h.page === this.shownLeft ? 1 - h.x : h.x;
  }

  private hover(x: number, y: number) {
    const h = this.hit(x, y);
    this.previewCorner(h);
    const flag = this.raycaster.intersectObjects(this.flags.children, false).length > 0;
    let cursor = "default";
    if (flag || (h && this.noteAt(h))) cursor = "pointer";
    else if (h && this.edgeness(h) > 0.82) cursor = "grab";
    else if (this.zoomTarget > 1.05) cursor = "move";
    this.renderer.domElement.style.cursor = cursor;
  }

  private releaseSheet() {
    const sh = this.gesture?.sheet;
    if (!sh || !this.sheets.includes(sh)) return;
    if (performance.now() - sh.lastMove > 160) sh.vel = 0;
    const forward = sh.t + sh.vel * 0.115 > 0.5;
    sh.to = forward ? 1 : 0;
    sh.mode = "spring";
    sh.vel = clamp(sh.vel, -4, 4);
    if (this.single) this.focusRight = !forward;
    if (sh.to !== sh.from) this.reportSpread();
  }

  private up = (e: PointerEvent) => {
    if (!this.pointers.has(e.pointerId)) return;
    if (this.marking() && e.type === "pointerup" && this.gesture &&
        (this.gesture.lx !== e.clientX || this.gesture.ly !== e.clientY)) this.move(e);
    this.stopFeedback();
    this.pointers.delete(e.pointerId);
    this.leaveCorner();
    const g = this.gesture;
    if (!g) return;
    this.gesture = g.kind === "pinch" && this.pointers.size ? g : null;
    if (g.kind === "turn") {
      this.gesture = g;
      this.releaseSheet();
      this.gesture = null;
    } else if (g.kind === "select") {
      this.store.setDraft(null);
      if (e.type !== "pointerup" || !g.hit || !g.words || g.anchor === undefined || g.end === undefined) return;
      if (this.tool !== "highlight" && this.tool !== "underline") return;
      this.events.onCreate({
        page: g.hit.page,
        type: this.tool,
        color: this.color,
        data: selectionData(g.words, g.anchor, g.end),
      });
    } else if (g.kind === "draw" && g.points && g.hit) {
      this.store.setDraft(null);
      if (e.type !== "pointerup") return;
      if (this.tool === "underline" && Math.abs(g.points.at(-1)![0] - g.points[0][0]) < 0.001) return;
      if (g.points.length > 1 || this.tool === "pen" || this.tool === "pencil")
        this.events.onCreate(this.draftStroke(g.hit.page, g.points));
    } else if (g.kind === "erase" && g.touch && g.hit && !g.erased?.size && e.type === "pointerup") {
      this.erase(g.hit);
    } else if (g.kind === "maybe" && !g.moved && e.type === "pointerup") this.click(e, g.hit);
  };

  private click(e: PointerEvent, h: Hit | null) {
    this.ray(e.clientX, e.clientY);
    const [flag] = this.raycaster.intersectObjects(this.flags.children, false);
    if (flag) {
      this.events.onJump(flag.object.userData.page);
      return;
    }
    if (h) {
      const note = this.noteAt(h);
      if (note) {
        this.events.onNoteOpen(note, e.clientX, e.clientY);
        return;
      }
      if (this.tool === "note" && this.inBook(h)) {
        toolTouch("note");
        if (this.settings.haptics && e.pointerType === "touch") navigator.vibrate?.(8);
        this.events.onNotePlace(h.page, h.x, h.y, e.clientX, e.clientY);
        return;
      }
      const link = this.tool === "hand" && this.store.internalLink(h.page, h.x, h.y);
      if (link) {
        const spread = this.spread;
        void link.then(target => {
          if (target && this.spread === spread) this.events.onJump(target);
        });
        return;
      }
      if (this.zoomTarget < 1.05 && this.edgeness(h) > 0.94) {
        this.turn(h.page === this.shownLeft ? -1 : 1);
        return;
      }
    }
    if (this.tool !== "hand") return;
    const now = performance.now();
    const last = this.lastTap;
    this.lastTap = h ? { time: now, page: h.page, x: e.clientX, y: e.clientY } : undefined;
    if (last && this.inBook(h) && last.page === h.page && now - last.time < 320 &&
        Math.hypot(last.x - e.clientX, last.y - e.clientY) < 32) {
      this.lastTap = undefined;
      this.events.onTapCenter(); // Undo the first tap’s toolbar toggle.
      if (!this.resetFocus()) this.smartZoom(h);
      return;
    }
    this.events.onTapCenter();
  }

  private wheel = (e: WheelEvent) => {
    e.preventDefault();
    if (this.marking() || this.open < 0.95) return;
    this.leaveCorner();
    this.zoomPivot = undefined;
    if (this.zoomTarget > 1.05 && !e.ctrlKey && !e.metaKey) {
      const k = 0.0012 / this.zoom;
      this.panTarget.x = clamp(this.panTarget.x + e.deltaX * k, -1, 1);
      this.panTarget.y = clamp(this.panTarget.y - e.deltaY * k, -this.PH / 2, this.PH / 2);
      return;
    }
    this.zoomBy(Math.exp(-e.deltaY * (e.ctrlKey || e.metaKey ? 0.01 : 0.0015)));
    if (this.zoomTarget > 1) this.focusZoom(e.clientX, e.clientY);
  };
}
