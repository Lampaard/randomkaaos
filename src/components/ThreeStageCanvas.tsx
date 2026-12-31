import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { synthEngine } from '../audio/synthEngine';
import {
  type SynthParams,
  type VisualMode,
  computeChaosAccentHex,
  midiToNoteName,
} from '../audio/soundProfiles';
import {
  CHAKRA_HZ_PROFILES,
  findNearestChakraByHz,
  midiToFreqWithTuning,
  type TuningReference,
} from '../audio/chakraBank';
import {
  QUALITY_BUDGETS,
  type RenderQuality,
  detectLowEndHardware,
  selectAdaptiveBudget,
} from '../visuals/stageEngine';
import type { VisualPulseEvent } from './ReactiveCanvasStage';

interface ThreeStageCanvasProps {
  visualMode: VisualMode;
  realm: 'industrial' | 'sacred';
  params: SynthParams;
  activeNotes: number[];
  lastNote: number;
  tuning: TuningReference;
  joyX: number;
  joyY: number;
  pulseEvent: VisualPulseEvent | null;
  quality: RenderQuality;
  fullscreen: boolean;
}

// Module-level zero-GC math scratch objects
const SCRATCH_OBJ = new THREE.Object3D();
const SCRATCH_COL_A = new THREE.Color();
const SCRATCH_COL_B = new THREE.Color();
const SCRATCH_COL_C = new THREE.Color();
const SCRATCH_COL_GOLD = new THREE.Color('#F3D27A');
const SCRATCH_COL_CYAN = new THREE.Color('#38BDF8');
const SCRATCH_COL_CRIMSON = new THREE.Color('#E52521');
const SCRATCH_COL_AMBER = new THREE.Color('#F97316');
const SCRATCH_COL_WHITE = new THREE.Color('#F8FAFC');

/**
 * Probes whether the browser is falling back to a CPU/software WebGL rasterizer
 * (SwiftShader, llvmpipe, softpipe, etc.) without inspecting the user agent.
 * Used strictly to scale rendering cost — never to alter scene layout or objects.
 */
function probeSoftwareWebGL(): boolean {
  try {
    const probe = document.createElement('canvas');
    const gl =
      (probe.getContext('webgl2') as WebGL2RenderingContext | null) ||
      (probe.getContext('webgl') as WebGLRenderingContext | null);
    if (!gl) return true;
    const dbg = gl.getExtension('WEBGL_debug_renderer_info');
    const rendererStr = dbg
      ? String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) || '')
      : String(gl.getParameter(gl.RENDERER) || '');
    const isSw = /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(rendererStr);
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return isSw;
  } catch {
    return false;
  }
}

function createStarfieldInstances(maxCount: number): {
  mesh: THREE.InstancedMesh;
  radii: Float32Array;
  angles: Float32Array;
  heights: Float32Array;
  speeds: Float32Array;
  sizes: Float32Array;
} {
  const geom = new THREE.OctahedronGeometry(0.042, 0);
  const mat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0.78,
  });
  const mesh = new THREE.InstancedMesh(geom, mat, maxCount);
  mesh.frustumCulled = false;

  const radii = new Float32Array(maxCount);
  const angles = new Float32Array(maxCount);
  const heights = new Float32Array(maxCount);
  const speeds = new Float32Array(maxCount);
  const sizes = new Float32Array(maxCount);

  for (let i = 0; i < maxCount; i += 1) {
    const r = 15.5 + Math.random() * 16.0;
    const a = Math.random() * Math.PI * 2;
    const h = (Math.random() - 0.5) * 14.0;
    radii[i] = r;
    angles[i] = a;
    heights[i] = h;
    speeds[i] = (0.04 + Math.random() * 0.14) * (i % 2 === 0 ? 1 : -1);
    sizes[i] = 0.45 + Math.random() * 1.15;

    SCRATCH_OBJ.position.set(Math.cos(a) * r, h, Math.sin(a) * r);
    SCRATCH_OBJ.scale.setScalar(sizes[i]);
    SCRATCH_OBJ.updateMatrix();
    mesh.setMatrixAt(i, SCRATCH_OBJ.matrix);

    const chakraColor = CHAKRA_HZ_PROFILES[i % CHAKRA_HZ_PROFILES.length].accentHex;
    SCRATCH_COL_A.set(chakraColor).lerp(SCRATCH_COL_WHITE, 0.58);
    mesh.setColorAt(i, SCRATCH_COL_A);
  }
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;

  return { mesh, radii, angles, heights, speeds, sizes };
}

/**
 * Custom GLSL plasma core shader for the 3D Prism hero assembly.
 */
const PLASMA_VERTEX = /* glsl */ `
  uniform float uTime;
  uniform float uEnergy;
  uniform float uChaos;
  varying vec3 vNormal;
  varying vec3 vViewPos;
  varying float vNoise;

  void main() {
    float wave =
      sin(position.x * 4.5 + uTime * 2.4) *
      cos(position.y * 4.5 - uTime * 1.9) *
      sin(position.z * 4.5 + uTime * 1.6);
    float disp = wave * (0.04 + uChaos * 0.13 + uEnergy * 0.12);
    vec3 displaced = position + normal * disp;
    vNoise = wave * 0.5 + 0.5;
    vec4 mvPos = modelViewMatrix * vec4(displaced, 1.0);
    vViewPos = -mvPos.xyz;
    vNormal = normalize(normalMatrix * normal);
    gl_Position = projectionMatrix * mvPos;
  }
`;

