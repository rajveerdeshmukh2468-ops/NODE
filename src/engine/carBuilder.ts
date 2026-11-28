import * as THREE from 'three';
import {
  TIRE_COMPOUNDS,
  type CarConfig,
  type FuelPumpType,
  type HeadlightMode,
  type TireCompound,
} from '../types/game';
import { createCarLiveryTexture, createContactShadowTexture, createPolicePlateTexture } from './textures';

import type { CarUpgradeLevels } from '../types/game';

export interface BuiltCar {
  root: THREE.Group;
  chassisGroup: THREE.Group;
  frontLeftSteer: THREE.Group;
  frontRightSteer: THREE.Group;
  cockpitSteeringWheel: THREE.Group;
  wheels: THREE.Group[];
  brakeLightsMat: THREE.MeshStandardMaterial;
  exhaustFlames: THREE.Mesh[];
  flameMat: THREE.MeshBasicMaterial;
  updateConfig: (config: CarConfig, maxAnisotropy: number) => void;
  setUpgradeLevels: (upgrades: CarUpgradeLevels) => void;
  setActivePumpGlow: (pump: FuelPumpType) => void;
  setActiveTireCompound: (compound: TireCompound) => void;
  setNitroFlames: (isBoosting: boolean, highSpeedThrottle: boolean, timeSec: number) => void;
  setHeadlights: (mode: HeadlightMode) => void;
  setHazards: (on: boolean, blinkOn: boolean) => void;
  setWipers: (on: boolean, timeSec: number) => void;
  setLightbar: (active: boolean, strobe: boolean, timeSec: number) => void;
  setCockpitView: (isCockpit: boolean) => void;
  dispose: () => void;
}

function createWheelAssembly(
  rimStyle: CarConfig['rimStyle'],
  rimFinish: CarConfig['rimFinish'],
  tireCompoundMat: THREE.MeshStandardMaterial,
  isFront: boolean,
  carModel?: CarConfig['carModel'],
  brakeLevel = 0,
): THREE.Group {
  const wheelGroup = new THREE.Group();
  const isSuv = carModel === 'magnite_gt';
  const isF1 = carModel === 'f1_car';

  const tireMat = new THREE.MeshStandardMaterial({
    color: 0x16191f,
    roughness: 0.85,
    metalness: 0.05,
  });

  const rimColorMap: Record<CarConfig['rimFinish'], number> = {
    silver: 0xd4dae3,
    anthracite: 0x2d333d,
    gold: 0xd4a438,
  };
  const rimMat = new THREE.MeshStandardMaterial({
    color: isSuv && rimFinish === 'silver' ? 0xe6ebf2 : rimColorMap[rimFinish],
    roughness: rimFinish === 'anthracite' ? 0.35 : 0.16,
    metalness: 0.9,
  });
  const blackAlloyBarrelMat = new THREE.MeshStandardMaterial({
    color: 0x11151d,
    roughness: 0.32,
    metalness: 0.55,
  });

  const caliperColor =
    brakeLevel >= 4 ? 0x06b6d4 : brakeLevel >= 2 ? 0xf59e0b : 0xdc2626;
  const caliperMat = new THREE.MeshStandardMaterial({
    color: caliperColor,
    emissive: brakeLevel >= 4 ? 0x0891b2 : 0x000000,
    emissiveIntensity: brakeLevel >= 4 ? 0.25 : 0,
    roughness: 0.28,
    metalness: 0.45,
  });

  const radius = isSuv ? (isFront ? 0.39 : 0.4) : isF1 ? 0.355 : isFront ? 0.36 : 0.38;
  const width = isSuv ? (isFront ? 0.25 : 0.27) : isF1 ? (isFront ? 0.33 : 0.41) : isFront ? 0.27 : 0.31;

  // Tire outer cylinder
  const tireGeo = new THREE.CylinderGeometry(radius, radius, width, 24);
  tireGeo.rotateZ(Math.PI / 2);
  const tire = new THREE.Mesh(tireGeo, tireMat);
  tire.castShadow = true;
  wheelGroup.add(tire);

  // Colored tire compound sidewall stripe (Pirelli-style outer shoulder ring)
  const stripeGeo = new THREE.TorusGeometry(radius * 0.81, 0.016, 8, 26);
  stripeGeo.rotateY(Math.PI / 2);
  const outerStripe = new THREE.Mesh(stripeGeo, tireCompoundMat);
  outerStripe.position.x = -width * 0.502;
  wheelGroup.add(outerStripe);

  // Rim barrel (gloss black inner barrel for dual-tone Magnite GT alloy wheels)
  const rimBarrelGeo = new THREE.CylinderGeometry(radius * 0.68, radius * 0.68, width + 0.01, 20);
  rimBarrelGeo.rotateZ(Math.PI / 2);
  const rimBarrel = new THREE.Mesh(rimBarrelGeo, isSuv ? blackAlloyBarrelMat : rimMat);
  wheelGroup.add(rimBarrel);

  if (isSuv) {
    // Machined-silver outer rim flange highlight
    const flangeGeo = new THREE.TorusGeometry(radius * 0.66, 0.015, 8, 24);
    flangeGeo.rotateY(Math.PI / 2);
    const flange = new THREE.Mesh(flangeGeo, rimMat);
    flange.position.x = -width * 0.49;
    wheelGroup.add(flange);
  }

  // Brake rotor disc (scales up with brake upgrade level)
  const rotorScale = 0.56 + Math.min(5, brakeLevel) * 0.016;
  const rotorGeo = new THREE.CylinderGeometry(radius * rotorScale, radius * rotorScale, 0.04, 18);
  rotorGeo.rotateZ(Math.PI / 2);
  const rotorMat = new THREE.MeshStandardMaterial({
    color: brakeLevel >= 4 ? 0x334155 : 0x64748b,
    metalness: 0.88,
    roughness: brakeLevel >= 4 ? 0.22 : 0.35,
  });
  const rotor = new THREE.Mesh(rotorGeo, rotorMat);
  wheelGroup.add(rotor);

  // Brake caliper (larger multi-piston housing at higher brake stages)
  const caliperGeo = new THREE.BoxGeometry(
    0.085,
    0.155 + Math.min(5, brakeLevel) * 0.01,
    0.11 + Math.min(5, brakeLevel) * 0.008,
  );
  const caliper = new THREE.Mesh(caliperGeo, caliperMat);
  caliper.position.set(-0.01, 0.05, 0.12 + Math.min(5, brakeLevel) * 0.005);
  wheelGroup.add(caliper);

  // Spokes by style
  const spokeHolder = new THREE.Group();
  if (rimStyle === 'turbofan') {
    const discGeo = new THREE.CylinderGeometry(radius * 0.65, radius * 0.65, width + 0.025, 20);
    discGeo.rotateZ(Math.PI / 2);
    const disc = new THREE.Mesh(discGeo, rimMat);
    spokeHolder.add(disc);

    const vaneMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.5, metalness: 0.3 });
    for (let i = 0; i < 8; i++) {
      const vane = new THREE.Mesh(new THREE.BoxGeometry(width + 0.032, 0.025, radius * 0.52), vaneMat);
      vane.rotation.x = (i * Math.PI) / 4;
      spokeHolder.add(vane);
    }
  } else {
    const spokeCount = rimStyle === 'five_spoke' ? 5 : 10;
    const spokeThickness = rimStyle === 'five_spoke' ? (isSuv ? 0.052 : 0.045) : 0.024;
    for (let i = 0; i < spokeCount; i++) {
      if (isSuv && rimStyle === 'five_spoke') {
        // Dual-tone: black recessed spoke base + machined-silver outer face
        const baseSpoke = new THREE.Mesh(
          new THREE.BoxGeometry(width + 0.015, radius * 1.24, spokeThickness + 0.02),
          blackAlloyBarrelMat,
        );
        baseSpoke.rotation.x = (i * Math.PI) / spokeCount;
        spokeHolder.add(baseSpoke);

        const machinedFace = new THREE.Mesh(
          new THREE.BoxGeometry(width * 0.36, radius * 1.22, spokeThickness * 0.72),
          rimMat,
        );
        machinedFace.position.x = -width * 0.35;
        machinedFace.rotation.x = (i * Math.PI) / spokeCount;
        spokeHolder.add(machinedFace);
      } else {
        const spoke = new THREE.Mesh(
          new THREE.BoxGeometry(width + 0.02, radius * 1.24, spokeThickness),
          rimMat,
        );
        spoke.rotation.x = (i * Math.PI) / spokeCount;
        spokeHolder.add(spoke);
      }
    }
  }

  // Center lock hub
  const hubGeo = new THREE.CylinderGeometry(0.075, 0.075, width + 0.04, 12);
  hubGeo.rotateZ(Math.PI / 2);
  const hub = new THREE.Mesh(
    hubGeo,
    new THREE.MeshStandardMaterial({
      color: isSuv ? 0x11151d : 0xef4444,
      metalness: 0.8,
      roughness: 0.25,
    }),
  );
  spokeHolder.add(hub);

  wheelGroup.add(spokeHolder);
  return wheelGroup;
}

