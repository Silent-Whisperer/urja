import * as THREE from 'three';
import type { AssetId } from '../simulation/types';

export interface FlowChannel {
  id:
    | 'solar'
    | 'grid'
    | 'bess'
    | 'dg'
    | 'load_furnace'
    | 'load_cnc'
    | 'load_compressors'
    | 'load_ev'
    | 'load_cooling';
  curve: THREE.CatmullRomCurve3;
  pipeMesh: THREE.Mesh;
  particles: THREE.Mesh[];
  colorHex: number;
  baseRadius: number;
}

export interface BuiltFactoryScene {
  assetGroups: Record<AssetId, THREE.Group>;
  labelAnchors: Record<AssetId, THREE.Vector3>;
  interactables: THREE.Object3D[];
  selectionRing: THREE.Mesh;
  hoverRing: THREE.Mesh;
  flowChannels: FlowChannel[];
  dynamicParts: {
    furnaceMoltenMesh: THREE.Mesh;
    furnaceLight: THREE.PointLight;
    coolingFanGroup: THREE.Group;
    bessSocFillMesh: THREE.Mesh;
    bessStatusBeacon: THREE.Mesh;
    dgStatusBeacon: THREE.Mesh;
    gridStatusBeacon: THREE.Mesh;
    evBeacon: THREE.Mesh;
    cncBeacons: THREE.Mesh[];
    solarPanelsMat: THREE.MeshStandardMaterial;
    boilerSmokePuffs: THREE.Mesh[];
    boilerEmberMesh: THREE.Mesh;
    boilerStatusBeacon: THREE.Mesh;
  };
  dispose: () => void;
}

function createSolarCellTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#0c2340';
  ctx.fillRect(0, 0, 512, 512);

  // Half-cut monocrystalline cell grid
  ctx.strokeStyle = '#3874ad';
  ctx.lineWidth = 2;
  const cols = 6;
  const rows = 12;
  for (let c = 0; c <= cols; c++) {
    const x = (c / cols) * 512;
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, 512);
    ctx.stroke();
  }
  for (let r = 0; r <= rows; r++) {
    const y = (r / rows) * 512;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(512, y);
    ctx.stroke();
  }

  // Fine silver busbars
  ctx.strokeStyle = '#9ec2e6';
  ctx.lineWidth = 1;
  for (let c = 0; c < cols; c++) {
    const x1 = ((c + 0.33) / cols) * 512;
    const x2 = ((c + 0.66) / cols) * 512;
    ctx.beginPath();
    ctx.moveTo(x1, 0);
    ctx.lineTo(x1, 512);
    ctx.moveTo(x2, 0);
    ctx.lineTo(x2, 512);
    ctx.stroke();
  }

  // Aluminum outer frame highlight
  ctx.strokeStyle = '#cbd5e1';
  ctx.lineWidth = 10;
  ctx.strokeRect(5, 5, 502, 502);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 1);
  return tex;
}

function createIndustrialFloorTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 1024;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#d1d8e0';
  ctx.fillRect(0, 0, 1024, 1024);

  // Concrete expansion joints
  ctx.strokeStyle = '#b4becb';
  ctx.lineWidth = 2;
  for (let i = 0; i <= 16; i++) {
    const p = (i / 16) * 1024;
    ctx.beginPath();
    ctx.moveTo(p, 0);
    ctx.lineTo(p, 1024);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, p);
    ctx.lineTo(1024, p);
    ctx.stroke();
  }

  // Yellow safety perimeter & bay aisle lanes
  ctx.strokeStyle = '#d97706';
  ctx.lineWidth = 8;
  ctx.strokeRect(42, 42, 940, 940);

  ctx.strokeStyle = '#e2a336';
  ctx.lineWidth = 5;
  ctx.setLineDash([18, 12]);
  ctx.strokeRect(42, 460, 940, 4);
  ctx.strokeRect(390, 42, 4, 940);
  ctx.setLineDash([]);

  // Foundry Bay 1 thermal hazard hatch border
  ctx.fillStyle = 'rgba(217, 119, 6, 0.08)';
  ctx.fillRect(85, 510, 270, 410);
  ctx.strokeStyle = '#d97706';
  ctx.lineWidth = 4;
  ctx.strokeRect(85, 510, 270, 410);

  // Subtle concrete aggregate specks
  ctx.fillStyle = 'rgba(15, 23, 42, 0.04)';
  for (let i = 0; i < 2000; i++) {
    const x = (i * 73) % 1024;
    const y = (i * 137) % 1024;
    ctx.fillRect(x, y, 2, 2);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createCorrugatedBumpTexture(repeatsX = 8, repeatsY = 2): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 64;
  const ctx = canvas.getContext('2d')!;
  for (let x = 0; x < 256; x++) {
    const v = Math.round(128 + Math.sin((x / 256) * Math.PI * 16) * 95);
    ctx.fillStyle = `rgb(${v},${v},${v})`;
    ctx.fillRect(x, 0, 1, 64);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatsX, repeatsY);
  return tex;
}

function createAsphaltBumpTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#808080';
  ctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 2200; i++) {
    const v = 100 + ((i * 29) % 50);
    ctx.fillStyle = `rgb(${v},${v},${v})`;
    ctx.fillRect((i * 53) % 256, (i * 97) % 256, 2, 2);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(18, 18);
  return tex;
}

function createCncScreenTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 96;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(0, 0, 128, 96);
  ctx.fillStyle = '#16a34a';
  ctx.fillRect(6, 6, 116, 14);
  ctx.fillStyle = '#38bdf8';
  ctx.fillRect(8, 28, 70, 8);
  ctx.fillRect(8, 42, 54, 8);
  ctx.fillStyle = '#94a3b8';
  ctx.fillRect(8, 56, 88, 6);
  ctx.fillRect(8, 68, 64, 6);
  ctx.strokeStyle = '#334155';
  ctx.strokeRect(86, 28, 34, 48);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function tagAssetGroup(group: THREE.Group, assetId: AssetId, interactables: THREE.Object3D[]) {
  group.userData.assetId = assetId;
  group.traverse((child) => {
    child.userData.assetId = assetId;
    if ((child as THREE.Mesh).isMesh) {
      child.castShadow = true;
      child.receiveShadow = true;
      interactables.push(child);
    }
  });
}