const PLASMA_FRAGMENT = /* glsl */ `
  uniform vec3 uColorA;
  uniform vec3 uColorB;
  uniform float uEnergy;
  uniform float uTime;
  varying vec3 vNormal;
  varying vec3 vViewPos;
  varying float vNoise;

  void main() {
    vec3 viewDir = normalize(vViewPos);
    float fresnel = pow(1.0 - clamp(dot(normalize(vNormal), viewDir), 0.0, 1.0), 2.3);
    float pulse = 0.8 + 0.2 * sin(uTime * 3.0 + vNoise * 6.2831);
    vec3 baseCol = mix(uColorA, uColorB, clamp(vNoise * 0.7 + fresnel * 0.55, 0.0, 1.0));
    vec3 coreGlow = mix(baseCol, vec3(1.0, 0.98, 0.94), fresnel * (0.45 + uEnergy * 0.45));
    float intensity = (0.65 + fresnel * 1.35 + uEnergy * 0.55) * pulse;
    gl_FragColor = vec4(coreGlow * intensity, 0.96);
  }
`;

/**
 * Custom GLSL spiral galaxy shader (up to 12,000 GPU points on Ultra).
 */
const NEBULA_VERTEX = /* glsl */ `
  attribute float aRadius;
  attribute float aAngle;
  attribute float aHeight;
  attribute float aSeed;
  attribute float aScale;

  uniform float uTime;
  uniform float uEnergy;
  uniform float uChaos;
  uniform float uTwist;
  uniform float uPixelRatio;

  varying float vRadius;
  varying float vSeed;

  void main() {
    float spin = uTime * (0.28 + uEnergy * 0.25) / (0.35 + aRadius * 0.42);
    float theta = aAngle + spin + aRadius * uTwist;
    float breath = 1.0 + uEnergy * 0.14 * sin(aRadius * 1.4 - uTime * 3.5);
    float r = aRadius * breath;
    float wobble = sin(theta * 3.0 + uTime * 1.8 + aSeed * 12.0) * (0.12 + uChaos * 0.48) * (aRadius * 0.22);

    vec3 pos = vec3(cos(theta) * r, aHeight + wobble, sin(theta) * r);
    vec4 mvPos = modelViewMatrix * vec4(pos, 1.0);
    gl_Position = projectionMatrix * mvPos;

    float ptSize = (11.0 + aScale * 18.0 + uEnergy * 10.0) * uPixelRatio / max(1.5, -mvPos.z);
    gl_PointSize = clamp(ptSize, 1.5, 42.0);
    vRadius = clamp(aRadius / 6.8, 0.0, 1.0);
    vSeed = aSeed;
  }
`;

const NEBULA_FRAGMENT = /* glsl */ `
  uniform vec3 uInnerColor;
  uniform vec3 uMidColor;
  uniform vec3 uOuterColor;
  uniform float uEnergy;

  varying float vRadius;
  varying float vSeed;

  void main() {
    vec2 d = gl_PointCoord - vec2(0.5);
    float dist = length(d) * 2.0;
    if (dist > 1.0) discard;
    float softGlow = pow(1.0 - dist, 2.2);

    vec3 col = mix(uInnerColor, uMidColor, smoothstep(0.0, 0.45, vRadius));
    col = mix(col, uOuterColor, smoothstep(0.45, 1.0, vRadius));
    col = mix(col, vec3(1.0), smoothstep(0.65, 1.0, softGlow) * (0.55 + uEnergy * 0.35));
    float alpha = softGlow * (0.55 + 0.35 * vSeed + uEnergy * 0.2);
    gl_FragColor = vec4(col, alpha);
  }
`;

/**
 * Custom GLSL audio-reactive harmonic landscape shader for 3D Wave.
 */
const TERRAIN_VERTEX = /* glsl */ `
  uniform float uTime;
  uniform float uEnergy;
  uniform float uChaos;
  uniform float uRippleX;
  uniform float uRippleAge;
  uniform float uRippleStrength;
  uniform float uBands[16];

  varying float vHeight;
  varying float vDist;
  varying vec2 vUv;

  float sampleBand(float u) {
    float idx = clamp(u, 0.0, 1.0) * 15.0;
    int i0 = int(floor(idx));
    float f = fract(idx);
    float a = 0.0;
    float b = 0.0;
    for (int i = 0; i < 16; i++) {
      if (i == i0) a = uBands[i];
      if (i == i0 + 1) b = uBands[i];
    }
    return mix(a, b, f);
  }

  void main() {
    vUv = uv;
    vec3 p = position;
    float edgeFade = sin(uv.x * 3.14159265);
    float bandVal = sampleBand(abs(uv.x - 0.5) * 2.0);
    float ridge =
      sin(p.x * 0.72 + uTime * 1.4) * cos(p.z * 0.55 - uTime * 1.9) * (0.45 + uChaos * 0.95) +
      sin(p.x * 1.8 - p.z * 1.3 + uTime * 2.6) * (0.18 + uEnergy * 0.55);

    // Expanding circular shockwave locked to exact played note X coordinate!
    float rx = (uRippleX - 0.5) * 18.0;
    float rDist = length(vec2(p.x - rx, p.z - 0.6));
    float waveFront = uRippleAge * 10.5;
    float ripple = exp(-pow(rDist - waveFront, 2.0) * 0.65) * exp(-uRippleAge * 1.4) * uRippleStrength * 2.1;

    float h = (ridge * 0.85 + bandVal * (1.8 + uEnergy * 1.6)) * (0.28 + edgeFade * 0.72) + ripple;
    p.y += h;
    vHeight = h;
    vDist = clamp(length(p.xz) / 13.0, 0.0, 1.0);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
  }
`;

