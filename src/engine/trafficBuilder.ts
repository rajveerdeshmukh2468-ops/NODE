import * as THREE from 'three';
import { createContactShadowTexture } from './textures';

export type TrafficVehicleType =
  | 'sedan'
  | 'suv'
  | 'van'
  | 'truck'
  | 'rival_yellow'
  | 'rival_cyan';

export interface BuiltTrafficVehicle {
  type: TrafficVehicleType;
  root: THREE.Group;
  wheels: THREE.Mesh[];
  halfWidth: number;
  halfLength: number;
  dispose: () => void;
}

const SEDAN_PALETTE = [0xdbe4ee, 0x2563eb, 0x64748b, 0x0f766e, 0xcbd5e1];

export function buildTrafficVehicle(
  type: TrafficVehicleType,
  variantIndex: number,
  isSoftwareGl: boolean,
): BuiltTrafficVehicle {
  const root = new THREE.Group();
  const wheels: THREE.Mesh[] = [];
  const disposables: Array<{ dispose: () => void }> = [];

  const shadowTex = createContactShadowTexture();
  disposables.push(shadowTex);

  let halfWidth = 0.98;
  let halfLength = 2.25;
  if (type === 'suv') {
    halfWidth = 1.06;
    halfLength = 2.42;
  } else if (type === 'van') {
    halfWidth = 1.08;
    halfLength = 2.65;
  } else if (type === 'truck') {
    halfWidth = 1.24;
    halfLength = 4.15;
  } else if (type === 'rival_yellow' || type === 'rival_cyan') {
    halfWidth = 1.02;
    halfLength = 2.24;
  }

  const shadowPlane = new THREE.Mesh(
    new THREE.PlaneGeometry(halfWidth * 2.8, halfLength * 2.45),
    new THREE.MeshBasicMaterial({
      map: shadowTex,
      transparent: true,
      opacity: 0.58,
      depthWrite: false,
    }),
  );
  shadowPlane.rotation.x = -Math.PI / 2;
  shadowPlane.position.y = 0.025;
  root.add(shadowPlane);

  const bodyColor =
    type === 'suv'
      ? 0x11151d
      : type === 'van'
        ? 0xfacc15
        : type === 'truck'
          ? 0xdc2626
          : type === 'rival_yellow'
            ? 0xf5c400
            : type === 'rival_cyan'
              ? 0x0ea5e9
              : SEDAN_PALETTE[variantIndex % SEDAN_PALETTE.length];

  const bodyMat = new THREE.MeshStandardMaterial({
    color: bodyColor,
    metalness: type === 'van' || type === 'truck' ? 0.25 : 0.62,
    roughness: type === 'suv' ? 0.28 : type === 'rival_yellow' || type === 'rival_cyan' ? 0.18 : 0.32,
  });
  const trimMat = new THREE.MeshStandardMaterial({
    color: 0x181c24,
    roughness: 0.65,
    metalness: 0.2,
  });
  const glassMat = new THREE.MeshStandardMaterial({
    color: 0x0f172a,
    roughness: 0.12,
    metalness: 0.35,
  });
  const cargoMat = new THREE.MeshStandardMaterial({
    color: 0xe2e8f0,
    roughness: 0.55,
    metalness: 0.12,
  });
  const headMat = new THREE.MeshStandardMaterial({
    color: 0xf8fafc,
    emissive: 0xfef3c7,
    emissiveIntensity: 2.2,
    roughness: 0.1,
  });
  const tailMat = new THREE.MeshStandardMaterial({
    color: 0x7f1d1d,
    emissive: 0xef4444,
    emissiveIntensity: 1.8,
    roughness: 0.15,
  });
  const tireMat = new THREE.MeshStandardMaterial({
    color: 0x14171d,
    roughness: 0.85,
  });
  const rimMat = new THREE.MeshStandardMaterial({
    color: 0x94a3b8,
    metalness: 0.8,
    roughness: 0.3,
  });

  const addWheel = (x: number, y: number, z: number, radius: number, width: number) => {
    const g = new THREE.CylinderGeometry(radius, radius, width, 16);
    g.rotateZ(Math.PI / 2);
    const wheel = new THREE.Mesh(g, tireMat);
    wheel.position.set(x, y, z);
    wheel.castShadow = !isSoftwareGl;

    const hubG = new THREE.CylinderGeometry(radius * 0.56, radius * 0.56, width + 0.015, 12);
    hubG.rotateZ(Math.PI / 2);
    const hub = new THREE.Mesh(hubG, rimMat);
    wheel.add(hub);

    root.add(wheel);
    wheels.push(wheel);
  };

  if (type === 'sedan') {
    const hull = new THREE.Mesh(new THREE.BoxGeometry(1.88, 0.5, 4.35), bodyMat);
    hull.position.set(0, 0.48, 0);
    hull.castShadow = !isSoftwareGl;
    root.add(hull);

    const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.52, 0.44, 2.05), glassMat);
    cabin.position.set(0, 0.92, -0.1);
    root.add(cabin);

    const roof = new THREE.Mesh(new THREE.BoxGeometry(1.44, 0.08, 1.4), bodyMat);
    roof.position.set(0, 1.15, -0.12);
    root.add(roof);

    [-0.64, 0.64].forEach((lx) => {
      const hl = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.11, 0.08), headMat);
      hl.position.set(lx, 0.54, 2.18);
      root.add(hl);
      const tl = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.11, 0.08), tailMat);
      tl.position.set(lx, 0.56, -2.18);
      root.add(tl);
    });

    addWheel(-0.92, 0.34, 1.32, 0.34, 0.24);
    addWheel(0.92, 0.34, 1.32, 0.34, 0.24);
    addWheel(-0.92, 0.34, -1.32, 0.34, 0.24);
    addWheel(0.92, 0.34, -1.32, 0.34, 0.24);
  } else if (type === 'suv') {
    // Black SUV
    const lower = new THREE.Mesh(new THREE.BoxGeometry(2.04, 0.22, 4.65), trimMat);
    lower.position.set(0, 0.38, 0);
    root.add(lower);

    const hull = new THREE.Mesh(new THREE.BoxGeometry(2.02, 0.58, 4.62), bodyMat);
    hull.position.set(0, 0.72, 0);
    hull.castShadow = !isSoftwareGl;
    root.add(hull);

    const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.82, 0.54, 2.75), glassMat);
    cabin.position.set(0, 1.24, -0.35);
    root.add(cabin);

    const roof = new THREE.Mesh(new THREE.BoxGeometry(1.78, 0.09, 2.45), bodyMat);
    roof.position.set(0, 1.54, -0.38);
    root.add(roof);

    [-0.72, 0.72].forEach((rx) => {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.07, 2.0), trimMat);
      rail.position.set(rx, 1.61, -0.4);
      root.add(rail);

      const hl = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.13, 0.08), headMat);
      hl.position.set(rx, 0.74, 2.32);
      root.add(hl);
      const tl = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.16, 0.08), tailMat);
      tl.position.set(rx, 0.78, -2.32);
      root.add(tl);
    });

    addWheel(-0.99, 0.4, 1.42, 0.4, 0.28);
    addWheel(0.99, 0.4, 1.42, 0.4, 0.28);
    addWheel(-0.99, 0.4, -1.42, 0.4, 0.28);
    addWheel(0.99, 0.4, -1.42, 0.4, 0.28);
  } else if (type === 'van') {
    // Yellow Van
    const bumper = new THREE.Mesh(new THREE.BoxGeometry(2.08, 0.22, 5.15), trimMat);
    bumper.position.set(0, 0.34, 0);
    root.add(bumper);

    const body = new THREE.Mesh(new THREE.BoxGeometry(2.04, 1.46, 5.05), bodyMat);
    body.position.set(0, 1.15, 0);
    body.castShadow = !isSoftwareGl;
    root.add(body);

    const windshield = new THREE.Mesh(new THREE.BoxGeometry(1.86, 0.56, 0.14), glassMat);
    windshield.position.set(0, 1.44, 2.5);
    windshield.rotation.x = -0.14;
    root.add(windshield);

    const sideWin = new THREE.Mesh(new THREE.BoxGeometry(2.07, 0.46, 1.55), glassMat);
    sideWin.position.set(0, 1.42, 1.15);
    root.add(sideWin);

    [-0.72, 0.72].forEach((lx) => {
      const hl = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.15, 0.08), headMat);
      hl.position.set(lx, 0.68, 2.54);
      root.add(hl);
      const tl = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.34, 0.08), tailMat);
      tl.position.set(lx, 0.85, -2.54);
      root.add(tl);
    });

    addWheel(-1.0, 0.38, 1.6, 0.38, 0.26);
    addWheel(1.0, 0.38, 1.6, 0.38, 0.26);
    addWheel(-1.0, 0.38, -1.6, 0.38, 0.26);
    addWheel(1.0, 0.38, -1.6, 0.38, 0.26);
  } else if (type === 'truck') {
    // Red Cargo Truck
    const frame = new THREE.Mesh(new THREE.BoxGeometry(2.15, 0.3, 8.0), trimMat);
    frame.position.set(0, 0.45, 0);
    root.add(frame);

    const cab = new THREE.Mesh(new THREE.BoxGeometry(2.26, 2.15, 2.25), bodyMat);
    cab.position.set(0, 1.55, 2.88);
    cab.castShadow = !isSoftwareGl;
    root.add(cab);

    const windshield = new THREE.Mesh(new THREE.BoxGeometry(2.04, 0.72, 0.12), glassMat);
    windshield.position.set(0, 1.98, 4.0);
    root.add(windshield);

    const cargoBox = new THREE.Mesh(new THREE.BoxGeometry(2.38, 2.48, 5.75), cargoMat);
    cargoBox.position.set(0, 1.78, -1.18);
    cargoBox.castShadow = !isSoftwareGl;
    root.add(cargoBox);

    const redStripe = new THREE.Mesh(new THREE.BoxGeometry(2.41, 0.28, 5.76), bodyMat);
    redStripe.position.set(0, 1.35, -1.18);
    root.add(redStripe);

    [-0.84, 0.84].forEach((lx) => {
      const hl = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.18, 0.08), headMat);
      hl.position.set(lx, 0.82, 4.02);
      root.add(hl);
      const tl = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.18, 0.08), tailMat);
      tl.position.set(lx, 0.76, -4.06);
      root.add(tl);
    });

    addWheel(-1.08, 0.46, 2.75, 0.46, 0.3);
    addWheel(1.08, 0.46, 2.75, 0.46, 0.3);
    addWheel(-1.08, 0.46, -0.8, 0.46, 0.32);
    addWheel(1.08, 0.46, -0.8, 0.46, 0.32);
    addWheel(-1.08, 0.46, -2.55, 0.46, 0.32);
    addWheel(1.08, 0.46, -2.55, 0.46, 0.32);
  } else {
    // Exotic Yellow / Cyan Rival Supercar
    const undertray = new THREE.Mesh(new THREE.BoxGeometry(1.98, 0.14, 4.44), trimMat);
    undertray.position.set(0, 0.22, 0);
    root.add(undertray);

    const mainHull = new THREE.Mesh(new THREE.BoxGeometry(1.98, 0.38, 4.38), bodyMat);
    mainHull.position.set(0, 0.45, 0);
    mainHull.castShadow = !isSoftwareGl;
    root.add(mainHull);

    const hood = new THREE.Mesh(new THREE.BoxGeometry(1.78, 0.12, 1.48), bodyMat);
    hood.position.set(0, 0.65, 1.28);
    hood.rotation.x = 0.08;
    root.add(hood);

    const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.44, 0.35, 1.7), glassMat);
    cabin.position.set(0, 0.83, -0.04);
    root.add(cabin);

    const roof = new THREE.Mesh(new THREE.BoxGeometry(1.34, 0.07, 1.1), bodyMat);
    roof.position.set(0, 1.02, -0.08);
    root.add(roof);

    // Carbon rear wing + twin pylons
    [-0.48, 0.48].forEach((px) => {
      const pylon = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.28, 0.2), trimMat);
      pylon.position.set(px, 0.82, -2.02);
      root.add(pylon);
    });
    const rearWing = new THREE.Mesh(new THREE.BoxGeometry(1.94, 0.055, 0.34), trimMat);
    rearWing.position.set(0, 0.98, -2.06);
    rearWing.rotation.x = 0.08;
    root.add(rearWing);

    // Center carbon diffuser & quad tail lights
    const diffuser = new THREE.Mesh(new THREE.BoxGeometry(1.66, 0.16, 0.24), trimMat);
    diffuser.position.set(0, 0.23, -2.14);
    root.add(diffuser);

    [-0.68, 0.68].forEach((lx) => {
      const hl = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.09, 0.08), headMat);
      hl.position.set(lx, 0.5, 2.2);
      root.add(hl);
      const tl = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.09, 0.08), tailMat);
      tl.position.set(lx, 0.56, -2.2);
      root.add(tl);
    });

    addWheel(-0.96, 0.36, 1.35, 0.36, 0.26);
    addWheel(0.96, 0.36, 1.35, 0.36, 0.26);
    addWheel(-0.98, 0.38, -1.35, 0.38, 0.3);
    addWheel(0.98, 0.38, -1.35, 0.38, 0.3);
  }

  return {
    type,
    root,
    wheels,
    halfWidth,
    halfLength,
    dispose: () => {
      disposables.forEach((d) => d.dispose());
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