export function buildCustomCar(
  initialConfig: CarConfig,
  maxAnisotropy: number,
  isSoftwareGl: boolean,
  isGhost = false,
): BuiltCar {
  const root = new THREE.Group();
  const chassisGroup = new THREE.Group();
  root.add(chassisGroup);

  const dynamicDisposables: Array<{ dispose: () => void }> = [];
  let currentLiveryTex: THREE.Texture | null = null;

  // Grounded radial contact shadow (hidden for ghost car)
  const shadowTex = createContactShadowTexture();
  dynamicDisposables.push(shadowTex);
  const shadowPlane = new THREE.Mesh(
    new THREE.PlaneGeometry(3.2, 5.4),
    new THREE.MeshBasicMaterial({
      map: shadowTex,
      transparent: true,
      opacity: isGhost ? 0 : 0.65,
      depthWrite: false,
    }),
  );
  shadowPlane.rotation.x = -Math.PI / 2;
  shadowPlane.position.y = 0.025;
  shadowPlane.visible = !isGhost;
  root.add(shadowPlane);

  // Materials
  const bodyMat = new THREE.MeshPhysicalMaterial({
    color: isGhost ? 0x38bdf8 : 0xffffff,
    emissive: isGhost ? 0x0284c7 : 0x000000,
    emissiveIntensity: isGhost ? 0.55 : 0,
    metalness: isGhost ? 0.2 : 0.65,
    roughness: isGhost ? 0.25 : 0.22,
    clearcoat: isGhost ? 0.4 : 1.0,
    clearcoatRoughness: 0.08,
    transparent: isGhost,
    opacity: isGhost ? 0.38 : 1.0,
    depthWrite: !isGhost,
  });

  const accentCarbonMat = new THREE.MeshStandardMaterial({
    color: isGhost ? 0x0ea5e9 : 0x161920,
    emissive: isGhost ? 0x0369a1 : 0x000000,
    emissiveIntensity: isGhost ? 0.35 : 0,
    metalness: 0.25,
    roughness: 0.42,
    transparent: isGhost,
    opacity: isGhost ? 0.32 : 1.0,
    depthWrite: !isGhost,
  });

  const glassMat = new THREE.MeshPhysicalMaterial({
    color: isGhost ? 0x7dd3fc : 0x0b1322,
    metalness: 0.1,
    roughness: 0.06,
    clearcoat: 1.0,
    transparent: true,
    opacity: isGhost ? 0.28 : isSoftwareGl ? 0.78 : 0.85,
    depthWrite: !isGhost,
  });

  const headlightMat = new THREE.MeshStandardMaterial({
    color: 0xf8fafc,
    emissive: isGhost ? 0x38bdf8 : 0xe0f2fe,
    emissiveIntensity: isGhost ? 1.8 : 2.2,
    roughness: 0.1,
    transparent: isGhost,
    opacity: isGhost ? 0.65 : 1.0,
  });

  const brakeLightsMat = new THREE.MeshStandardMaterial({
    color: isGhost ? 0x38bdf8 : 0x7f1d1d,
    emissive: isGhost ? 0x38bdf8 : 0xef4444,
    emissiveIntensity: isGhost ? 1.5 : 1.1,
    roughness: 0.2,
    transparent: isGhost,
    opacity: isGhost ? 0.65 : 1.0,
  });

  const exhaustMat = new THREE.MeshStandardMaterial({
    color: isGhost ? 0x38bdf8 : 0x94a3b8,
    metalness: 0.92,
    roughness: 0.18,
    transparent: isGhost,
    opacity: isGhost ? 0.35 : 1.0,
  });

  const flameMat = new THREE.MeshBasicMaterial({
    color: 0xf97316,
    transparent: true,
    opacity: 0.0,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });

  const innerFlameMat = new THREE.MeshBasicMaterial({
    color: 0x38bdf8,
    transparent: true,
    opacity: 0.0,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });

  const hazardMat = new THREE.MeshStandardMaterial({
    color: 0x78350f,
    emissive: 0xf59e0b,
    emissiveIntensity: 0.1,
    roughness: 0.2,
    transparent: isGhost,
    opacity: isGhost ? 0.5 : 1.0,
  });

  const beamMat = new THREE.MeshBasicMaterial({
    color: 0xe0f2fe,
    transparent: true,
    opacity: 0,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });

  const lightbarRedMat = new THREE.MeshStandardMaterial({
    color: 0x7f1d1d,
    emissive: 0xef4444,
    emissiveIntensity: 0.25,
    roughness: 0.15,
    transparent: isGhost,
    opacity: isGhost ? 0.5 : 1.0,
  });
  const lightbarBlueMat = new THREE.MeshStandardMaterial({
    color: 0x1e3a8a,
    emissive: 0x3b82f6,
    emissiveIntensity: 0.25,
    roughness: 0.15,
    transparent: isGhost,
    opacity: isGhost ? 0.5 : 1.0,
  });
  const policePlateTex = createPolicePlateTexture(maxAnisotropy);
  const policePlateMat = new THREE.MeshStandardMaterial({
    map: policePlateTex,
    roughness: 0.35,
    metalness: 0.2,
    transparent: isGhost,
    opacity: isGhost ? 0.45 : 1.0,
  });
  const matteCladdingMat = new THREE.MeshStandardMaterial({
    color: isGhost ? 0x0ea5e9 : 0x171a21,
    emissive: isGhost ? 0x0369a1 : 0x000000,
    emissiveIntensity: isGhost ? 0.3 : 0,
    roughness: 0.78,
    metalness: 0.08,
    transparent: isGhost,
    opacity: isGhost ? 0.32 : 1.0,
    depthWrite: !isGhost,
  });
  const satinSilverMat = new THREE.MeshStandardMaterial({
    color: isGhost ? 0x7dd3fc : 0xcbd5e1,
    emissive: isGhost ? 0x0284c7 : 0x000000,
    emissiveIntensity: isGhost ? 0.3 : 0,
    roughness: 0.26,
    metalness: 0.86,
    transparent: isGhost,
    opacity: isGhost ? 0.35 : 1.0,
    depthWrite: !isGhost,
  });
  const chromeHandleMat = new THREE.MeshStandardMaterial({
    color: isGhost ? 0xbae6fd : 0xf1f5f9,
    roughness: 0.1,
    metalness: 0.96,
    transparent: isGhost,
    opacity: isGhost ? 0.4 : 1.0,
    depthWrite: !isGhost,
  });
  const titaniumExhaustMat = new THREE.MeshStandardMaterial({
    color: isGhost ? 0x38bdf8 : 0x6366f1,
    emissive: isGhost ? 0x0284c7 : 0x1e1b4b,
    emissiveIntensity: isGhost ? 0.35 : 0.2,
    metalness: 0.94,
    roughness: 0.14,
    transparent: isGhost,
    opacity: isGhost ? 0.35 : 1.0,
  });
  const nitroBottleMat = new THREE.MeshStandardMaterial({
    color: isGhost ? 0x38bdf8 : 0x0284c7,
    emissive: isGhost ? 0x0284c7 : 0x0369a1,
    emissiveIntensity: 0.42,
    metalness: 0.78,
    roughness: 0.2,
    transparent: isGhost,
    opacity: isGhost ? 0.4 : 1.0,
  });
  const cyanAccentMat = new THREE.MeshStandardMaterial({
    color: 0x06b6d4,
    emissive: 0x0891b2,
    emissiveIntensity: 0.55,
    metalness: 0.6,
    roughness: 0.25,
    transparent: isGhost,
    opacity: isGhost ? 0.4 : 1.0,
  });
  dynamicDisposables.push(
    flameMat,
    innerFlameMat,
    hazardMat,
    beamMat,
    lightbarRedMat,
    lightbarBlueMat,
    policePlateTex,
    policePlateMat,
    matteCladdingMat,
    satinSilverMat,
    chromeHandleMat,
    titaniumExhaustMat,
    nitroBottleMat,
    cyanAccentMat,
  );

  const tireCompoundMat = new THREE.MeshStandardMaterial({
    color: isGhost ? 0x38bdf8 : TIRE_COMPOUNDS[initialConfig.tireCompound].sidewallColor,
    emissive: isGhost ? 0x0284c7 : TIRE_COMPOUNDS[initialConfig.tireCompound].sidewallColor,
    emissiveIntensity: isGhost ? 0.45 : 0.25,
    roughness: 0.45,
    metalness: 0.1,
    transparent: isGhost,
    opacity: isGhost ? 0.35 : 1.0,
    depthWrite: !isGhost,
  });
  dynamicDisposables.push(tireCompoundMat);

  // Groups for swappable silhouette parts & performance upgrades
  const bodyMeshGroup = new THREE.Group();
  const aeroGroup = new THREE.Group();
  const upgradePartsGroup = new THREE.Group();
  const cockpitExteriorMeshes: THREE.Object3D[] = [];
  chassisGroup.add(bodyMeshGroup);
  chassisGroup.add(aeroGroup);
  chassisGroup.add(upgradePartsGroup);

  let currentConfig: CarConfig = { ...initialConfig };
  let currentUpgrades: CarUpgradeLevels = {
    engine: 0,
    gearbox: 0,
    brakes: 0,
    nitro: 0,
  };
  let nitroFlameScale = 1.0;

  // Wheels
  const frontLeftSteer = new THREE.Group();
  const frontRightSteer = new THREE.Group();
  const rearLeftMount = new THREE.Group();
  const rearRightMount = new THREE.Group();

  frontLeftSteer.position.set(-0.96, 0.36, 1.38);
  frontRightSteer.position.set(0.96, 0.36, 1.38);
  rearLeftMount.position.set(-0.98, 0.38, -1.36);
  rearRightMount.position.set(0.98, 0.38, -1.36);

  root.add(frontLeftSteer, frontRightSteer, rearLeftMount, rearRightMount);
  const wheels: THREE.Group[] = [];

  // Twin-layer dual exhaust flames (outer orange + inner electric-blue core)
  const exhaustTips: THREE.Mesh[] = [];
  const exhaustFlames: THREE.Mesh[] = [];
  const innerFlames: THREE.Mesh[] = [];
  const outerFlameGeo = new THREE.ConeGeometry(0.115, 0.95, 12);
  outerFlameGeo.rotateX(-Math.PI / 2);
  outerFlameGeo.translate(0, 0, -0.45);
  const innerFlameGeo = new THREE.ConeGeometry(0.068, 0.72, 12);
  innerFlameGeo.rotateX(-Math.PI / 2);
  innerFlameGeo.translate(0, 0, -0.34);

  [-0.38, 0.38].forEach((x) => {
    const tip = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.09, 0.24, 14), exhaustMat);
    tip.rotation.x = Math.PI / 2;
    tip.position.set(x, 0.25, -2.26);
    chassisGroup.add(tip);
    exhaustTips.push(tip);

    const outerFlame = new THREE.Mesh(outerFlameGeo, flameMat);
    outerFlame.position.set(x, 0.25, -2.35);
    outerFlame.visible = false;
    chassisGroup.add(outerFlame);
    exhaustFlames.push(outerFlame);

    const innerFlame = new THREE.Mesh(innerFlameGeo, innerFlameMat);
    innerFlame.position.set(x, 0.25, -2.36);
    innerFlame.visible = false;
    chassisGroup.add(innerFlame);
    innerFlames.push(innerFlame);
  });

  // Headlight forward projection cones
  const beamGroup = new THREE.Group();
  const beamGeo = new THREE.ConeGeometry(1.4, 11.0, 14, 1, true);
  beamGeo.rotateX(Math.PI / 2);
  beamGeo.translate(0, 0, 5.5);
  [-0.72, 0.72].forEach((hx) => {
    const beam = new THREE.Mesh(beamGeo, beamMat);
    beam.position.set(hx, 0.46, 2.24);
    beamGroup.add(beam);
  });
  beamGroup.visible = !isGhost;
  chassisGroup.add(beamGroup);

  // Windshield wipers (mounted at cowl base)
  const wiperPivots: THREE.Group[] = [];
  if (!isGhost) {
    [-0.38, 0.26].forEach((wx) => {
      const pivot = new THREE.Group();
      pivot.position.set(wx, 0.74, 0.78);
      const blade = new THREE.Mesh(
        new THREE.BoxGeometry(0.56, 0.022, 0.028),
        accentCarbonMat,
      );
      blade.position.set(0.24, 0.02, 0.04);
      blade.rotation.y = 0.22;
      pivot.add(blade);
      chassisGroup.add(pivot);
      wiperPivots.push(pivot);
    });
  }

  // Interior cockpit dash + steering wheel for Cockpit Cam
  const cockpitGroup = new THREE.Group();
  const cockpitSteeringWheel = new THREE.Group();
  if (!isGhost) {
    const dashBoard = new THREE.Mesh(
      new THREE.BoxGeometry(1.38, 0.2, 0.42),
      accentCarbonMat,
    );
    dashBoard.position.set(0, 0.67, 0.58);
    cockpitGroup.add(dashBoard);

    const gaugeCluster = new THREE.Mesh(
      new THREE.BoxGeometry(0.46, 0.11, 0.04),
      new THREE.MeshBasicMaterial({ color: 0x06b6d4 }),
    );
    gaugeCluster.position.set(0, 0.79, 0.44);
    cockpitGroup.add(gaugeCluster);

    cockpitSteeringWheel.position.set(0, 0.76, 0.34);
    cockpitSteeringWheel.rotation.x = -0.28;
    const rim = new THREE.Mesh(
      new THREE.TorusGeometry(0.155, 0.02, 8, 22),
      accentCarbonMat,
    );
    cockpitSteeringWheel.add(rim);
    const spoke = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.03, 0.02), accentCarbonMat);
    cockpitSteeringWheel.add(spoke);
    const topMarker = new THREE.Mesh(
      new THREE.BoxGeometry(0.032, 0.042, 0.045),
      new THREE.MeshBasicMaterial({ color: 0xf59e0b }),
    );
    topMarker.position.set(0, 0.155, 0);
    cockpitSteeringWheel.add(topMarker);
    cockpitGroup.add(cockpitSteeringWheel);

    cockpitGroup.visible = false;
    chassisGroup.add(cockpitGroup);
  }

  function rebuildBodySilhouette(carModel: CarConfig['carModel']): void {
    cockpitExteriorMeshes.length = 0;
    while (bodyMeshGroup.children.length > 0) {
      const child = bodyMeshGroup.children[0];
      bodyMeshGroup.remove(child);
      if (child instanceof THREE.Mesh) {
        child.geometry.dispose();
      }
    }

    const isSuv = carModel === 'magnite_gt';
    const isF1 = carModel === 'f1_car';

    if (!isSuv && !isF1) {
      // Lower carbon chassis floor tub (sports models)
      const floorTub = new THREE.Mesh(new THREE.BoxGeometry(1.94, 0.14, 4.42), accentCarbonMat);
      floorTub.position.set(0, 0.22, 0);
      floorTub.castShadow = true;
      bodyMeshGroup.add(floorTub);

      // Side skirts
      [-0.99, 0.99].forEach((sx) => {
        const skirt = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.12, 2.3), accentCarbonMat);
        skirt.position.set(sx, 0.2, 0);
        bodyMeshGroup.add(skirt);
      });
    }

    if (carModel === 'f1_car') {
      // Formula 1 Single-Seater: Carbon ground-effect floor, needle nose, Halo cockpit, sidepods & exposed double wishbones
      const floorPlank = new THREE.Mesh(new THREE.BoxGeometry(1.42, 0.05, 2.74), accentCarbonMat);
      floorPlank.position.set(0, 0.135, -0.24);
      floorPlank.castShadow = true;
      floorPlank.receiveShadow = true;
      bodyMeshGroup.add(floorPlank);

      // Ground-effect floor edge fences & Venturi rear diffuser
      [-0.73, 0.73].forEach((fx) => {
        const floorEdge = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.065, 2.18), accentCarbonMat);
        floorEdge.position.set(fx, 0.155, -0.2);
        bodyMeshGroup.add(floorEdge);

        const bargeWing = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.18, 0.42), accentCarbonMat);
        bargeWing.position.set(fx * 0.85, 0.24, 0.72);
        bargeWing.rotation.y = fx > 0 ? -0.22 : 0.22;
        bodyMeshGroup.add(bargeWing);
      });

      const rearDiffuserTray = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.1, 0.42), accentCarbonMat);
      rearDiffuserTray.position.set(0, 0.18, -1.86);
      rearDiffuserTray.rotation.x = -0.14;
      bodyMeshGroup.add(rearDiffuserTray);

      for (let d = -2; d <= 2; d++) {
        const fin = new THREE.Mesh(new THREE.BoxGeometry(0.028, 0.14, 0.36), accentCarbonMat);
        fin.position.set(d * 0.23, 0.2, -1.94);
        bodyMeshGroup.add(fin);
      }

      // Slim central carbon-monocoque survival cell
      const monocoque = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.34, 2.28), bodyMat);
      monocoque.position.set(0, 0.37, -0.04);
      monocoque.castShadow = true;
      monocoque.receiveShadow = true;
      bodyMeshGroup.add(monocoque);

      // Sloped needle nose cone
      const noseCone = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.21, 1.32), bodyMat);
      noseCone.position.set(0, 0.34, 1.56);
      noseCone.rotation.x = 0.12;
      noseCone.castShadow = true;
      bodyMeshGroup.add(noseCone);

      const noseTip = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.1, 0.56), bodyMat);
      noseTip.position.set(0, 0.23, 2.26);
      noseTip.rotation.x = 0.08;
      noseTip.castShadow = true;
      bodyMeshGroup.add(noseTip);

      // Cockpit recess + seat + driver helmet
      const cockpitTub = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.12, 0.94), matteCladdingMat);
      cockpitTub.position.set(0, 0.51, 0.22);
      bodyMeshGroup.add(cockpitTub);

      const headrest = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.14, 0.24), matteCladdingMat);
      headrest.position.set(0, 0.59, -0.12);
      bodyMeshGroup.add(headrest);

      const helmet = new THREE.Mesh(new THREE.SphereGeometry(0.145, 16, 12), satinSilverMat);
      helmet.position.set(0, 0.62, 0.06);
      helmet.castShadow = true;
      bodyMeshGroup.add(helmet);
      cockpitExteriorMeshes.push(helmet);

      const visor = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.065, 0.12), glassMat);
      visor.position.set(0, 0.63, 0.16);
      bodyMeshGroup.add(visor);
      cockpitExteriorMeshes.push(visor);

      // Titanium Halo safety hoop (hidden in Cockpit Cam)
      const haloStem = new THREE.Mesh(new THREE.BoxGeometry(0.042, 0.21, 0.05), accentCarbonMat);
      haloStem.position.set(0, 0.62, 0.67);
      haloStem.rotation.x = -0.34;
      bodyMeshGroup.add(haloStem);
      cockpitExteriorMeshes.push(haloStem);

      [-0.19, 0.19].forEach((hx) => {
        const sign = Math.sign(hx);
        const haloArm = new THREE.Mesh(new THREE.BoxGeometry(0.042, 0.042, 0.86), accentCarbonMat);
        haloArm.position.set(hx * 0.72, 0.72, 0.25);
        haloArm.rotation.y = sign * 0.19;
        bodyMeshGroup.add(haloArm);
        cockpitExteriorMeshes.push(haloArm);
      });

      // Overhead Roll-Hoop Airbox, T-Cam, Coke-Bottle Engine Cover & Shark Fin
      const airbox = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.3, 0.72), bodyMat);
      airbox.position.set(0, 0.73, -0.44);
      airbox.castShadow = true;
      bodyMeshGroup.add(airbox);

      const airboxMouth = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.16, 0.08), matteCladdingMat);
      airboxMouth.position.set(0, 0.77, -0.08);
      bodyMeshGroup.add(airboxMouth);

      const tCamBar = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.032, 0.065), accentCarbonMat);
      tCamBar.position.set(0, 0.93, -0.26);
      bodyMeshGroup.add(tCamBar);

      const engineCover = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.3, 1.24), bodyMat);
      engineCover.position.set(0, 0.47, -1.2);
      engineCover.castShadow = true;
      bodyMeshGroup.add(engineCover);

      const sharkFin = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.3, 1.05), bodyMat);
      sharkFin.position.set(0, 0.73, -1.18);
      sharkFin.castShadow = true;
      bodyMeshGroup.add(sharkFin);

      // Sculpted F1 Sidepods & Radiator Ducts + Wing Mirrors
      [-0.47, 0.47].forEach((sx) => {
        const sign = Math.sign(sx);
        const sidepod = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.28, 1.62), bodyMat);
        sidepod.position.set(sx, 0.35, -0.28);
        sidepod.castShadow = true;
        sidepod.receiveShadow = true;
        bodyMeshGroup.add(sidepod);

        const radiatorInlet = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.2, 0.1), matteCladdingMat);
        radiatorInlet.position.set(sx, 0.39, 0.53);
        bodyMeshGroup.add(radiatorInlet);

        const mirrorStalk = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.022, 0.03), accentCarbonMat);
        mirrorStalk.position.set(sx * 0.84, 0.56, 0.5);
        bodyMeshGroup.add(mirrorStalk);

        const mirrorPod = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.055, 0.09), bodyMat);
        mirrorPod.position.set(sx * 1.02, 0.59, 0.5);
        bodyMeshGroup.add(mirrorPod);

        // Exposed Carbon Double-Wishbone Suspension (Front & Rear)
        [1.46, 1.66].forEach((fz, idx) => {
          const upperWish = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.026, 0.045), accentCarbonMat);
          upperWish.position.set(sign * 0.55, 0.44, fz);
          upperWish.rotation.y = sign * (idx === 0 ? -0.18 : 0.16);
          bodyMeshGroup.add(upperWish);

          const lowerWish = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.024, 0.048), accentCarbonMat);
          lowerWish.position.set(sign * 0.55, 0.27, fz);
          lowerWish.rotation.y = sign * (idx === 0 ? -0.18 : 0.16);
          bodyMeshGroup.add(lowerWish);
        });

        const pushrod = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.022, 0.03), accentCarbonMat);
        pushrod.position.set(sign * 0.54, 0.38, 1.56);
        pushrod.rotation.z = sign * -0.24;
        bodyMeshGroup.add(pushrod);

        [-1.36, -1.54].forEach((rz, idx) => {
          const rUpper = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.028, 0.05), accentCarbonMat);
          rUpper.position.set(sign * 0.55, 0.44, rz);
          rUpper.rotation.y = sign * (idx === 0 ? -0.16 : 0.18);
          bodyMeshGroup.add(rUpper);

          const rLower = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.026, 0.052), accentCarbonMat);
          rLower.position.set(sign * 0.55, 0.26, rz);
          rLower.rotation.y = sign * (idx === 0 ? -0.16 : 0.18);
          bodyMeshGroup.add(rLower);
        });
      });

      // Central Rear Crash Attenuator, Tailpipe Shroud, FIA Rain Light & Nose LED
      const tailShroud = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.16, 0.36), accentCarbonMat);
      tailShroud.position.set(0, 0.44, -1.94);
      bodyMeshGroup.add(tailShroud);

      const crashBox = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.14, 0.36), accentCarbonMat);
      crashBox.position.set(0, 0.28, -1.98);
      bodyMeshGroup.add(crashBox);

      const fiaRainLight = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.13, 0.06), brakeLightsMat);
      fiaRainLight.position.set(0, 0.28, -2.17);
      bodyMeshGroup.add(fiaRainLight);

      const noseLaserPod = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.045, 0.08), headlightMat);
      noseLaserPod.position.set(0, 0.23, 2.52);
      bodyMeshGroup.add(noseLaserPod);

      [-0.68, 0.68].forEach((hx) => {
        const frontHazard = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.055, 0.08), hazardMat);
        frontHazard.position.set(hx, 0.42, 0.52);
        bodyMeshGroup.add(frontHazard);

        const rearHazard = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.12, 0.06), hazardMat);
        rearHazard.position.set(hx * 0.72, 0.72, -2.14);
        bodyMeshGroup.add(rearHazard);
      });
    } else if (carModel === 'apex_proto') {
      // Low-slung LMP Prototype body
      const mainHull = new THREE.Mesh(new THREE.BoxGeometry(1.98, 0.36, 4.45), bodyMat);
      mainHull.position.set(0, 0.44, 0);
      mainHull.castShadow = true;
      mainHull.receiveShadow = true;
      bodyMeshGroup.add(mainHull);

      // Sculpted front wheel fenders
      [-0.76, 0.76].forEach((fx) => {
        const fender = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.22, 1.55), bodyMat);
        fender.position.set(fx, 0.62, 1.32);
        fender.castShadow = true;
        bodyMeshGroup.add(fender);

        const rearFender = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.24, 1.65), bodyMat);
        rearFender.position.set(fx, 0.63, -1.25);
        rearFender.castShadow = true;
        bodyMeshGroup.add(rearFender);
      });

      // Teardrop central canopy
      const canopy = new THREE.Mesh(new THREE.BoxGeometry(1.06, 0.38, 1.75), glassMat);
      canopy.position.set(0, 0.74, 0.08);
      canopy.castShadow = true;
      bodyMeshGroup.add(canopy);
      cockpitExteriorMeshes.push(canopy);

      // Roof scoop & dorsal shark fin
      const roof = new THREE.Mesh(new THREE.BoxGeometry(0.84, 0.1, 0.95), bodyMat);
      roof.position.set(0, 0.96, -0.05);
      bodyMeshGroup.add(roof);
      cockpitExteriorMeshes.push(roof);

      const sharkFin = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.42, 1.35), bodyMat);
      sharkFin.position.set(0, 0.9, -1.05);
      sharkFin.castShadow = true;
      bodyMeshGroup.add(sharkFin);
    } else if (carModel === 'drift_v8') {
      // Widebody Muscle Drift Coupe
      const mainHull = new THREE.Mesh(new THREE.BoxGeometry(1.98, 0.46, 4.38), bodyMat);
      mainHull.position.set(0, 0.5, 0);
      mainHull.castShadow = true;
      mainHull.receiveShadow = true;
      bodyMeshGroup.add(mainHull);

      // Wide flared fender arches
      [-0.98, 0.98].forEach((fx) => {
        const archF = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.28, 0.92), bodyMat);
        archF.position.set(fx, 0.48, 1.38);
        bodyMeshGroup.add(archF);
        const archR = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.3, 0.98), bodyMat);
        archR.position.set(fx, 0.5, -1.36);
        bodyMeshGroup.add(archR);
      });

      // Cabin greenhouse
      const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.42, 1.82), glassMat);
      cabin.position.set(0, 0.91, -0.18);
      bodyMeshGroup.add(cabin);
      cockpitExteriorMeshes.push(cabin);

      const roofCap = new THREE.Mesh(new THREE.BoxGeometry(1.42, 0.08, 1.25), bodyMat);
      roofCap.position.set(0, 1.13, -0.2);
      roofCap.castShadow = true;
      bodyMeshGroup.add(roofCap);
      cockpitExteriorMeshes.push(roofCap);

      // Supercharger hood blower scoop
      const scoop = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.16, 0.78), accentCarbonMat);
      scoop.position.set(0, 0.78, 1.15);
      bodyMeshGroup.add(scoop);

      const intake = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.09, 0.12), exhaustMat);
      intake.position.set(0, 0.81, 1.54);
      bodyMeshGroup.add(intake);
    } else if (carModel === 'magnite_gt') {
      // Crimson Magnite GT: Tall-riding 5-door compact urban crossover SUV
      // Raised ground clearance underbody & matte black lower cladding
      const lowerUndertray = new THREE.Mesh(new THREE.BoxGeometry(1.78, 0.12, 4.18), matteCladdingMat);
      lowerUndertray.position.set(0, 0.33, 0);
      lowerUndertray.castShadow = true;
      bodyMeshGroup.add(lowerUndertray);

      // Main sculpted 5-door crossover body shell
      const mainHull = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.56, 4.24), bodyMat);
      mainHull.position.set(0, 0.65, 0);
      mainHull.castShadow = true;
      mainHull.receiveShadow = true;
      bodyMeshGroup.add(mainHull);

      // Sculpted hood with twin raised creases
      const hood = new THREE.Mesh(new THREE.BoxGeometry(1.72, 0.11, 1.42), bodyMat);
      hood.position.set(0, 0.94, 1.24);
      hood.rotation.x = 0.085;
      hood.castShadow = true;
      bodyMeshGroup.add(hood);

      [-0.44, 0.44].forEach((cx) => {
        const crease = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.045, 1.18), bodyMat);
        crease.position.set(cx, 1.0, 1.2);
        crease.rotation.x = 0.085;
        crease.rotation.z = cx > 0 ? -0.14 : 0.14;
        bodyMeshGroup.add(crease);
      });

      // Matte black wheel-arch cladding, black rocker skirts with silver trim inserts, & 4 chrome door handles
      [-0.96, 0.96].forEach((sx) => {
        const sideSign = Math.sign(sx);
        // Black rocker skirt
        const rocker = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.14, 2.02), matteCladdingMat);
        rocker.position.set(sx, 0.35, 0.0);
        bodyMeshGroup.add(rocker);

        // Satin silver rocker trim insert
        const silverInsert = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.055, 1.72), satinSilverMat);
        silverInsert.position.set(sx + sideSign * 0.055, 0.36, 0.0);
        bodyMeshGroup.add(silverInsert);

        // Matte black wheel-arch cladding (front & rear squared crossover arches)
        [1.36, -1.34].forEach((wz) => {
          const archTop = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.09, 0.72), matteCladdingMat);
          archTop.position.set(sx, 0.78, wz);
          bodyMeshGroup.add(archTop);

          const archFront = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.34, 0.12), matteCladdingMat);
          archFront.position.set(sx, 0.59, wz + 0.36);
          archFront.rotation.x = -0.22;
          bodyMeshGroup.add(archFront);

          const archRear = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.34, 0.12), matteCladdingMat);
          archRear.position.set(sx, 0.59, wz - 0.36);
          archRear.rotation.x = 0.22;
          bodyMeshGroup.add(archRear);
        });

        // 4 Chrome door handles (front & rear doors)
        [0.14, -0.58].forEach((hz) => {
          const handle = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.035, 0.18), chromeHandleMat);
          handle.position.set(sx + sideSign * 0.015, 0.81, hz);
          bodyMeshGroup.add(handle);
        });

        // Wing mirrors (gloss black caps)
        const mirror = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.1, 0.15), matteCladdingMat);
        mirror.position.set(sx * 0.9, 1.0, 0.64);
        bodyMeshGroup.add(mirror);
      });

      // Greenhouse with blacked-out A/B/C/D pillars & floating roof
      const cabinGlass = new THREE.Mesh(new THREE.BoxGeometry(1.56, 0.46, 2.34), glassMat);
      cabinGlass.position.set(0, 1.14, -0.34);
      bodyMeshGroup.add(cabinGlass);
      cockpitExteriorMeshes.push(cabinGlass);

      // Blacked-out A/B/C/D pillar trims for floating-roof illusion
      [-0.785, 0.785].forEach((px) => {
        const aPillar = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.52, 0.11), matteCladdingMat);
        aPillar.position.set(px, 1.14, 0.66);
        aPillar.rotation.x = -0.52;
        bodyMeshGroup.add(aPillar);
        cockpitExteriorMeshes.push(aPillar);

        const bPillar = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.47, 0.12), matteCladdingMat);
        bPillar.position.set(px, 1.15, -0.05);
        bodyMeshGroup.add(bPillar);
        cockpitExteriorMeshes.push(bPillar);

        const cPillar = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.47, 0.13), matteCladdingMat);
        cPillar.position.set(px, 1.15, -0.78);
        bodyMeshGroup.add(cPillar);
        cockpitExteriorMeshes.push(cPillar);

        const dPillar = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.48, 0.22), matteCladdingMat);
        dPillar.position.set(px, 1.15, -1.42);
        dPillar.rotation.x = 0.26;
        bodyMeshGroup.add(dPillar);
        cockpitExteriorMeshes.push(dPillar);
      });

      // Contrasting floating roof cap + satin silver roof rails + subtle rear roof spoiler
      const floatingRoof = new THREE.Mesh(new THREE.BoxGeometry(1.52, 0.07, 1.88), matteCladdingMat);
      floatingRoof.position.set(0, 1.4, -0.44);
      floatingRoof.castShadow = true;
      bodyMeshGroup.add(floatingRoof);
      cockpitExteriorMeshes.push(floatingRoof);

      [-0.64, 0.64].forEach((rx) => {
        const rail = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.055, 1.62), satinSilverMat);
        rail.position.set(rx, 1.455, -0.44);
        bodyMeshGroup.add(rail);
        cockpitExteriorMeshes.push(rail);
      });

      const roofSpoiler = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.06, 0.28), bodyMat);
      roofSpoiler.position.set(0, 1.4, -1.52);
      roofSpoiler.rotation.x = -0.14;
      roofSpoiler.castShadow = true;
      bodyMeshGroup.add(roofSpoiler);
      cockpitExteriorMeshes.push(roofSpoiler);

      // Front Fascia: Matte black bumper chin + Silver skid-plate + Large octagonal dark grille + Satin silver C-brackets
      const frontBumperTrim = new THREE.Mesh(new THREE.BoxGeometry(1.86, 0.22, 0.14), matteCladdingMat);
      frontBumperTrim.position.set(0, 0.42, 2.1);
      bodyMeshGroup.add(frontBumperTrim);

      const frontSkidPlate = new THREE.Mesh(new THREE.BoxGeometry(1.12, 0.12, 0.12), satinSilverMat);
      frontSkidPlate.position.set(0, 0.34, 2.14);
      bodyMeshGroup.add(frontSkidPlate);

      // Octagonal dark grille (wide center + tapered upper/lower bevel)
      const grilleMain = new THREE.Mesh(new THREE.BoxGeometry(1.06, 0.34, 0.09), matteCladdingMat);
      grilleMain.position.set(0, 0.67, 2.13);
      bodyMeshGroup.add(grilleMain);
      const grilleTop = new THREE.Mesh(new THREE.BoxGeometry(0.86, 0.1, 0.09), matteCladdingMat);
      grilleTop.position.set(0, 0.85, 2.11);
      bodyMeshGroup.add(grilleTop);

      // Horizontal chrome/silver grille slats
      for (let g = 0; g < 3; g++) {
        const slat = new THREE.Mesh(new THREE.BoxGeometry(0.88, 0.024, 0.1), satinSilverMat);
        slat.position.set(0, 0.58 + g * 0.095, 2.14);
        bodyMeshGroup.add(slat);
      }

      // Satin silver C-brackets framing the octagonal grille
      [-0.56, 0.56].forEach((bx) => {
        const sign = Math.sign(bx);
        const vertBar = new THREE.Mesh(new THREE.BoxGeometry(0.065, 0.36, 0.1), satinSilverMat);
        vertBar.position.set(bx, 0.67, 2.14);
        bodyMeshGroup.add(vertBar);

        const topArm = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.055, 0.1), satinSilverMat);
        topArm.position.set(bx - sign * 0.06, 0.84, 2.14);
        topArm.rotation.z = sign * 0.36;
        bodyMeshGroup.add(topArm);

        const botArm = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.055, 0.1), satinSilverMat);
        botArm.position.set(bx - sign * 0.06, 0.5, 2.14);
        botArm.rotation.z = -sign * 0.36;
        bodyMeshGroup.add(botArm);
      });

      // Sharp angular LED headlights + Vertical L-shaped lower bumper LED DRLs
      [-0.72, 0.72].forEach((hx) => {
        const sign = Math.sign(hx);
        const headlight = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.095, 0.11), headlightMat);
        headlight.position.set(hx, 0.85, 2.1);
        headlight.rotation.z = -sign * 0.14;
        headlight.rotation.y = sign * 0.14;
        bodyMeshGroup.add(headlight);

        // Vertical L-shaped DRL stem & lower horizontal foot
        const drlVert = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.21, 0.08), headlightMat);
        drlVert.position.set(hx + sign * 0.08, 0.51, 2.15);
        bodyMeshGroup.add(drlVert);

        const drlFoot = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.045, 0.08), headlightMat);
        drlFoot.position.set(hx + sign * 0.02, 0.41, 2.15);
        bodyMeshGroup.add(drlFoot);

        const frontHazard = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.06, 0.08), hazardMat);
        frontHazard.position.set(hx * 1.18, 0.77, 2.11);
        bodyMeshGroup.add(frontHazard);
      });

      // Rear Fascia: Matte black bumper + Silver rear skid-plate + Wraparound LED taillights
      const rearBumper = new THREE.Mesh(new THREE.BoxGeometry(1.86, 0.24, 0.16), matteCladdingMat);
      rearBumper.position.set(0, 0.42, -2.08);
      bodyMeshGroup.add(rearBumper);

      const rearSkidPlate = new THREE.Mesh(new THREE.BoxGeometry(1.16, 0.12, 0.12), satinSilverMat);
      rearSkidPlate.position.set(0, 0.34, -2.14);
      bodyMeshGroup.add(rearSkidPlate);

      const hatchTrim = new THREE.Mesh(new THREE.BoxGeometry(1.36, 0.05, 0.08), satinSilverMat);
      hatchTrim.position.set(0, 0.72, -2.13);
      bodyMeshGroup.add(hatchTrim);

      [-0.68, 0.68].forEach((tx) => {
        const tl = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.11, 0.1), brakeLightsMat);
        tl.position.set(tx, 0.87, -2.11);
        bodyMeshGroup.add(tl);

        const rearHazard = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.07, 0.08), hazardMat);
        rearHazard.position.set(tx * 1.24, 0.8, -2.11);
        bodyMeshGroup.add(rearHazard);
      });
    } else if (carModel === 'aventador') {
      // Lamborghini Aventador: Low-slung V12 wedge supercar
      const mainHull = new THREE.Mesh(new THREE.BoxGeometry(2.06, 0.34, 4.46), bodyMat);
      mainHull.position.set(0, 0.4, 0);
      mainHull.castShadow = true;
      mainHull.receiveShadow = true;
      bodyMeshGroup.add(mainHull);

      // Sharp wedge nose hood sloping sharply downward toward front splitter
      const wedgeHood = new THREE.Mesh(new THREE.BoxGeometry(1.74, 0.12, 1.56), bodyMat);
      wedgeHood.position.set(0, 0.57, 1.38);
      wedgeHood.rotation.x = 0.145;
      wedgeHood.castShadow = true;
      bodyMeshGroup.add(wedgeHood);

      // Sculpted angular front & rear haunches
      [-0.86, 0.86].forEach((fx) => {
        const frontFender = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.21, 1.52), bodyMat);
        frontFender.position.set(fx, 0.51, 1.34);
        frontFender.rotation.x = 0.08;
        frontFender.castShadow = true;
        bodyMeshGroup.add(frontFender);

        const rearFender = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.27, 1.76), bodyMat);
        rearFender.position.set(fx, 0.55, -1.24);
        rearFender.castShadow = true;
        bodyMeshGroup.add(rearFender);

        // Signature Aventador hexagonal side air intake behind scissor doors
        const sideScoopPocket = new THREE.Mesh(
          new THREE.BoxGeometry(0.14, 0.25, 0.68),
          matteCladdingMat,
        );
        sideScoopPocket.position.set(fx * 1.15, 0.5, -0.45);
        bodyMeshGroup.add(sideScoopPocket);

        const intakeBlade = new THREE.Mesh(
          new THREE.BoxGeometry(0.11, 0.05, 0.56),
          bodyMat,
        );
        intakeBlade.position.set(fx * 1.19, 0.61, -0.48);
        intakeBlade.rotation.x = -0.14;
        bodyMeshGroup.add(intakeBlade);

        // Angular wing mirror on forward A-pillar stem
        const mirror = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.075, 0.13), accentCarbonMat);
        mirror.position.set(fx * 0.96, 0.72, 0.62);
        mirror.rotation.y = fx > 0 ? -0.15 : 0.15;
        bodyMeshGroup.add(mirror);
      });

      // Cab-forward raked panoramic canopy & angular roof spine
      const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.42, 0.33, 1.66), glassMat);
      cabin.position.set(0, 0.76, 0.12);
      bodyMeshGroup.add(cabin);
      cockpitExteriorMeshes.push(cabin);

      const roofCap = new THREE.Mesh(new THREE.BoxGeometry(1.28, 0.065, 1.04), bodyMat);
      roofCap.position.set(0, 0.94, 0.06);
      roofCap.castShadow = true;
      bodyMeshGroup.add(roofCap);
      cockpitExteriorMeshes.push(roofCap);

      // Transparent louvered V12 engine deck with metallic valve covers underneath
      const engineBlock = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.14, 1.04), matteCladdingMat);
      engineBlock.position.set(0, 0.56, -1.16);
      bodyMeshGroup.add(engineBlock);

      [-0.22, 0.22].forEach((vx) => {
        const valveCover = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.07, 0.9), satinSilverMat);
        valveCover.position.set(vx, 0.63, -1.16);
        bodyMeshGroup.add(valveCover);
      });

      const engineGlass = new THREE.Mesh(new THREE.BoxGeometry(0.96, 0.035, 1.1), glassMat);
      engineGlass.position.set(0, 0.69, -1.16);
      engineGlass.rotation.x = 0.07;
      bodyMeshGroup.add(engineGlass);

      for (let i = 0; i < 4; i++) {
        const louver = new THREE.Mesh(new THREE.BoxGeometry(1.06, 0.032, 0.1), accentCarbonMat);
        louver.position.set(0, 0.72 - i * 0.015, -0.78 - i * 0.23);
        louver.rotation.x = 0.18;
        bodyMeshGroup.add(louver);
      }

      // Front Fascia: Dual trapezoidal intakes + central splitter + Y-pattern LED DRL headlights
      [-0.64, 0.64].forEach((ix) => {
        const intake = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.16, 0.1), matteCladdingMat);
        intake.position.set(ix, 0.29, 2.22);
        bodyMeshGroup.add(intake);
      });
      const centerChin = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.07, 0.12), accentCarbonMat);
      centerChin.position.set(0, 0.24, 2.23);
      bodyMeshGroup.add(centerChin);

      [-0.72, 0.72].forEach((hx) => {
        const sign = Math.sign(hx);
        const hlMain = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.065, 0.12), headlightMat);
        hlMain.position.set(hx, 0.45, 2.18);
        hlMain.rotation.z = -sign * 0.18;
        hlMain.rotation.y = sign * 0.22;
        bodyMeshGroup.add(hlMain);

        // Y-shaped LED DRL accent fork
        const drlUpper = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.032, 0.08), headlightMat);
        drlUpper.position.set(hx - sign * 0.06, 0.49, 2.2);
        drlUpper.rotation.z = sign * 0.28;
        bodyMeshGroup.add(drlUpper);

        const frontHazard = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.055, 0.09), hazardMat);
        frontHazard.position.set(hx * 1.24, 0.43, 2.18);
        bodyMeshGroup.add(frontHazard);

        const rearHazard = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.06, 0.09), hazardMat);
        rearHazard.position.set(hx * 1.32, 0.54, -2.23);
        bodyMeshGroup.add(rearHazard);

        // Y-chevron Aventador LED taillights
        const tlOuter = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.065, 0.08), brakeLightsMat);
        tlOuter.position.set(hx * 0.96, 0.56, -2.23);
        bodyMeshGroup.add(tlOuter);

        const tlFork = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.04, 0.08), brakeLightsMat);
        tlFork.position.set(hx * 0.76, 0.6, -2.23);
        tlFork.rotation.z = sign * 0.36;
        bodyMeshGroup.add(tlFork);
      });

      // Hexagonal center exhaust housing + 5-fin rear carbon diffuser
      const exhaustShroud = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.19, 0.14), accentCarbonMat);
      exhaustShroud.position.set(0, 0.34, -2.22);
      bodyMeshGroup.add(exhaustShroud);

      for (let f = -2; f <= 2; f++) {
        const fin = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.17, 0.28), accentCarbonMat);
        fin.position.set(f * 0.34, 0.2, -2.2);
        bodyMeshGroup.add(fin);
      }
    } else if (carModel !== 'police_supercar') {
      // GT-R Spec Coupe (sleek tapered nose & sculpted GT cabin)
      const mainHull = new THREE.Mesh(new THREE.BoxGeometry(1.94, 0.42, 4.4), bodyMat);
      mainHull.position.set(0, 0.47, 0);
      mainHull.castShadow = true;
      mainHull.receiveShadow = true;
      bodyMeshGroup.add(mainHull);

      // Tapered hood deck
      const hood = new THREE.Mesh(new THREE.BoxGeometry(1.78, 0.14, 1.48), bodyMat);
      hood.position.set(0, 0.69, 1.32);
      hood.rotation.x = 0.07;
      hood.castShadow = true;
      bodyMeshGroup.add(hood);

      // Cabin glass & roof
      const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.46, 0.4, 1.85), glassMat);
      cabin.position.set(0, 0.88, -0.16);
      bodyMeshGroup.add(cabin);
      cockpitExteriorMeshes.push(cabin);

      const roofCap = new THREE.Mesh(new THREE.BoxGeometry(1.36, 0.08, 1.22), bodyMat);
      roofCap.position.set(0, 1.09, -0.18);
      roofCap.castShadow = true;
      bodyMeshGroup.add(roofCap);
      cockpitExteriorMeshes.push(roofCap);

      // Side mirror pods
      [-0.86, 0.86].forEach((mx) => {
        const mirror = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.09, 0.15), accentCarbonMat);
        mirror.position.set(mx, 0.78, 0.56);
        bodyMeshGroup.add(mirror);
      });
    } else {
      // Matte Black Widebody Police Interceptor Supercar
      const mainHull = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.4, 4.44), bodyMat);
      mainHull.position.set(0, 0.45, 0);
      mainHull.castShadow = true;
      mainHull.receiveShadow = true;
      bodyMeshGroup.add(mainHull);

      // Widebody front & rear haunches
      [-0.88, 0.88].forEach((fx) => {
        const frontHaunch = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.26, 1.48), bodyMat);
        frontHaunch.position.set(fx, 0.54, 1.32);
        frontHaunch.castShadow = true;
        bodyMeshGroup.add(frontHaunch);

        const rearHaunch = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.3, 1.72), bodyMat);
        rearHaunch.position.set(fx, 0.58, -1.26);
        rearHaunch.castShadow = true;
        bodyMeshGroup.add(rearHaunch);
      });

      // Sloped front nose hood
      const hood = new THREE.Mesh(new THREE.BoxGeometry(1.76, 0.13, 1.5), bodyMat);
      hood.position.set(0, 0.66, 1.32);
      hood.rotation.x = 0.09;
      hood.castShadow = true;
      bodyMeshGroup.add(hood);

      // Mid-engine canopy greenhouse & roof
      const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.44, 0.36, 1.68), glassMat);
      cabin.position.set(0, 0.84, 0.06);
      bodyMeshGroup.add(cabin);
      cockpitExteriorMeshes.push(cabin);

      const roofCap = new THREE.Mesh(new THREE.BoxGeometry(1.34, 0.07, 1.12), bodyMat);
      roofCap.position.set(0, 1.03, 0.02);
      roofCap.castShadow = true;
      bodyMeshGroup.add(roofCap);
      cockpitExteriorMeshes.push(roofCap);

      // Louvered rear V10 engine bay deck
      const deckBase = new THREE.Mesh(new THREE.BoxGeometry(1.28, 0.08, 1.15), accentCarbonMat);
      deckBase.position.set(0, 0.67, -1.16);
      bodyMeshGroup.add(deckBase);
      for (let i = 0; i < 6; i++) {
        const louver = new THREE.Mesh(new THREE.BoxGeometry(1.16, 0.045, 0.11), accentCarbonMat);
        louver.position.set(0, 0.74 - i * 0.012, -0.74 - i * 0.16);
        louver.rotation.x = 0.22;
        bodyMeshGroup.add(louver);
      }

      // Roof Pursuit Red/Blue Lightbar
      const barMount = new THREE.Mesh(new THREE.BoxGeometry(0.96, 0.04, 0.24), accentCarbonMat);
      barMount.position.set(0, 1.08, -0.05);
      bodyMeshGroup.add(barMount);
      cockpitExteriorMeshes.push(barMount);

      const redPod = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.075, 0.2), lightbarRedMat);
      redPod.position.set(-0.24, 1.12, -0.05);
      bodyMeshGroup.add(redPod);
      cockpitExteriorMeshes.push(redPod);

      const bluePod = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.075, 0.2), lightbarBlueMat);
      bluePod.position.set(0.24, 1.12, -0.05);
      bodyMeshGroup.add(bluePod);
      cockpitExteriorMeshes.push(bluePod);

      // Door POLICE tactical decals & wing mirrors
      [-1.02, 1.02].forEach((sx) => {
        const doorBadge = new THREE.Mesh(new THREE.PlaneGeometry(0.62, 0.19), policePlateMat);
        doorBadge.position.set(sx, 0.48, 0.05);
        doorBadge.rotation.y = sx > 0 ? Math.PI / 2 : -Math.PI / 2;
        bodyMeshGroup.add(doorBadge);

        const mirror = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.08, 0.14), accentCarbonMat);
        mirror.position.set(sx * 0.88, 0.76, 0.56);
        bodyMeshGroup.add(mirror);
      });

      // Rear POLICE plate & aggressive 5-fin carbon diffuser
      const rearPlate = new THREE.Mesh(new THREE.PlaneGeometry(0.56, 0.21), policePlateMat);
      rearPlate.position.set(0, 0.46, -2.235);
      rearPlate.rotation.y = Math.PI;
      bodyMeshGroup.add(rearPlate);

      for (let f = -2; f <= 2; f++) {
        const fin = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.19, 0.3), accentCarbonMat);
        fin.position.set(f * 0.31, 0.22, -2.19);
        bodyMeshGroup.add(fin);
      }
    }

    // Align dual exhausts: right-side sporty twin tip for magnite_gt, tight central tailpipe for f1_car, center for police_supercar & aventador, twin-outer for others
    if (isSuv) {
      const suvExX = [0.51, 0.65];
      suvExX.forEach((ex, idx) => {
        if (exhaustTips[idx]) exhaustTips[idx].position.set(ex, 0.33, -2.18);
        if (exhaustFlames[idx]) exhaustFlames[idx].position.set(ex, 0.33, -2.27);
        if (innerFlames[idx]) innerFlames[idx].position.set(ex, 0.33, -2.28);
      });
    } else if (isF1) {
      [-0.045, 0.045].forEach((ex, idx) => {
        if (exhaustTips[idx]) exhaustTips[idx].position.set(ex, 0.44, -2.08);
        if (exhaustFlames[idx]) exhaustFlames[idx].position.set(ex, 0.44, -2.17);
        if (innerFlames[idx]) innerFlames[idx].position.set(ex, 0.44, -2.18);
      });
    } else {
      const isCenterExhaust = carModel === 'police_supercar' || carModel === 'aventador';
      const exhaustOffsetX = carModel === 'aventador' ? 0.14 : isCenterExhaust ? 0.17 : 0.38;
      const exhaustY = carModel === 'aventador' ? 0.34 : isCenterExhaust ? 0.33 : 0.25;
      [-exhaustOffsetX, exhaustOffsetX].forEach((ex, idx) => {
        if (exhaustTips[idx]) exhaustTips[idx].position.set(ex, exhaustY, -2.26);
        if (exhaustFlames[idx]) exhaustFlames[idx].position.set(ex, exhaustY, -2.35);
        if (innerFlames[idx]) innerFlames[idx].position.set(ex, exhaustY, -2.36);
      });
    }

    // Align beams, cockpit, and wipers to SUV / F1 / sports-car cowl height
    beamGroup.position.y = isSuv ? 0.36 : isF1 ? -0.22 : 0;
    cockpitGroup.position.set(0, isSuv ? 0.24 : isF1 ? -0.14 : 0, isF1 ? 0.12 : 0);
    wiperPivots.forEach((p, idx) => {
      p.visible = !isF1;
      p.position.set(idx === 0 ? -0.38 : 0.26, isSuv ? 1.0 : 0.74, isSuv ? 0.72 : 0.78);
    });

    if (!isSuv && !isF1 && carModel !== 'aventador') {
      // Standard sports-car front grill, headlights, hazards, rear diffuser & brake light bar
      const grill = new THREE.Mesh(new THREE.BoxGeometry(1.36, 0.18, 0.08), accentCarbonMat);
      grill.position.set(0, 0.34, 2.21);
      bodyMeshGroup.add(grill);

      [-0.72, 0.72].forEach((hx) => {
        const hl = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.1, 0.08), headlightMat);
        hl.position.set(hx, 0.5, 2.21);
        bodyMeshGroup.add(hl);

        const frontHazard = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.08, 0.1), hazardMat);
        frontHazard.position.set(hx * 1.24, 0.48, 2.2);
        bodyMeshGroup.add(frontHazard);

        const rearHazard = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.09, 0.1), hazardMat);
        rearHazard.position.set(hx * 1.32, 0.56, -2.22);
        bodyMeshGroup.add(rearHazard);
      });

      const diffuser = new THREE.Mesh(new THREE.BoxGeometry(1.56, 0.16, 0.24), accentCarbonMat);
      diffuser.position.set(0, 0.24, -2.18);
      bodyMeshGroup.add(diffuser);

      [-0.66, 0.66].forEach((tx) => {
        const tl = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.1, 0.08), brakeLightsMat);
        tl.position.set(tx, 0.56, -2.21);
        bodyMeshGroup.add(tl);
      });
    }
  }

  function rebuildAeroKit(aeroKit: CarConfig['aeroKit'], carModel: CarConfig['carModel']): void {
    while (aeroGroup.children.length > 0) {
      const child = aeroGroup.children[0];
      aeroGroup.remove(child);
      if (child instanceof THREE.Mesh) {
        child.geometry.dispose();
      }
    }

    if (carModel === 'f1_car') {
      // Multi-element F1 Front Wing + Swan-Neck DRS Rear Wing (scaled by AeroKit)
      const frontSpan = aeroKit === 'time_attack' ? 2.18 : aeroKit === 'gt_wing' ? 2.1 : 2.02;
      const rearSpan = aeroKit === 'time_attack' ? 1.56 : aeroKit === 'gt_wing' ? 1.44 : 1.28;

      const frontMainPlane = new THREE.Mesh(
        new THREE.BoxGeometry(frontSpan, 0.035, 0.34),
        accentCarbonMat,
      );
      frontMainPlane.position.set(0, 0.13, 2.34);
      frontMainPlane.castShadow = true;
      aeroGroup.add(frontMainPlane);

      const frontUpperFlap = new THREE.Mesh(
        new THREE.BoxGeometry(frontSpan - 0.1, 0.028, 0.2),
        bodyMat,
      );
      frontUpperFlap.position.set(0, 0.18, 2.2);
      frontUpperFlap.rotation.x = aeroKit === 'street' ? 0.16 : 0.26;
      aeroGroup.add(frontUpperFlap);

      if (aeroKit !== 'street') {
        const frontCascade = new THREE.Mesh(
          new THREE.BoxGeometry(frontSpan - 0.28, 0.024, 0.14),
          bodyMat,
        );
        frontCascade.position.set(0, 0.23, 2.09);
        frontCascade.rotation.x = aeroKit === 'time_attack' ? 0.36 : 0.28;
        aeroGroup.add(frontCascade);
      }

      [-frontSpan * 0.5, frontSpan * 0.5].forEach((ex) => {
        const fEndplate = new THREE.Mesh(
          new THREE.BoxGeometry(0.036, 0.21, 0.52),
          bodyMat,
        );
        fEndplate.position.set(ex, 0.22, 2.26);
        aeroGroup.add(fEndplate);
      });

      [-0.12, 0.12].forEach((px) => {
        const fPylon = new THREE.Mesh(new THREE.BoxGeometry(0.028, 0.11, 0.16), accentCarbonMat);
        fPylon.position.set(px, 0.18, 2.28);
        aeroGroup.add(fPylon);
      });

      // Rear Beam Wing & Swan-Neck Pylon + DRS Wing
      const beamWing = new THREE.Mesh(new THREE.BoxGeometry(0.94, 0.03, 0.2), accentCarbonMat);
      beamWing.position.set(0, 0.48, -1.96);
      beamWing.rotation.x = 0.12;
      aeroGroup.add(beamWing);

      const swanPylon = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.42, 0.28), accentCarbonMat);
      swanPylon.position.set(0, 0.72, -1.91);
      aeroGroup.add(swanPylon);

      const rearMainWing = new THREE.Mesh(
        new THREE.BoxGeometry(rearSpan, 0.045, 0.3),
        accentCarbonMat,
      );
      rearMainWing.position.set(0, 0.91, -1.96);
      rearMainWing.rotation.x = 0.12;
      rearMainWing.castShadow = true;
      aeroGroup.add(rearMainWing);

      const drsFlap = new THREE.Mesh(
        new THREE.BoxGeometry(rearSpan - 0.04, 0.036, 0.18),
        bodyMat,
      );
      drsFlap.position.set(0, 0.99, -2.05);
      drsFlap.rotation.x = aeroKit === 'time_attack' ? 0.36 : aeroKit === 'gt_wing' ? 0.26 : 0.16;
      aeroGroup.add(drsFlap);

      [-rearSpan * 0.5, rearSpan * 0.5].forEach((ex) => {
        const rEndplate = new THREE.Mesh(
          new THREE.BoxGeometry(0.036, 0.42, 0.5),
          bodyMat,
        );
        rEndplate.position.set(ex, 0.82, -1.98);
        aeroGroup.add(rEndplate);
      });
      return;
    }

    if (carModel === 'magnite_gt') {
      if (aeroKit === 'street') {
        const chin = new THREE.Mesh(new THREE.BoxGeometry(1.86, 0.05, 0.18), accentCarbonMat);
        chin.position.set(0, 0.28, 2.16);
        aeroGroup.add(chin);
      } else if (aeroKit === 'gt_wing') {
        const splitter = new THREE.Mesh(new THREE.BoxGeometry(1.92, 0.05, 0.22), accentCarbonMat);
        splitter.position.set(0, 0.28, 2.19);
        aeroGroup.add(splitter);

        [-0.46, 0.46].forEach((px) => {
          const pylon = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.16, 0.16), accentCarbonMat);
          pylon.position.set(px, 1.48, -1.56);
          aeroGroup.add(pylon);
        });
        const wing = new THREE.Mesh(new THREE.BoxGeometry(1.66, 0.05, 0.28), accentCarbonMat);
        wing.position.set(0, 1.58, -1.62);
        wing.rotation.x = 0.08;
        wing.castShadow = true;
        aeroGroup.add(wing);
      } else {
        const splitter = new THREE.Mesh(new THREE.BoxGeometry(1.98, 0.05, 0.26), accentCarbonMat);
        splitter.position.set(0, 0.27, 2.22);
        aeroGroup.add(splitter);

        [-0.5, 0.5].forEach((px) => {
          const pylon = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.22, 0.2), accentCarbonMat);
          pylon.position.set(px, 1.5, -1.58);
          aeroGroup.add(pylon);
        });
        const wing = new THREE.Mesh(new THREE.BoxGeometry(1.78, 0.055, 0.34), accentCarbonMat);
        wing.position.set(0, 1.64, -1.65);
        wing.rotation.x = 0.12;
        wing.castShadow = true;
        aeroGroup.add(wing);

        [-0.89, 0.89].forEach((ex) => {
          const endplate = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.22, 0.4), bodyMat);
          endplate.position.set(ex, 1.64, -1.65);
          aeroGroup.add(endplate);
        });
      }
      return;
    }

    if (aeroKit === 'street') {
      const lip = new THREE.Mesh(new THREE.BoxGeometry(1.94, 0.05, 0.22), accentCarbonMat);
      lip.position.set(0, 0.17, 2.24);
      aeroGroup.add(lip);

      const ducktail = new THREE.Mesh(new THREE.BoxGeometry(1.66, 0.1, 0.22), bodyMat);
      ducktail.position.set(0, 0.73, -2.12);
      ducktail.rotation.x = -0.3;
      aeroGroup.add(ducktail);
    } else if (aeroKit === 'gt_wing') {
      const splitter = new THREE.Mesh(new THREE.BoxGeometry(2.04, 0.05, 0.32), accentCarbonMat);
      splitter.position.set(0, 0.16, 2.28);
      aeroGroup.add(splitter);

      [-0.48, 0.48].forEach((px) => {
        const pylon = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.34, 0.22), accentCarbonMat);
        pylon.position.set(px, 0.86, -2.05);
        aeroGroup.add(pylon);
      });

      const wing = new THREE.Mesh(new THREE.BoxGeometry(1.96, 0.06, 0.36), accentCarbonMat);
      wing.position.set(0, 1.05, -2.1);
      wing.rotation.x = 0.08;
      wing.castShadow = true;
      aeroGroup.add(wing);

      [-0.98, 0.98].forEach((ex) => {
        const endplate = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.22, 0.44), bodyMat);
        endplate.position.set(ex, 1.05, -2.1);
        aeroGroup.add(endplate);
      });
    } else {
      // time_attack
      const splitter = new THREE.Mesh(new THREE.BoxGeometry(2.14, 0.05, 0.44), accentCarbonMat);
      splitter.position.set(0, 0.15, 2.34);
      aeroGroup.add(splitter);

      [-0.96, 0.96].forEach((cx) => {
        const canard = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.03, 0.34), accentCarbonMat);
        canard.position.set(cx, 0.36, 2.02);
        canard.rotation.z = cx > 0 ? 0.22 : -0.22;
        aeroGroup.add(canard);
      });

      [-0.56, 0.56].forEach((px) => {
        const pylon = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.44, 0.28), accentCarbonMat);
        pylon.position.set(px, 0.92, -2.08);
        aeroGroup.add(pylon);
      });

      const mainWing = new THREE.Mesh(new THREE.BoxGeometry(2.18, 0.06, 0.42), accentCarbonMat);
      mainWing.position.set(0, 1.14, -2.14);
      mainWing.rotation.x = 0.12;
      mainWing.castShadow = true;
      aeroGroup.add(mainWing);

      const upperFlap = new THREE.Mesh(new THREE.BoxGeometry(2.12, 0.045, 0.22), bodyMat);
      upperFlap.position.set(0, 1.24, -2.24);
      upperFlap.rotation.x = 0.26;
      aeroGroup.add(upperFlap);

      [-1.09, 1.09].forEach((ex) => {
        const endplate = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.34, 0.56), accentCarbonMat);
        endplate.position.set(ex, 1.16, -2.16);
        aeroGroup.add(endplate);
      });
    }
  }

  function rebuildWheels(
    rimStyle: CarConfig['rimStyle'],
    rimFinish: CarConfig['rimFinish'],
    carModel: CarConfig['carModel'],
    brakeLevel = 0,
  ): void {
    const isSuv = carModel === 'magnite_gt';
    const isF1 = carModel === 'f1_car';
    frontLeftSteer.position.set(isSuv ? -0.94 : isF1 ? -0.95 : -0.96, isSuv ? 0.39 : isF1 ? 0.355 : 0.36, isF1 ? 1.56 : 1.38);
    frontRightSteer.position.set(isSuv ? 0.94 : isF1 ? 0.95 : 0.96, isSuv ? 0.39 : isF1 ? 0.355 : 0.36, isF1 ? 1.56 : 1.38);
    rearLeftMount.position.set(isSuv ? -0.95 : isF1 ? -0.95 : -0.98, isSuv ? 0.4 : isF1 ? 0.355 : 0.38, isF1 ? -1.44 : -1.36);
    rearRightMount.position.set(isSuv ? 0.95 : isF1 ? 0.95 : 0.98, isSuv ? 0.4 : isF1 ? 0.355 : 0.38, isF1 ? -1.44 : -1.36);

    const mounts = [
      { group: frontLeftSteer, front: true, flip: false },
      { group: frontRightSteer, front: true, flip: true },
      { group: rearLeftMount, front: false, flip: false },
      { group: rearRightMount, front: false, flip: true },
    ];
    wheels.length = 0;
    for (const m of mounts) {
      while (m.group.children.length > 0) {
        m.group.remove(m.group.children[0]);
      }
      const w = createWheelAssembly(
        rimStyle,
        rimFinish,
        tireCompoundMat,
        m.front,
        carModel,
        brakeLevel,
      );
      if (isGhost) {
        w.traverse((obj) => {
          if (obj instanceof THREE.Mesh) {
            obj.castShadow = false;
            obj.renderOrder = 6;
            const mat = obj.material as THREE.MeshStandardMaterial;
            mat.color.setHex(0x38bdf8);
            mat.emissive = new THREE.Color(0x0284c7);
            mat.emissiveIntensity = 0.4;
            mat.transparent = true;
            mat.opacity = 0.35;
            mat.depthWrite = false;
          }
        });
      }
      if (m.flip) w.rotation.y = Math.PI;
      m.group.add(w);
      wheels.push(w);
    }
  }

  function rebuildUpgradeParts(
    upgrades: CarUpgradeLevels,
    carModel: CarConfig['carModel'],
  ): void {
    while (upgradePartsGroup.children.length > 0) {
      const child = upgradePartsGroup.children[0];
      upgradePartsGroup.remove(child);
      if (child instanceof THREE.Mesh) {
        child.geometry.dispose();
      }
    }

    if (isGhost) return;

    const isSuv = carModel === 'magnite_gt';
    const isF1 = carModel === 'f1_car';
    // Lowered coilover stance from Brakes & Handling upgrades
    const dropY = -Math.min(0.028, upgrades.brakes * (isSuv ? 0.0045 : isF1 ? 0.003 : 0.0055));
    bodyMeshGroup.position.y = dropY;
    aeroGroup.position.y = dropY;
    upgradePartsGroup.position.y = dropY;

    // 1. Engine upgrades: Front Intercooler (or F1 Sidepod Cores) + Titanium Exhaust Bore + Cooling Vents
    if (upgrades.engine >= 1) {
      if (isF1) {
        [-0.47, 0.47].forEach((sx) => {
          const radCore = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.17, 0.06), satinSilverMat);
          radCore.position.set(sx, 0.39, 0.545);
          upgradePartsGroup.add(radCore);
        });
      } else {
        const icCore = new THREE.Mesh(
          new THREE.BoxGeometry(isSuv ? 0.86 : 1.06, 0.16, 0.06),
          satinSilverMat,
        );
        icCore.position.set(0, isSuv ? 0.43 : 0.33, isSuv ? 2.135 : 2.225);
        upgradePartsGroup.add(icCore);
      }
    }
    if (upgrades.engine >= 2) {
      // Upgraded larger-bore burnt titanium exhaust sleeves + secondary quad outlets at Lv3+
      const baseExY = isSuv ? 0.33 : isF1 ? 0.44 : carModel === 'aventador' ? 0.34 : carModel === 'police_supercar' ? 0.33 : 0.25;
      const baseZ = isSuv ? -2.18 : isF1 ? -2.08 : -2.26;
      const tipPositions = isSuv
        ? [0.51, 0.65]
        : isF1
          ? [-0.045, 0.045, ...(upgrades.engine >= 3 ? [-0.125, 0.125] : [])]
          : carModel === 'aventador'
            ? [-0.14, 0.14, ...(upgrades.engine >= 3 ? [-0.28, 0.28] : [])]
            : carModel === 'police_supercar'
              ? [-0.17, 0.17, ...(upgrades.engine >= 3 ? [-0.34, 0.34] : [])]
              : [-0.38, 0.38, ...(upgrades.engine >= 3 ? [-0.54, 0.54] : [])];

      tipPositions.forEach((ex) => {
        const tiSleeve = new THREE.Mesh(
          new THREE.CylinderGeometry(isF1 ? 0.055 : 0.095, isF1 ? 0.062 : 0.102, 0.22, 14),
          titaniumExhaustMat,
        );
        tiSleeve.rotation.x = Math.PI / 2;
        tiSleeve.position.set(ex, baseExY, baseZ - 0.02);
        upgradePartsGroup.add(tiSleeve);
      });
    }
    if (upgrades.engine >= 3 && carModel !== 'drift_v8') {
      if (isF1) {
        // Sidepod heat-extractor cooling louvers
        [-0.47, 0.47].forEach((vx) => {
          const louver = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.03, 0.52), accentCarbonMat);
          louver.position.set(vx, 0.5, -0.35);
          upgradePartsGroup.add(louver);
        });
      } else {
        // Twin carbon hood heat-extractor louvers
        [-0.38, 0.38].forEach((vx) => {
          const vent = new THREE.Mesh(
            new THREE.BoxGeometry(0.28, 0.035, 0.44),
            accentCarbonMat,
          );
          vent.position.set(
            vx,
            isSuv ? 1.01 : carModel === 'aventador' ? 0.66 : 0.77,
            isSuv ? 1.2 : 1.24,
          );
          vent.rotation.x = carModel === 'aventador' ? 0.145 : 0.08;
          upgradePartsGroup.add(vent);
        });
      }
    }
    if (upgrades.engine >= 5) {
      if (isF1) {
        // Glowing cyan airbox MGU-K intake trim
        const ring = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.045, 0.05), cyanAccentMat);
        ring.position.set(0, 0.84, -0.075);
        upgradePartsGroup.add(ring);
      } else {
        // Twin turbo intake accent blades behind front grille
        [-0.3, 0.3].forEach((tx) => {
          const ring = new THREE.Mesh(
            new THREE.CylinderGeometry(0.065, 0.065, 0.04, 14),
            cyanAccentMat,
          );
          ring.rotation.x = Math.PI / 2;
          ring.position.set(tx, isSuv ? 0.43 : 0.33, isSuv ? 2.165 : 2.245);
          upgradePartsGroup.add(ring);
        });
      }
    }

    // 2. Gearbox & Drivetrain upgrades: Carbon Side-Skirt Blades & Aggressive Rear Diffuser Strakes
    if (upgrades.gearbox >= 1) {
      const skirtW = isSuv ? 1.03 : isF1 ? 0.78 : 1.05;
      const skirtY = isSuv ? 0.28 : isF1 ? 0.145 : 0.145;
      [-skirtW, skirtW].forEach((sx) => {
        const blade = new THREE.Mesh(
          new THREE.BoxGeometry(0.11, 0.032, isF1 ? 1.95 : 2.25),
          accentCarbonMat,
        );
        blade.position.set(sx, skirtY, isF1 ? -0.18 : 0);
        upgradePartsGroup.add(blade);

        if (upgrades.gearbox >= 3) {
          const fin = new THREE.Mesh(
            new THREE.BoxGeometry(0.03, 0.095, 0.28),
            upgrades.gearbox >= 4 ? cyanAccentMat : satinSilverMat,
          );
          fin.position.set(sx + Math.sign(sx) * 0.04, skirtY + 0.04, -0.92);
          upgradePartsGroup.add(fin);
        }
      });
    }
    if (upgrades.gearbox >= 2 && carModel !== 'police_supercar' && carModel !== 'aventador' && !isF1) {
      const finCount = upgrades.gearbox >= 4 ? 5 : 3;
      const halfSpan = (finCount - 1) / 2;
      for (let i = -halfSpan; i <= halfSpan; i++) {
        const strake = new THREE.Mesh(
          new THREE.BoxGeometry(0.035, 0.14, 0.26),
          accentCarbonMat,
        );
        strake.position.set(i * 0.28, isSuv ? 0.28 : 0.19, isSuv ? -2.14 : -2.21);
        upgradePartsGroup.add(strake);
      }
    }

    // 3. Nitro upgrades: Twin Anodized-Blue NOS Canisters + Enhanced Flame Scaling
    nitroFlameScale = 1.0 + upgrades.nitro * 0.1;
    if (upgrades.nitro >= 1) {
      const bottleCount = upgrades.nitro >= 3 ? 2 : 1;
      const bottleXs = bottleCount === 2 ? (isF1 ? [-0.28, 0.28] : [-0.22, 0.22]) : [isF1 ? 0.28 : 0];
      bottleXs.forEach((bx) => {
        const bottle = new THREE.Mesh(
          new THREE.CylinderGeometry(0.06, 0.06, 0.34, 12),
          nitroBottleMat,
        );
        bottle.rotation.x = Math.PI / 2;
        bottle.position.set(
          bx,
          isSuv ? 1.04 : isF1 ? 0.49 : carModel === 'apex_proto' ? 0.68 : 0.78,
          isSuv ? -1.16 : isF1 ? -0.78 : -0.92,
        );
        upgradePartsGroup.add(bottle);

        const valve = new THREE.Mesh(
          new THREE.CylinderGeometry(0.024, 0.024, 0.07, 10),
          satinSilverMat,
        );
        valve.rotation.x = Math.PI / 2;
        valve.position.set(
          bx,
          isSuv ? 1.04 : isF1 ? 0.49 : carModel === 'apex_proto' ? 0.68 : 0.78,
          isSuv ? -0.96 : isF1 ? -0.59 : -0.72,
        );
        upgradePartsGroup.add(valve);
      });
    }
  }

  function updateConfig(config: CarConfig, anisotropy: number): void {
    currentConfig = { ...config };
    if (!isGhost) {
      if (currentLiveryTex) {
        currentLiveryTex.dispose();
      }
      currentLiveryTex = createCarLiveryTexture(
        config.bodyColor,
        config.livery,
        config.carNumber,
        anisotropy,
      );
      bodyMat.map = currentLiveryTex;

      if (config.paintFinish === 'gloss') {
        bodyMat.metalness = 0.22;
        bodyMat.roughness = 0.14;
        bodyMat.clearcoat = 1.0;
        bodyMat.clearcoatRoughness = 0.04;
      } else if (config.paintFinish === 'metallic') {
        bodyMat.metalness = 0.72;
        bodyMat.roughness = 0.24;
        bodyMat.clearcoat = 0.9;
        bodyMat.clearcoatRoughness = 0.09;
      } else {
        bodyMat.metalness = 0.15;
        bodyMat.roughness = 0.68;
        bodyMat.clearcoat = 0.08;
        bodyMat.clearcoatRoughness = 0.5;
      }
      bodyMat.needsUpdate = true;
    }

    rebuildBodySilhouette(config.carModel);
    rebuildAeroKit(config.aeroKit, config.carModel);
    rebuildWheels(config.rimStyle, config.rimFinish, config.carModel, currentUpgrades.brakes);
    rebuildUpgradeParts(currentUpgrades, config.carModel);
    if (isGhost) {
      root.traverse((obj) => {
        if (obj instanceof THREE.Mesh) {
          obj.castShadow = false;
          obj.receiveShadow = false;
          obj.renderOrder = 6;
        }
      });
    }
    setActivePumpGlow(config.startingPump);
    setActiveTireCompound(config.tireCompound);
  }

  function setUpgradeLevels(upgrades: CarUpgradeLevels): void {
    const brakesChanged = upgrades.brakes !== currentUpgrades.brakes;
    currentUpgrades = { ...upgrades };
    if (brakesChanged) {
      rebuildWheels(
        currentConfig.rimStyle,
        currentConfig.rimFinish,
        currentConfig.carModel,
        currentUpgrades.brakes,
      );
    }
    rebuildUpgradeParts(currentUpgrades, currentConfig.carModel);
  }

  function setActivePumpGlow(_pump: FuelPumpType): void {
    // Flame uses twin blue core + orange outer jet during boost
  }

  function setActiveTireCompound(compound: TireCompound): void {
    if (isGhost) return;
    const hex = TIRE_COMPOUNDS[compound].sidewallColor;
    tireCompoundMat.color.setHex(hex);
    tireCompoundMat.emissive.setHex(hex);
  }

  function setNitroFlames(isBoosting: boolean, highSpeedThrottle: boolean, timeSec: number): void {
    if (isGhost) return;
    if (isBoosting) {
      flameMat.opacity = 0.88;
      innerFlameMat.opacity = 0.95;
      const flicker =
        (0.88 + Math.sin(timeSec * 52) * 0.22 + Math.random() * 0.25) * nitroFlameScale;
      const widthScale = 1.05 + (nitroFlameScale - 1) * 0.35;
      exhaustFlames.forEach((f, idx) => {
        f.visible = true;
        f.scale.set(widthScale, widthScale, flicker * (idx === 0 ? 1.0 : 0.96));
      });
      innerFlames.forEach((f) => {
        f.visible = true;
        f.scale.set(widthScale * 0.95, widthScale * 0.95, flicker * 0.92);
      });
    } else if (highSpeedThrottle) {
      flameMat.opacity = 0.28;
      innerFlameMat.opacity = 0.35;
      const pulse = (0.32 + Math.random() * 0.18) * (0.95 + (nitroFlameScale - 1) * 0.4);
      exhaustFlames.forEach((f) => {
        f.visible = true;
        f.scale.set(0.75, 0.75, pulse);
      });
      innerFlames.forEach((f) => {
        f.visible = true;
        f.scale.set(0.7, 0.7, pulse * 0.8);
      });
    } else {
      flameMat.opacity = 0;
      innerFlameMat.opacity = 0;
      exhaustFlames.forEach((f) => {
        f.visible = false;
      });
      innerFlames.forEach((f) => {
        f.visible = false;
      });
    }
  }

  function setHeadlights(mode: HeadlightMode): void {
    if (isGhost) return;
    if (mode === 'off') {
      headlightMat.emissiveIntensity = 0.18;
      beamMat.opacity = 0;
      beamGroup.visible = false;
    } else if (mode === 'low') {
      headlightMat.emissiveIntensity = 2.4;
      beamMat.opacity = 0.085;
      beamGroup.scale.set(1, 1, 1);
      beamGroup.visible = true;
    } else {
      headlightMat.emissiveIntensity = 5.2;
      beamMat.opacity = 0.16;
      beamGroup.scale.set(1.2, 1.15, 1.45);
      beamGroup.visible = true;
    }
  }

  function setHazards(on: boolean, blinkOn: boolean): void {
    if (isGhost) return;
    hazardMat.emissiveIntensity = on && blinkOn ? 4.4 : 0.12;
  }

  function setWipers(on: boolean, timeSec: number): void {
    if (isGhost || wiperPivots.length === 0) return;
    const sweep = on ? Math.sin(timeSec * 7.2) * 0.42 + 0.38 : 0;
    wiperPivots.forEach((p) => {
      p.rotation.z = sweep;
    });
  }

  function setLightbar(active: boolean, strobe: boolean, timeSec: number): void {
    if (isGhost) return;
    if (!active) {
      lightbarRedMat.emissiveIntensity = 0.22;
      lightbarBlueMat.emissiveIntensity = 0.22;
      return;
    }
    if (!strobe) {
      lightbarRedMat.emissiveIntensity = 2.6;
      lightbarBlueMat.emissiveIntensity = 2.6;
      return;
    }
    const phase = Math.floor(timeSec * 8.5) % 2 === 0;
    lightbarRedMat.emissiveIntensity = phase ? 5.6 : 0.35;
    lightbarBlueMat.emissiveIntensity = phase ? 0.35 : 5.6;
  }

  function setCockpitView(isCockpit: boolean): void {
    if (isGhost) return;
    cockpitGroup.visible = isCockpit;
    cockpitExteriorMeshes.forEach((m) => {
      m.visible = !isCockpit;
    });
  }

  updateConfig(initialConfig, maxAnisotropy);

  return {
    root,
    chassisGroup,
    frontLeftSteer,
    frontRightSteer,
    cockpitSteeringWheel,
    wheels,
    brakeLightsMat,
    exhaustFlames,
    flameMat,
    updateConfig,
    setUpgradeLevels,
    setActivePumpGlow,
    setActiveTireCompound,
    setNitroFlames,
    setHeadlights,
    setHazards,
    setWipers,
    setLightbar,
    setCockpitView,
    dispose: () => {
      if (currentLiveryTex) currentLiveryTex.dispose();
      dynamicDisposables.forEach((d) => d.dispose());
      root.traverse((obj) => {
        if (obj instanceof THREE.Mesh) {
          obj.geometry.dispose();
          if (Array.isArray(obj.material)) {
            obj.material.forEach((m) => m.dispose());
          } else {
            obj.material.dispose();
          }
        }
      });
    },
  };
}