export function buildFactoryScene(
  scene: THREE.Scene,
  maxAnisotropy: number,
): BuiltFactoryScene {
  const disposables: Array<{ dispose: () => void }> = [];
  const track = <T extends { dispose: () => void }>(item: T): T => {
    disposables.push(item);
    return item;
  };

  const interactables: THREE.Object3D[] = [];

  // Procedural Textures
  const solarTex = track(createSolarCellTexture());
  solarTex.anisotropy = maxAnisotropy;
  const floorTex = track(createIndustrialFloorTexture());
  floorTex.anisotropy = maxAnisotropy;
  const asphaltBump = track(createAsphaltBumpTexture());
  const roofCorrugationBump = track(createCorrugatedBumpTexture(12, 2));
  const containerRibBump = track(createCorrugatedBumpTexture(10, 1));
  const cncScreenTex = track(createCncScreenTexture());

  // Calibrated PBR Material Library
  const matGround = track(
    new THREE.MeshStandardMaterial({
      color: 0xc2cad4,
      roughness: 0.94,
      metalness: 0.03,
      bumpMap: asphaltBump,
      bumpScale: 0.04,
    }),
  );
  const matRoad = track(
    new THREE.MeshStandardMaterial({
      color: 0x394252,
      roughness: 0.86,
      metalness: 0.05,
      bumpMap: asphaltBump,
      bumpScale: 0.035,
    }),
  );
  const matConcretePad = track(
    new THREE.MeshStandardMaterial({ color: 0xb6c0cc, roughness: 0.86, metalness: 0.04 }),
  );
  const matCurb = track(
    new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.8, metalness: 0.05 }),
  );
  const matFactoryFloor = track(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: floorTex,
      roughness: 0.7,
      metalness: 0.08,
    }),
  );
  const matSteelDark = track(
    new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.36, metalness: 0.84 }),
  );
  const matSteelMid = track(
    new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.4, metalness: 0.74 }),
  );
  const matSteelLight = track(
    new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.28, metalness: 0.8 }),
  );
  const matRoofSheet = track(
    new THREE.MeshStandardMaterial({
      color: 0xdbe3ec,
      roughness: 0.42,
      metalness: 0.58,
      bumpMap: roofCorrugationBump,
      bumpScale: 0.05,
    }),
  );
  const matContainerWall = track(
    new THREE.MeshStandardMaterial({
      color: 0xe2e8f0,
      roughness: 0.48,
      metalness: 0.42,
      bumpMap: containerRibBump,
      bumpScale: 0.045,
    }),
  );
  const matNavyClad = track(
    new THREE.MeshStandardMaterial({
      color: 0x16243b,
      roughness: 0.5,
      metalness: 0.38,
      bumpMap: containerRibBump,
      bumpScale: 0.03,
    }),
  );
  const matCopper = track(
    new THREE.MeshStandardMaterial({ color: 0xc2590c, roughness: 0.22, metalness: 0.92 }),
  );
  const matSafetyAmber = track(
    new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.38, metalness: 0.28 }),
  );
  const matCraneYellow = track(
    new THREE.MeshStandardMaterial({ color: 0xeab308, roughness: 0.36, metalness: 0.35 }),
  );
  const matEcoGreen = track(
    new THREE.MeshStandardMaterial({ color: 0x15803d, roughness: 0.44, metalness: 0.24 }),
  );
  const matBluePipe = track(
    new THREE.MeshStandardMaterial({ color: 0x0284c7, roughness: 0.32, metalness: 0.52 }),
  );
  const matRedValve = track(
    new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.35, metalness: 0.4 }),
  );
  const matGlass = track(
    new THREE.MeshPhysicalMaterial({
      color: 0xdbeafe,
      roughness: 0.1,
      metalness: 0.1,
      transparent: true,
      opacity: 0.4,
    }),
  );
  const matCncScreen = track(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: cncScreenTex,
      emissive: 0x1e293b,
      emissiveIntensity: 0.45,
      roughness: 0.25,
    }),
  );
  const matSolar = track(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: solarTex,
      roughness: 0.2,
      metalness: 0.68,
      emissive: new THREE.Color(0x0b2545),
      emissiveIntensity: 0.15,
    }),
  );

  // =========================================================
  // 1. EXTENDED INDUSTRIAL CAMPUS, LOGISTICS ROAD & BOUNDARY
  // =========================================================
  const campusGround = new THREE.Mesh(track(new THREE.PlaneGeometry(224, 224)), matGround);
  campusGround.rotation.x = -Math.PI / 2;
  campusGround.position.y = -0.04;
  campusGround.receiveShadow = true;
  scene.add(campusGround);

  // Asphalt Logistics Road + Curbs (spans x in [-49, 49], z in [16.4, 22.8] — clear south of all pads)
  const mainRoad = new THREE.Mesh(track(new THREE.PlaneGeometry(98, 6.4)), matRoad);
  mainRoad.rotation.x = -Math.PI / 2;
  mainRoad.position.set(0, -0.02, 19.6);
  mainRoad.receiveShadow = true;
  scene.add(mainRoad);

  const curbGeo = track(new THREE.BoxGeometry(98, 0.14, 0.28));
  const curbNorth = new THREE.Mesh(curbGeo, matCurb);
  curbNorth.position.set(0, 0.05, 16.35);
  const curbSouth = new THREE.Mesh(curbGeo, matCurb);
  curbSouth.position.set(0, 0.05, 22.85);
  scene.add(curbNorth, curbSouth);

  // Road center dashed markings (InstancedMesh)
  const dashGeo = track(new THREE.PlaneGeometry(1.8, 0.16));
  const dashMat = track(new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.8 }));
  const dashCount = 23;
  const dashInst = new THREE.InstancedMesh(dashGeo, dashMat, dashCount);
  const dummy = new THREE.Object3D();
  for (let i = 0; i < dashCount; i++) {
    dummy.position.set(-44 + i * 4.0, -0.01, 19.6);
    dummy.rotation.set(-Math.PI / 2, 0, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    dashInst.setMatrixAt(i, dummy.matrix);
  }
  dashInst.computeBoundingSphere();
  scene.add(dashInst);

  // Perimeter Boundary Fence Posts (InstancedMesh) + Top Rails (zero decorative foliage)
  const fencePostGeo = track(new THREE.CylinderGeometry(0.06, 0.07, 1.85, 8));
  const fencePostsCoords: Array<[number, number]> = [];
  for (let x = -34.0; x <= 34.0; x += 2.43) {
    fencePostsCoords.push([x, -20.5]);
  }
  for (let z = -20.5; z <= 15.8; z += 2.59) {
    fencePostsCoords.push([-34.0, z]);
    fencePostsCoords.push([34.0, z]);
  }
  const fencePostInst = new THREE.InstancedMesh(fencePostGeo, matSteelMid, fencePostsCoords.length);
  fencePostsCoords.forEach(([fx, fz], idx) => {
    dummy.position.set(fx, 0.92, fz);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    fencePostInst.setMatrixAt(idx, dummy.matrix);
  });
  fencePostInst.computeBoundingSphere();
  scene.add(fencePostInst);

  const backRail = new THREE.Mesh(track(new THREE.BoxGeometry(68.2, 0.06, 0.06)), matSteelMid);
  backRail.position.set(0, 1.72, -20.5);
  const leftRail = new THREE.Mesh(track(new THREE.BoxGeometry(0.06, 0.06, 36.4)), matSteelMid);
  leftRail.position.set(-34.0, 1.72, -2.35);
  const rightRail = new THREE.Mesh(track(new THREE.BoxGeometry(0.06, 0.06, 36.4)), matSteelMid);
  rightRail.position.set(34.0, 1.72, -2.35);
  scene.add(backRail, leftRail, rightRail);

  // Main Logistics Gate Pillars along South Campus Entry
  const gatePillarGeo = track(new THREE.BoxGeometry(0.48, 2.2, 0.48));
  [-12.5, 8.5].forEach((gx) => {
    const pillar = new THREE.Mesh(gatePillarGeo, matSteelDark);
    pillar.position.set(gx, 1.1, 15.8);
    pillar.castShadow = true;
    const cap = new THREE.Mesh(track(new THREE.BoxGeometry(0.58, 0.14, 0.58)), matSafetyAmber);
    cap.position.set(gx, 2.24, 15.8);
    scene.add(pillar, cap);
  });

  // =========================================================
  // 2. SPACIOUS FACTORY HALL FLOOR, PATHWAY SEGMENTS & PORTAL FRAMES
  // =========================================================
  const factorySlab = new THREE.Mesh(track(new THREE.BoxGeometry(38.0, 0.22, 23.0)), matFactoryFloor);
  factorySlab.position.set(0, 0.09, -1.5);
  factorySlab.receiveShadow = true;
  scene.add(factorySlab);

  // Physical Floor Pathway Segments connecting major equipment clusters (Furnace <-> CNC <-> Compressors <-> Doors)
  const matPathway = track(new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.72, metalness: 0.12 }));
  const matPathStripe = track(new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.5, metalness: 0.15 }));
  const addPathwaySegment = (cx: number, cz: number, w: number, d: number, dir: 'x' | 'z', y = 0.208) => {
    const slab = new THREE.Mesh(track(new THREE.BoxGeometry(w, 0.025, d)), matPathway);
    slab.position.set(cx, y, cz);
    slab.receiveShadow = true;
    scene.add(slab);
    if (dir === 'x') {
      [-d / 2 + 0.08, d / 2 - 0.08].forEach((oz) => {
        const edge = new THREE.Mesh(track(new THREE.BoxGeometry(w, 0.032, 0.1)), matPathStripe);
        edge.position.set(cx, y + 0.004, cz + oz);
        scene.add(edge);
      });
    } else {
      [-w / 2 + 0.08, w / 2 - 0.08].forEach((ox) => {
        const edge = new THREE.Mesh(track(new THREE.BoxGeometry(0.1, 0.032, d)), matPathStripe);
        edge.position.set(cx + ox, y + 0.004, cz);
        scene.add(edge);
      });
    }
  };

  // Interior Plant Pathway Network:
  // 1) Main East-West Industrial Spine connecting Foundry Bay, CNC Bay & Compressor Bay
  addPathwaySegment(0, -1.8, 34.4, 2.0, 'x');
  // 2) Direct Foundry (Induction Furnace) <-> CNC Line Material Transfer Corridor
  addPathwaySegment(-7.3, 3.2, 6.2, 1.85, 'x');
  // 3) Direct CNC Line <-> Compressors Utility Corridor
  addPathwaySegment(7.6, 3.3, 6.4, 1.7, 'x');
  // 4) North-South Cross-Aisles connecting PCC Switchgear / Spine / South Yard Doors
  addPathwaySegment(-7.3, -1.2, 1.65, 20.6, 'z');
  addPathwaySegment(7.6, -1.2, 1.65, 20.6, 'z');
  // 5) Exterior Concrete Yard Apron Pathways to EV Bay, Cooling Yard, Legacy Boiler & DG Pad
  addPathwaySegment(-17.8, 11.4, 11.0, 1.6, 'x', 0.03);
  addPathwaySegment(-12.8, 10.7, 1.6, 3.0, 'z', 0.03);
  addPathwaySegment(21.2, 1.8, 4.4, 1.6, 'x', 0.03);
  addPathwaySegment(14.2, 10.6, 1.6, 2.8, 'z', 0.03);
  addPathwaySegment(20.2, 12.6, 9.2, 1.5, 'x', 0.03);

  // Steel I-Beam Portal Columns with Base Plates (6.4 m high spacious bays)
  const webGeo = track(new THREE.BoxGeometry(0.16, 6.4, 0.38));
  const flangeGeo = track(new THREE.BoxGeometry(0.38, 6.4, 0.09));
  const basePlateGeo = track(new THREE.BoxGeometry(0.58, 0.1, 0.58));
  const colCoords: Array<[number, number]> = [
    [-18.2, -12.4], [-9.1, -12.4], [0.0, -12.4], [9.1, -12.4], [18.2, -12.4],
    [-18.2, -4.5], [-9.1, -4.5], [18.2, -4.5],
    [-18.2, 2.5], [18.2, 2.5],
    [-18.2, 9.4], [18.2, 9.4],
  ];
  colCoords.forEach(([cx, cz]) => {
    const colGrp = new THREE.Group();
    colGrp.position.set(cx, 0.2, cz);

    const plate = new THREE.Mesh(basePlateGeo, matSteelMid);
    plate.position.y = 0.05;
    const web = new THREE.Mesh(webGeo, matSteelDark);
    web.position.y = 3.2;
    const f1 = new THREE.Mesh(flangeGeo, matSteelDark);
    f1.position.set(0, 3.2, 0.17);
    const f2 = new THREE.Mesh(flangeGeo, matSteelDark);
    f2.position.set(0, 3.2, -0.17);
    colGrp.add(plate, web, f1, f2);
    colGrp.traverse((o) => {
      if ((o as THREE.Mesh).isMesh) {
        o.castShadow = true;
        o.receiveShadow = true;
      }
    });
    scene.add(colGrp);
  });

  // Back Ribbed Cladding Wall + Ventilation Louver Banks
  const backWall = new THREE.Mesh(track(new THREE.BoxGeometry(36.8, 6.15, 0.28)), matNavyClad);
  backWall.position.set(0, 3.28, -12.7);
  backWall.castShadow = true;
  backWall.receiveShadow = true;
  scene.add(backWall);

  const louverGeo = track(new THREE.BoxGeometry(3.2, 0.84, 0.34));
  [-13.5, -4.5, 4.5, 13.5].forEach((lx) => {
    const louver = new THREE.Mesh(louverGeo, matSteelLight);
    louver.position.set(lx, 5.1, -12.7);
    scene.add(louver);
  });

  // Open-bay Roof Purlin Trusses + EOT Overhead Bridge Crane Rails
  const trussTopGeo = track(new THREE.BoxGeometry(0.26, 0.3, 22.2));
  const crossBeamGeo = track(new THREE.BoxGeometry(36.6, 0.24, 0.24));
  const craneRailGeo = track(new THREE.BoxGeometry(0.24, 0.34, 21.8));
  [-18.2, -9.1, 0.0, 9.1, 18.2].forEach((tx) => {
    const truss = new THREE.Mesh(trussTopGeo, matSteelMid);
    truss.position.set(tx, 6.52, -1.5);
    scene.add(truss);
  });
  [-4.5, 9.4].forEach((bz) => {
    const tieBeam = new THREE.Mesh(crossBeamGeo, matSteelMid);
    tieBeam.position.set(0, 6.48, bz);
    scene.add(tieBeam);
  });

  // Crane runway girders along Foundry Bay outer columns
  [-17.8, -9.4].forEach((gx) => {
    const girder = new THREE.Mesh(craneRailGeo, matCraneYellow);
    girder.position.set(gx, 5.15, -1.5);
    scene.add(girder);
  });

  // Overhead EOT Bridge Crane over Foundry Bay
  const craneBridge = new THREE.Group();
  craneBridge.position.set(-13.6, 5.45, -1.8);
  const beam1 = new THREE.Mesh(track(new THREE.BoxGeometry(8.5, 0.4, 0.26)), matCraneYellow);
  beam1.position.z = -0.35;
  const beam2 = new THREE.Mesh(track(new THREE.BoxGeometry(8.5, 0.4, 0.26)), matCraneYellow);
  beam2.position.z = 0.35;
  const trolley = new THREE.Mesh(track(new THREE.BoxGeometry(1.15, 0.44, 0.95)), matSteelDark);
  trolley.position.set(0.45, 0.24, 0);
  const cable = new THREE.Mesh(track(new THREE.CylinderGeometry(0.03, 0.03, 1.35, 8)), matSteelMid);
  cable.position.set(0.45, -0.58, 0);
  const hookBlock = new THREE.Mesh(track(new THREE.BoxGeometry(0.28, 0.32, 0.22)), matSafetyAmber);
  hookBlock.position.set(0.45, -1.32, 0);
  craneBridge.add(beam1, beam2, trolley, cable, hookBlock);
  scene.add(craneBridge);

  // Central PCC / LT Main Switchgear Panel (6-bay drawout lineup)
  const pccHub = new THREE.Group();
  pccHub.position.set(0, 0.2, -11.6);
  for (let b = 0; b < 6; b++) {
    const bx = -1.9 + b * 0.76;
    const bay = new THREE.Mesh(track(new THREE.BoxGeometry(0.72, 2.25, 0.94)), matSteelDark);
    bay.position.set(bx, 1.12, 0);
    const meter = new THREE.Mesh(track(new THREE.BoxGeometry(0.32, 0.24, 0.04)), matCncScreen);
    meter.position.set(bx, 1.72, 0.48);
    pccHub.add(bay, meter);
  }
  const pccHeader = new THREE.Mesh(track(new THREE.BoxGeometry(4.64, 0.2, 1.0)), matEcoGreen);
  pccHeader.position.y = 2.32;
  pccHub.add(pccHeader);
  scene.add(pccHub);

  // =========================================================
  // ASSET 1: ROOFTOP SOLAR PV ARRAY (Corrugated Deck + 30 Framed Banks + 4 Inverters)
  // =========================================================
  const rooftopSolar = new THREE.Group();
  rooftopSolar.position.set(0, 0, -7.2);

  const roofDeck = new THREE.Mesh(track(new THREE.BoxGeometry(37.0, 0.22, 11.4)), matRoofSheet);
  roofDeck.position.set(0, 6.65, 0);
  roofDeck.rotation.x = 0.08;
  rooftopSolar.add(roofDeck);

  const walkway = new THREE.Mesh(track(new THREE.BoxGeometry(36.0, 0.05, 0.6)), matSafetyAmber);
  walkway.position.set(0, 6.86, 4.9);
  rooftopSolar.add(walkway);

  // 3 rows × 10 framed Mono-PERC PV module banks
  const panelGeo = track(new THREE.BoxGeometry(3.15, 0.07, 2.22));
  const panelFrameGeo = track(new THREE.BoxGeometry(3.22, 0.05, 2.28));
  const standoffGeo = track(new THREE.BoxGeometry(0.12, 0.26, 0.12));
  for (let row = 0; row < 3; row++) {
    for (let col = 0; col < 10; col++) {
      const px = -15.75 + col * 3.5;
      const pz = -3.3 + row * 2.8;
      const py = 7.12 - row * 0.22;

      const s1 = new THREE.Mesh(standoffGeo, matSteelMid);
      s1.position.set(px - 1.1, py - 0.15, pz);
      const s2 = new THREE.Mesh(standoffGeo, matSteelMid);
      s2.position.set(px + 1.1, py - 0.15, pz);

      const frame = new THREE.Mesh(panelFrameGeo, matSteelLight);
      frame.position.set(px, py - 0.02, pz);
      frame.rotation.x = 0.24;

      const panel = new THREE.Mesh(panelGeo, matSolar);
      panel.position.set(px, py + 0.02, pz);
      panel.rotation.x = 0.24;
      rooftopSolar.add(s1, s2, frame, panel);
    }
  }

  // DC Combiner Boxes + 4 Finned String Inverters on North inner wall + AC drop conduits
  const invBodyGeo = track(new THREE.BoxGeometry(0.88, 1.24, 0.36));
  const invScreenGeo = track(new THREE.BoxGeometry(0.45, 0.28, 0.04));
  for (let i = 0; i < 4; i++) {
    const ix = -9.6 + i * 1.45;
    const inv = new THREE.Mesh(invBodyGeo, matEcoGreen);
    inv.position.set(ix, 2.65, -5.0);
    const disp = new THREE.Mesh(invScreenGeo, matCncScreen);
    disp.position.set(ix, 2.85, -4.8);
    const dcDrop = new THREE.Mesh(track(new THREE.CylinderGeometry(0.05, 0.05, 3.2, 8)), matSteelMid);
    dcDrop.position.set(ix, 4.8, -5.0);
    const acRiser = new THREE.Mesh(track(new THREE.CylinderGeometry(0.05, 0.05, 0.65, 8)), matEcoGreen);
    acRiser.position.set(ix, 1.75, -5.0);
    rooftopSolar.add(inv, disp, dcDrop, acRiser);
  }
  tagAssetGroup(rooftopSolar, 'rooftop_solar', interactables);
  scene.add(rooftopSolar);

  // =========================================================
  // ASSET 2: 11 kV MPPKVVCL HT SUBSTATION YARD
  // =========================================================
  const gridSubstation = new THREE.Group();
  gridSubstation.position.set(-26.5, 0, -14.8);

  const subPad = new THREE.Mesh(track(new THREE.BoxGeometry(7.2, 0.26, 6.6)), matConcretePad);
  subPad.position.y = 0.13;
  gridSubstation.add(subPad);

  // Oil-cooled 650 kVA Transformer + bolted lid + cooling radiator banks
  const xfmrTank = new THREE.Mesh(track(new THREE.BoxGeometry(2.35, 2.1, 1.65)), matSteelDark);
  xfmrTank.position.set(-0.6, 1.31, 0);
  const xfmrLid = new THREE.Mesh(track(new THREE.BoxGeometry(2.48, 0.12, 1.78)), matSteelMid);
  xfmrLid.position.set(-0.6, 2.42, 0);
  gridSubstation.add(xfmrTank, xfmrLid);

  const finGeo = track(new THREE.BoxGeometry(0.07, 1.65, 1.95));
  for (let f = -5; f <= 5; f++) {
    const fin = new THREE.Mesh(finGeo, matSteelMid);
    fin.position.set(-0.6 + f * 0.2, 1.25, 0);
    gridSubstation.add(fin);
  }

  // Conservator drum + mounting brackets + Buchholz pipe
  const conservator = new THREE.Mesh(track(new THREE.CylinderGeometry(0.32, 0.32, 1.65, 16)), matSteelLight);
  conservator.rotation.z = Math.PI / 2;
  conservator.position.set(-0.6, 2.9, -0.42);
  const buchholz = new THREE.Mesh(track(new THREE.CylinderGeometry(0.07, 0.07, 0.6, 8)), matSteelMid);
  buchholz.position.set(-0.6, 2.62, -0.2);
  buchholz.rotation.x = 0.5;
  gridSubstation.add(conservator, buchholz);

  // 3 LatheGeometry Ribbed Porcelain HV Bushings
  const bushingPts = [
    new THREE.Vector2(0.14, 0),
    new THREE.Vector2(0.14, 0.15),
    new THREE.Vector2(0.19, 0.22),
    new THREE.Vector2(0.11, 0.32),
    new THREE.Vector2(0.17, 0.42),
    new THREE.Vector2(0.10, 0.52),
    new THREE.Vector2(0.15, 0.64),
    new THREE.Vector2(0.06, 0.86),
    new THREE.Vector2(0, 0.9),
  ];
  const bushingGeo = track(new THREE.LatheGeometry(bushingPts, 14));
  const bushingMat = track(new THREE.MeshStandardMaterial({ color: 0x7c2d12, roughness: 0.22, metalness: 0.18 }));
  [-0.65, 0, 0.65].forEach((bx) => {
    const bush = new THREE.Mesh(bushingGeo, bushingMat);
    bush.position.set(-0.6 + bx, 2.48, 0.38);
    gridSubstation.add(bush);
  });

  // 11 kV Lattice/Tubular Pole + Cross-Arm + 3 Pin Insulators + Overhead HV Drop Wires
  const pole = new THREE.Mesh(track(new THREE.CylinderGeometry(0.14, 0.22, 7.0, 12)), matSteelMid);
  pole.position.set(-2.4, 3.5, -2.2);
  const crossArm = new THREE.Mesh(track(new THREE.BoxGeometry(2.6, 0.16, 0.16)), matSteelDark);
  crossArm.position.set(-2.4, 6.45, -2.2);
  gridSubstation.add(pole, crossArm);

  [-0.9, 0, 0.9].forEach((ix, idx) => {
    const ins = new THREE.Mesh(track(new THREE.CylinderGeometry(0.08, 0.12, 0.32, 10)), bushingMat);
    ins.position.set(-2.4 + ix, 6.68, -2.2);
    gridSubstation.add(ins);

    // Overhead catenary drop wire to transformer bushing
    const wireCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-2.4 + ix, 6.82, -2.2),
      new THREE.Vector3(-1.5 + ix * 0.6, 4.7, -0.9),
      new THREE.Vector3(-0.6 + (idx - 1) * 0.65, 3.36, 0.38),
    ]);
    const wire = new THREE.Mesh(
      track(new THREE.TubeGeometry(wireCurve, 14, 0.025, 6, false)),
      matCopper,
    );
    gridSubstation.add(wire);
  });

  // HT Metering & VCB Kiosk with rain hood
  const kiosk = new THREE.Mesh(track(new THREE.BoxGeometry(1.5, 2.25, 1.15)), matSteelLight);
  kiosk.position.set(2.0, 1.38, 0.2);
  const kioskRoof = new THREE.Mesh(track(new THREE.BoxGeometry(1.66, 0.14, 1.32)), matNavyClad);
  kioskRoof.position.set(2.0, 2.55, 0.2);
  const kioskMeter = new THREE.Mesh(track(new THREE.BoxGeometry(0.42, 0.32, 0.04)), matCncScreen);
  kioskMeter.position.set(2.0, 1.65, 0.79);
  gridSubstation.add(kiosk, kioskRoof, kioskMeter);

  // Safety yellow perimeter fence around transformer yard
  const subFenceCoords: Array<[number, number]> = [
    [-3.3, -2.9], [0, -2.9], [3.3, -2.9],
    [-3.3, 0], [3.3, 0],
    [-3.3, 2.9], [0, 2.9], [3.3, 2.9],
  ];
  subFenceCoords.forEach(([fx, fz]) => {
    const fPost = new THREE.Mesh(track(new THREE.CylinderGeometry(0.05, 0.05, 1.4, 8)), matSafetyAmber);
    fPost.position.set(fx, 0.92, fz);
    gridSubstation.add(fPost);
  });
  const subRailF = new THREE.Mesh(track(new THREE.BoxGeometry(6.65, 0.06, 0.06)), matSafetyAmber);
  subRailF.position.set(0, 1.55, 2.9);
  const subRailL = new THREE.Mesh(track(new THREE.BoxGeometry(0.06, 0.06, 5.85)), matSafetyAmber);
  subRailL.position.set(-3.3, 1.55, 0);
  const subRailR = new THREE.Mesh(track(new THREE.BoxGeometry(0.06, 0.06, 5.85)), matSafetyAmber);
  subRailR.position.set(3.3, 1.55, 0);
  gridSubstation.add(subRailF, subRailL, subRailR);

  const gridStatusBeacon = new THREE.Mesh(
    track(new THREE.SphereGeometry(0.18, 12, 12)),
    track(new THREE.MeshStandardMaterial({ color: 0xd97706, emissive: 0xd97706, emissiveIntensity: 1.1 })),
  );
  gridStatusBeacon.position.set(2.0, 2.75, 0.2);
  gridSubstation.add(gridStatusBeacon);

  tagAssetGroup(gridSubstation, 'grid_substation', interactables);
  scene.add(gridSubstation);

  // =========================================================
  // ASSET 3: 500 kWh CONTAINERISED LFP BESS
  // =========================================================
  const bessGroup = new THREE.Group();
  bessGroup.position.set(26.2, 0, -14.2);

  const bessPad = new THREE.Mesh(track(new THREE.BoxGeometry(9.0, 0.26, 4.6)), matConcretePad);
  bessPad.position.set(-0.6, 0.13, 0);
  bessGroup.add(bessPad);

  // Ribbed ISO Battery Container Hull + Structural Corner Posts (centered at -0.35 for SoC bar alignment)
  const bessHull = new THREE.Mesh(track(new THREE.BoxGeometry(5.85, 2.58, 2.42)), matContainerWall);
  bessHull.position.set(-0.35, 1.55, 0);
  bessGroup.add(bessHull);

  const bessTopFrame = new THREE.Mesh(track(new THREE.BoxGeometry(5.96, 0.22, 2.52)), matNavyClad);
  bessTopFrame.position.set(-0.35, 2.88, 0);
  const bessBottomSkid = new THREE.Mesh(track(new THREE.BoxGeometry(5.96, 0.18, 2.52)), matSteelDark);
  bessBottomSkid.position.set(-0.35, 0.35, 0);
  const bessStripe = new THREE.Mesh(track(new THREE.BoxGeometry(5.88, 0.24, 2.45)), matEcoGreen);
  bessStripe.position.set(-0.35, 0.68, 0);
  bessGroup.add(bessTopFrame, bessBottomSkid, bessStripe);

  // Container access doors + vertical cam lock rods on front face
  [-1.9, -0.9, 0.9, 1.9].forEach((dx) => {
    const lockBar = new THREE.Mesh(track(new THREE.CylinderGeometry(0.03, 0.03, 2.1, 8)), matSteelMid);
    lockBar.position.set(-0.35 + dx, 1.55, 1.24);
    bessGroup.add(lockBar);
  });

  // Roof HVAC Liquid Chiller Pods + Fan Grilles
  const hvacGeo = track(new THREE.BoxGeometry(1.25, 0.56, 1.4));
  [-1.65, 0.85].forEach((hx) => {
    const hvac = new THREE.Mesh(hvacGeo, matSteelMid);
    hvac.position.set(hx, 3.24, 0);
    const grill = new THREE.Mesh(track(new THREE.CylinderGeometry(0.42, 0.42, 0.08, 14)), matSteelDark);
    grill.position.set(hx, 3.54, 0);
    bessGroup.add(hvac, grill);
  });

  // Bidirectional PCS Inverter Cabinet on West side facing Factory PCC + DC Bus Trunking
  const pcsCab = new THREE.Mesh(track(new THREE.BoxGeometry(1.18, 2.25, 1.88)), matSteelDark);
  pcsCab.position.set(-3.95, 1.38, 0);
  const pcsTrim = new THREE.Mesh(track(new THREE.BoxGeometry(1.22, 0.14, 1.92)), matBluePipe);
  pcsTrim.position.set(-3.95, 2.46, 0);
  const dcBridge = new THREE.Mesh(track(new THREE.BoxGeometry(0.45, 0.28, 0.55)), matSteelMid);
  dcBridge.position.set(-3.32, 1.85, 0);
  bessGroup.add(pcsCab, pcsTrim, dcBridge);

  // Safety Protection Bollards around BESS Pad corners
  const bollardGeo = track(new THREE.CylinderGeometry(0.09, 0.09, 0.95, 10));
  [
    [-4.8, 2.05], [3.6, 2.05], [-4.8, -2.05], [3.6, -2.05],
  ].forEach(([bx, bz]) => {
    const bol = new THREE.Mesh(bollardGeo, matSafetyAmber);
    bol.position.set(bx, 0.72, bz);
    bessGroup.add(bol);
  });

  // Live SoC LED Bar Bezel on Front Face
  const socBack = new THREE.Mesh(track(new THREE.BoxGeometry(2.65, 0.32, 0.09)), matSteelDark);
  socBack.position.set(-0.35, 1.88, 1.24);
  bessGroup.add(socBack);

  const bessSocFillMesh = new THREE.Mesh(
    track(new THREE.BoxGeometry(2.44, 0.18, 0.11)),
    track(new THREE.MeshStandardMaterial({ color: 0x2563eb, emissive: 0x2563eb, emissiveIntensity: 0.9 })),
  );
  bessSocFillMesh.position.set(-0.35, 1.88, 1.26);
  bessGroup.add(bessSocFillMesh);

  const bessStatusBeacon = new THREE.Mesh(
    track(new THREE.SphereGeometry(0.16, 12, 12)),
    track(new THREE.MeshStandardMaterial({ color: 0x2563eb, emissive: 0x2563eb, emissiveIntensity: 1.0 })),
  );
  bessStatusBeacon.position.set(-3.95, 2.68, 0);
  bessGroup.add(bessStatusBeacon);

  tagAssetGroup(bessGroup, 'bess', interactables);
  scene.add(bessGroup);

  // =========================================================
  // ASSET 4: MEDIUM-FREQUENCY INDUCTION FURNACE (Bay 1 Foundry)
  // =========================================================
  const furnaceGroup = new THREE.Group();
  furnaceGroup.position.set(-13.6, 0.2, 3.2);

  // Heavy Steel Mezzanine Deck + Yellow Safety Perimeter Handrails
  const deck = new THREE.Mesh(track(new THREE.BoxGeometry(6.2, 0.48, 5.2)), matSteelDark);
  deck.position.y = 0.24;
  furnaceGroup.add(deck);

  // Handrail stanchions & top rail around mezzanine perimeter
  const postGeo = track(new THREE.CylinderGeometry(0.035, 0.035, 0.95, 8));
  [
    [-2.95, -2.45], [0, -2.45], [2.95, -2.45],
    [-2.95, 2.45], [0, 2.45], [2.95, 2.45],
    [-2.95, 0], [2.95, 0],
  ].forEach(([px, pz]) => {
    const p = new THREE.Mesh(postGeo, matSafetyAmber);
    p.position.set(px, 0.95, pz);
    furnaceGroup.add(p);
  });
  const railFront = new THREE.Mesh(track(new THREE.BoxGeometry(5.95, 0.05, 0.05)), matSafetyAmber);
  railFront.position.set(0, 1.4, 2.45);
  const railLeft = new THREE.Mesh(track(new THREE.BoxGeometry(0.05, 0.05, 4.95)), matSafetyAmber);
  railLeft.position.set(-2.95, 1.4, 0);
  const railBack = new THREE.Mesh(track(new THREE.BoxGeometry(5.95, 0.05, 0.05)), matSafetyAmber);
  railBack.position.set(0, 1.4, -2.45);
  furnaceGroup.add(railFront, railLeft, railBack);

  // Refractory Crucible + Pouring Lip + Trunnion Hydraulic Tilt Cylinders
  const crucible = new THREE.Mesh(track(new THREE.CylinderGeometry(1.24, 1.12, 2.05, 24)), matSteelMid);
  crucible.position.set(-0.65, 1.45, 0);
  const refractoryCollar = new THREE.Mesh(track(new THREE.TorusGeometry(1.14, 0.14, 12, 28)), matSteelDark);
  refractoryCollar.rotation.x = Math.PI / 2;
  refractoryCollar.position.set(-0.65, 2.48, 0);
  const spout = new THREE.Mesh(track(new THREE.BoxGeometry(0.45, 0.25, 0.65)), matSteelLight);
  spout.position.set(-0.65, 2.42, 1.32);
  furnaceGroup.add(crucible, refractoryCollar, spout);

  // Hydraulic tilt cylinders on left & right of crucible
  [-1.46, 0.16].forEach((hx) => {
    const barrel = new THREE.Mesh(track(new THREE.CylinderGeometry(0.11, 0.11, 1.2, 10)), matSafetyAmber);
    barrel.position.set(hx, 1.08, -0.45);
    barrel.rotation.x = 0.25;
    const rod = new THREE.Mesh(track(new THREE.CylinderGeometry(0.05, 0.05, 0.9, 10)), matSteelLight);
    rod.position.set(hx, 1.72, -0.3);
    rod.rotation.x = 0.25;
    furnaceGroup.add(barrel, rod);
  });

  // 5-Turn Water-Cooled Copper Induction Coil
  for (let c = 0; c < 5; c++) {
    const coil = new THREE.Mesh(track(new THREE.TorusGeometry(1.3, 0.074, 10, 28)), matCopper);
    coil.rotation.x = Math.PI / 2;
    coil.position.set(-0.65, 0.75 + c * 0.32, 0);
    furnaceGroup.add(coil);
  }

  // Molten Iron Glow Bath inside Crucible
  const furnaceMoltenMesh = new THREE.Mesh(
    track(new THREE.CircleGeometry(1.02, 24)),
    track(
      new THREE.MeshStandardMaterial({
        color: 0xf97316,
        emissive: 0xea580c,
        emissiveIntensity: 2.2,
        roughness: 0.18,
      }),
    ),
  );
  furnaceMoltenMesh.rotation.x = -Math.PI / 2;
  furnaceMoltenMesh.position.set(-0.65, 2.48, 0);
  furnaceGroup.add(furnaceMoltenMesh);

  const furnaceLight = new THREE.PointLight(0xff7b29, 2.4, 9.5, 2);
  furnaceLight.position.set(-0.65, 2.95, 0);
  furnaceGroup.add(furnaceLight);

  // Articulated Fume Extraction Hood + Swivel Mast + Exhaust Duct
  const hood = new THREE.Mesh(track(new THREE.ConeGeometry(1.48, 0.94, 18)), matSteelLight);
  hood.position.set(-0.65, 3.78, 0);
  const duct = new THREE.Mesh(track(new THREE.CylinderGeometry(0.34, 0.34, 2.35, 16)), matSteelMid);
  duct.position.set(-0.65, 5.15, 0);
  const mast = new THREE.Mesh(track(new THREE.CylinderGeometry(0.14, 0.16, 4.1, 12)), matSteelDark);
  mast.position.set(-2.25, 2.5, -1.25);
  const swingArm = new THREE.Mesh(track(new THREE.BoxGeometry(1.9, 0.18, 0.22)), matSteelMid);
  swingArm.position.set(-1.42, 4.38, -0.62);
  swingArm.rotation.y = -0.65;
  furnaceGroup.add(hood, duct, mast, swingArm);

  // Medium-Frequency Rectifier Power Cabinet + Operator HMI Desk + Busbar Bridge
  const mfCab = new THREE.Mesh(track(new THREE.BoxGeometry(1.72, 2.26, 2.65)), matNavyClad);
  mfCab.position.set(1.86, 1.58, -0.35);
  const mfTrim = new THREE.Mesh(track(new THREE.BoxGeometry(1.76, 0.16, 2.68)), matSafetyAmber);
  mfTrim.position.set(1.86, 2.64, -0.35);
  const mfHmi = new THREE.Mesh(track(new THREE.BoxGeometry(0.55, 0.38, 0.06)), matCncScreen);
  mfHmi.position.set(1.86, 1.78, 0.99);
  const busBridge = new THREE.Mesh(track(new THREE.BoxGeometry(1.15, 0.18, 0.65)), matCopper);
  busBridge.position.set(0.72, 1.28, 0);
  furnaceGroup.add(mfCab, mfTrim, mfHmi, busBridge);

  tagAssetGroup(furnaceGroup, 'induction_furnace', interactables);
  scene.add(furnaceGroup);

  // =========================================================
  // ASSET 5: CNC MACHINING & FORGING LINE (6 Detailed Precision Cells)
  // =========================================================
  const cncGroup = new THREE.Group();
  cncGroup.position.set(0.0, 0.2, 3.2);

  const cncBeacons: THREE.Mesh[] = [];
  for (let i = 0; i < 6; i++) {
    const row = Math.floor(i / 3);
    const col = i % 3;
    const cx = -2.8 + col * 2.8;
    const cz = -1.45 + row * 2.9;

    const cell = new THREE.Group();
    cell.position.set(cx, 0, cz);

    const base = new THREE.Mesh(track(new THREE.BoxGeometry(2.38, 0.42, 1.92)), matSteelDark);
    base.position.y = 0.21;
    const body = new THREE.Mesh(track(new THREE.BoxGeometry(2.26, 1.78, 1.76)), matSteelLight);
    body.position.y = 1.28;
    const roof = new THREE.Mesh(track(new THREE.BoxGeometry(2.32, 0.2, 1.82)), matNavyClad);
    roof.position.y = 2.24;

    // Visible CNC worktable & vertical spindle visible through sliding window
    const win = new THREE.Mesh(track(new THREE.BoxGeometry(1.12, 0.85, 0.06)), matGlass);
    win.position.set(-0.28, 1.32, 0.89);
    const doorFrame = new THREE.Mesh(track(new THREE.BoxGeometry(1.2, 0.94, 0.04)), matSteelDark);
    doorFrame.position.set(-0.28, 1.32, 0.86);
    const spindle = new THREE.Mesh(track(new THREE.CylinderGeometry(0.12, 0.08, 0.55, 12)), matSteelMid);
    spindle.position.set(-0.28, 1.48, 0.72);

    // Operator Swing Control Pendant + Illuminated CNC Screen
    const ctrl = new THREE.Mesh(track(new THREE.BoxGeometry(0.46, 0.7, 0.22)), matSteelDark);
    ctrl.position.set(0.74, 1.36, 0.94);
    ctrl.rotation.y = -0.18;
    const screen = new THREE.Mesh(track(new THREE.BoxGeometry(0.34, 0.26, 0.04)), matCncScreen);
    screen.position.set(0.72, 1.46, 1.06);
    screen.rotation.y = -0.18;

    // Side Chip Conveyor & Coolant Sump Tank
    const chipChute = new THREE.Mesh(track(new THREE.BoxGeometry(0.42, 0.55, 0.82)), matSteelMid);
    chipChute.position.set(-1.26, 0.52, -0.2);

    // Status Light Tower
    const towerPole = new THREE.Mesh(track(new THREE.CylinderGeometry(0.03, 0.03, 0.35, 8)), matSteelDark);
    towerPole.position.set(0.84, 2.48, 0.6);
    const beacon = new THREE.Mesh(
      track(new THREE.CylinderGeometry(0.085, 0.085, 0.26, 10)),
      track(new THREE.MeshStandardMaterial({ color: 0x16a34a, emissive: 0x16a34a, emissiveIntensity: 0.9 })),
    );
    beacon.position.set(0.84, 2.74, 0.6);
    cncBeacons.push(beacon);

    cell.add(base, body, roof, doorFrame, win, spindle, ctrl, screen, chipChute, towerPole, beacon);
    cncGroup.add(cell);
  }

  tagAssetGroup(cncGroup, 'cnc_line', interactables);
  scene.add(cncGroup);

  // =========================================================
  // ASSET 6: SCREW AIR COMPRESSORS & VFD MOTORS
  // =========================================================
  const compGroup = new THREE.Group();
  compGroup.position.set(13.4, 0.2, 3.4);

  const compSkid = new THREE.Mesh(track(new THREE.BoxGeometry(3.8, 0.22, 4.8)), matSteelDark);
  compSkid.position.y = 0.11;
  compGroup.add(compSkid);

  // Dual Rotary Screw Compressor Acoustic Enclosures + VFD Cabinets + Gauges
  [-1.1, 1.0].forEach((cz) => {
    const compBox = new THREE.Mesh(track(new THREE.BoxGeometry(1.52, 1.54, 1.6)), matSteelLight);
    compBox.position.set(-0.72, 0.98, cz);
    const vent = new THREE.Mesh(track(new THREE.BoxGeometry(1.56, 0.48, 1.18)), matNavyClad);
    vent.position.set(-0.72, 1.3, cz);
    const vfdPanel = new THREE.Mesh(track(new THREE.BoxGeometry(0.32, 0.68, 0.48)), matCncScreen);
    vfdPanel.position.set(-1.52, 1.18, cz);
    const feedPipe = new THREE.Mesh(track(new THREE.CylinderGeometry(0.07, 0.07, 1.15, 10)), matBluePipe);
    feedPipe.rotation.z = Math.PI / 2;
    feedPipe.position.set(0.24, 1.58, cz);
    compGroup.add(compBox, vent, vfdPanel, feedPipe);
  });

  // Dual Vertical 7.5-Bar Air Receiver Tanks with Domed Tops & Safety Valves
  const tankGeo = track(new THREE.CylinderGeometry(0.52, 0.52, 2.45, 18));
  const capGeo = track(new THREE.SphereGeometry(0.52, 16, 12, 0, Math.PI * 2, 0, Math.PI / 2));
  const tankFlangeGeo = track(new THREE.TorusGeometry(0.53, 0.04, 8, 20));
  [-0.95, 0.95].forEach((tz) => {
    const tank = new THREE.Mesh(tankGeo, matBluePipe);
    tank.position.set(0.92, 1.44, tz);
    const cap = new THREE.Mesh(capGeo, matBluePipe);
    cap.position.set(0.92, 2.66, tz);
    const flange = new THREE.Mesh(tankFlangeGeo, matSteelDark);
    flange.rotation.x = Math.PI / 2;
    flange.position.set(0.92, 2.64, tz);
    const relief = new THREE.Mesh(track(new THREE.CylinderGeometry(0.06, 0.08, 0.28, 8)), matRedValve);
    relief.position.set(0.92, 3.28, tz);
    compGroup.add(tank, cap, flange, relief);
  });

  // Overhead Compressed Air Header Manifold
  const manifold = new THREE.Mesh(track(new THREE.CylinderGeometry(0.11, 0.11, 2.75, 12)), matBluePipe);
  manifold.position.set(0.92, 3.38, 0);
  manifold.rotation.x = Math.PI / 2;
  compGroup.add(manifold);

  tagAssetGroup(compGroup, 'compressors', interactables);
  scene.add(compGroup);

  // =========================================================
  // ASSET 7: COOLING TOWER & WATER PUMPS
  // =========================================================
  const coolingGroup = new THREE.Group();
  coolingGroup.position.set(25.8, 0, 1.8);

  const coolPad = new THREE.Mesh(track(new THREE.BoxGeometry(5.8, 0.26, 5.4)), matConcretePad);
  coolPad.position.y = 0.13;
  coolingGroup.add(coolPad);

  // Cold-Water Sump Basin + Louvered Cooling Tower Body
  const sumpBasin = new THREE.Mesh(track(new THREE.BoxGeometry(3.2, 0.55, 3.2)), matSteelDark);
  sumpBasin.position.set(0.65, 0.52, 0);
  const towerBase = new THREE.Mesh(track(new THREE.BoxGeometry(2.96, 2.25, 2.96)), matSteelLight);
  towerBase.position.set(0.65, 1.9, 0);
  const louverBand = new THREE.Mesh(track(new THREE.BoxGeometry(3.04, 0.72, 3.04)), matNavyClad);
  louverBand.position.set(0.65, 1.25, 0);

  // LatheGeometry Bell-Mouth FRP Fan Stack Shroud
  const stackPts = [
    new THREE.Vector2(1.32, 0),
    new THREE.Vector2(1.12, 0.45),
    new THREE.Vector2(1.06, 0.92),
    new THREE.Vector2(1.18, 1.02),
  ];
  const stackGeo = track(new THREE.LatheGeometry(stackPts, 24));
  const fanShroud = new THREE.Mesh(
    stackGeo,
    track(new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.4, metalness: 0.6, side: THREE.DoubleSide })),
  );
  fanShroud.position.set(0.65, 3.02, 0);

  // External Caged Maintenance Ladder on Cooling Tower
  const ladderRailGeo = track(new THREE.BoxGeometry(0.05, 2.9, 0.05));
  [-0.22, 0.22].forEach((lz) => {
    const lr = new THREE.Mesh(ladderRailGeo, matSafetyAmber);
    lr.position.set(2.2, 1.7, lz);
    coolingGroup.add(lr);
  });
  for (let r = 0; r < 7; r++) {
    const rung = new THREE.Mesh(track(new THREE.BoxGeometry(0.04, 0.04, 0.44)), matSafetyAmber);
    rung.position.set(2.2, 0.55 + r * 0.38, 0);
    coolingGroup.add(rung);
  }
  coolingGroup.add(sumpBasin, towerBase, louverBand, fanShroud);

  // Rotating 4-Blade Induced Draft Fan
  const coolingFanGroup = new THREE.Group();
  coolingFanGroup.position.set(0.65, 3.45, 0);
  const hub = new THREE.Mesh(track(new THREE.CylinderGeometry(0.24, 0.24, 0.22, 12)), matSteelMid);
  coolingFanGroup.add(hub);
  const bladeGeo = track(new THREE.BoxGeometry(0.95, 0.045, 0.24));
  for (let b = 0; b < 4; b++) {
    const blade = new THREE.Mesh(bladeGeo, matSafetyAmber);
    blade.rotation.y = (b * Math.PI) / 2;
    blade.rotation.x = 0.22; // Pitched aerofoil angle
    blade.position.set(Math.cos((b * Math.PI) / 2) * 0.52, 0, -Math.sin((b * Math.PI) / 2) * 0.52);
    coolingFanGroup.add(blade);
  }
  coolingGroup.add(coolingFanGroup);

  // Twin Centrifugal Water Circulation Pumps + Insulated Header Piping + Isolation Valves
  [-0.78, 0.78].forEach((pz) => {
    const pumpBase = new THREE.Mesh(track(new THREE.BoxGeometry(1.4, 0.14, 0.72)), matSteelDark);
    pumpBase.position.set(-1.35, 0.33, pz);
    const motor = new THREE.Mesh(track(new THREE.CylinderGeometry(0.28, 0.28, 0.85, 14)), matBluePipe);
    motor.rotation.z = Math.PI / 2;
    motor.position.set(-1.62, 0.72, pz);
    const volute = new THREE.Mesh(track(new THREE.CylinderGeometry(0.36, 0.36, 0.36, 14)), matSteelDark);
    volute.rotation.x = Math.PI / 2;
    volute.position.set(-1.02, 0.72, pz);
    const riser = new THREE.Mesh(track(new THREE.CylinderGeometry(0.1, 0.1, 0.95, 10)), matBluePipe);
    riser.position.set(-1.02, 1.32, pz);
    const valve = new THREE.Mesh(track(new THREE.TorusGeometry(0.14, 0.03, 8, 14)), matRedValve);
    valve.rotation.x = Math.PI / 2;
    valve.position.set(-1.02, 1.48, pz + 0.18);
    coolingGroup.add(pumpBase, motor, volute, riser, valve);
  });

  const pumpHeader = new THREE.Mesh(track(new THREE.CylinderGeometry(0.13, 0.13, 2.2, 12)), matBluePipe);
  pumpHeader.rotation.x = Math.PI / 2;
  pumpHeader.position.set(-1.02, 1.8, 0);
  coolingGroup.add(pumpHeader);

  tagAssetGroup(coolingGroup, 'cooling_pumps', interactables);
  scene.add(coolingGroup);

  // =========================================================
  // ASSET 8: EV FLEET & FORKLIFT CHARGING BAY (Canopy + Chargers + Van + Forklift)
  // =========================================================
  const evGroup = new THREE.Group();
  evGroup.position.set(-24.0, 0, 12.6);

  const evApron = new THREE.Mesh(track(new THREE.BoxGeometry(7.6, 0.16, 5.0)), matConcretePad);
  evApron.position.y = 0.08;
  const evBayPaint = new THREE.Mesh(track(new THREE.BoxGeometry(6.9, 0.02, 4.3)), matEcoGreen);
  evBayPaint.position.y = 0.17;
  evGroup.add(evApron, evBayPaint);

  // Cantilevered Steel Canopy + Solar-Carport Panels
  [-2.75, 2.75].forEach((px) => {
    const post = new THREE.Mesh(track(new THREE.BoxGeometry(0.24, 3.35, 0.24)), matSteelDark);
    post.position.set(px, 1.75, -1.7);
    const gusset = new THREE.Mesh(track(new THREE.BoxGeometry(0.2, 0.22, 1.8)), matSteelMid);
    gusset.position.set(px, 3.25, -0.9);
    gusset.rotation.x = -0.12;
    evGroup.add(post, gusset);
  });
  const canopy = new THREE.Mesh(track(new THREE.BoxGeometry(7.0, 0.14, 3.9)), matSteelLight);
  canopy.position.set(0, 3.45, -0.2);
  canopy.rotation.x = -0.1;
  const carportPv = new THREE.Mesh(track(new THREE.BoxGeometry(6.6, 0.06, 3.5)), matSolar);
  carportPv.position.set(0, 3.54, -0.2);
  carportPv.rotation.x = -0.1;
  evGroup.add(canopy, carportPv);

  // 2 DC Fast Charger Pedestals + Flexible Charging Cable to Van
  [-1.55, 1.55].forEach((cx) => {
    const ped = new THREE.Mesh(track(new THREE.BoxGeometry(0.58, 1.7, 0.44)), matNavyClad);
    ped.position.set(cx, 1.0, -1.42);
    const screen = new THREE.Mesh(track(new THREE.BoxGeometry(0.38, 0.3, 0.04)), matCncScreen);
    screen.position.set(cx, 1.38, -1.18);
    const nozzle = new THREE.Mesh(track(new THREE.BoxGeometry(0.14, 0.22, 0.14)), matEcoGreen);
    nozzle.position.set(cx + 0.32, 1.15, -1.32);
    evGroup.add(ped, screen, nozzle);
  });

  // Coiled Charging Cable from Charger #1 to Electric Delivery Van
  const evCableCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-1.22, 1.15, -1.3),
    new THREE.Vector3(-1.15, 0.42, -0.65),
    new THREE.Vector3(-1.1, 0.72, 0.02),
  ]);
  evGroup.add(
    new THREE.Mesh(track(new THREE.TubeGeometry(evCableCurve, 16, 0.035, 6, false)), matEcoGreen),
  );

  // Composite Electric Delivery Van (Bay 1)
  const van = new THREE.Group();
  van.position.set(-1.45, 0.16, 0.65);
  const vanChassis = new THREE.Mesh(track(new THREE.BoxGeometry(2.35, 0.34, 1.38)), matSteelDark);
  vanChassis.position.y = 0.36;
  const vanCargo = new THREE.Mesh(track(new THREE.BoxGeometry(1.65, 1.15, 1.34)), matSteelLight);
  vanCargo.position.set(-0.32, 1.1, 0);
  const vanCab = new THREE.Mesh(track(new THREE.BoxGeometry(0.78, 0.94, 1.3)), matEcoGreen);
  vanCab.position.set(0.84, 0.98, 0);
  const vanGlass = new THREE.Mesh(track(new THREE.BoxGeometry(0.1, 0.48, 1.14)), matGlass);
  vanGlass.position.set(1.22, 1.16, 0);
  const wheelGeo = track(new THREE.CylinderGeometry(0.27, 0.27, 0.18, 16));
  const rimGeo = track(new THREE.CylinderGeometry(0.14, 0.14, 0.2, 10));
  [
    [-0.72, 0.68], [-0.72, -0.68],
    [0.78, 0.68], [0.78, -0.68],
  ].forEach(([wx, wz]) => {
    const w = new THREE.Mesh(wheelGeo, matSteelDark);
    w.rotation.x = Math.PI / 2;
    w.position.set(wx, 0.27, wz);
    const r = new THREE.Mesh(rimGeo, matSteelLight);
    r.rotation.x = Math.PI / 2;
    r.position.set(wx, 0.27, wz);
    van.add(w, r);
  });
  van.add(vanChassis, vanCargo, vanCab, vanGlass);
  evGroup.add(van);

  // Composite Electric Industrial Forklift (Bay 2)
  const forklift = new THREE.Group();
  forklift.position.set(1.65, 0.16, 0.65);
  const fkBody = new THREE.Mesh(track(new THREE.BoxGeometry(1.35, 0.68, 0.95)), matSafetyAmber);
  fkBody.position.set(-0.15, 0.54, 0);
  const fkCage = new THREE.Mesh(track(new THREE.BoxGeometry(0.95, 0.78, 0.85)), matSteelDark);
  fkCage.position.set(-0.1, 1.25, 0);
  const fkMast = new THREE.Mesh(track(new THREE.BoxGeometry(0.16, 1.55, 0.72)), matSteelMid);
  fkMast.position.set(0.62, 0.98, 0);
  [-0.2, 0.2].forEach((fz) => {
    const fork = new THREE.Mesh(track(new THREE.BoxGeometry(0.75, 0.06, 0.12)), matSteelLight);
    fork.position.set(1.02, 0.28, fz);
    forklift.add(fork);
  });
  [
    [-0.48, 0.48], [-0.48, -0.48],
    [0.35, 0.48], [0.35, -0.48],
  ].forEach(([wx, wz]) => {
    const fw = new THREE.Mesh(track(new THREE.CylinderGeometry(0.2, 0.2, 0.16, 12)), matSteelDark);
    fw.rotation.x = Math.PI / 2;
    fw.position.set(wx, 0.2, wz);
    forklift.add(fw);
  });
  forklift.add(fkBody, fkCage, fkMast);
  evGroup.add(forklift);

  const evBeacon = new THREE.Mesh(
    track(new THREE.SphereGeometry(0.15, 12, 12)),
    track(new THREE.MeshStandardMaterial({ color: 0x16a34a, emissive: 0x16a34a, emissiveIntensity: 0.9 })),
  );
  evBeacon.position.set(0, 1.98, -1.42);
  evGroup.add(evBeacon);

  tagAssetGroup(evGroup, 'ev_charging', interactables);
  scene.add(evGroup);

  // =========================================================
  // ASSET 9: 320 kVA STANDBY DIESEL GENERATOR (DG BACKUP)
  // =========================================================
  const dgGroup = new THREE.Group();
  dgGroup.position.set(26.2, 0, 12.6);

  const dgPad = new THREE.Mesh(track(new THREE.BoxGeometry(6.4, 0.26, 4.0)), matConcretePad);
  dgPad.position.y = 0.13;
  dgGroup.add(dgPad);

  // Heavy Channel Base Skid + Ribbed Acoustic Canopy + Louver Doors
  const dgBase = new THREE.Mesh(track(new THREE.BoxGeometry(4.45, 0.34, 2.0)), matSteelDark);
  dgBase.position.set(-0.2, 0.42, 0);
  const dgEnclosure = new THREE.Mesh(track(new THREE.BoxGeometry(4.3, 2.05, 1.88)), matSafetyAmber);
  dgEnclosure.position.set(-0.2, 1.3, 0);
  const dgRoof = new THREE.Mesh(track(new THREE.BoxGeometry(4.4, 0.14, 1.98)), matNavyClad);
  dgRoof.position.set(-0.2, 2.38, 0);

  // AMF Changeover Cabinet on West end of DG skid
  const amfCab = new THREE.Mesh(track(new THREE.BoxGeometry(0.7, 1.85, 1.2)), matSteelDark);
  amfCab.position.set(-2.72, 1.18, 0);
  const amfTrim = new THREE.Mesh(track(new THREE.BoxGeometry(0.74, 0.12, 1.24)), matRedValve);
  amfTrim.position.set(-2.72, 2.12, 0);

  // Radiator Air Intake Grille & Inspection Doors
  const radGrille = new THREE.Mesh(track(new THREE.BoxGeometry(0.12, 1.45, 1.38)), matSteelDark);
  radGrille.position.set(-2.36, 1.3, 0);
  [-1.2, 0.2, 1.2].forEach((dx) => {
    const doorSeam = new THREE.Mesh(track(new THREE.BoxGeometry(0.95, 1.55, 0.04)), matSteelDark);
    doorSeam.position.set(-0.2 + dx, 1.28, 0.95);
    dgGroup.add(doorSeam);
  });

  // Roof-Mounted Residential Silencer + Vertical Exhaust Stack + Rain Cap
  const dgMuffler = new THREE.Mesh(track(new THREE.CylinderGeometry(0.3, 0.3, 2.2, 16)), matSteelMid);
  dgMuffler.rotation.z = Math.PI / 2;
  dgMuffler.position.set(-0.45, 2.75, 0);
  const dgExhaust = new THREE.Mesh(track(new THREE.CylinderGeometry(0.14, 0.17, 1.75, 14)), matSteelDark);
  dgExhaust.position.set(1.2, 3.25, 0);
  const rainFlap = new THREE.Mesh(track(new THREE.CylinderGeometry(0.18, 0.18, 0.04, 12)), matSteelLight);
  rainFlap.position.set(1.2, 4.15, 0);
  rainFlap.rotation.z = 0.25;

  // Bunded External Diesel Day-Tank (600 L) + Fuel Line
  const dayTank = new THREE.Mesh(track(new THREE.BoxGeometry(1.05, 1.25, 1.45)), matSteelMid);
  dayTank.position.set(2.45, 0.88, 0);
  const tankBund = new THREE.Mesh(track(new THREE.BoxGeometry(1.25, 0.35, 1.65)), matSteelDark);
  tankBund.position.set(2.45, 0.42, 0);
  dgGroup.add(dgBase, dgEnclosure, dgRoof, amfCab, amfTrim, radGrille, dgMuffler, dgExhaust, rainFlap, dayTank, tankBund);

  const dgStatusBeacon = new THREE.Mesh(
    track(new THREE.SphereGeometry(0.16, 12, 12)),
    track(new THREE.MeshStandardMaterial({ color: 0x64748b, emissive: 0x000000, emissiveIntensity: 0 })),
  );
  dgStatusBeacon.position.set(-2.0, 2.6, 0.65);
  dgGroup.add(dgStatusBeacon);

  tagAssetGroup(dgGroup, 'dg_backup', interactables);
  scene.add(dgGroup);

  // =========================================================
  // ASSET 10: NON-ECO LEGACY HFO / COAL STEAM BOILER (Hazard Stack + Smoke Plume)
  // =========================================================
  const boilerGroup = new THREE.Group();
  boilerGroup.position.set(14.2, 0, 12.6);

  const boilerPad = new THREE.Mesh(track(new THREE.BoxGeometry(6.4, 0.26, 4.2)), matConcretePad);
  boilerPad.position.y = 0.13;
  const boilerHazardRim = new THREE.Mesh(track(new THREE.BoxGeometry(6.5, 0.08, 4.3)), matRedValve);
  boilerHazardRim.position.y = 0.24;
  boilerGroup.add(boilerPad, boilerHazardRim);

  // Heavy Firebox Base + Riveted Horizontal Fire-Tube Boiler Drum
  const boilerSaddle = new THREE.Mesh(track(new THREE.BoxGeometry(3.4, 0.65, 1.9)), matSteelDark);
  boilerSaddle.position.set(-0.6, 0.58, 0);
  const boilerDrum = new THREE.Mesh(track(new THREE.CylinderGeometry(0.95, 0.95, 3.3, 20)), matSteelDark);
  boilerDrum.rotation.z = Math.PI / 2;
  boilerDrum.position.set(-0.6, 1.78, 0);
  const boilerJacket = new THREE.Mesh(track(new THREE.CylinderGeometry(1.0, 1.0, 1.8, 20)), matSteelMid);
  boilerJacket.rotation.z = Math.PI / 2;
  boilerJacket.position.set(-0.6, 1.78, 0);
  const steamDome = new THREE.Mesh(track(new THREE.CylinderGeometry(0.42, 0.42, 0.72, 14)), matSteelLight);
  steamDome.position.set(-0.8, 2.88, 0);
  boilerGroup.add(boilerSaddle, boilerDrum, boilerJacket, steamDome);

  // Glowing Coal/HFO Firebox Sight Glass + Burner Door
  const burnerBox = new THREE.Mesh(track(new THREE.BoxGeometry(0.75, 1.15, 1.25)), matNavyClad);
  burnerBox.position.set(-2.45, 1.35, 0);
  const boilerEmberMesh = new THREE.Mesh(
    track(new THREE.CircleGeometry(0.28, 16)),
    track(
      new THREE.MeshStandardMaterial({
        color: 0xf97316,
        emissive: 0xdc2626,
        emissiveIntensity: 2.0,
      }),
    ),
  );
  boilerEmberMesh.rotation.y = -Math.PI / 2;
  boilerEmberMesh.position.set(-2.84, 1.35, 0);
  boilerGroup.add(burnerBox, boilerEmberMesh);

  // Heavy Furnace Oil (HFO) Tank + Supply Pipe
  const hfoTank = new THREE.Mesh(track(new THREE.CylinderGeometry(0.65, 0.65, 2.1, 16)), matSteelDark);
  hfoTank.rotation.z = Math.PI / 2;
  hfoTank.position.set(1.9, 1.18, 0.85);
  const hfoStand = new THREE.Mesh(track(new THREE.BoxGeometry(1.8, 0.55, 1.2)), matSteelMid);
  hfoStand.position.set(1.9, 0.52, 0.85);
  boilerGroup.add(hfoTank, hfoStand);

  // Tall 7.6 m Soot-Darkened Exhaust Chimney Stack + Warning Collar + Beacon
  const stackBase = new THREE.Mesh(track(new THREE.BoxGeometry(1.15, 1.4, 1.15)), matSteelDark);
  stackBase.position.set(1.75, 0.96, -0.75);
  const chimney = new THREE.Mesh(track(new THREE.CylinderGeometry(0.28, 0.4, 6.2, 16)), matSteelDark);
  chimney.position.set(1.75, 4.45, -0.75);
  const chimneyBand = new THREE.Mesh(track(new THREE.CylinderGeometry(0.32, 0.34, 0.55, 16)), matRedValve);
  chimneyBand.position.set(1.75, 6.95, -0.75);
  const boilerStatusBeacon = new THREE.Mesh(
    track(new THREE.SphereGeometry(0.18, 12, 12)),
    track(new THREE.MeshStandardMaterial({ color: 0xdc2626, emissive: 0xdc2626, emissiveIntensity: 1.3 })),
  );
  boilerStatusBeacon.position.set(-0.8, 3.35, 0);
  boilerGroup.add(stackBase, chimney, chimneyBand, boilerStatusBeacon);

  // Animated Dark-Grey Soot / Exhaust Smoke Puffs rising from Chimney
  const boilerSmokePuffs: THREE.Mesh[] = [];
  const smokeMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x334155,
      roughness: 0.95,
      transparent: true,
      opacity: 0.65,
    }),
  );
  const smokeGeo = track(new THREE.DodecahedronGeometry(0.36, 1));
  for (let s = 0; s < 5; s++) {
    const puff = new THREE.Mesh(smokeGeo, smokeMat);
    puff.position.set(1.75, 7.8 + s * 0.75, -0.75);
    boilerGroup.add(puff);
    boilerSmokePuffs.push(puff);
  }

  tagAssetGroup(boilerGroup, 'legacy_boiler', interactables);
  scene.add(boilerGroup);

  // =========================================================
  // ANCILLARY INFRASTRUCTURE: SMALL DETAILED FACTORY ANNEX (Unit-B Tooling & Dispatch Shed)
  // =========================================================
  const miniFactory = new THREE.Group();
  miniFactory.position.set(-27.2, 0, -3.2);

  // Concrete plinth + paved dispatch apron connecting toward EV yard
  const miniPlinth = new THREE.Mesh(track(new THREE.BoxGeometry(7.2, 0.24, 9.2)), matConcretePad);
  miniPlinth.position.set(0, 0.12, -0.2);
  miniPlinth.receiveShadow = true;
  const miniApron = new THREE.Mesh(track(new THREE.BoxGeometry(4.4, 0.08, 2.2)), matConcretePad);
  miniApron.position.set(0.6, 0.04, 5.2);
  miniApron.receiveShadow = true;
  miniFactory.add(miniPlinth, miniApron);

  // Ribbed industrial shed walls + navy dado skirt
  const miniWalls = new THREE.Mesh(track(new THREE.BoxGeometry(6.2, 3.0, 7.8)), matContainerWall);
  miniWalls.position.set(0, 1.74, -0.3);
  miniWalls.castShadow = true;
  miniWalls.receiveShadow = true;
  const miniDado = new THREE.Mesh(track(new THREE.BoxGeometry(6.3, 0.72, 7.9)), matNavyClad);
  miniDado.position.set(0, 0.6, -0.3);
  miniDado.castShadow = true;
  miniDado.receiveShadow = true;
  miniFactory.add(miniWalls, miniDado);

  // Triangular gable end fill flush with roof pitch
  const gableShape = new THREE.Shape();
  gableShape.moveTo(-3.1, 0);
  gableShape.lineTo(3.1, 0);
  gableShape.lineTo(0, 1.05);
  gableShape.closePath();
  const gableGeo = track(new THREE.ExtrudeGeometry(gableShape, { depth: 7.8, bevelEnabled: false }));
  const miniGable = new THREE.Mesh(gableGeo, matContainerWall);
  miniGable.position.set(0, 3.24, -4.2);
  miniGable.castShadow = true;
  miniGable.receiveShadow = true;
  miniFactory.add(miniGable);

  // Dual pitched corrugated roof panels + ridge cap
  const slopeAngle = Math.atan2(1.05, 3.1);
  const miniRoofGeo = track(new THREE.BoxGeometry(3.68, 0.12, 8.4));
  const roofWest = new THREE.Mesh(miniRoofGeo, matRoofSheet);
  roofWest.position.set(-1.72, 3.71, -0.3);
  roofWest.rotation.z = slopeAngle;
  roofWest.castShadow = true;
  roofWest.receiveShadow = true;

  const roofEast = new THREE.Mesh(miniRoofGeo, matRoofSheet);
  roofEast.position.set(1.72, 3.71, -0.3);
  roofEast.rotation.z = -slopeAngle;
  roofEast.castShadow = true;
  roofEast.receiveShadow = true;

  const ridgeCap = new THREE.Mesh(track(new THREE.BoxGeometry(0.46, 0.14, 8.46)), matNavyClad);
  ridgeCap.position.set(0, 4.32, -0.3);
  miniFactory.add(roofWest, roofEast, ridgeCap);

  // 4 mini rooftop PV panels on East slope + 2 skylights on West slope
  const miniPvGeo = track(new THREE.BoxGeometry(1.45, 0.06, 1.55));
  const miniPvFrameGeo = track(new THREE.BoxGeometry(1.52, 0.04, 1.62));
  [-2.6, -0.95, 0.7, 2.35].forEach((pz) => {
    const pvFrame = new THREE.Mesh(miniPvFrameGeo, matSteelLight);
    pvFrame.position.set(1.62, 3.84, pz);
    pvFrame.rotation.z = -slopeAngle;
    const pvPanel = new THREE.Mesh(miniPvGeo, matSolar);
    pvPanel.position.set(1.64, 3.89, pz);
    pvPanel.rotation.z = -slopeAngle;
    miniFactory.add(pvFrame, pvPanel);
  });

  const miniSkyGeo = track(new THREE.BoxGeometry(1.15, 0.05, 2.1));
  [-1.7, 1.1].forEach((sz) => {
    const sky = new THREE.Mesh(miniSkyGeo, matGlass);
    sky.position.set(-1.62, 3.86, sz);
    sky.rotation.z = slopeAngle;
    miniFactory.add(sky);
  });

  // Rooftop turbo-ventilator cowls
  [-1.8, 1.2].forEach((vz) => {
    const ventBase = new THREE.Mesh(track(new THREE.CylinderGeometry(0.22, 0.25, 0.28, 10)), matSteelLight);
    ventBase.position.set(-0.38, 4.38, vz);
    const ventCap = new THREE.Mesh(track(new THREE.SphereGeometry(0.27, 12, 8)), matSteelMid);
    ventCap.position.set(-0.38, 4.58, vz);
    miniFactory.add(ventBase, ventCap);
  });

  // Clerestory glass ribbon windows with dark mullions on East wall
  const winPaneGeo = track(new THREE.BoxGeometry(0.06, 0.56, 1.8));
  const winFrameGeo = track(new THREE.BoxGeometry(0.09, 0.66, 1.9));
  [-2.35, -0.3, 1.75].forEach((wz) => {
    const wFrame = new THREE.Mesh(winFrameGeo, matSteelDark);
    wFrame.position.set(3.13, 2.52, wz);
    const wPane = new THREE.Mesh(winPaneGeo, matGlass);
    wPane.position.set(3.17, 2.52, wz);
    miniFactory.add(wFrame, wPane);
  });

  // South roll-up loading shutter bay + yellow safety header & bollards (strict Z-stepping clear of dado z=3.65)
  const shutterFrame = new THREE.Mesh(track(new THREE.BoxGeometry(2.68, 2.46, 0.1)), matSteelDark);
  shutterFrame.position.set(0.95, 1.47, 3.7);
  const shutterInterior = new THREE.Mesh(track(new THREE.BoxGeometry(2.34, 0.62, 0.04)), matSteelDark);
  shutterInterior.position.set(0.95, 0.55, 3.69);
  const shutterDoor = new THREE.Mesh(track(new THREE.BoxGeometry(2.34, 1.76, 0.06)), matContainerWall);
  shutterDoor.position.set(0.95, 1.74, 3.74);
  const bayLintle = new THREE.Mesh(track(new THREE.BoxGeometry(2.78, 0.16, 0.16)), matSafetyAmber);
  bayLintle.position.set(0.95, 2.72, 3.73);
  miniFactory.add(shutterFrame, shutterInterior, shutterDoor, bayLintle);

  [-0.52, 2.42].forEach((bx) => {
    const bol = new THREE.Mesh(track(new THREE.CylinderGeometry(0.08, 0.08, 0.85, 10)), matSafetyAmber);
    bol.position.set(bx, 0.66, 4.08);
    miniFactory.add(bol);
  });

  // Personnel door + cantilevered entry awning
  const pDoor = new THREE.Mesh(track(new THREE.BoxGeometry(0.95, 2.05, 0.08)), matNavyClad);
  pDoor.position.set(-1.65, 1.26, 3.7);
  const awning = new THREE.Mesh(track(new THREE.BoxGeometry(1.35, 0.1, 0.65)), matEcoGreen);
  awning.position.set(-1.65, 2.4, 3.98);
  awning.rotation.x = 0.18;
  miniFactory.add(pDoor, awning);

  // Exterior split HVAC condenser, LT meter cabinet & stacked dispatch crates
  const miniMeterBox = new THREE.Mesh(track(new THREE.BoxGeometry(0.24, 0.72, 0.55)), matSteelDark);
  miniMeterBox.position.set(3.22, 1.42, 2.45);
  const miniMeterScreen = new THREE.Mesh(track(new THREE.BoxGeometry(0.04, 0.24, 0.3)), matCncScreen);
  miniMeterScreen.position.set(3.34, 1.52, 2.45);
  const miniCondenser = new THREE.Mesh(track(new THREE.BoxGeometry(0.45, 0.72, 1.05)), matSteelLight);
  miniCondenser.position.set(3.32, 1.35, -2.1);
  const crate1 = new THREE.Mesh(track(new THREE.BoxGeometry(0.85, 0.65, 0.85)), matSafetyAmber);
  crate1.position.set(2.15, 0.56, 4.65);
  const crate2 = new THREE.Mesh(track(new THREE.BoxGeometry(0.75, 0.55, 0.75)), matSteelMid);
  crate2.position.set(2.15, 1.16, 4.65);
  miniFactory.add(miniMeterBox, miniMeterScreen, miniCondenser, crate1, crate2);

  scene.add(miniFactory);

  // =========================================================
  // PHYSICAL ELECTRICAL CABLE TRAYS, BUSBARS & PROCESS PIPING
  // =========================================================
  const buildCableBridge = (
    points: THREE.Vector3[],
    cableMat: THREE.Material,
    stanchions: Array<[number, number, number]>,
  ) => {
    const curve = new THREE.CatmullRomCurve3(points, false, 'catmullrom', 0.08);
    // Steel cable tray spine + armored feeder cable inside
    const trayMesh = new THREE.Mesh(
      track(new THREE.TubeGeometry(curve, 32, 0.13, 6, false)),
      matSteelMid,
    );
    trayMesh.castShadow = true;
    const cableMesh = new THREE.Mesh(
      track(new THREE.TubeGeometry(curve, 32, 0.065, 8, false)),
      cableMat,
    );
    scene.add(trayMesh, cableMesh);

    stanchions.forEach(([sx, sy, sz]) => {
      const post = new THREE.Mesh(
        track(new THREE.BoxGeometry(0.14, sy, 0.14)),
        matSteelDark,
      );
      post.position.set(sx, sy / 2, sz);
      post.castShadow = true;
      const saddle = new THREE.Mesh(
        track(new THREE.BoxGeometry(0.36, 0.1, 0.36)),
        matSteelMid,
      );
      saddle.position.set(sx, sy, sz);
      scene.add(post, saddle);
    });
  };

  // 1) 11 kV HT Substation Kiosk (-24.5, 2.4, -14.6) -> PCC Switchgear West (-2.2, 2.35, -11.6)
  buildCableBridge(
    [
      new THREE.Vector3(-24.5, 2.45, -14.6),
      new THREE.Vector3(-20.4, 2.8, -12.8),
      new THREE.Vector3(-17.8, 2.8, -11.6),
      new THREE.Vector3(-2.2, 2.35, -11.6),
    ],
    matCopper,
    [
      [-20.4, 2.75, -12.8],
      [-13.2, 2.6, -11.6],
      [-7.2, 2.5, -11.6],
    ],
  );

  // 2) Solar String Inverters Collector Busduct -> PCC Switchgear Top
  buildCableBridge(
    [
      new THREE.Vector3(-9.6, 2.6, -12.2),
      new THREE.Vector3(-5.2, 2.6, -12.2),
      new THREE.Vector3(-0.6, 2.55, -11.7),
      new THREE.Vector3(-0.6, 2.25, -11.6),
    ],
    matEcoGreen,
    [],
  );

  // 3) 500 kWh BESS PCS (22.25, 2.35, -14.2) -> PCC Switchgear East (2.2, 2.35, -11.6)
  buildCableBridge(
    [
      new THREE.Vector3(22.25, 2.4, -14.2),
      new THREE.Vector3(19.6, 2.8, -12.6),
      new THREE.Vector3(17.2, 2.8, -11.6),
      new THREE.Vector3(2.2, 2.35, -11.6),
    ],
    matBluePipe,
    [
      [19.6, 2.75, -12.6],
      [12.4, 2.6, -11.6],
      [6.2, 2.5, -11.6],
    ],
  );

  // 4) 320 kVA DG AMF Panel (23.48, 2.05, 12.6) -> East Yard Conduit -> PCC Emergency Bus (2.3, 2.15, -11.15)
  buildCableBridge(
    [
      new THREE.Vector3(23.48, 2.05, 12.6),
      new THREE.Vector3(20.6, 2.4, 12.6),
      new THREE.Vector3(20.6, 2.4, -6.5),
      new THREE.Vector3(19.4, 2.4, -11.15),
      new THREE.Vector3(2.3, 2.15, -11.15),
    ],
    matRedValve,
    [
      [20.6, 2.35, 12.6],
      [20.6, 2.35, 6.2],
      [20.6, 2.35, -1.8],
      [20.6, 2.35, -9.2],
    ],
  );

  // 5) Main Overhead Distribution Cable Tray Spine (y = 4.45, z = -4.5) fed by PCC Riser (0, 2.3 -> 4.45)
  const pccRiser = new THREE.Mesh(track(new THREE.BoxGeometry(0.45, 2.25, 0.35)), matSteelDark);
  pccRiser.position.set(0, 3.35, -11.35);
  const pccToSpine = new THREE.Mesh(track(new THREE.BoxGeometry(0.45, 0.25, 7.1)), matSteelMid);
  pccToSpine.position.set(0, 4.45, -7.95);
  const mainSpineTray = new THREE.Mesh(track(new THREE.BoxGeometry(36.4, 0.16, 0.55)), matSteelMid);
  mainSpineTray.position.set(0, 4.45, -4.5);
  scene.add(pccRiser, pccToSpine, mainSpineTray);

  // Branch feeder conduits from Overhead Spine (z=-4.5) -> Spacious Equipment Clusters
  // Furnace Feeder
  buildCableBridge(
    [
      new THREE.Vector3(-11.7, 4.45, -4.5),
      new THREE.Vector3(-11.7, 3.95, -0.8),
      new THREE.Vector3(-11.7, 2.65, 2.85),
    ],
    matSafetyAmber,
    [],
  );
  // CNC Feeder
  buildCableBridge(
    [
      new THREE.Vector3(0.0, 4.45, -4.5),
      new THREE.Vector3(0.0, 3.75, -1.0),
      new THREE.Vector3(0.0, 2.45, 1.75),
    ],
    matSteelLight,
    [],
  );
  // Compressors Feeder
  buildCableBridge(
    [
      new THREE.Vector3(11.9, 4.45, -4.5),
      new THREE.Vector3(11.9, 3.45, -0.8),
      new THREE.Vector3(11.9, 1.95, 2.3),
    ],
    matSteelLight,
    [],
  );
  // East yard bridge to Cooling Pumps Skid
  buildCableBridge(
    [
      new THREE.Vector3(17.5, 4.45, -4.5),
      new THREE.Vector3(21.4, 3.3, -1.4),
      new THREE.Vector3(24.2, 2.1, 1.8),
    ],
    matBluePipe,
    [[21.4, 3.25, -1.4]],
  );
  // West yard bridge to EV Charging Bay & Unit-B Annex
  buildCableBridge(
    [
      new THREE.Vector3(-17.8, 4.45, -4.5),
      new THREE.Vector3(-21.8, 3.55, 2.8),
      new THREE.Vector3(-24.0, 3.3, 10.6),
      new THREE.Vector3(-24.0, 1.85, 11.15),
    ],
    matEcoGreen,
    [
      [-21.8, 3.5, 2.8],
      [-23.2, 3.25, 7.6],
    ],
  );
  buildCableBridge(
    [
      new THREE.Vector3(-17.8, 3.35, -2.5),
      new THREE.Vector3(-21.2, 2.65, -1.5),
      new THREE.Vector3(-23.9, 1.78, -0.75),
    ],
    matSteelLight,
    [],
  );

  // 6) Process Interlock Piping: Cooling Water (Cooling <-> Furnace), Compressed Air (Compressors <-> CNC), & Legacy Steam Line
  const buildProcessPipe = (
    points: THREE.Vector3[],
    radius: number,
    pipeMat: THREE.Material,
    valvePos?: [number, number, number],
  ) => {
    const curve = new THREE.CatmullRomCurve3(points, false, 'catmullrom', 0.08);
    const pipe = new THREE.Mesh(track(new THREE.TubeGeometry(curve, 36, radius, 10, false)), pipeMat);
    pipe.castShadow = true;
    scene.add(pipe);
    if (valvePos) {
      const valve = new THREE.Mesh(track(new THREE.TorusGeometry(radius * 1.9, 0.035, 8, 14)), matRedValve);
      valve.position.set(valvePos[0], valvePos[1], valvePos[2]);
      scene.add(valve);
    }
  };

  // A) Cooling Water Supply & Return Pipes (Cooling Pumps (24.8, 2.0, 1.8) <-> Induction Furnace (-14.2, 2.45, 2.1))
  buildProcessPipe(
    [
      new THREE.Vector3(24.8, 2.0, 1.8),
      new THREE.Vector3(21.6, 3.75, 1.8),
      new THREE.Vector3(17.5, 3.75, 0.1),
      new THREE.Vector3(-13.6, 3.75, 0.1),
      new THREE.Vector3(-14.25, 2.45, 2.1),
    ],
    0.095,
    matBluePipe,
    [17.8, 3.75, 0.1],
  );
  buildProcessPipe(
    [
      new THREE.Vector3(-14.25, 2.15, 2.35),
      new THREE.Vector3(-13.6, 3.45, 0.35),
      new THREE.Vector3(17.5, 3.45, 0.35),
      new THREE.Vector3(21.6, 3.45, 1.55),
      new THREE.Vector3(24.8, 1.8, 1.55),
    ],
    0.08,
    matBluePipe,
    [-13.0, 3.45, 0.35],
  );

  // B) 7.5-Bar Compressed Air Line (Compressors Manifold (14.3, 3.55, 3.4) -> CNC Machining Bay (0.0, 2.45, 2.15))
  buildProcessPipe(
    [
      new THREE.Vector3(14.3, 3.55, 3.4),
      new THREE.Vector3(14.3, 3.95, 0.8),
      new THREE.Vector3(0.0, 3.95, 0.8),
      new THREE.Vector3(0.0, 2.45, 2.15),
    ],
    0.075,
    matBluePipe,
    [7.2, 3.95, 0.8],
  );

  // C) High-Temp Steam Supply Pipe from Non-Eco Legacy Boiler (13.4, 3.25, 12.6) -> Main Hall Process Header
  buildProcessPipe(
    [
      new THREE.Vector3(13.4, 3.25, 12.6),
      new THREE.Vector3(13.4, 3.55, 8.6),
      new THREE.Vector3(4.5, 3.55, 8.6),
      new THREE.Vector3(4.5, 2.2, 6.2),
    ],
    0.09,
    matSafetyAmber,
    [9.2, 3.55, 8.6],
  );

  // =========================================================
  // SELECTION & HOVER RINGS
  // =========================================================
  const ringGeo = track(new THREE.RingGeometry(3.15, 3.55, 48));
  const selectionRing = new THREE.Mesh(
    ringGeo,
    track(
      new THREE.MeshBasicMaterial({
        color: 0x15803d,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.9,
      }),
    ),
  );
  selectionRing.rotation.x = -Math.PI / 2;
  selectionRing.position.y = 0.28;
  selectionRing.visible = false;
  scene.add(selectionRing);

  const hoverRing = new THREE.Mesh(
    track(new THREE.RingGeometry(3.0, 3.3, 48)),
    track(
      new THREE.MeshBasicMaterial({
        color: 0x0f172a,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.45,
      }),
    ),
  );
  hoverRing.rotation.x = -Math.PI / 2;
  hoverRing.position.y = 0.27;
  hoverRing.visible = false;
  scene.add(hoverRing);

  // =========================================================
  // LIVE SIMULATED ELECTRICITY FLOW CONDUITS & PARTICLES
  // =========================================================
  const flowChannels: FlowChannel[] = [];
  const particleGeo = track(new THREE.SphereGeometry(0.2, 10, 10));

  const addFlowChannel = (
    id: FlowChannel['id'],
    points: THREE.Vector3[],
    colorHex: number,
    particleCount = 5,
    baseRadius = 0.08,
  ) => {
    const curve = new THREE.CatmullRomCurve3(points);
    const tubeGeo = track(new THREE.TubeGeometry(curve, 36, baseRadius, 8, false));
    const tubeMat = track(
      new THREE.MeshStandardMaterial({
        color: colorHex,
        roughness: 0.35,
        metalness: 0.4,
        transparent: true,
        opacity: 0.48,
      }),
    );
    const pipeMesh = new THREE.Mesh(tubeGeo, tubeMat);
    scene.add(pipeMesh);

    const pMat = track(
      new THREE.MeshStandardMaterial({
        color: colorHex,
        emissive: colorHex,
        emissiveIntensity: 1.4,
        roughness: 0.2,
      }),
    );
    const particles: THREE.Mesh[] = [];
    for (let i = 0; i < particleCount; i++) {
      const p = new THREE.Mesh(particleGeo, pMat);
      scene.add(p);
      particles.push(p);
    }

    flowChannels.push({
      id,
      curve,
      pipeMesh,
      particles,
      colorHex,
      baseRadius,
    });
  };

  addFlowChannel(
    'solar',
    [
      new THREE.Vector3(-8.2, 6.4, -7.2),
      new THREE.Vector3(-8.2, 2.75, -12.2),
      new THREE.Vector3(-0.6, 2.45, -11.6),
    ],
    0x16a34a,
    5,
    0.09,
  );

  addFlowChannel(
    'grid',
    [
      new THREE.Vector3(-24.5, 2.5, -14.6),
      new THREE.Vector3(-20.4, 2.85, -12.8),
      new THREE.Vector3(-17.8, 2.85, -11.6),
      new THREE.Vector3(-2.2, 2.4, -11.6),
    ],
    0xd97706,
    6,
    0.095,
  );

  addFlowChannel(
    'bess',
    [
      new THREE.Vector3(22.25, 2.45, -14.2),
      new THREE.Vector3(19.6, 2.85, -12.6),
      new THREE.Vector3(17.2, 2.85, -11.6),
      new THREE.Vector3(2.2, 2.4, -11.6),
    ],
    0x2563eb,
    6,
    0.09,
  );

  addFlowChannel(
    'dg',
    [
      new THREE.Vector3(23.48, 2.1, 12.6),
      new THREE.Vector3(20.6, 2.45, 12.6),
      new THREE.Vector3(20.6, 2.45, -6.5),
      new THREE.Vector3(19.4, 2.45, -11.15),
      new THREE.Vector3(2.3, 2.2, -11.15),
    ],
    0xdc2626,
    6,
    0.085,
  );

  addFlowChannel(
    'load_furnace',
    [
      new THREE.Vector3(-0.5, 4.5, -11.35),
      new THREE.Vector3(-0.5, 4.5, -4.85),
      new THREE.Vector3(-11.7, 4.5, -4.85),
      new THREE.Vector3(-11.7, 2.65, 2.85),
    ],
    0xf59e0b,
    5,
    0.08,
  );

  addFlowChannel(
    'load_cnc',
    [
      new THREE.Vector3(0.0, 4.5, -11.35),
      new THREE.Vector3(0.0, 4.5, -4.25),
      new THREE.Vector3(0.0, 2.45, 1.75),
    ],
    0x0284c7,
    4,
    0.07,
  );

  addFlowChannel(
    'load_compressors',
    [
      new THREE.Vector3(0.6, 4.5, -11.35),
      new THREE.Vector3(0.6, 4.5, -4.65),
      new THREE.Vector3(11.9, 4.5, -4.65),
      new THREE.Vector3(11.9, 1.95, 2.3),
    ],
    0x06b6d4,
    4,
    0.065,
  );

  addFlowChannel(
    'load_ev',
    [
      new THREE.Vector3(-1.0, 4.5, -11.35),
      new THREE.Vector3(-1.0, 4.5, -4.5),
      new THREE.Vector3(-17.8, 4.5, -4.5),
      new THREE.Vector3(-21.8, 3.55, 2.8),
      new THREE.Vector3(-24.0, 1.9, 11.15),
    ],
    0x16a34a,
    4,
    0.065,
  );

  addFlowChannel(
    'load_cooling',
    [
      new THREE.Vector3(1.1, 4.5, -11.35),
      new THREE.Vector3(1.1, 4.5, -4.15),
      new THREE.Vector3(17.5, 4.5, -4.15),
      new THREE.Vector3(21.4, 3.3, -1.4),
      new THREE.Vector3(24.2, 2.1, 1.8),
    ],
    0x38bdf8,
    4,
    0.07,
  );

  const assetGroups: Record<AssetId, THREE.Group> = {
    grid_substation: gridSubstation,
    rooftop_solar: rooftopSolar,
    bess: bessGroup,
    induction_furnace: furnaceGroup,
    cnc_line: cncGroup,
    compressors: compGroup,
    cooling_pumps: coolingGroup,
    ev_charging: evGroup,
    dg_backup: dgGroup,
    legacy_boiler: boilerGroup,
  };

  const labelAnchors: Record<AssetId, THREE.Vector3> = {
    grid_substation: new THREE.Vector3(-26.5, 5.4, -14.8),
    rooftop_solar: new THREE.Vector3(0.0, 8.6, -7.2),
    bess: new THREE.Vector3(26.2, 4.5, -14.2),
    induction_furnace: new THREE.Vector3(-13.6, 6.2, 3.2),
    cnc_line: new THREE.Vector3(0.0, 4.0, 3.2),
    compressors: new THREE.Vector3(13.4, 4.3, 3.4),
    cooling_pumps: new THREE.Vector3(25.8, 5.0, 1.8),
    ev_charging: new THREE.Vector3(-24.0, 4.5, 12.6),
    dg_backup: new THREE.Vector3(26.2, 4.7, 12.6),
    legacy_boiler: new THREE.Vector3(14.2, 5.8, 12.6),
  };

  return {
    assetGroups,
    labelAnchors,
    interactables,
    selectionRing,
    hoverRing,
    flowChannels,
    dynamicParts: {
      furnaceMoltenMesh,
      furnaceLight,
      coolingFanGroup,
      bessSocFillMesh,
      bessStatusBeacon,
      dgStatusBeacon,
      gridStatusBeacon,
      evBeacon,
      cncBeacons,
      solarPanelsMat: matSolar,
      boilerSmokePuffs,
      boilerEmberMesh,
      boilerStatusBeacon,
    },
    dispose: () => {
      disposables.forEach((d) => d.dispose());
    },
  };
}
