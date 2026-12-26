import * as THREE from "three";
import { makeCanvas, paperFibres } from "@/lib/client/textures";

export function fibreMap(aspect: number) {
  const texture = new THREE.CanvasTexture(paperFibres());
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(1.35, 1.35 * aspect);
  texture.anisotropy = 4;
  return texture;
}

export function paperMaterial(
  fibres: THREE.Texture,
  side: THREE.Side = THREE.FrontSide,
  verso?: THREE.Texture,
  fold = new THREE.Vector4(0, 0, 0, 0),
) {
  const material = new THREE.MeshStandardMaterial({
    side,
    shadowSide: THREE.DoubleSide,
    roughness: 0.94,
    bumpMap: fibres,
    bumpScale: 0.17,
  });
  if (verso) material.defines = { ...material.defines, TURNING_LEAF: 1 };
  material.onBeforeCompile = (shader) => {
    if (verso) {
      shader.uniforms.versoPrint = { value: verso };
      shader.fragmentShader = "uniform sampler2D versoPrint;\n" + shader.fragmentShader;
    } else {
      shader.uniforms.fold = { value: fold };
      shader.fragmentShader = "uniform vec4 fold;\n" + shader.fragmentShader;
    }
    shader.fragmentShader = shader.fragmentShader.replace(
      "#include <map_fragment>",
      `#include <map_fragment>
       float pulp = texture2D(bumpMap, vBumpMapUv).r;
       diffuseColor.rgb *= 1.0 + (pulp - 0.51) * 0.31;`,
    ).replace(
      "#include <opaque_fragment>",
      `// Рассеянный свет сквозь тонкий лист, когда он повёрнут к лампе оборотом.
       #if NUM_SPOT_LIGHTS > 0
         IncidentLight through;
         getSpotLightInfo(spotLights[0], -vViewPosition, through);
         float facingAway = max(0.0, -dot(normal, through.direction));
         vec3 transmitted = diffuseColor.rgb * through.color * (0.13 * facingAway);
         #ifdef TURNING_LEAF
           // Расфокусированная печать проступает только в контровом свете.
           vec2 reverseUv = vec2(1.0 - vMapUv.x, vMapUv.y);
           vec3 ink = texture2D(versoPrint, reverseUv, 1.25).rgb;
           float opacity = 1.0 - smoothstep(0.03, 0.62, dot(ink, vec3(0.21, 0.72, 0.07)));
           transmitted *= 1.0 - 0.54 * opacity;
           outgoingLight *= 1.0 - 0.07 * opacity * facingAway;
           // На пологом сгибе видна светлая кромка рассеянного волокнами света.
           float grazing = 1.0 - clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0);
           outgoingLight += diffuseColor.rgb * through.color * grazing * grazing * 0.056;
         #endif
         outgoingLight += transmitted;
       #endif
       #ifndef TURNING_LEAF
         // Контактная тень на нижнем листе слабеет к свободному краю.
         vec2 gap = abs(vMapUv - fold.xy);
         float depth = dot(gap, vec2(0.8, 0.6 * fold.z));
         float shade = smoothstep(0.0, 0.15, depth) * (1.0 - smoothstep(0.17, 0.25, depth));
         outgoingLight *= 1.0 - fold.w * shade * 0.48;
       #endif
       #include <opaque_fragment>`,
    );
  };
  return material;
}

export function coverMaterial(map: THREE.Texture) {
  const material = new THREE.MeshStandardMaterial({ map, bumpMap: map, bumpScale: 0.32, roughness: 0.78 });
  material.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      "#include <roughnessmap_fragment>",
      `#include <roughnessmap_fragment>
       // Тиснение на ткани ловит узкий блик при повороте обложки.
       float foil = smoothstep(0.18, 0.45, diffuseColor.g) * smoothstep(0.08, 0.23, diffuseColor.r - diffuseColor.b);
       roughnessFactor = mix(roughnessFactor, 0.36, foil);`,
    );
  };
  return material;
}

export function contactShadow(width: number, height: number, round = false) {
  const c = makeCanvas(512, 512);
  const ctx = c.getContext("2d")!;
  for (const [blur, alpha] of [[29, 0.48], [10, 0.65], [3, 0.8]]) {
    ctx.filter = `blur(${blur}px)`;
    ctx.fillStyle = `rgba(0,0,0,${alpha})`;
    ctx.beginPath();
    ctx.roundRect(64, 64, 384, 384, round ? 192 : 8);
    ctx.fill();
  }
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(width * 4 / 3, height * 4 / 3),
    new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false }),
  );
  mesh.position.z = -0.039;
  return mesh;
}

