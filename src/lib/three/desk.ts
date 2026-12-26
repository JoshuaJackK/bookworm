import * as THREE from "three";
import { deskTexture, makeCanvas } from "@/lib/client/textures";
import { LIGHTS, type Settings } from "@/lib/client/settings";
import { contactShadow } from "./bookMaterials";

function deskSurface(room: Settings["room"]) {
  const texture = room === "walnut"
    ? new THREE.TextureLoader().load((process.env.NEXT_PUBLIC_BOOKWORM_PATH || "") + "/walnut.png")
    : new THREE.CanvasTexture(deskTexture(room));
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = texture.wrapT = THREE.MirroredRepeatWrapping;
  texture.repeat.set(5, 5);
  texture.offset.set(0, 0.093);
  texture.center.set(0.5, 0.5);
  texture.rotation = 0.08;
  texture.anisotropy = 4;
  return texture;
}

// Свет на столе задаётся в координатах поверхности и движется вместе с камерой при приближении.
export function deskMaterial() {
  const material = new THREE.MeshStandardMaterial({ roughness: 0.78, bumpScale: 0.65 });
  const lightCenter = new THREE.Vector2();
  const windowLight = { value: 0 };
  const darkness = { value: 0 };
  const ember = { value: 0 };
  material.onBeforeCompile = (shader) => {
    shader.uniforms.lightCenter = { value: lightCenter };
    shader.uniforms.windowLight = windowLight;
    shader.uniforms.darkness = darkness;
    shader.uniforms.ember = ember;
    shader.fragmentShader = `
      uniform vec2 lightCenter;
      uniform float windowLight;
      uniform float darkness;
      uniform float ember;
    ` + shader.fragmentShader.replace(
      "#include <opaque_fragment>",
      `vec2 point = (vMapUv - vec2(0.50, 0.593)) * 4.8;
       vec2 dist = (point - lightCenter) * vec2(0.84, 1.14);
       float pool = 1.0 - smoothstep(0.48, 2.12, length(dist));
       float reflection = exp(-3.8 * dot(dist, dist));
       float pane = abs(fract((point.y + point.x * 0.39) * 1.27) - 0.5);
       float windowBand = smoothstep(0.02, 0.16, pane) * smoothstep(0.28, 1.45, -point.x);
       outgoingLight *= (0.23 + pool * 0.94) * (1.0 + windowLight * windowBand * 1.45);
       outgoingLight += reflection * mix(vec3(0.055,0.026,0.009), vec3(0.019,0.038,0.068), windowLight);
       outgoingLight += ember * vec3(0.17,0.045,0.005) * exp(-5.0 * dot(dist, dist));
       outgoingLight *= mix(1.0, 0.28, darkness);
       #include <opaque_fragment>`,
    );
  };
  function update(settings: Settings) {
    const light = LIGHTS[settings.light];
    windowLight.value = settings.light === "day" || settings.light === "moon" ? 1 : 0;
    darkness.value = settings.room === "dark" ? 1 : 0;
    ember.value = light.flicker;
    lightCenter.set(Math.sign(light.pos[0]) * 1.22, Math.sign(light.pos[1]) * 0.54);
    material.color.set(settings.room === "oak" ? "#e5d4c4" : "#ffffff");
    if (material.userData.room !== settings.room) {
      material.map?.dispose();
      const texture = deskSurface(settings.room);
      material.map = texture;
      material.bumpMap = texture;
      material.needsUpdate = true;
      material.userData.room = settings.room;
    }
  }
  return { material, update };
}

export function fountainPen() {
  const group = new THREE.Group();
  const lacquer = new THREE.MeshStandardMaterial({ color: "#11221f", roughness: 0.21 });
  const brass = new THREE.MeshStandardMaterial({ color: "#e0ae57", roughness: 0.28, metalness: 0.42 });
  const dark = new THREE.MeshStandardMaterial({ color: "#140e0a", roughness: 0.42 });
  function section(from: number, to: number, bottom: number, top: number, material: THREE.Material) {
    const mesh = new THREE.Mesh(new THREE.CylinderGeometry(top, bottom, to - from, 32), material);
    mesh.position.y = (from + to) / 2;
    mesh.castShadow = true;
    group.add(mesh);
  }
  section(-0.47, -0.435, 0.018, 0.036, lacquer);
  section(-0.435, -0.427, 0.036, 0.036, brass);
  section(-0.427, 0.1, 0.036, 0.044, lacquer);
  section(0.1, 0.108, 0.044, 0.045, brass);
  section(0.108, 0.125, 0.044, 0.044, dark);
  section(0.125, 0.14, 0.049, 0.049, brass);
  section(0.14, 0.151, 0.049, 0.049, lacquer);
  section(0.151, 0.156, 0.049, 0.049, brass);
  section(0.156, 0.415, 0.049, 0.047, lacquer);
  section(0.415, 0.43, 0.047, 0.047, brass);
  section(0.43, 0.459, 0.047, 0.031, lacquer);
  const clip = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0.423, 0.043),
    new THREE.Vector3(0, 0.402, 0.062),
    new THREE.Vector3(0, 0.243, 0.057),
    new THREE.Vector3(0, 0.233, 0.05),
  ]);
  const clasp = new THREE.Mesh(new THREE.TubeGeometry(clip, 24, 0.009, 8), brass);
  clasp.castShadow = true;
  group.add(clasp);
  const contact = contactShadow(0.09, 0.93);
  contact.position.set(0.012, 0, -0.047);
  group.add(contact);
  group.position.set(1.36, -0.12, 0.009);
  group.rotation.z = -0.23;
  return group;
}