const TERRAIN_FRAGMENT = /* glsl */ `
  uniform vec3 uColorLow;
  uniform vec3 uColorHigh;
  uniform float uEnergy;

  varying float vHeight;
  varying float vDist;
  varying vec2 vUv;

  void main() {
    float gridX = abs(fract(vUv.x * 28.0 - 0.5) - 0.5) / 0.5;
    float gridY = abs(fract(vUv.y * 28.0 - 0.5) - 0.5) / 0.5;
    float wire = 1.0 - smoothstep(0.06, 0.14, min(gridX, gridY));

    float peak = clamp((vHeight + 0.55) / 2.2, 0.0, 1.0);
    vec3 surfCol = mix(uColorLow * 0.22, uColorHigh * 0.65, peak);
    vec3 lineCol = mix(uColorLow, vec3(1.0, 0.98, 0.92), peak * (0.65 + uEnergy * 0.35));
    vec3 finalCol = mix(surfCol, lineCol, wire * 0.88);
    float fade = 1.0 - smoothstep(0.55, 1.0, vDist);
    gl_FragColor = vec4(finalCol, fade * (0.72 + wire * 0.26));
  }
`;

/**
 * Hardware-accelerated Three.js WebGL visual stage for Ferroline.
 * Supports 3 distinct multi-part 3D audio-reactive scenes (3D Prism, 3D Nebula, 3D Wave),
 * software-WebGL detection with fenceSync frame pacing, zero-GC render loop,
 * and Auto / Low / Medium / High / Ultra quality scaling.
 */