// Каптал у верхнего и нижнего среза переплёта.
export function headbands(height: number) {
  const group = new THREE.Group();
  const c = makeCanvas(512, 64);
  const ctx = c.getContext("2d")!;
  for (let i = 0; i < 32; i++) {
    const x = i * 16;
    const thread = ctx.createLinearGradient(x, 0, x + 16, 0);
    thread.addColorStop(0, "#412315");
    thread.addColorStop(0.30, i % 2 ? "#924333" : "#dcc28d");
    thread.addColorStop(0.57, i % 2 ? "#c66b4f" : "#fff1c7");
    thread.addColorStop(1, "#50311a");
    ctx.fillStyle = thread;
    ctx.fillRect(x, 0, 16, 64);
  }
  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  const material = new THREE.MeshStandardMaterial({ map, bumpMap: map, bumpScale: 0.28, roughness: 0.84 });
  for (const end of [-1, 1]) {
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.096, 0, 0.008),
      new THREE.Vector3(-0.042, 0, 0.004),
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(0.042, 0, 0.004),
      new THREE.Vector3(0.096, 0, 0.008),
    ]);
    const band = new THREE.Mesh(new THREE.TubeGeometry(curve, 36, 0.009, 12), material);
    band.position.y = end * (height / 2 + 0.007);
    band.receiveShadow = true;
    group.add(band);
  }
  return group;
}

export function silkRibbon(height: number) {
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, -height / 2 + 0.035, 0.003),
    new THREE.Vector3(0.002, -height / 2 - 0.018, 0.013),
    new THREE.Vector3(0.011, -height / 2 - 0.055, 0.008),
    new THREE.Vector3(0.034, -height / 2 - 0.089, -0.026),
    new THREE.Vector3(0.09, -height / 2 - 0.128, -0.036),
    new THREE.Vector3(0.172, -height / 2 - 0.125, -0.034),
  ]);
  const geometry = new THREE.PlaneGeometry(1, 1, 10, 44);
  const pos = geometry.getAttribute("position");
  const tint = new THREE.Float32BufferAttribute(new Float32Array(pos.count * 3), 3);
  const red = new THREE.Color("#ad1930");
  for (let row = 0; row <= 44; row++) {
    const t = row / 44;
    const p = curve.getPointAt(t);
    const tangent = curve.getTangentAt(t);
    const across = new THREE.Vector3(-tangent.y, tangent.x, 0).normalize();
    for (let col = 0; col <= 10; col++) {
      const x = col / 5 - 1;
      const offset = x * 0.019;
      const notch = row === 44 ? (1 - Math.abs(x)) * 0.017 : 0;
      const index = row * 11 + col;
      const z = p.z + 0.002 * (1 - x * x) + 0.004 * Math.sin(t * 7) * x;
      pos.setXYZ(index, p.x + offset * across.x - notch * tangent.x, p.y + offset * across.y - notch * tangent.y, z);
      const light = Math.abs(x) === 1 ? 0.48 : 1 + 0.14 * Math.cos(col * 3);
      tint.setXYZ(index, red.r * light, red.g * light, red.b * light);
    }
  }
  geometry.setAttribute("color", tint);
  geometry.computeVertexNormals();
  const weave = makeCanvas(64, 128);
  const ctx = weave.getContext("2d")!;
  ctx.fillStyle = "#eddcd5";
  ctx.fillRect(0, 0, 64, 128);
  for (let x = 0; x < 64; x += 2) {
    ctx.fillStyle = x % 4 ? "#d2c2b4" : "#fff1dc";
    ctx.fillRect(x, 0, 1, 128);
  }
  for (let y = 0; y < 128; y += 3) {
    ctx.fillStyle = "rgba(44,9,0,0.13)";
    ctx.fillRect(0, y, 64, 1);
  }
  const map = new THREE.CanvasTexture(weave);
  map.wrapT = THREE.RepeatWrapping;
  map.repeat.y = 5;
  map.anisotropy = 4;
  const ribbon = new THREE.Mesh(geometry, new THREE.MeshPhysicalMaterial({
    map, bumpMap: map, bumpScale: 0.27,
    vertexColors: true, side: THREE.DoubleSide, roughness: 0.48, sheen: 0.65,
    sheenColor: "#e85b43", sheenRoughness: 0.5,
  }));
  ribbon.castShadow = true;
  return ribbon;
}
