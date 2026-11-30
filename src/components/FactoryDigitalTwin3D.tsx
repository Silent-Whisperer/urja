import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {
  ChevronDown,
  ChevronUp,
  Eye,
  EyeOff,
  Gauge,
  Maximize2,
  Minimize2,
  Pause,
  Play,
  RotateCcw,
} from 'lucide-react';
import { buildFactoryScene } from './factorySceneBuilder';
import type { AssetId, AssetOperatingStatus, EmergencyScenarioId, LiveAssetTelemetry } from '../simulation/types';

export interface TwinSimulationSnapshot {
  hour: number;
  solarKw: number;
  gridImportKw: number;
  solarExportKw: number;
  bessPowerKw: number; // >0 discharge, <0 charge
  bessSocPct: number;
  dgOutputKw: number;
  furnaceKw: number;
  cncKw: number;
  compressorsKw: number;
  coolingKw: number;
  evKw: number;
  boilerActive: boolean;
  boilerRetrofitPreview?: boolean;
  scenarioId: EmergencyScenarioId;
  gridAvailable: boolean;
  solarFactor: number;
}

interface CameraPreset {
  id: string;
  label: string;
  position: [number, number, number];
  target: [number, number, number];
}

const CAMERA_PRESETS: CameraPreset[] = [
  { id: 'overview', label: 'Overview', position: [47, 35.5, 49], target: [0, 0.8, 0.2] },
  { id: 'solar', label: 'Solar', position: [-12, 20, 16], target: [0, 6.4, -7.2] },
  { id: 'foundry', label: 'Foundry & CNC', position: [-7, 13.5, 20], target: [-5.2, 1.6, 3.2] },
  { id: 'bess_grid', label: 'Grid & BESS', position: [0, 31, -64], target: [0, 1.6, -13] },
  { id: 'cooling_dg', label: 'Cooling & DG', position: [38, 16, 20], target: [21.5, 1.6, 7.0] },
  { id: 'ev_bay', label: 'EV Bay', position: [-34, 11, 22], target: [-24.0, 1.4, 12.6] },
];

const ASSET_FOCUS_VIEWS: Record<AssetId, { pos: [number, number, number]; target: [number, number, number] }> = {
  grid_substation: { pos: [-35, 13, -3.5], target: [-26.5, 1.8, -14.8] },
  rooftop_solar: { pos: [-12, 19, 14], target: [0, 6.4, -7.2] },
  bess: { pos: [35, 11, -3.5], target: [26.2, 1.6, -14.2] },
  induction_furnace: { pos: [-18.5, 11, 15], target: [-13.6, 1.8, 3.2] },
  cnc_line: { pos: [0.5, 11, 16.5], target: [0, 1.4, 3.2] },
  compressors: { pos: [17.5, 9.5, 14.5], target: [13.4, 1.5, 3.4] },
  cooling_pumps: { pos: [33, 10.5, 13], target: [25.8, 1.8, 1.8] },
  ev_charging: { pos: [-32, 9.5, 22], target: [-24.0, 1.4, 12.6] },
  dg_backup: { pos: [33, 9.5, 22], target: [26.2, 1.5, 12.6] },
  legacy_boiler: { pos: [21.5, 12.5, 26.5], target: [14.2, 4.0, 12.6] },
};

// Scratch math objects outside render loop (zero GC)
const _vec3A = new THREE.Vector3();
const _targetPos = new THREE.Vector3();
const _targetLook = new THREE.Vector3();
const _projVec = new THREE.Vector3();

const SHORT_3D_LABELS: Record<AssetId, string> = {
  grid_substation: '11 kV Grid',
  rooftop_solar: 'Solar PV',
  bess: 'BESS 500 kWh',
  induction_furnace: 'Furnace',
  cnc_line: 'CNC Line',
  compressors: 'Compressors',
  cooling_pumps: 'Cooling',
  ev_charging: 'EV Bay',
  dg_backup: 'DG Backup',
  legacy_boiler: 'HFO Boiler',
};

function getStatusAccent(status: AssetOperatingStatus): {
  dotClass: string;
  badgeClass: string;
  barClass: string;
  shortTag: string;
  metricTextClass: string;
} {
  switch (status) {
    case 'Solar Powered':
      return {
        dotClass: 'bg-[#22C55E]',
        badgeClass: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40',
        barClass: 'bg-[#22C55E]',
        shortTag: 'Solar',
        metricTextClass: 'text-[#4ADE80]',
      };
    case 'Charging':
      return {
        dotClass: 'bg-[#22C55E]',
        badgeClass: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40',
        barClass: 'bg-[#22C55E]',
        shortTag: 'Chg',
        metricTextClass: 'text-[#4ADE80]',
      };
    case 'Discharging':
      return {
        dotClass: 'bg-[#38BDF8]',
        badgeClass: 'bg-sky-500/20 text-sky-300 border-sky-500/40',
        barClass: 'bg-[#38BDF8]',
        shortTag: 'Dischg',
        metricTextClass: 'text-sky-300',
      };
    case 'Operating':
      return {
        dotClass: 'bg-[#F59E0B]',
        badgeClass: 'bg-amber-500/20 text-amber-300 border-amber-500/40',
        barClass: 'bg-[#F59E0B]',
        shortTag: 'Active',
        metricTextClass: 'text-amber-300',
      };
    case 'Backup Active':
    case 'Fault / Offline':
      return {
        dotClass: 'bg-[#EF4444]',
        badgeClass: 'bg-red-500/20 text-red-300 border-red-500/40',
        barClass: 'bg-[#EF4444]',
        shortTag: status === 'Backup Active' ? 'Backup' : 'Offline',
        metricTextClass: 'text-red-300',
      };
    case 'High-Emission Fossil':
      return {
        dotClass: 'bg-[#EF4444]',
        badgeClass: 'bg-red-500/25 text-red-200 border-red-400/50',
        barClass: 'bg-[#EF4444]',
        shortTag: 'Non-Eco',
        metricTextClass: 'text-red-300',
      };
    case 'Shed (Load Managed)':
      return {
        dotClass: 'bg-amber-400',
        badgeClass: 'bg-amber-500/20 text-amber-300 border-amber-500/40',
        barClass: 'bg-amber-400',
        shortTag: 'Shed',
        metricTextClass: 'text-amber-300',
      };
    default:
      return {
        dotClass: 'bg-slate-400',
        badgeClass: 'bg-slate-700/80 text-slate-300 border-slate-600',
        barClass: 'bg-slate-400',
        shortTag: 'Stdby',
        metricTextClass: 'text-slate-300',
      };
  }
}