export function ThreeStageCanvas({
  visualMode,
  realm,
  params,
  activeNotes,
  lastNote,
  tuning,
  joyX,
  joyY,
  pulseEvent,
  quality,
  fullscreen,
}: ThreeStageCanvasProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const stateRef = useRef({
    visualMode,
    realm,
    params,
    activeNotes,
    lastNote,
    tuning,
    joyX,
    joyY,
    quality,
    fullscreen,
  });
  stateRef.current = {
    visualMode,
    realm,
    params,
    activeNotes,
    lastNote,
    tuning,
    joyX,
    joyY,
    quality,
    fullscreen,
  };

  const pulseRef = useRef({
    lastId: 0,
    boost: 0,
    rippleX: 0.5,
    rippleAge: 4.0,
    rippleStrength: 0,
    noteFlash: new Float32Array(12),
  });
  const wakeRenderRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    wakeRenderRef.current?.();
  }, [visualMode, quality, realm]);

  useEffect(() => {
    if (!pulseEvent || pulseEvent.id === pulseRef.current.lastId) return;
    pulseRef.current.lastId = pulseEvent.id;
    const s = Math.max(0.4, Math.min(1.6, pulseEvent.strength));
    pulseRef.current.boost = Math.min(1.8, pulseRef.current.boost + 0.75 * s);
    pulseRef.current.rippleX = Math.max(0.06, Math.min(0.94, pulseEvent.noteRatio));
    pulseRef.current.rippleAge = 0;
    pulseRef.current.rippleStrength = s;
    const pitchClass = ((pulseEvent.midiNote ?? stateRef.current.lastNote) % 12 + 12) % 12;
    pulseRef.current.noteFlash[pitchClass] = Math.min(1.6, pulseRef.current.noteFlash[pitchClass] + 1.15 * s);
  }, [pulseEvent]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = probeSoftwareWebGL();
    const isLowEnd = detectLowEndHardware();
    const prefersReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        alpha: false,
        powerPreference: 'high-performance',
      });
    } catch {
      return;
    }

    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.12;
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.setClearColor(0x060812, 1);

    const canvas = renderer.domElement;
    canvas.setAttribute('data-testid', 'reactive-canvas');
    canvas.setAttribute('data-engine', 'three-webgl');
    canvas.style.display = 'block';
    canvas.style.width = '100%';
    canvas.style.height = '100%';
    container.appendChild(canvas);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x060812);
    scene.fog = new THREE.FogExp2(0x060812, 0.032);

    // Studio PMREM reflections for metallic gimbal rings & crystal facets
    const pmrem = new THREE.PMREMGenerator(renderer);
    const envTarget = pmrem.fromScene(new RoomEnvironment(), 0.04);
    scene.environment = envTarget.texture;
    pmrem.dispose();

    const camera = new THREE.PerspectiveCamera(46, 2.2, 0.1, 100);
    camera.position.set(0, 1.35, 8.2);

    // Balanced studio + reactive lighting rig
    const hemiLight = new THREE.HemisphereLight(0x88baff, 0x161124, 0.95);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xfff0dd, 2.35);
    keyLight.position.set(6, 9, 7);
    keyLight.castShadow = !isSoftwareGl;
    if (!isSoftwareGl) {
      keyLight.shadow.mapSize.set(1024, 1024);
      keyLight.shadow.bias = -0.0005;
    }
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x4f9cf9, 1.9);
    rimLight.position.set(-7, 2.5, -5.5);
    scene.add(rimLight);

    const corePointLight = new THREE.PointLight(0xe52521, 3.2, 18, 1.6);
    corePointLight.position.set(0, 0.2, 0.5);
    scene.add(corePointLight);

    // Shared ambient instanced cosmic starfield
    const maxStars = QUALITY_BUDGETS.ultra.threeStarCount;
    const starfield = createStarfieldInstances(maxStars);
    scene.add(starfield.mesh);

    // =========================================================================
    // SCENE GROUP 1: 3D PRISM (Composite Merkaba + Gimbal Rings + 12 Note Crystals)
    // =========================================================================
    const prismGroup = new THREE.Group();
    scene.add(prismGroup);

    // 1. Custom GLSL inner plasma reactor core
    const plasmaMat = new THREE.ShaderMaterial({
      vertexShader: PLASMA_VERTEX,
      fragmentShader: PLASMA_FRAGMENT,
      uniforms: {
        uTime: { value: 0 },
        uEnergy: { value: 0 },
        uChaos: { value: 0.5 },
        uColorA: { value: new THREE.Color('#E52521') },
        uColorB: { value: new THREE.Color('#F3D27A') },
      },
      transparent: true,
    });
    const coreGeom = new THREE.IcosahedronGeometry(0.95, 3);
    const coreMesh = new THREE.Mesh(coreGeom, plasmaMat);
    prismGroup.add(coreMesh);

    // 2. Interlocking sacred merkaba tetrahedra (metallic wireframe + faceted glass edges)
    const outerOctGeom = new THREE.OctahedronGeometry(2.1, 0);
    const outerEdgesGeom = new THREE.EdgesGeometry(outerOctGeom);
    const outerEdgesMat = new THREE.LineBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.72,
    });
    const outerCage = new THREE.LineSegments(outerEdgesGeom, outerEdgesMat);
    prismGroup.add(outerCage);

    const tetGeom = new THREE.TetrahedronGeometry(1.95, 0);
    const tetMatUp = new THREE.MeshStandardMaterial({
      color: 0x161d2e,
      metalness: 0.85,
      roughness: 0.24,
      transparent: true,
      opacity: 0.26,
      side: THREE.DoubleSide,
    });
    const tetUp = new THREE.Mesh(tetGeom, tetMatUp);
    prismGroup.add(tetUp);

    const tetMatDown = new THREE.MeshStandardMaterial({
      color: 0xe6c267,
      metalness: 0.92,
      roughness: 0.2,
      transparent: true,
      opacity: 0.16,
      side: THREE.DoubleSide,
    });
    const tetDown = new THREE.Mesh(tetGeom, tetMatDown);
    tetDown.rotation.set(Math.PI, Math.PI / 4, 0);
    prismGroup.add(tetDown);

    // 3. Three nested machined gimbal torus rings (varied metalness/roughness)
    const gimbalOuterGeom = new THREE.TorusGeometry(2.75, 0.065, 16, 72);
    const gimbalOuterMat = new THREE.MeshStandardMaterial({
      color: 0x262e40,
      metalness: 0.78,
      roughness: 0.36,
    });
    const gimbalOuter = new THREE.Mesh(gimbalOuterGeom, gimbalOuterMat);
    gimbalOuter.rotation.x = Math.PI * 0.42;
    prismGroup.add(gimbalOuter);

    const gimbalMidGeom = new THREE.TorusGeometry(2.28, 0.045, 14, 64);
    const gimbalMidMat = new THREE.MeshStandardMaterial({
      color: 0xdcb45c,
      metalness: 0.94,
      roughness: 0.18,
    });
    const gimbalMid = new THREE.Mesh(gimbalMidGeom, gimbalMidMat);
    gimbalMid.rotation.y = Math.PI * 0.25;
    prismGroup.add(gimbalMid);

    const gimbalInnerGeom = new THREE.TorusGeometry(1.72, 0.032, 12, 56);
    const gimbalInnerMat = new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: 0x38bdf8,
      emissiveIntensity: 0.55,
      metalness: 0.4,
      roughness: 0.48,
    });
    const gimbalInner = new THREE.Mesh(gimbalInnerGeom, gimbalInnerMat);
    gimbalInner.rotation.z = Math.PI * 0.3;
    prismGroup.add(gimbalInner);

    // 4. Twelve chromatic pitch-class crystal satellites (light up on played MIDI notes!)
    const noteRing = new THREE.Group();
    noteRing.rotation.x = 0.26;
    prismGroup.add(noteRing);

    const crystalGeom = new THREE.OctahedronGeometry(0.18, 0);
    const crystalMeshes: THREE.Mesh[] = [];
    const crystalMats: THREE.MeshStandardMaterial[] = [];
    for (let i = 0; i < 12; i += 1) {
      const a = (i / 12) * Math.PI * 2 - Math.PI * 0.5;
      const ch = CHAKRA_HZ_PROFILES[i % CHAKRA_HZ_PROFILES.length];
      const mat = new THREE.MeshStandardMaterial({
        color: ch.accentHex,
        emissive: ch.accentHex,
        emissiveIntensity: 0.25,
        metalness: 0.65,
        roughness: 0.22,
      });
      const m = new THREE.Mesh(crystalGeom, mat);
      m.position.set(Math.cos(a) * 3.5, Math.sin(i * 1.1) * 0.25, Math.sin(a) * 3.5);
      m.scale.set(0.75, 1.65, 0.75);
      noteRing.add(m);
      crystalMeshes.push(m);
      crystalMats.push(mat);
    }

    // 5. Grounded stage reflection disc with radial hairline ring
    const floorGeom = new THREE.RingGeometry(1.35, 5.4, 64);
    const floorMat = new THREE.MeshStandardMaterial({
      color: 0x0b0f1b,
      metalness: 0.85,
      roughness: 0.36,
      transparent: true,
      opacity: 0.28,
      side: THREE.DoubleSide,
    });
    const floorDisc = new THREE.Mesh(floorGeom, floorMat);
    floorDisc.rotation.x = -Math.PI * 0.5;
    floorDisc.position.y = -2.65;
    prismGroup.add(floorDisc);

    // =========================================================================
    // SCENE GROUP 2: 3D NEBULA (12,000-point GPU Spiral Galaxy Vortex)
    // =========================================================================
    const nebulaGroup = new THREE.Group();
    scene.add(nebulaGroup);

    const maxNebulaPts = QUALITY_BUDGETS.ultra.threePoints;
    const nebulaPositions = new Float32Array(maxNebulaPts * 3);
    const nebulaRadius = new Float32Array(maxNebulaPts);
    const nebulaAngle = new Float32Array(maxNebulaPts);
    const nebulaHeight = new Float32Array(maxNebulaPts);
    const nebulaSeed = new Float32Array(maxNebulaPts);
    const nebulaScale = new Float32Array(maxNebulaPts);
    const arms = 4;

    for (let i = 0; i < maxNebulaPts; i += 1) {
      const arm = i % arms;
      const rNorm = Math.pow(Math.random(), 0.78);
      const r = 0.45 + rNorm * 6.5;
      const spread = (Math.random() - 0.5) * (0.35 + rNorm * 0.75);
      const angle = (arm / arms) * Math.PI * 2 + spread;
      const h = (Math.random() - 0.5) * (1.2 * (1 - rNorm * 0.65) + 0.14);

      nebulaPositions[i * 3] = Math.cos(angle) * r;
      nebulaPositions[i * 3 + 1] = h;
      nebulaPositions[i * 3 + 2] = Math.sin(angle) * r;
      nebulaRadius[i] = r;
      nebulaAngle[i] = angle;
      nebulaHeight[i] = h;
      nebulaSeed[i] = Math.random();
      nebulaScale[i] = Math.random();
    }

    const nebulaGeom = new THREE.BufferGeometry();
    nebulaGeom.setAttribute('position', new THREE.BufferAttribute(nebulaPositions, 3));
    nebulaGeom.setAttribute('aRadius', new THREE.BufferAttribute(nebulaRadius, 1));
    nebulaGeom.setAttribute('aAngle', new THREE.BufferAttribute(nebulaAngle, 1));
    nebulaGeom.setAttribute('aHeight', new THREE.BufferAttribute(nebulaHeight, 1));
    nebulaGeom.setAttribute('aSeed', new THREE.BufferAttribute(nebulaSeed, 1));
    nebulaGeom.setAttribute('aScale', new THREE.BufferAttribute(nebulaScale, 1));

    const nebulaMat = new THREE.ShaderMaterial({
      vertexShader: NEBULA_VERTEX,
      fragmentShader: NEBULA_FRAGMENT,
      uniforms: {
        uTime: { value: 0 },
        uEnergy: { value: 0 },
        uChaos: { value: 0.5 },
        uTwist: { value: 1.05 },
        uPixelRatio: { value: 1 },
        uInnerColor: { value: new THREE.Color('#FFF6D6') },
        uMidColor: { value: new THREE.Color('#F97316') },
        uOuterColor: { value: new THREE.Color('#4F46E5') },
      },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });

    const nebulaPoints = new THREE.Points(nebulaGeom, nebulaMat);
    nebulaPoints.rotation.x = 0.42;
    nebulaGroup.add(nebulaPoints);

    // Central singularity event horizon + Doppler accretion torus
    const bhCoreGeom = new THREE.SphereGeometry(0.62, 24, 24);
    const bhCoreMat = new THREE.MeshStandardMaterial({
      color: 0x05060b,
      metalness: 0.95,
      roughness: 0.12,
    });
    const bhCore = new THREE.Mesh(bhCoreGeom, bhCoreMat);
    nebulaGroup.add(bhCore);

    const bhRingGeom = new THREE.TorusGeometry(0.92, 0.06, 12, 64);
    const bhRingMat = new THREE.MeshStandardMaterial({
      color: 0xfef3c7,
      emissive: 0xf59e0b,
      emissiveIntensity: 1.4,
      metalness: 0.3,
      roughness: 0.4,
    });
    const bhRing = new THREE.Mesh(bhRingGeom, bhRingMat);
    bhRing.rotation.x = Math.PI * 0.46;
    nebulaGroup.add(bhRing);

    const jetGeom = new THREE.ConeGeometry(0.24, 4.4, 16, 1, true);
    const jetMat = new THREE.MeshBasicMaterial({
      color: 0x7dd3fc,
      transparent: true,
      opacity: 0.18,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const jetUp = new THREE.Mesh(jetGeom, jetMat);
    jetUp.position.y = 2.2;
    jetUp.rotation.x = Math.PI;
    nebulaGroup.add(jetUp);
    const jetDown = new THREE.Mesh(jetGeom, jetMat);
    jetDown.position.y = -2.2;
    nebulaGroup.add(jetDown);

    // =========================================================================
    // SCENE GROUP 3: 3D WAVE (Harmonic Audio-Reactive Terrain + Reactor Sun)
    // =========================================================================
    const terrainGroup = new THREE.Group();
    scene.add(terrainGroup);

    const initialSegs = QUALITY_BUDGETS.medium.threeTerrainSegs;
    let activeTerrainSegs = initialSegs;
    let terrainGeom = new THREE.PlaneGeometry(20, 14, activeTerrainSegs, activeTerrainSegs);
    terrainGeom.rotateX(-Math.PI * 0.5);

    const bandUniformArray = new Float32Array(16);
    const terrainMat = new THREE.ShaderMaterial({
      vertexShader: TERRAIN_VERTEX,
      fragmentShader: TERRAIN_FRAGMENT,
      uniforms: {
        uTime: { value: 0 },
        uEnergy: { value: 0 },
        uChaos: { value: 0.5 },
        uRippleX: { value: 0.5 },
        uRippleAge: { value: 4.0 },
        uRippleStrength: { value: 0 },
        uBands: { value: bandUniformArray },
        uColorLow: { value: new THREE.Color('#38BDF8') },
        uColorHigh: { value: new THREE.Color('#E52521') },
      },
      transparent: true,
      side: THREE.DoubleSide,
    });
    const terrainMesh = new THREE.Mesh(terrainGeom, terrainMat);
    terrainMesh.position.y = -1.2;
    terrainGroup.add(terrainMesh);

    // Horizon reactor sun composite assembly
    const sunGroup = new THREE.Group();
    sunGroup.position.set(0, 1.5, -6.5);
    const sunCoreGeom = new THREE.IcosahedronGeometry(1.75, 2);
    const sunCoreMat = new THREE.MeshStandardMaterial({
      color: 0xffd08a,
      emissive: 0xe52521,
      emissiveIntensity: 1.25,
      metalness: 0.25,
      roughness: 0.35,
    });
    const sunCore = new THREE.Mesh(sunCoreGeom, sunCoreMat);
    sunGroup.add(sunCore);

    const sunRingGeom = new THREE.TorusGeometry(2.55, 0.055, 12, 64);
    const sunRingMat = new THREE.MeshStandardMaterial({
      color: 0xfde68a,
      emissive: 0xf59e0b,
      emissiveIntensity: 0.85,
      metalness: 0.85,
      roughness: 0.2,
    });
    const sunRing = new THREE.Mesh(sunRingGeom, sunRingMat);
    sunRing.rotation.x = Math.PI * 0.42;
    sunGroup.add(sunRing);
    terrainGroup.add(sunGroup);

    // Pointer-drag gentle orbit offset (does not hijack clicks/buttons)
    let dragging = false;
    let lastPx = 0;
    let lastPy = 0;
    let dragYaw = 0;
    let dragPitch = 0;
    let targetDragYaw = 0;
    let targetDragPitch = 0;

    const onPointerDown = (e: PointerEvent) => {
      dragging = true;
      lastPx = e.clientX;
      lastPy = e.clientY;
    };
    const onPointerMove = (e: PointerEvent) => {
      if (!dragging) return;
      const dx = e.clientX - lastPx;
      const dy = e.clientY - lastPy;
      lastPx = e.clientX;
      lastPy = e.clientY;
      targetDragYaw = Math.max(-1.6, Math.min(1.6, targetDragYaw + dx * 0.006));
      targetDragPitch = Math.max(-0.55, Math.min(0.65, targetDragPitch + dy * 0.005));
    };
    const onPointerUp = () => {
      dragging = false;
    };
    const onDblClick = () => {
      targetDragYaw = 0;
      targetDragPitch = 0;
    };

    canvas.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    canvas.addEventListener('dblclick', onDblClick);

    // Resize handling obeying quality & software-WebGL caps
    let avgFrameMs = isLowEnd || isSoftwareGl ? 32 : 16;
    const resize = () => {
      const w = container.clientWidth || 960;
      const h = container.clientHeight || 220;
      const tier = selectAdaptiveBudget(stateRef.current.quality, avgFrameMs, isLowEnd);
      const budget = QUALITY_BUDGETS[tier];
      const dpr = isSoftwareGl ? 1 : Math.min(budget.dprCap, window.devicePixelRatio || 1);
      renderer.setPixelRatio(dpr);
      renderer.setSize(w, h, false);
      nebulaMat.uniforms.uPixelRatio.value = dpr;
      camera.aspect = w / Math.max(1, h);
      camera.updateProjectionMatrix();
    };

    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(container);

    // Optional software-WebGL fenceSync frame pacing (prevents CPU starvation)
    const gl = renderer.getContext() as WebGL2RenderingContext;
    let rafId = 0;
    let pollTimer = 0;
    let cooldownTimer = 0;
    let disposed = false;
    let paused = document.hidden;
    let lastNow = performance.now();
    let smoothEnergy = 0;
    let smoothChaos = stateRef.current.params.chaos;
    let simTime = 0;

    const scheduleNext = () => {
      if (disposed || paused) return;
      if (!isSoftwareGl) {
        rafId = window.requestAnimationFrame(tick);
        return;
      }
      // After GPU/SwiftShader finishes drawing, wait for fenceSync signal + 80ms breathing room
      if (typeof gl.fenceSync === 'function') {
        const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
        gl.flush();
        if (sync) {
          const check = () => {
            if (disposed || paused) {
              gl.deleteSync(sync);
              return;
            }
            const status = gl.getSyncParameter(sync, gl.SYNC_STATUS);
            if (status === gl.SIGNALED) {
              gl.deleteSync(sync);
              cooldownTimer = window.setTimeout(() => tick(performance.now()), 80);
            } else {
              pollTimer = window.setTimeout(check, 5);
            }
          };
          pollTimer = window.setTimeout(check, 5);
          return;
        }
      }
      cooldownTimer = window.setTimeout(() => tick(performance.now()), 90);
    };

    const tick = (now: number) => {
      if (disposed || paused) return;
      const rawDt = Math.max(1, Math.min(80, now - lastNow));
      const dt = rawDt / 1000;
      lastNow = now;
      avgFrameMs = avgFrameMs * 0.88 + rawDt * 0.12;

      const s = stateRef.current;
      const tier = selectAdaptiveBudget(s.quality, avgFrameMs, isLowEnd);
      const budget = QUALITY_BUDGETS[tier];

      // Pull live audio telemetry without allocating
      const metrics = synthEngine.getMetrics();
      pulseRef.current.boost *= Math.pow(0.06, dt);
      pulseRef.current.rippleAge = Math.min(6.0, pulseRef.current.rippleAge + dt);
      const rawEnergy = Math.min(1.6, metrics.rms * 2.2 + pulseRef.current.boost);
      smoothEnergy = THREE.MathUtils.damp(smoothEnergy, rawEnergy, 9, dt);

      const targetChaos =
        s.realm === 'sacred'
          ? Math.min(0.18, s.params.chaos * 0.35)
          : Math.max(0, Math.min(1, s.params.chaos + Math.max(0, s.joyY) * 0.25));
      smoothChaos = THREE.MathUtils.damp(smoothChaos, targetChaos, 4.5, dt);

      const speedScale = prefersReduced ? 0.25 : 1.0 + smoothChaos * 0.95 + smoothEnergy * 0.85;
      simTime += dt * speedScale;

      // Active colors driven by Chaos & Chakra Hz
      const activeHz = midiToFreqWithTuning(s.lastNote, s.tuning);
      const activeChakra = findNearestChakraByHz(activeHz);
      SCRATCH_COL_A.set(s.realm === 'sacred' ? '#F3D27A' : computeChaosAccentHex(smoothChaos));
      SCRATCH_COL_B.set(activeChakra.accentHex);
      SCRATCH_COL_C.copy(smoothChaos > 0.55 ? SCRATCH_COL_CRIMSON : SCRATCH_COL_CYAN);

      canvas.setAttribute(
        'aria-label',
        `3D WebGL stage in ${s.visualMode} mode, ${budget.label} quality, note ${midiToNoteName(s.lastNote)} at ${activeHz.toFixed(1)} Hz`
      );

      // Show only the selected 3D scene group
      const isPrism = s.visualMode === 'three-prism';
      const isNebula = s.visualMode === 'three-nebula';
      const isTerrain = s.visualMode === 'three-terrain';
      prismGroup.visible = isPrism;
      nebulaGroup.visible = isNebula;
      terrainGroup.visible = isTerrain;

      // Scale ambient starfield count smoothly to active quality tier
      starfield.mesh.count = Math.min(maxStars, budget.threeStarCount);
      starfield.mesh.rotation.y += dt * (0.015 + smoothEnergy * 0.03);

      // Smooth camera orbit reacting to pointer drag + Akai MPK Mini Mk3 joystick
      dragYaw = THREE.MathUtils.damp(dragYaw, targetDragYaw, 6, dt);
      dragPitch = THREE.MathUtils.damp(dragPitch, targetDragPitch, 6, dt);
      if (!dragging) {
        targetDragYaw *= Math.pow(0.85, dt);
        targetDragPitch *= Math.pow(0.85, dt);
      }

      const camRadius = isTerrain
        ? s.fullscreen ? 8.8 : 8.2
        : isNebula
        ? s.fullscreen ? 10.2 : 11.4
        : s.fullscreen ? 8.4 : 9.4;
      const yaw = dragYaw + s.joyX * 0.65 + Math.sin(simTime * 0.14) * 0.18;
      const pitch =
        (isTerrain ? 0.44 : isNebula ? 0.38 : 0.16) + dragPitch - s.joyY * 0.28;

      camera.position.set(
        Math.sin(yaw) * Math.cos(pitch) * camRadius,
        Math.sin(pitch) * camRadius,
        Math.cos(yaw) * Math.cos(pitch) * camRadius
      );
      camera.lookAt(0, isTerrain ? -0.3 : 0, isTerrain ? -1.4 : 0);

      rimLight.color.lerp(SCRATCH_COL_B, 0.08);
      corePointLight.color.lerp(SCRATCH_COL_A, 0.1);
      corePointLight.intensity = 2.6 + smoothEnergy * 3.8;

      // Update active 3D scene
      if (isPrism) {
        plasmaMat.uniforms.uTime.value = simTime;
        plasmaMat.uniforms.uEnergy.value = smoothEnergy;
        plasmaMat.uniforms.uChaos.value = smoothChaos;
        plasmaMat.uniforms.uColorA.value.lerp(SCRATCH_COL_A, 0.08);
        plasmaMat.uniforms.uColorB.value.lerp(SCRATCH_COL_B, 0.08);

        const coreScale = 0.96 + smoothEnergy * 0.32 + Math.sin(simTime * 1.6) * 0.04;
        coreMesh.scale.setScalar(coreScale);
        coreMesh.rotation.y += dt * 0.35;

        tetUp.rotation.y += dt * (0.28 + smoothChaos * 0.35);
        tetUp.rotation.x += dt * 0.12;
        tetDown.rotation.y -= dt * (0.3 + smoothChaos * 0.38);
        tetDown.rotation.z += dt * 0.15;
        outerCage.rotation.y = tetUp.rotation.y * 0.65;
        outerCage.rotation.z += dt * 0.1;

        gimbalOuter.rotation.z += dt * (0.18 + smoothEnergy * 0.35);
        gimbalMid.rotation.x += dt * (0.26 + smoothChaos * 0.4);
        gimbalInner.rotation.y -= dt * (0.45 + smoothEnergy * 0.55);
        gimbalInnerMat.emissive.lerp(SCRATCH_COL_B, 0.08);
        gimbalInnerMat.emissiveIntensity = 0.45 + smoothEnergy * 1.25;

        // Highlight the exact pitch-class crystals corresponding to played/held MIDI notes
        noteRing.rotation.y += dt * 0.12;
        for (let i = 0; i < 12; i += 1) {
          pulseRef.current.noteFlash[i] *= Math.pow(0.08, dt);
          const isHeld = s.activeNotes.some((n) => ((n % 12) + 12) % 12 === i);
          const flash = pulseRef.current.noteFlash[i];
          const targetScale = isHeld ? 2.45 : 1.0 + flash * 1.35 + smoothEnergy * 0.25;
          const m = crystalMeshes[i];
          m.scale.set(
            THREE.MathUtils.damp(m.scale.x, 0.72 * (isHeld ? 1.55 : 1.0 + flash * 0.45), 14, dt),
            THREE.MathUtils.damp(m.scale.y, 1.55 * targetScale, 14, dt),
            THREE.MathUtils.damp(m.scale.z, 0.72 * (isHeld ? 1.55 : 1.0 + flash * 0.45), 14, dt)
          );
          m.rotation.y += dt * (0.6 + flash * 3.0);
          crystalMats[i].emissiveIntensity = isHeld ? 2.2 : 0.25 + flash * 1.8;
        }
      } else if (isNebula) {
        nebulaGeom.setDrawRange(0, Math.min(maxNebulaPts, budget.threePoints));
        nebulaMat.uniforms.uTime.value = simTime;
        nebulaMat.uniforms.uEnergy.value = smoothEnergy;
        nebulaMat.uniforms.uChaos.value = smoothChaos;
        nebulaMat.uniforms.uTwist.value = 0.85 + s.joyY * 0.6 + smoothChaos * 0.55;
        nebulaMat.uniforms.uInnerColor.value.lerp(
          s.realm === 'sacred' ? SCRATCH_COL_GOLD : SCRATCH_COL_WHITE,
          0.08
        );
        nebulaMat.uniforms.uMidColor.value.lerp(
          smoothChaos > 0.5 ? SCRATCH_COL_AMBER : SCRATCH_COL_CYAN,
          0.08
        );
        nebulaMat.uniforms.uOuterColor.value.lerp(SCRATCH_COL_B, 0.08);
        bhRing.rotation.z += dt * (0.8 + smoothEnergy * 1.2);
        bhRingMat.emissive.lerp(SCRATCH_COL_A, 0.08);
        bhRingMat.emissiveIntensity = 1.1 + smoothEnergy * 1.6;
        jetMat.opacity = 0.12 + smoothEnergy * 0.28;
        nebulaGroup.rotation.y += dt * 0.05;
      } else if (isTerrain) {
        // Recreate terrain mesh ONLY when quality tier changes segment density
        if (activeTerrainSegs !== budget.threeTerrainSegs) {
          activeTerrainSegs = budget.threeTerrainSegs;
          const nextGeom = new THREE.PlaneGeometry(20, 14, activeTerrainSegs, activeTerrainSegs);
          nextGeom.rotateX(-Math.PI * 0.5);
          terrainMesh.geometry = nextGeom;
          terrainGeom.dispose();
          terrainGeom = nextGeom;
        }

        // Fill 16 FFT bands for GPU vertex displacement
        const freq = metrics.freqData;
        const binStep = Math.max(1, Math.floor(freq.length / 16));
        for (let i = 0; i < 16; i += 1) {
          const v = freq[Math.min(freq.length - 1, i * binStep)] / 255;
          bandUniformArray[i] = bandUniformArray[i] * 0.72 + v * 0.28;
        }

        terrainMat.uniforms.uTime.value = simTime;
        terrainMat.uniforms.uEnergy.value = smoothEnergy;
        terrainMat.uniforms.uChaos.value = smoothChaos;
        terrainMat.uniforms.uRippleX.value = pulseRef.current.rippleX;
        terrainMat.uniforms.uRippleAge.value = pulseRef.current.rippleAge;
        terrainMat.uniforms.uRippleStrength.value = pulseRef.current.rippleStrength;
        terrainMat.uniforms.uColorLow.value.lerp(SCRATCH_COL_B, 0.08);
        terrainMat.uniforms.uColorHigh.value.lerp(SCRATCH_COL_A, 0.08);

        sunCore.rotation.y += dt * 0.2;
        sunCore.scale.setScalar(1.0 + smoothEnergy * 0.22);
        sunCoreMat.emissive.lerp(SCRATCH_COL_A, 0.08);
        sunRing.rotation.z -= dt * 0.32;
      }

      renderer.render(scene, camera);
      scheduleNext();
    };

    const onVisibilityChange = () => {
      paused = document.hidden;
      if (paused) {
        if (rafId) window.cancelAnimationFrame(rafId);
        if (pollTimer) window.clearTimeout(pollTimer);
        if (cooldownTimer) window.clearTimeout(cooldownTimer);
        rafId = 0;
      } else {
        lastNow = performance.now();
        scheduleNext();
      }
    };
    document.addEventListener('visibilitychange', onVisibilityChange);

    wakeRenderRef.current = () => {
      if (disposed || paused) return;
      if (rafId) {
        window.cancelAnimationFrame(rafId);
        rafId = 0;
      }
      if (cooldownTimer) {
        window.clearTimeout(cooldownTimer);
        cooldownTimer = 0;
      }
      if (pollTimer) {
        window.clearTimeout(pollTimer);
        pollTimer = 0;
      }
      tick(performance.now());
    };

    if (!paused) {
      if (isSoftwareGl) {
        tick(performance.now());
      } else {
        rafId = window.requestAnimationFrame(tick);
      }
    }

    return () => {
      disposed = true;
      wakeRenderRef.current = null;
      document.removeEventListener('visibilitychange', onVisibilityChange);
      canvas.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      canvas.removeEventListener('dblclick', onDblClick);
      if (rafId) window.cancelAnimationFrame(rafId);
      if (pollTimer) window.clearTimeout(pollTimer);
      if (cooldownTimer) window.clearTimeout(cooldownTimer);
      ro.disconnect();

      // Dispose all GPU buffers, materials, environment target, and renderer
      scene.traverse((obj) => {
        if (obj instanceof THREE.Mesh || obj instanceof THREE.Points || obj instanceof THREE.LineSegments) {
          obj.geometry?.dispose();
          const m = obj.material;
          if (Array.isArray(m)) m.forEach((mm) => mm.dispose());
          else m?.dispose();
        }
      });
      outerOctGeom.dispose();
      envTarget.dispose();
      renderer.dispose();
      if (canvas.parentElement === container) {
        container.removeChild(canvas);
      }
    };
  }, []);

  return <div ref={mountRef} className="h-full w-full cursor-grab active:cursor-grabbing" />;
}