export function candleHolder() {
  const group = new THREE.Group();
  const bronze = new THREE.MeshStandardMaterial({ color: "#c6833c", metalness: 0.52, roughness: 0.29 });
  const dish = new THREE.Mesh(new THREE.CylinderGeometry(0.243, 0.18, 0.048, 64), bronze);
  dish.rotation.x = Math.PI / 2;
  const rim = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.007, 8, 64), bronze);
  rim.position.z = 0.024;
  const innerRim = new THREE.Mesh(new THREE.TorusGeometry(0.212, 0.004, 8, 64), bronze);
  innerRim.position.z = 0.024;
  const foot = new THREE.Mesh(new THREE.TorusGeometry(0.146, 0.012, 8, 64), bronze);
  foot.position.z = 0.038;
  const profile = [
    [0, 0], [0.145, 0], [0.142, 0.22], [0.14, 0.244], [0.132, 0.25],
    [0.118, 0.247], [0.092, 0.223], [0.071, 0.22], [0, 0.22],
  ].map(([radius, height]) => new THREE.Vector2(radius, height));
  const waxGeometry = new THREE.LatheGeometry(profile, 80);
  const positions = waxGeometry.getAttribute("position");
  for (let i = 0; i < positions.count; i++) {
    const x = positions.getX(i);
    const z = positions.getZ(i);
    const angle = Math.atan2(z, x);
    if (positions.getY(i) > 0.23) {
      const melt = 0.008 * Math.sin(3 * angle) + 0.004 * Math.sin(7 * angle);
      positions.setY(i, positions.getY(i) + melt);
    }
  }
  waxGeometry.computeVertexNormals();
  const wax = new THREE.Mesh(
    waxGeometry,
    new THREE.MeshStandardMaterial({ color: "#ecd199", emissive: "#f38f31", emissiveIntensity: 0.46 }),
  );
  wax.rotation.x = Math.PI / 2;
  wax.position.z = 0.025;
  const wick = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.008, 0.05), new THREE.MeshBasicMaterial({ color: "#462213" }));
  wick.rotation.x = Math.PI / 2;
  wick.position.z = 0.269;
  const flame = new THREE.Mesh(
    new THREE.SphereGeometry(0.025, 16, 16),
    new THREE.MeshBasicMaterial({ color: "#fff6c6" }),
  );
  const flamePositions = flame.geometry.getAttribute("position");
  for (let i = 0; i < flamePositions.count; i++) {
    const scale = 1 - 0.65 * flamePositions.getZ(i) / 0.025;
    flamePositions.setX(i, flamePositions.getX(i) * scale);
    flamePositions.setY(i, flamePositions.getY(i) * scale);
  }
  flame.position.z = 0.353;
  const c = makeCanvas(128, 128);
  const ctx = c.getContext("2d")!;
  const light = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  light.addColorStop(0, "#fff0b6");
  light.addColorStop(0.15, "#ffa63088");
  light.addColorStop(0.48, "#ff6a122d");
  light.addColorStop(1, "#ff521000");
  ctx.fillStyle = light;
  ctx.fillRect(0, 0, 128, 128);
  const glow = new THREE.Sprite(new THREE.SpriteMaterial({
    map: new THREE.CanvasTexture(c), blending: THREE.AdditiveBlending, depthWrite: false,
  }));
  glow.position.z = 0.40;
  const contact = contactShadow(0.47, 0.47, true);
  contact.position.z = -0.023;
  group.add(dish, rim, innerRim, foot, wax, wick, flame, glow, contact);
  group.position.set(1.49, 0.39, -0.015);
  function flicker(t: number, intensity: number) {
    flame.scale.z = 2.8 * intensity;
    flame.rotation.y = 0.14 * Math.sin(t * 6.3) + 0.08 * Math.sin(t * 11.1);
    glow.scale.setScalar(0.69 * intensity);
    glow.material.opacity = 0.8;
    wax.material.emissiveIntensity = 0.5 * intensity;
  }
  return { group, flicker };
}