interface Props {
  snapshot: TwinSimulationSnapshot;
  assets: LiveAssetTelemetry[];
  selectedAssetId: AssetId | null;
  onSelectAsset: (id: AssetId) => void;
  hour: number;
  onChangeHour: (h: number) => void;
  isPlaying: boolean;
  onTogglePlay: () => void;
  isExpanded?: boolean;
  onToggleExpand?: () => void;
}

export function FactoryDigitalTwin3D({
  snapshot,
  assets,
  selectedAssetId,
  onSelectAsset,
  hour,
  onChangeHour,
  isPlaying,
  onTogglePlay,
  isExpanded = false,
  onToggleExpand,
}: Props) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const labelRefs = useRef<Partial<Record<AssetId, HTMLButtonElement | null>>>({});
  const popoverRef = useRef<HTMLDivElement | null>(null);
  const snapshotRef = useRef<TwinSimulationSnapshot>(snapshot);
  const selectedRef = useRef<AssetId | null>(selectedAssetId);
  const hoveredRef = useRef<AssetId | null>(null);
  const onSelectRef = useRef(onSelectAsset);
  const didMountAssetRef = useRef<boolean>(false);

  const [activePreset, setActivePreset] = useState<string>('overview');
  const [dockExpanded, setDockExpanded] = useState<boolean>(true);
  const [showLabels, setShowLabels] = useState<boolean>(true);
  const [hoveredAssetId, setHoveredAssetId] = useState<AssetId | null>(null);
  const [webglUnavailable, setWebglUnavailable] = useState<boolean>(false);
  const [quality, setQuality] = useState<'eco' | 'balanced' | 'high'>(() => {
    if (typeof window === 'undefined') return 'balanced';
    const isNarrow = window.innerWidth < 768;
    const lowCores = typeof navigator !== 'undefined' && (navigator.hardwareConcurrency ?? 8) <= 4;
    return isNarrow || lowCores ? 'eco' : 'balanced';
  });

  const showLabelsRef = useRef<boolean>(showLabels);
  snapshotRef.current = snapshot;
  selectedRef.current = selectedAssetId;
  onSelectRef.current = onSelectAsset;
  showLabelsRef.current = showLabels;

  // Camera transition target ref (cleared when user touches OrbitControls or on arrival)
  const camTransitionRef = useRef<{
    active: boolean;
    pos: [number, number, number];
    target: [number, number, number];
  }>({
    active: false,
    pos: [47, 35.5, 49],
    target: [0, 0.8, 0.2],
  });

  const triggerCameraGoal = (pos: [number, number, number], target: [number, number, number]) => {
    camTransitionRef.current = { active: true, pos, target };
  };

  // Focus camera gently only when user actively changes selectedAssetId after initial mount
  useEffect(() => {
    if (!didMountAssetRef.current) {
      didMountAssetRef.current = true;
      return;
    }
    if (selectedAssetId && ASSET_FOCUS_VIEWS[selectedAssetId]) {
      const view = ASSET_FOCUS_VIEWS[selectedAssetId];
      triggerCameraGoal(view.pos, view.target);
      setActivePreset('');
    }
  }, [selectedAssetId]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    // Detect Software WebGL
    const isSoftwareGl = (() => {
      try {
        const probe = document.createElement('canvas').getContext('webgl2');
        if (!probe) return true;
        const ext = probe.getExtension('WEBGL_debug_renderer_info');
        const param = ext ? ext.UNMASKED_RENDERER_WEBGL : probe.RENDERER;
        const gpu = String(probe.getParameter(param));
        probe.getExtension('WEBGL_lose_context')?.loseContext();
        return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
      } catch {
        return true;
      }
    })();

    const useEco = isSoftwareGl || quality === 'eco';
    const useHigh = !isSoftwareGl && quality === 'high';
    const targetFps = useEco ? 24 : useHigh ? 60 : 30;
    const minFrameMs = 1000 / targetFps;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !useEco,
        powerPreference: useEco ? 'low-power' : 'high-performance',
      });
    } catch {
      setWebglUnavailable(true);
      return;
    }

    const width = container.clientWidth || 960;
    const height = container.clientHeight || 560;

    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.12;
    const maxDpr = useEco ? 1 : useHigh ? 1.75 : 1.25;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, maxDpr));
    renderer.setSize(width, height);
    renderer.shadowMap.enabled = !useEco;
    renderer.shadowMap.type = useHigh ? THREE.PCFSoftShadowMap : THREE.BasicShadowMap;

    container.appendChild(renderer.domElement);

    const handleContextLost = (e: Event) => {
      e.preventDefault();
    };
    renderer.domElement.addEventListener('webglcontextlost', handleContextLost);

    const scene = new THREE.Scene();
    const skyColor = new THREE.Color(0xe3eaf2);
    scene.background = skyColor;
    scene.fog = new THREE.Fog(0xe3eaf2, 85, 210);

    if (!useEco) {
      const pmrem = new THREE.PMREMGenerator(renderer);
      scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
      pmrem.dispose();
    }

    const camera = new THREE.PerspectiveCamera(42, width / height, 0.2, 280);
    camera.position.set(47, 35.5, 49);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.set(0, 0.8, 0.2);
    controls.enableDamping = !useEco;
    controls.dampingFactor = 0.07;
    controls.minDistance = 10;
    controls.maxDistance = 98;
    controls.maxPolarAngle = Math.PI / 2 - 0.05;
    controls.minPolarAngle = 0.18;
    controls.update();

    const handleControlsStart = () => {
      camTransitionRef.current.active = false;
    };
    controls.addEventListener('start', handleControlsStart);

    // Three-point warm/cool industrial lighting rig tuned for crisp architectural & conduit contrast
    const hemiLight = new THREE.HemisphereLight(0xf3f7fc, 0x526275, useEco ? 1.05 : 0.78);
    scene.add(hemiLight);

    const sunLight = new THREE.DirectionalLight(0xfff6e5, 1.72);
    sunLight.position.set(24, 32, 20);
    sunLight.castShadow = !useEco;
    sunLight.shadow.mapSize.width = 1024;
    sunLight.shadow.mapSize.height = 1024;
    sunLight.shadow.camera.near = 2;
    sunLight.shadow.camera.far = 140;
    const d = 48;
    sunLight.shadow.camera.left = -d;
    sunLight.shadow.camera.right = d;
    sunLight.shadow.camera.top = d;
    sunLight.shadow.camera.bottom = -d;
    sunLight.shadow.bias = -0.0004;
    sunLight.shadow.normalBias = 0.02;
    scene.add(sunLight);

    const rimLight = new THREE.DirectionalLight(0xd1e1f2, 0.62);
    rimLight.position.set(-24, 16, -24);
    scene.add(rimLight);

    const built = buildFactoryScene(scene, renderer.capabilities.getMaxAnisotropy());

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    // Pointer raycasting (click vs drag detection + hover popover sync)
    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    let downX = 0;
    let downY = 0;
    let lastHoverCheck = 0;

    const updatePointer = (ev: PointerEvent) => {
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((ev.clientY - rect.top) / rect.height) * 2 + 1;
    };

    const onPointerDown = (ev: PointerEvent) => {
      downX = ev.clientX;
      downY = ev.clientY;
    };

    const onPointerUp = (ev: PointerEvent) => {
      const dist = Math.hypot(ev.clientX - downX, ev.clientY - downY);
      if (dist > 6) return;
      updatePointer(ev);
      raycaster.setFromCamera(pointer, camera);
      const hits = raycaster.intersectObjects(built.interactables, false);
      if (hits.length > 0) {
        const assetId = hits[0].object.userData.assetId as AssetId | undefined;
        if (assetId) {
          onSelectRef.current(assetId);
        }
      }
    };

    const onPointerMove = (ev: PointerEvent) => {
      const now = performance.now();
      if (now - lastHoverCheck < 50) return;
      lastHoverCheck = now;
      updatePointer(ev);
      raycaster.setFromCamera(pointer, camera);
      const hits = raycaster.intersectObjects(built.interactables, false);
      let nextHover: AssetId | null = null;
      if (hits.length > 0) {
        nextHover = (hits[0].object.userData.assetId as AssetId | undefined) ?? null;
      }
      renderer.domElement.style.cursor = nextHover ? 'pointer' : 'grab';
      if (nextHover !== hoveredRef.current) {
        hoveredRef.current = nextHover;
        setHoveredAssetId(nextHover);
      }
    };

    const onPointerLeave = () => {
      if (hoveredRef.current !== null) {
        hoveredRef.current = null;
        setHoveredAssetId(null);
      }
      renderer.domElement.style.cursor = 'grab';
    };

    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    renderer.domElement.addEventListener('pointerup', onPointerUp);
    renderer.domElement.addEventListener('pointermove', onPointerMove);
    renderer.domElement.addEventListener('pointerleave', onPointerLeave);

    // Resize observer
    const resizeObserver = new ResizeObserver(() => {
      const w = container.clientWidth;
      const h = container.clientHeight;
      if (w > 0 && h > 0) {
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        renderer.setSize(w, h);
      }
    });
    resizeObserver.observe(container);

    // Render loop + Software WebGL afterDraw pacing
    let frameId = 0;
    let disposed = false;
    let lastTime = performance.now();
    let flowPhase = 0;

    function afterDraw(cb: () => void) {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (disposed) return;
        const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    }

    function updateSceneFromSim(dt: number) {
      const sim = snapshotRef.current;

      // 1. Sun arc & day/night atmosphere based on simulated hour
      const dayFraction = THREE.MathUtils.clamp((sim.hour - 5.5) / 13.5, 0, 1);
      const isDay = sim.hour >= 6 && sim.hour <= 18;
      const sunAngle = dayFraction * Math.PI;
      const sunElevation = isDay ? Math.max(4, Math.sin(sunAngle) * 32) : 6;
      const sunX = isDay ? -Math.cos(sunAngle) * 32 : 16;
      sunLight.position.set(sunX, sunElevation, 18);

      const solarVisibility = isDay ? Math.sin(sunAngle) * sim.solarFactor : 0.08;
      sunLight.intensity = 0.45 + solarVisibility * 1.45;
      hemiLight.intensity = 0.48 + solarVisibility * 0.32;

      // Tint sky & far fog cleanly between crisp dusk-slate and bright industrial daylight
      skyColor.setHex(isDay ? (sim.solarFactor < 0.5 ? 0xcad4df : 0xe3eaf2) : 0x9aaec4);
      scene.background = skyColor;
      if (scene.fog instanceof THREE.Fog || scene.fog instanceof THREE.FogExp2) {
        scene.fog.color.copy(skyColor);
      }

      // 2. Solar panels subtle glow during irradiance
      built.dynamicParts.solarPanelsMat.emissiveIntensity = sim.solarKw > 10 ? 0.25 + (sim.solarKw / 320) * 0.35 : 0.05;

      // 3. Induction furnace molten crucible intensity
      const furnaceActive = sim.furnaceKw > 40;
      const moltenMat = built.dynamicParts.furnaceMoltenMesh.material as THREE.MeshStandardMaterial;
      moltenMat.emissiveIntensity = furnaceActive ? 2.2 : 0.35;
      built.dynamicParts.furnaceLight.intensity = furnaceActive ? 2.4 : 0.3;

      // 4. Cooling tower fan spin
      if (sim.coolingKw > 10) {
        built.dynamicParts.coolingFanGroup.rotation.y += dt * (sim.coolingKw > 30 ? 5.5 : 2.5);
      }

      // 5. BESS SoC LED bar scale & color
      const socNorm = THREE.MathUtils.clamp(sim.bessSocPct / 100, 0.05, 1);
      built.dynamicParts.bessSocFillMesh.scale.x = socNorm;
      built.dynamicParts.bessSocFillMesh.position.x = -0.35 - (1 - socNorm) * 1.22;
      const bessBarMat = built.dynamicParts.bessSocFillMesh.material as THREE.MeshStandardMaterial;
      const bessBeaconMat = built.dynamicParts.bessStatusBeacon.material as THREE.MeshStandardMaterial;
      if (sim.bessPowerKw < -2) {
        // Charging (Emerald green)
        bessBarMat.color.setHex(0x16a34a);
        bessBarMat.emissive.setHex(0x16a34a);
        bessBeaconMat.color.setHex(0x16a34a);
        bessBeaconMat.emissive.setHex(0x16a34a);
      } else if (sim.bessPowerKw > 2) {
        // Discharging (Cobalt blue)
        bessBarMat.color.setHex(0x2563eb);
        bessBarMat.emissive.setHex(0x2563eb);
        bessBeaconMat.color.setHex(0x2563eb);
        bessBeaconMat.emissive.setHex(0x2563eb);
      } else {
        bessBarMat.color.setHex(0x64748b);
        bessBarMat.emissive.setHex(0x334155);
        bessBeaconMat.color.setHex(0x64748b);
        bessBeaconMat.emissive.setHex(0x334155);
      }

      // 6. Status beacons on Grid, DG, EV, CNC
      const gridMat = built.dynamicParts.gridStatusBeacon.material as THREE.MeshStandardMaterial;
      gridMat.color.setHex(sim.gridAvailable ? 0xd97706 : 0xdc2626);
      gridMat.emissive.setHex(sim.gridAvailable ? 0xd97706 : 0xdc2626);

      const dgMat = built.dynamicParts.dgStatusBeacon.material as THREE.MeshStandardMaterial;
      dgMat.color.setHex(sim.dgOutputKw > 5 ? 0xdc2626 : 0x64748b);
      dgMat.emissive.setHex(sim.dgOutputKw > 5 ? 0xdc2626 : 0x000000);
      dgMat.emissiveIntensity = sim.dgOutputKw > 5 ? 1.4 : 0;

      const evMat = built.dynamicParts.evBeacon.material as THREE.MeshStandardMaterial;
      evMat.color.setHex(sim.evKw > 2 ? 0x16a34a : 0x64748b);
      evMat.emissiveIntensity = sim.evKw > 2 ? 1.1 : 0.1;

      built.dynamicParts.cncBeacons.forEach((b) => {
        const m = b.material as THREE.MeshStandardMaterial;
        m.color.setHex(sim.cncKw > 20 ? 0x16a34a : 0xd97706);
        m.emissive.setHex(sim.cncKw > 20 ? 0x16a34a : 0xd97706);
        m.emissiveIntensity = sim.cncKw > 20 ? 1.0 : 0.25;
      });

      // 6b. Non-Eco Legacy HFO / Coal Boiler smoke plume, firebox & hazard beacon
      flowPhase += dt;
      const boilerSmokeActive = sim.boilerActive && !sim.boilerRetrofitPreview;
      const boilerEmberMat = built.dynamicParts.boilerEmberMesh.material as THREE.MeshStandardMaterial;
      const boilerBeaconMat = built.dynamicParts.boilerStatusBeacon.material as THREE.MeshStandardMaterial;
      if (sim.boilerRetrofitPreview) {
        boilerEmberMat.color.setHex(0x16a34a);
        boilerEmberMat.emissive.setHex(0x16a34a);
        boilerEmberMat.emissiveIntensity = 0.75;
        boilerBeaconMat.color.setHex(0x16a34a);
        boilerBeaconMat.emissive.setHex(0x16a34a);
        boilerBeaconMat.emissiveIntensity = 1.0;
      } else if (sim.boilerActive) {
        boilerEmberMat.color.setHex(0xf97316);
        boilerEmberMat.emissive.setHex(0xdc2626);
        boilerEmberMat.emissiveIntensity = 1.9 + Math.sin(flowPhase * 5.0) * 0.35;
        boilerBeaconMat.color.setHex(0xdc2626);
        boilerBeaconMat.emissive.setHex(0xdc2626);
        boilerBeaconMat.emissiveIntensity = 1.15 + Math.sin(flowPhase * 6.0) * 0.35;
      } else {
        boilerEmberMat.color.setHex(0x475569);
        boilerEmberMat.emissive.setHex(0x1e293b);
        boilerEmberMat.emissiveIntensity = 0.15;
        boilerBeaconMat.color.setHex(0x64748b);
        boilerBeaconMat.emissive.setHex(0x000000);
        boilerBeaconMat.emissiveIntensity = 0;
      }

      const puffCount = built.dynamicParts.boilerSmokePuffs.length;
      built.dynamicParts.boilerSmokePuffs.forEach((puff, idx) => {
        puff.visible = boilerSmokeActive;
        if (!boilerSmokeActive) return;
        const cycle = ((flowPhase * 0.36 + idx / puffCount) % 1 + 1) % 1;
        puff.position.set(
          1.75 + Math.sin(cycle * Math.PI * 2 + idx) * 0.18 + cycle * 0.4,
          7.7 + cycle * 3.8,
          -0.75 + cycle * 0.32,
        );
        const s = 0.62 + cycle * 1.15;
        puff.scale.setScalar(s);
        puff.rotation.y = flowPhase * 0.7 + idx;
      });

      // 7. Selection & Hover rings
      const selId = selectedRef.current;
      const curHovered = hoveredRef.current;
      if (selId && built.assetGroups[selId]) {
        const grp = built.assetGroups[selId];
        built.selectionRing.visible = true;
        built.selectionRing.position.set(grp.position.x, 0.27, grp.position.z);
      } else {
        built.selectionRing.visible = false;
      }

      if (curHovered && curHovered !== selId && built.assetGroups[curHovered]) {
        const grp = built.assetGroups[curHovered];
        built.hoverRing.visible = true;
        built.hoverRing.position.set(grp.position.x, 0.25, grp.position.z);
      } else {
        built.hoverRing.visible = false;
      }

      // 8. Live Electricity Flow Particles along conduits
      built.flowChannels.forEach((ch) => {
        let activeFlowKw = 0;
        let reverseDirection = false;

        switch (ch.id) {
          case 'solar':
            activeFlowKw = sim.solarKw;
            break;
          case 'grid':
            if (sim.gridAvailable) {
              if (sim.gridImportKw > 2) {
                activeFlowKw = sim.gridImportKw;
                reverseDirection = false;
              } else if (sim.solarExportKw > 2) {
                activeFlowKw = sim.solarExportKw;
                reverseDirection = true; // Export back to grid!
              }
            }
            break;
          case 'bess':
            if (sim.bessPowerKw < -2) {
              // Charging: PCC -> BESS (curve starts at BESS -> PCC, so reverse!)
              activeFlowKw = Math.abs(sim.bessPowerKw);
              reverseDirection = true;
            } else if (sim.bessPowerKw > 2) {
              // Discharging: BESS -> PCC
              activeFlowKw = sim.bessPowerKw;
              reverseDirection = false;
            }
            break;
          case 'dg':
            activeFlowKw = sim.dgOutputKw;
            break;
          case 'load_furnace':
            activeFlowKw = sim.furnaceKw;
            break;
          case 'load_cnc':
            activeFlowKw = sim.cncKw;
            break;
          case 'load_compressors':
            activeFlowKw = sim.compressorsKw;
            break;
          case 'load_ev':
            activeFlowKw = sim.evKw;
            break;
          case 'load_cooling':
            activeFlowKw = sim.coolingKw;
            break;
        }

        const isFlowing = activeFlowKw > 3;
        const pipeMat = ch.pipeMesh.material as THREE.MeshStandardMaterial;
        pipeMat.opacity = isFlowing ? 0.84 : 0.26;

        const speed = 0.24 + Math.min(0.65, activeFlowKw / 340);
        const pScale = 0.85 + Math.min(0.45, activeFlowKw / 400);
        const count = ch.particles.length;

        for (let i = 0; i < count; i++) {
          const p = ch.particles[i];
          p.visible = isFlowing;
          if (!isFlowing) continue;
          let t = ((flowPhase * speed + i / count) % 1 + 1) % 1;
          if (reverseDirection) t = 1 - t;
          ch.curve.getPointAt(t, _vec3A);
          p.position.copy(_vec3A);
          p.scale.setScalar(pScale);
        }
      });

      // 9. Smooth exponential camera transition
      if (camTransitionRef.current.active) {
        const { pos, target } = camTransitionRef.current;
        _targetPos.set(pos[0], pos[1], pos[2]);
        _targetLook.set(target[0], target[1], target[2]);
        const alpha = 1 - Math.exp(-5.5 * Math.min(dt, 0.1));
        camera.position.lerp(_targetPos, alpha);
        controls.target.lerp(_targetLook, alpha);
        if (camera.position.distanceTo(_targetPos) < 0.12 && controls.target.distanceTo(_targetLook) < 0.08) {
          camTransitionRef.current.active = false;
        }
      }
      // 10. Project 3D asset anchors to HTML label pins & hover popover (zero React setState)
      const viewW = container?.clientWidth || width;
      const viewH = container?.clientHeight || height;
      const labelsEnabled = showLabelsRef.current;

      (Object.keys(built.labelAnchors) as AssetId[]).forEach((id) => {
        const el = labelRefs.current[id];
        if (!el) return;
        if (!labelsEnabled) {
          el.style.opacity = '0';
          el.style.pointerEvents = 'none';
          return;
        }
        _projVec.copy(built.labelAnchors[id]).project(camera);
        const inFront = _projVec.z >= -1 && _projVec.z <= 1;
        const sx = (_projVec.x * 0.5 + 0.5) * viewW;
        const sy = (-_projVec.y * 0.5 + 0.5) * viewH;
        const inBounds = sx > 28 && sx < viewW - 28 && sy > 52 && sy < viewH - 68;
        if (inFront && inBounds) {
          const clampedLabelX = THREE.MathUtils.clamp(sx, 64, viewW - 76);
          el.style.transform = `translate3d(${clampedLabelX.toFixed(1)}px, ${sy.toFixed(1)}px, 0) translate(-50%, -100%)`;
          el.style.opacity = '1';
          el.style.pointerEvents = 'auto';
        } else {
          el.style.opacity = '0';
          el.style.pointerEvents = 'none';
        }
      });

      const popEl = popoverRef.current;
      if (popEl && curHovered && built.labelAnchors[curHovered]) {
        _projVec.copy(built.labelAnchors[curHovered]).project(camera);
        if (_projVec.z >= -1 && _projVec.z <= 1) {
          const rawX = (_projVec.x * 0.5 + 0.5) * viewW;
          const rawY = (-_projVec.y * 0.5 + 0.5) * viewH - (labelsEnabled ? 24 : 8);
          const clampedX = THREE.MathUtils.clamp(rawX, 112, viewW - 112);
          const clampedY = THREE.MathUtils.clamp(rawY, 128, viewH - 72);
          popEl.style.transform = `translate3d(${clampedX.toFixed(1)}px, ${clampedY.toFixed(1)}px, 0) translate(-50%, -100%)`;
          popEl.style.opacity = '1';
        } else {
          popEl.style.opacity = '0';
        }
      } else if (popEl) {
        popEl.style.opacity = '0';
      }
    }

    let isInViewport = true;
    const io = new IntersectionObserver(
      (entries) => {
        isInViewport = entries[0]?.isIntersecting ?? true;
      },
      { threshold: 0.05 },
    );
    io.observe(container);

    let lastRenderTime = 0;

    function tick() {
      if (disposed) return;

      if (isSoftwareGl) {
        afterDraw(tick);
      } else {
        frameId = requestAnimationFrame(tick);
      }

      if (document.hidden || !isInViewport) return;

      const now = performance.now();
      if (now - lastRenderTime < minFrameMs - 1) return;
      lastRenderTime = now;

      const dt = Math.min((now - lastTime) / 1000, 0.15);
      lastTime = now;

      updateSceneFromSim(dt);
      controls.update();
      renderer.render(scene, camera);
    }

    tick();

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      io.disconnect();
      resizeObserver.disconnect();
      controls.removeEventListener('start', handleControlsStart);
      controls.dispose();
      renderer.domElement.removeEventListener('webglcontextlost', handleContextLost);
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('pointerup', onPointerUp);
      renderer.domElement.removeEventListener('pointermove', onPointerMove);
      renderer.domElement.removeEventListener('pointerleave', onPointerLeave);
      built.dispose();
      renderer.dispose();
      if (renderer.domElement.parentElement === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, [quality]);

  const viewportHeightClass = isExpanded ? 'h-[720px] xl:h-[760px]' : 'h-[620px] xl:h-[660px]';

  if (webglUnavailable) {
    return (
      <div
        className={`flex ${viewportHeightClass} w-full items-center justify-center rounded-xl border border-slate-200 bg-slate-100 p-8 text-center`}
      >
        <div>
          <p className="font-display text-lg font-semibold text-slate-900">
            3D Viewport Unavailable in Current Browser Context
          </p>
          <p className="mt-1 text-sm text-slate-600">
            All energy optimisation, tariff modelling, and grid resilience controls remain fully operational.
          </p>
        </div>
      </div>
    );
  }

  const hoveredAsset = hoveredAssetId ? assets.find((a) => a.id === hoveredAssetId) ?? null : null;
  const hoveredAccent = hoveredAsset ? getStatusAccent(hoveredAsset.status) : null;
  const hoveredLoadPct =
    hoveredAsset && hoveredAsset.ratedKw > 0
      ? Math.min(100, Math.round((hoveredAsset.currentKw / hoveredAsset.ratedKw) * 100))
      : 0;

  const hoveredEmissionInfo = (() => {
    if (!hoveredAsset) return null;
    const CEA_FACTOR = 0.71;
    const DG_FACTOR = 0.84;
    const totalSupply =
      snapshot.solarKw +
      snapshot.gridImportKw +
      snapshot.dgOutputKw +
      Math.max(0, snapshot.bessPowerKw);
    const fossilIntensity =
      totalSupply > 0
        ? (snapshot.gridImportKw * CEA_FACTOR + snapshot.dgOutputKw * DG_FACTOR) / totalSupply
        : 0;
    const solarShare = totalSupply > 0 ? snapshot.solarKw / totalSupply : 0;

    if (hoveredAsset.id === 'rooftop_solar') {
      const avoided = (snapshot.solarKw * CEA_FACTOR).toFixed(1);
      return {
        primary: '0.0 kg CO₂/h · Zero Direct Emissions',
        primaryClass: 'text-emerald-300',
        secondary: `🌿 Offsetting ${avoided} kg CO₂/h (CEA v21.0)`,
        secondaryClass: 'text-emerald-200',
      };
    }
    if (hoveredAsset.id === 'bess') {
      const absKw = Math.abs(hoveredAsset.currentKw);
      const avoided = (absKw * CEA_FACTOR).toFixed(1);
      return {
        primary: '0.0 kg CO₂/h · Clean LFP Storage',
        primaryClass: 'text-emerald-300',
        secondary:
          snapshot.bessPowerKw > 0
            ? `🌿 Shaving ~${avoided} kg CO₂/h peak grid`
            : snapshot.bessPowerKw < 0
              ? '⚡ Absorbing surplus / off-peak power'
              : 'Standby · Zero tailpipe emissions',
        secondaryClass: 'text-sky-300',
      };
    }
    if (hoveredAsset.id === 'grid_substation') {
      const co2 = (snapshot.gridImportKw * CEA_FACTOR).toFixed(1);
      return {
        primary: `CO₂: ${co2} kg/h (${snapshot.gridImportKw} kW import)`,
        primaryClass: snapshot.gridImportKw > 0 ? 'text-amber-300' : 'text-emerald-300',
        secondary: 'CEA v21.0 Grid Factor: 0.710 kg CO₂/kWh',
        secondaryClass: 'text-slate-300',
      };
    }
    if (hoveredAsset.id === 'legacy_boiler') {
      if (snapshot.boilerRetrofitPreview) {
        const hpKw = Math.round(hoveredAsset.ratedKw / 3.4);
        const co2 = (hpKw * fossilIntensity).toFixed(1);
        return {
          primary: `CO₂: ${co2} kg/h · Zero SO₂ / PM₂.₅`,
          primaryClass: 'text-emerald-300',
          secondary: '🌿 Electric Heat Pump Retrofit (-82% CO₂)',
          secondaryClass: 'text-emerald-200',
        };
      }
      return {
        primary:
          hoveredAsset.currentKw > 0
            ? 'CO₂ 138 kg/h · SO₂ 1.42 kg/h · NOₓ · PM₂.₅'
            : '0.0 kg/h (Boiler Off) · 138 kg/h when firing',
        primaryClass: 'text-red-300',
        secondary: '↳ Replace: Solar Heat Pump + Induction Boiler',
        secondaryClass: 'text-emerald-300',
      };
    }
    if (hoveredAsset.id === 'dg_backup') {
      const co2 = (snapshot.dgOutputKw * DG_FACTOR).toFixed(1);
      return {
        primary:
          snapshot.dgOutputKw > 0
            ? `CO₂: ${co2} kg/h · NOₓ · Diesel Soot`
            : '0.0 kg/h (Standby) · 0.84 kg CO₂/kWh active',
        primaryClass: snapshot.dgOutputKw > 0 ? 'text-red-300' : 'text-amber-300',
        secondary: '↳ Replace: 1 MWh BESS + Green H₂',
        secondaryClass: 'text-emerald-300',
      };
    }

    // Industrial load machines (Furnace, CNC, Compressors, Cooling, EV Bay)
    const co2 = (hoveredAsset.currentKw * fossilIntensity).toFixed(1);
    const solarOffset = (hoveredAsset.currentKw * solarShare * CEA_FACTOR).toFixed(1);
    return {
      primary:
        hoveredAsset.currentKw > 0
          ? `CO₂: ${co2} kg/h (Scope 2 grid share)`
          : '0.0 kg CO₂/h (Idle / Shed)',
      primaryClass:
        hoveredAsset.currentKw === 0 || Number(co2) === 0 ? 'text-emerald-300' : 'text-amber-300',
      secondary:
        hoveredAsset.currentKw > 0 && Number(solarOffset) > 0
          ? `🌿 ${solarOffset} kg CO₂/h offset by Solar PV`
          : 'Green-Earth Target: Shift load to Solar 09–17h',
      secondaryClass: Number(solarOffset) > 0 ? 'text-emerald-200' : 'text-slate-300',
    };
  })();

  return (
    <div
      className={`relative ${viewportHeightClass} w-full overflow-hidden rounded-xl border border-slate-200 bg-[#DDE5EE]`}
      data-testid="factory-3d-viewport"
      data-hour={hour}
      data-scenario={snapshot.scenarioId}
      data-expanded={isExpanded ? 'true' : 'false'}
    >
      {/* Dedicated WebGL Mount Container */}
      <div ref={mountRef} className="h-full w-full" aria-label="Interactive 3D Factory Digital Twin" />

      {/* Projected 3D Telemetry Labels on Assets (solid surfaces, zero backdrop-blur) */}
      <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-label="3D Asset Telemetry Labels">
        {assets.map((asset) => {
          const isSelected = asset.id === selectedAssetId;
          const isHovered = asset.id === hoveredAssetId;
          const isPolluter = asset.id === 'legacy_boiler' && !snapshot.boilerRetrofitPreview;
          const accent = getStatusAccent(asset.status);
          const metricText =
            asset.id === 'bess'
              ? `${snapshot.bessSocPct}% · ${asset.currentKw} kW`
              : asset.id === 'legacy_boiler'
                ? snapshot.boilerRetrofitPreview
                  ? 'Clean HP · 0 SO₂'
                  : snapshot.boilerActive
                    ? '138 kg CO₂/h'
                    : 'Non-Eco · Stdby'
                : `${asset.currentKw} kW`;

          return (
            <button
              key={asset.id}
              ref={(el) => {
                labelRefs.current[asset.id] = el;
              }}
              type="button"
              data-testid={`twin-3d-label-${asset.id}`}
              aria-label={`${asset.shortName}: ${metricText}, ${asset.status}`}
              onClick={() => onSelectAsset(asset.id)}
              onMouseEnter={() => {
                hoveredRef.current = asset.id;
                setHoveredAssetId(asset.id);
              }}
              onMouseLeave={() => {
                if (hoveredRef.current === asset.id) {
                  hoveredRef.current = null;
                  setHoveredAssetId(null);
                }
              }}
              style={{ opacity: 0, left: 0, top: 0 }}
              className={`absolute flex flex-col items-center transition-opacity duration-150 ${
                isHovered || isSelected ? 'z-20' : 'z-[5]'
              }`}
            >
              <span
                className={`flex items-center gap-1 rounded border px-1.5 py-[2px] text-left shadow-sm transition-colors ${
                  isSelected
                    ? 'border-[#4ADE80] bg-[#0B1526] text-white ring-1 ring-[#4ADE80]/60'
                    : isHovered
                      ? 'border-white bg-[#0B1526] text-white shadow-md'
                      : isPolluter
                        ? 'border-red-500/80 bg-[#1B0D12]/95 text-red-50 hover:border-red-400'
                        : 'border-slate-700/90 bg-[#0F172A]/92 text-slate-100 hover:border-slate-400'
                }`}
              >
                <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${accent.dotClass}`} />
                <span className="whitespace-nowrap text-[9px] font-semibold leading-none tracking-tight">
                  {SHORT_3D_LABELS[asset.id]}
                </span>
                <span
                  className={`whitespace-nowrap font-mono text-[9px] font-semibold leading-none tabular-nums ${accent.metricTextClass}`}
                >
                  {metricText}
                </span>
              </span>
              <span
                className={`h-1.5 w-0.5 ${
                  isSelected
                    ? 'bg-[#4ADE80]'
                    : isHovered
                      ? 'bg-white'
                      : isPolluter
                        ? 'bg-red-500'
                        : 'bg-[#0F172A]/85'
                }`}
              />
            </button>
          );
        })}

        {/* Compact High-Contrast Tooltip Over Hovered 3D Asset */}
        <div
          ref={popoverRef}
          data-testid="twin-hover-popover"
          role="status"
          aria-live="polite"
          style={{ opacity: 0, left: 0, top: 0 }}
          className={`pointer-events-none absolute z-30 w-[216px] rounded-md border bg-[#0B1526] px-2.5 py-1.5 text-white shadow-xl transition-opacity duration-150 ${
            hoveredAsset?.environmentalImpact ? 'border-red-500/70' : 'border-slate-700'
          }`}
        >
          {hoveredAsset && hoveredAccent && (
            <div>
              <div className="flex items-center justify-between gap-1">
                <span className="truncate font-display text-[10.5px] font-semibold leading-tight text-white">
                  {hoveredAsset.shortName}
                </span>
                <span
                  className={`shrink-0 rounded border px-1 py-[1px] text-[8.5px] font-semibold leading-none ${hoveredAccent.badgeClass}`}
                >
                  {hoveredAccent.shortTag}
                </span>
              </div>

              <div className="mt-1 flex items-center justify-between gap-1 text-[9.5px] tabular-nums">
                <span className={`font-mono font-semibold ${hoveredAccent.metricTextClass}`}>
                  {hoveredAsset.id === 'bess'
                    ? `${hoveredAsset.currentKw} kW · ${snapshot.bessSocPct}%`
                    : hoveredAsset.id === 'legacy_boiler'
                      ? `${hoveredAsset.currentKw} kWth Thermal`
                      : `${hoveredAsset.currentKw}/${hoveredAsset.ratedKw} kW`}
                </span>
                <span className="font-mono text-slate-300">
                  ₹{hoveredAsset.hourlyCostInr.toLocaleString('en-IN')}/hr
                </span>
              </div>

              <div className="mt-1 h-[3px] w-full overflow-hidden rounded-full bg-slate-800">
                <div
                  className={`h-full rounded-full ${hoveredAccent.barClass}`}
                  style={{
                    width: `${hoveredAsset.id === 'bess' ? snapshot.bessSocPct : hoveredLoadPct}%`,
                  }}
                />
              </div>

              {hoveredEmissionInfo && (
                <div className="mt-1.5 space-y-0.5 border-t border-slate-700/90 pt-1 text-[9px] leading-snug">
                  <div className={`font-semibold ${hoveredEmissionInfo.primaryClass}`}>
                    {hoveredEmissionInfo.primary}
                  </div>
                  <div className={`font-medium ${hoveredEmissionInfo.secondaryClass}`}>
                    {hoveredEmissionInfo.secondary}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Top-Left Minimal Legend & Live Flow Key (solid background, zero backdrop-blur) */}
      <div className="pointer-events-none absolute left-4 top-4 z-10 rounded-lg border border-slate-200/90 bg-white/95 px-3.5 py-2.5 shadow-sm">
        <div className="text-xs font-semibold text-slate-900">
          Indore–Pithampur Sector III · 3D Digital Twin
        </div>
        <div className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] font-medium text-slate-700">
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block h-2.5 w-2.5 rounded-sm bg-[#16A34A]" />
            Solar PV ({snapshot.solarKw} kW)
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block h-2.5 w-2.5 rounded-sm bg-[#D97706]" />
            {snapshot.gridAvailable ? `11 kV Grid (${snapshot.gridImportKw} kW)` : 'Grid Offline'}
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block h-2.5 w-2.5 rounded-sm bg-[#2563EB]" />
            BESS ({snapshot.bessSocPct}%)
          </span>
          {snapshot.dgOutputKw > 0 && (
            <span className="inline-flex items-center gap-1.5">
              <span className="inline-block h-2.5 w-2.5 rounded-sm bg-[#DC2626]" />
              DG Backup ({snapshot.dgOutputKw} kW)
            </span>
          )}
          <span className="inline-flex items-center gap-1.5">
            <span
              className={`inline-block h-2.5 w-2.5 rounded-sm ${
                snapshot.boilerRetrofitPreview ? 'bg-[#16A34A]' : 'bg-[#DC2626]'
              }`}
            />
            {snapshot.boilerRetrofitPreview
              ? 'Heat Pump Retrofit (0 SO₂)'
              : snapshot.boilerActive
                ? 'HFO Boiler (138 kg CO₂/h)'
                : 'HFO Boiler (Idle)'}
          </span>
        </div>
      </div>

      {/* Top-Right Viewport Expand Toggle (solid surface) */}
      {onToggleExpand && (
        <button
          type="button"
          data-testid="twin-expand-btn"
          onClick={onToggleExpand}
          aria-label={isExpanded ? 'Compact 3D canvas' : 'Expand 3D canvas'}
          className="absolute right-4 top-4 z-20 inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 shadow-sm hover:bg-slate-50"
        >
          {isExpanded ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
          <span>{isExpanded ? 'Side Inspector' : 'Expand 3D Floor'}</span>
        </button>
      )}

      {/* Collapsible Bottom Control Dock (No backdrop-blur over WebGL) */}
      <div className="pointer-events-none absolute inset-x-3 bottom-3 z-20 flex justify-center">
        <div
          className="pointer-events-auto w-full max-w-[960px] transition-transform duration-200"
          style={{
            transform: dockExpanded ? 'translateY(0)' : 'translateY(calc(100% - 30px))',
          }}
        >
          <div className="flex justify-center">
            <button
              type="button"
              onClick={() => setDockExpanded((v) => !v)}
              className="inline-flex items-center gap-1.5 rounded-t-lg border border-b-0 border-slate-200 bg-white px-3 py-1 text-xs font-medium text-slate-700 shadow-sm hover:bg-slate-50"
            >
              {dockExpanded ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronUp className="h-3.5 w-3.5" />}
              {dockExpanded ? 'Hide 3D Controls' : 'Show 3D Controls'}
            </button>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 shadow-md">
            {/* Simulation Time Scrubber */}
            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={onTogglePlay}
                aria-label={isPlaying ? 'Pause simulation clock' : 'Play simulation clock'}
                className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-slate-200 bg-slate-50 text-slate-800 hover:bg-slate-100"
              >
                {isPlaying ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
              </button>
              <div className="flex flex-col">
                <div className="flex items-center justify-between gap-3 text-[11px] font-medium text-slate-600">
                  <span>Time of Day</span>
                  <span className="font-mono font-semibold text-slate-900 tabular-nums">
                    {String(hour).padStart(2, '0')}:00 IST
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={23}
                  step={1}
                  value={hour}
                  aria-label="Simulation hour of day"
                  onChange={(e) => onChangeHour(Number(e.target.value))}
                  className="urja-slider mt-1 w-32 sm:w-40"
                />
              </div>
            </div>

            {/* Camera Presets + 3D Labels Toggle */}
            <div className="flex flex-wrap items-center gap-1 rounded-lg bg-slate-100 p-1">
              {CAMERA_PRESETS.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => {
                    setActivePreset(preset.id);
                    triggerCameraGoal(preset.position, preset.target);
                  }}
                  className={`whitespace-nowrap shrink-0 rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                    activePreset === preset.id
                      ? 'bg-[#0B1526] text-white'
                      : 'text-slate-700 hover:bg-white hover:text-slate-900'
                  }`}
                >
                  {preset.label}
                </button>
              ))}
              <button
                type="button"
                onClick={() => setShowLabels((v) => !v)}
                aria-pressed={showLabels}
                aria-label={showLabels ? 'Hide 3D asset labels' : 'Show 3D asset labels'}
                className={`inline-flex items-center gap-1 whitespace-nowrap shrink-0 rounded-md px-2 py-1 text-xs font-medium transition-colors ${
                  showLabels
                    ? 'bg-emerald-50 text-[#15803D]'
                    : 'text-slate-600 hover:bg-white hover:text-slate-900'
                }`}
              >
                {showLabels ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
                <span>Labels</span>
              </button>
              <button
                type="button"
                onClick={() =>
                  setQuality((q) => (q === 'eco' ? 'balanced' : q === 'balanced' ? 'high' : 'eco'))
                }
                aria-label={`Switch 3D quality mode (current: ${quality})`}
                title="Cycle 3D Graphics Quality: Eco (best battery/mobile) → Balanced → High"
                className={`inline-flex items-center gap-1 whitespace-nowrap shrink-0 rounded-md px-2 py-1 text-xs font-medium transition-colors ${
                  quality === 'eco'
                    ? 'bg-emerald-50 text-[#15803D]'
                    : quality === 'high'
                      ? 'bg-blue-50 text-[#2563EB]'
                      : 'text-slate-600 hover:bg-white hover:text-slate-900'
                }`}
              >
                <Gauge className="h-3.5 w-3.5" />
                <span className="capitalize">{quality}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setActivePreset('overview');
                  triggerCameraGoal(CAMERA_PRESETS[0].position, CAMERA_PRESETS[0].target);
                }}
                aria-label="Reset camera to overview"
                className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-slate-600 hover:bg-white hover:text-slate-900"
              >
                <RotateCcw className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
