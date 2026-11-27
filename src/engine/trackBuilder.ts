import * as THREE from 'three';
import {
  FUEL_PUMPS,
  TRACK_THEMES,
  TRACKS,
  type CustomTrackConfig,
  type TrackId,
  type TrackThemeSpec,
} from '../types/game';
import { getTrackNodeBlueprint } from '../shared/trackNodes';
import { compileCustomTrackToBlueprint } from '../utils/customTracks';
import {
  createAsphaltTexture,
  createCheckeredTexture,
  createCityBoulevardAsphaltTexture,
  createCurbTexture,
  createHighwayAsphaltTexture,
  createPumpSignTexture,
  createRoadEndDecalTexture,
  createSkyscraperWindowTexture,
  createStraightAsphaltTexture,
} from './textures';

export interface PitBayZone {
  bayNumber: 1 | 2 | 3;
  pumpType: 'octane95' | 'octane102' | 'e85_nitro';
  worldPos: THREE.Vector3;
  padMat: THREE.MeshBasicMaterial;
}

export interface TrackSample {
  t: number;
  point: THREE.Vector3;
  tangent: THREE.Vector3;
  right: THREE.Vector3;
}

export interface BuiltTrack {
  trackId: TrackId;
  isPointToPoint: boolean;
  isHighwayTraffic: boolean;
  isCityRivalMode: boolean;
  pitCenterZ: number;
  pitElevationY: number;
  pitWallX: number;
  finishZ: number;
  finishT: number;
  lengthMeters: number;
  group: THREE.Group;
  curve: THREE.CatmullRomCurve3;
  samples: TrackSample[];
  roadHalfWidth: number;
  pitBays: PitBayZone[];
  pitLaneCenter: THREE.Vector3;
  pitForward: THREE.Vector3;
  startLights: THREE.MeshStandardMaterial[];
  trackOutlineNorm: Array<{ x: number; z: number }>;
  pitPositionNorm: { x: number; z: number };
  normBounds: { minX: number; maxX: number; minZ: number; maxZ: number };
  getClosestTrackSample: (x: number, z: number) => {
    sample: TrackSample;
    distance: number;
    signedLateral: number;
  };
  normalizePoint: (x: number, z: number) => { x: number; z: number };
  dispose: () => void;
}

function buildRibbonGeometry(
  samples: TrackSample[],
  innerOffset: number,
  outerOffset: number,
  yOffset: number,
  uvRepeatLength: number,
  isClosed: boolean,
): THREE.BufferGeometry {
  const count = samples.length;
  const limit = isClosed ? count : count - 1;
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  let accumDist = 0;

  for (let i = 0; i <= limit; i++) {
    const s = samples[i % count];
    if (i > 0) {
      const prev = samples[(i - 1) % count];
      accumDist += s.point.distanceTo(prev.point);
    }
    const vCoord = accumDist / uvRepeatLength;

    const pInner = new THREE.Vector3()
      .copy(s.point)
      .addScaledVector(s.right, innerOffset);
    const pOuter = new THREE.Vector3()
      .copy(s.point)
      .addScaledVector(s.right, outerOffset);

    positions.push(pInner.x, pInner.y + yOffset, pInner.z);
    positions.push(pOuter.x, pOuter.y + yOffset, pOuter.z);

    normals.push(0, 1, 0, 0, 1, 0);
    uvs.push(0, vCoord, 1, vCoord);

    if (i < limit) {
      const base = i * 2;
      indices.push(base, base + 1, base + 2);
      indices.push(base + 1, base + 3, base + 2);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

export function buildRacingTrack(
  trackId: TrackId,
  maxAnisotropy: number,
  isSoftwareGl: boolean,
  customTrack?: CustomTrackConfig,
): BuiltTrack {
  const group = new THREE.Group();
  const trackMeta = TRACKS[trackId];
  const customCompiled =
    trackId === 'custom_track' && customTrack ? compileCustomTrackToBlueprint(customTrack) : null;
  const blueprint = customCompiled ? customCompiled.blueprint : getTrackNodeBlueprint(trackId);

  const themeSpec: TrackThemeSpec | null =
    trackId === 'custom_track' && customTrack
      ? TRACK_THEMES[customTrack.theme]
      : trackId === 'city_boulevard'
        ? TRACK_THEMES.city_boulevard
        : trackId === 'alpine_highway'
          ? TRACK_THEMES.alpine_highway
          : null;

  const isPointToPoint = blueprint.isPointToPoint;
  const isHighwayTraffic = Boolean(blueprint.isHighwayTraffic);
  const isCityTheme =
    trackId === 'city_boulevard' ||
    (trackId === 'custom_track' && customTrack?.theme === 'city_boulevard');
  const isCityRivalMode =
    trackId === 'city_boulevard' || (isCityTheme && isHighwayTraffic);
  const isAlpineTheme =
    trackId === 'alpine_highway' ||
    (trackId === 'custom_track' && customTrack?.theme === 'alpine_highway');
  const isCanyonTheme =
    trackId === 'canyon_loop' ||
    (trackId === 'custom_track' && customTrack?.theme === 'sunset_canyon');
  const isPylonsTheme =
    trackId === 'straight_strip' ||
    (trackId === 'custom_track' && customTrack?.theme === 'night_sprint');

  const groundColor = themeSpec ? themeSpec.groundColor : trackMeta.groundColor;
  const isClosed = !isPointToPoint;
  const roadHalfWidth = blueprint.roadHalfWidth;
  const curbWidth = blueprint.curbWidth;
  const pitCenterZ = blueprint.pitCenterZ;
  const pitY = blueprint.pitElevationY ?? 0;
  const startZ = blueprint.startZ;
  const finishZ = blueprint.finishZ;
  const pitWallX = blueprint.pitWallX;
  const disposables: Array<{ dispose: () => void }> = [];

  const ctrlPoints = blueprint.waypoints.map(
    (wp) => new THREE.Vector3(wp.position.x, wp.position.y, wp.position.z),
  );
  const curve = new THREE.CatmullRomCurve3(ctrlPoints, isClosed, 'catmullrom', 0.45);
  const sampleCount = isHighwayTraffic || trackId === 'custom_track' ? 520 : 360;
  const samples: TrackSample[] = [];

  for (let i = 0; i < sampleCount; i++) {
    const t = isClosed ? i / sampleCount : i / (sampleCount - 1);
    const point = curve.getPointAt(t);
    const tangent = curve.getTangentAt(t).normalize();
    const right = new THREE.Vector3(-tangent.z, 0, tangent.x).normalize();
    samples.push({ t, point, tangent, right });
  }

  const sampleRoadAtZ = (zVal: number): TrackSample => {
    let best = samples[0];
    let bestDz = Infinity;
    for (let i = 0; i < samples.length; i++) {
      const dz = Math.abs(samples[i].point.z - zVal);
      if (dz < bestDz) {
        bestDz = dz;
        best = samples[i];
      }
    }
    return best;
  };

  const sampleClosestToPoint = (px: number, pz: number): TrackSample => {
    let best = samples[0];
    let bestD2 = Infinity;
    for (let i = 0; i < samples.length; i++) {
      const dx = samples[i].point.x - px;
      const dz = samples[i].point.z - pz;
      const d2 = dx * dx + dz * dz;
      if (d2 < bestD2) {
        bestD2 = d2;
        best = samples[i];
      }
    }
    return best;
  };

  // Compute track spline bounds first so ground terrain & minimap fit any custom layout
  let rawMinX = Infinity;
  let rawMaxX = -Infinity;
  let rawMinZ = Infinity;
  let rawMaxZ = -Infinity;
  for (const s of samples) {
    if (s.point.x < rawMinX) rawMinX = s.point.x;
    if (s.point.x > rawMaxX) rawMaxX = s.point.x;
    if (s.point.z < rawMinZ) rawMinZ = s.point.z;
    if (s.point.z > rawMaxZ) rawMaxZ = s.point.z;
  }
  const pitX = blueprint.pitLaneX;
  const centerAllX = (rawMinX + rawMaxX) * 0.5;
  const centerAllZ = (rawMinZ + rawMaxZ) * 0.5;
  const terrainW = Math.max(2400, rawMaxX - rawMinX + 1800);
  const terrainD = Math.max(2400, rawMaxZ - rawMinZ + 1800);

  // Ground terrain
  if (isAlpineTheme || (trackId === 'custom_track' && samples.some((s) => s.point.y > 2))) {
    const terrainGeo = new THREE.PlaneGeometry(terrainW, terrainD, 64, 72);
    terrainGeo.rotateX(-Math.PI / 2);
    terrainGeo.translate(centerAllX, 0, centerAllZ);
    const posAttr = terrainGeo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < posAttr.count; i++) {
      const vx = posAttr.getX(i);
      const vz = posAttr.getZ(i);
      let nearest = samples[0];
      let minD2 = Infinity;
      for (let k = 0; k < samples.length; k += 4) {
        const dx = vx - samples[k].point.x;
        const dz = vz - samples[k].point.z;
        const d2 = dx * dx + dz * dz;
        if (d2 < minD2) {
          minD2 = d2;
          nearest = samples[k];
        }
      }
      const distFromRoad = Math.sqrt(minD2);
      if (distFromRoad < 38) {
        posAttr.setY(i, nearest.point.y - 0.14);
      } else {
        const slope = Math.min(1, (distFromRoad - 38) / 140);
        const ridgeNoise =
          Math.sin(vz * 0.011 + vx * 0.018) * 14 +
          Math.cos(vz * 0.023 - vx * 0.015) * 9;
        const rise = isAlpineTheme
          ? slope * slope * 48 + slope * Math.max(0, ridgeNoise)
          : slope * slope * 18 + slope * Math.max(0, ridgeNoise * 0.4);
        posAttr.setY(i, nearest.point.y - 0.5 + rise);
      }
    }
    terrainGeo.computeVertexNormals();
    const terrainMat = new THREE.MeshStandardMaterial({
      color: groundColor,
      roughness: 0.94,
      metalness: 0.02,
    });
    const terrain = new THREE.Mesh(terrainGeo, terrainMat);
    terrain.receiveShadow = true;
    group.add(terrain);
  } else {
    const terrainGeo = new THREE.PlaneGeometry(terrainW, terrainD);
    terrainGeo.rotateX(-Math.PI / 2);
    const terrainMat = new THREE.MeshStandardMaterial({
      color: groundColor,
      roughness: 0.95,
      metalness: 0.02,
    });
    const terrain = new THREE.Mesh(terrainGeo, terrainMat);
    terrain.position.set(centerAllX, -0.04, centerAllZ);
    terrain.receiveShadow = true;
    group.add(terrain);
  }

  // Main asphalt road ribbon
  const asphaltTex = isCityTheme
    ? createCityBoulevardAsphaltTexture(maxAnisotropy)
    : isHighwayTraffic || isAlpineTheme
      ? createHighwayAsphaltTexture(maxAnisotropy)
      : isPointToPoint
        ? createStraightAsphaltTexture(maxAnisotropy)
        : createAsphaltTexture(maxAnisotropy);
  disposables.push(asphaltTex);
  const roadGeo = buildRibbonGeometry(samples, -roadHalfWidth, roadHalfWidth, 0.02, 20, isClosed);
  const roadMat = new THREE.MeshStandardMaterial({
    map: asphaltTex,
    roughness: 0.78,
    metalness: 0.08,
  });
  const roadMesh = new THREE.Mesh(roadGeo, roadMat);
  roadMesh.receiveShadow = true;
  group.add(roadMesh);

  // Curbs / urban sidewalks on left & right edges
  const curbTex = createCurbTexture(maxAnisotropy);
  disposables.push(curbTex);
  const curbMat = isCityTheme
    ? new THREE.MeshStandardMaterial({
        color: 0x475569,
        roughness: 0.85,
        metalness: 0.05,
      })
    : new THREE.MeshStandardMaterial({
        map: curbTex,
        roughness: 0.65,
        metalness: 0.05,
      });
  const effectiveCurbWidth = isCityTheme ? 3.2 : curbWidth;
  const leftCurbGeo = buildRibbonGeometry(
    samples,
    -roadHalfWidth - effectiveCurbWidth,
    -roadHalfWidth + 0.05,
    isCityTheme ? 0.065 : 0.035,
    8,
    isClosed,
  );
  const rightCurbGeo = buildRibbonGeometry(
    samples,
    roadHalfWidth - 0.05,
    roadHalfWidth + effectiveCurbWidth,
    isCityTheme ? 0.065 : 0.035,
    8,
    isClosed,
  );
  const leftCurb = new THREE.Mesh(leftCurbGeo, curbMat);
  const rightCurb = new THREE.Mesh(rightCurbGeo, curbMat);
  leftCurb.receiveShadow = true;
  rightCurb.receiveShadow = true;
  group.add(leftCurb, rightCurb);

  // Outer Armco / Highway Guardrails (skipping pit lane window)
  const barrierMat = isAlpineTheme
    ? new THREE.MeshStandardMaterial({
        map: curbTex,
        roughness: 0.5,
        metalness: 0.2,
      })
    : new THREE.MeshStandardMaterial({
        color: isCityTheme ? 0x64748b : 0x94a3b8,
        metalness: 0.75,
        roughness: 0.35,
      });
  const barrierPostMat = new THREE.MeshStandardMaterial({
    color: 0x334155,
    metalness: 0.6,
    roughness: 0.45,
  });
  const barrierGeo = new THREE.BoxGeometry(0.38, 0.92, 4.6);
  const postGeo = new THREE.BoxGeometry(0.24, 1.05, 0.24);

  const barrierTransforms: THREE.Matrix4[] = [];
  const dummy = new THREE.Object3D();
  const barrierStep = isHighwayTraffic || trackId === 'custom_track' ? 4 : 3;
  const guardOffset = isCityTheme ? roadHalfWidth + 3.4 : roadHalfWidth + 2.8;

  for (let i = 0; i < sampleCount; i += barrierStep) {
    const s = samples[i];
    const inPitEntryWindow =
      s.point.x > -28 &&
      s.point.x < 28 &&
      Math.abs(s.point.z - pitCenterZ) < 76;

    const pitch = -Math.asin(THREE.MathUtils.clamp(s.tangent.y, -0.5, 0.5));
    const yaw = Math.atan2(s.tangent.x, s.tangent.z);

    const pLeft = new THREE.Vector3().copy(s.point).addScaledVector(s.right, -guardOffset);
    dummy.position.set(pLeft.x, pLeft.y + 0.45, pLeft.z);
    dummy.rotation.set(pitch, yaw, 0, 'YXZ');
    dummy.updateMatrix();
    barrierTransforms.push(dummy.matrix.clone());

    if (!inPitEntryWindow) {
      const pRight = new THREE.Vector3().copy(s.point).addScaledVector(s.right, guardOffset);
      dummy.position.set(pRight.x, pRight.y + 0.45, pRight.z);
      dummy.rotation.set(pitch, yaw, 0, 'YXZ');
      dummy.updateMatrix();
      barrierTransforms.push(dummy.matrix.clone());
    }
  }

  const barrierInstanced = new THREE.InstancedMesh(barrierGeo, barrierMat, barrierTransforms.length);
  const postInstanced = new THREE.InstancedMesh(postGeo, barrierPostMat, barrierTransforms.length);
  barrierTransforms.forEach((mat, idx) => {
    barrierInstanced.setMatrixAt(idx, mat);
    postInstanced.setMatrixAt(idx, mat);
  });
  barrierInstanced.computeBoundingSphere();
  postInstanced.computeBoundingSphere();
  group.add(barrierInstanced, postInstanced);

  // Start & Finish Samples
  const startSample = sampleClosestToPoint(
    blueprint.start_line_node.position.x,
    blueprint.start_line_node.position.z,
  );
  const finishSample =
    trackId === 'custom_track' && isPointToPoint
      ? sampleClosestToPoint(
          blueprint.finish_line_node.position.x,
          blueprint.finish_line_node.position.z,
        )
      : sampleRoadAtZ(finishZ);
  const finishT = finishSample.t;

  const checkeredTex = createCheckeredTexture(maxAnisotropy);
  disposables.push(checkeredTex);
  const startLineMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(roadHalfWidth * 2 - 0.6, 3.6),
    new THREE.MeshStandardMaterial({
      map: checkeredTex,
      roughness: 0.7,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    }),
  );
  startLineMesh.rotation.x = -Math.PI / 2;
  startLineMesh.position.set(startSample.point.x, startSample.point.y + 0.04, startZ);
  group.add(startLineMesh);

  const steelMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.8, roughness: 0.3 });

  const addGantryAt = (
    xCoord: number,
    yCoord: number,
    zCoord: number,
    yawRad: number,
    withLights: boolean,
  ) => {
    const holder = new THREE.Group();
    holder.position.set(xCoord, yCoord, zCoord);
    holder.rotation.y = yawRad;

    [-roadHalfWidth - 1.2, roadHalfWidth + 1.2].forEach((gx) => {
      const tower = new THREE.Mesh(new THREE.BoxGeometry(0.9, 7.6, 1.2), steelMat);
      tower.position.set(gx, 3.8, 0);
      tower.castShadow = !isSoftwareGl;
      holder.add(tower);
    });
    const gantryBeam = new THREE.Mesh(new THREE.BoxGeometry(roadHalfWidth * 2 + 3.6, 1.35, 1.4), steelMat);
    gantryBeam.position.set(0, 7.2, 0);
    holder.add(gantryBeam);

    const gantryBanner = new THREE.Mesh(
      new THREE.PlaneGeometry(14, 1.05),
      new THREE.MeshStandardMaterial({ map: checkeredTex, roughness: 0.4 }),
    );
    gantryBanner.position.set(0, 7.2, -0.72);
    gantryBanner.rotation.y = Math.PI;
    holder.add(gantryBanner);

    const lights: THREE.MeshStandardMaterial[] = [];
    if (withLights) {
      for (let i = 0; i < 5; i++) {
        const lightMat = new THREE.MeshStandardMaterial({
          color: 0x1e293b,
          emissive: 0xef4444,
          emissiveIntensity: 0,
          roughness: 0.2,
        });
        const pod = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.2, 16), lightMat);
        pod.rotation.x = Math.PI / 2;
        pod.position.set(-2.4 + i * 1.2, 6.3, -0.75);
        holder.add(pod);
        lights.push(lightMat);
      }
    }
    group.add(holder);
    return lights;
  };

  const startLights = addGantryAt(startSample.point.x, startSample.point.y, startZ, 0, true);

  // Point-to-point road START/FINISH decals, checkered line & arches
  if (isPointToPoint) {
    const startDecalTex = createRoadEndDecalTexture('START', maxAnisotropy);
    const finishDecalTex = createRoadEndDecalTexture('FINISH', maxAnisotropy);
    disposables.push(startDecalTex, finishDecalTex);

    const startApronMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(roadHalfWidth * 2 - 0.1, 29),
      new THREE.MeshStandardMaterial({
        map: startDecalTex,
        roughness: 0.78,
        metalness: 0.06,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1,
      }),
    );
    startApronMesh.rotation.x = -Math.PI / 2;
    startApronMesh.rotation.z = Math.PI;
    startApronMesh.position.set(startSample.point.x, startSample.point.y + 0.032, startZ - 16.5);
    startApronMesh.receiveShadow = true;
    group.add(startApronMesh);

    const finishYaw = Math.atan2(finishSample.tangent.x, finishSample.tangent.z);
    const finishApronPos = finishSample.point
      .clone()
      .addScaledVector(finishSample.tangent, 30);

    const finishApronHolder = new THREE.Group();
    finishApronHolder.position.set(finishApronPos.x, finishApronPos.y + 0.032, finishApronPos.z);
    finishApronHolder.rotation.y = finishYaw;
    const finishApronMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(roadHalfWidth * 2 - 0.1, 56),
      new THREE.MeshStandardMaterial({
        map: finishDecalTex,
        roughness: 0.78,
        metalness: 0.06,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1,
      }),
    );
    finishApronMesh.rotation.x = -Math.PI / 2;
    finishApronMesh.rotation.z = Math.PI;
    finishApronMesh.receiveShadow = true;
    finishApronHolder.add(finishApronMesh);
    group.add(finishApronHolder);

    const finishLineHolder = new THREE.Group();
    finishLineHolder.position.set(finishSample.point.x, finishSample.point.y + 0.044, finishSample.point.z);
    finishLineHolder.rotation.y = finishYaw;
    const finishLineMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(roadHalfWidth * 2 - 0.2, 4.2),
      new THREE.MeshStandardMaterial({
        map: checkeredTex,
        roughness: 0.65,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
      }),
    );
    finishLineMesh.rotation.x = -Math.PI / 2;
    finishLineHolder.add(finishLineMesh);
    group.add(finishLineHolder);

    addGantryAt(
      finishSample.point.x,
      finishSample.point.y,
      finishSample.point.z,
      finishYaw,
      false,
    );

    // Distance light arches / urban signal gantries
    const archMat = new THREE.MeshStandardMaterial({
      color: isCityTheme ? 0x38bdf8 : 0x06b6d4,
      emissive: isCityTheme ? 0x38bdf8 : 0x06b6d4,
      emissiveIntensity: 0.55,
      roughness: 0.25,
    });
    const archFractions = isHighwayTraffic ? [0.2, 0.42, 0.66, 0.86] : [0.24, 0.56, 0.8];
    for (const frac of archFractions) {
      const archS = samples[Math.min(samples.length - 1, Math.floor(frac * samples.length))];
      const archYaw = Math.atan2(archS.tangent.x, archS.tangent.z);
      const archHolder = new THREE.Group();
      archHolder.position.copy(archS.point);
      archHolder.rotation.y = archYaw;
      [-roadHalfWidth - 1.0, roadHalfWidth + 1.0].forEach((ax) => {
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.45, 6.2, 0.45), steelMat);
        post.position.set(ax, 3.1, 0);
        archHolder.add(post);
      });
      const beam = new THREE.Mesh(new THREE.BoxGeometry(roadHalfWidth * 2 + 2.5, 0.35, 0.45), archMat);
      beam.position.set(0, 6.1, 0);
      archHolder.add(beam);

      if (isCityTheme) {
        [-5.5, 0, 5.5].forEach((sx) => {
          const box = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.5, 0.55), steelMat);
          box.position.set(sx, 5.72, 0);
          archHolder.add(box);
          const greenGlow = new THREE.Mesh(
            new THREE.BoxGeometry(0.28, 0.28, 0.6),
            new THREE.MeshBasicMaterial({ color: 0x10b981 }),
          );
          greenGlow.position.set(sx + 0.24, 5.72, 0);
          archHolder.add(greenGlow);
        });
      }
      group.add(archHolder);
    }
  }

  // Grandstand
  const standGroup = new THREE.Group();
  standGroup.position.set(
    isPointToPoint ? (isHighwayTraffic ? 25 : 22) : -20,
    0,
    isPointToPoint ? 40 : -10,
  );
  if (isPointToPoint) {
    standGroup.rotation.y = Math.PI;
  }
  const standBase = new THREE.Mesh(new THREE.BoxGeometry(8, 2.2, 54), steelMat);
  standBase.position.y = 1.1;
  standGroup.add(standBase);
  for (let tier = 0; tier < 4; tier++) {
    const step = new THREE.Mesh(
      new THREE.BoxGeometry(1.6, 0.9, 52),
      new THREE.MeshStandardMaterial({ color: tier % 2 === 0 ? 0x334155 : 0x475569, roughness: 0.7 }),
    );
    step.position.set(2.4 - tier * 1.5, 2.4 + tier * 0.9, 0);
    standGroup.add(step);
  }
  const roof = new THREE.Mesh(new THREE.BoxGeometry(9.2, 0.35, 55), steelMat);
  roof.position.set(-0.5, 7.2, 0);
  roof.rotation.z = -0.14;
  standGroup.add(roof);
  group.add(standGroup);

  // PIT LANE & 3-BAY PETROL PUMP STATION
  const pitApron = new THREE.Mesh(
    new THREE.PlaneGeometry(18, 128),
    new THREE.MeshStandardMaterial({
      color: 0x1b2029,
      roughness: 0.72,
      metalness: 0.1,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    }),
  );
  pitApron.rotation.x = -Math.PI / 2;
  pitApron.position.set(pitX + 1.0, pitY + 0.028, pitCenterZ);
  pitApron.receiveShadow = true;
  group.add(pitApron);

  const pitWall = new THREE.Mesh(
    new THREE.BoxGeometry(0.6, 0.9, 64),
    new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.5, metalness: 0.4 }),
  );
  pitWall.position.set(pitWallX, pitY + 0.45, pitCenterZ);
  group.add(pitWall);

  const entryStrip = new THREE.Mesh(
    new THREE.PlaneGeometry(4.2, 14),
    new THREE.MeshBasicMaterial({ color: 0xf59e0b, transparent: true, opacity: 0.45 }),
  );
  entryStrip.rotation.x = -Math.PI / 2;
  entryStrip.rotation.z = 0.28;
  entryStrip.position.set(pitWallX - 3.0, pitY + 0.036, pitCenterZ - 50);
  group.add(entryStrip);

  const exitStrip = new THREE.Mesh(
    new THREE.PlaneGeometry(4.2, 14),
    new THREE.MeshBasicMaterial({ color: 0x06b6d4, transparent: true, opacity: 0.45 }),
  );
  exitStrip.rotation.x = -Math.PI / 2;
  exitStrip.rotation.z = -0.28;
  exitStrip.position.set(pitWallX - 3.0, pitY + 0.036, pitCenterZ + 50);
  group.add(exitStrip);

  const canopyMat = new THREE.MeshStandardMaterial({
    color: 0x111827,
    metalness: 0.65,
    roughness: 0.3,
  });
  const canopyTrimMat = new THREE.MeshStandardMaterial({
    color: 0xf59e0b,
    emissive: 0xf59e0b,
    emissiveIntensity: 0.55,
    roughness: 0.3,
  });
  const canopy = new THREE.Mesh(new THREE.BoxGeometry(10.5, 0.55, 58), canopyMat);
  canopy.position.set(pitX - 2.2, pitY + 5.2, pitCenterZ);
  canopy.castShadow = !isSoftwareGl;
  group.add(canopy);

  const canopyFascia = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.48, 58.2), canopyTrimMat);
  canopyFascia.position.set(pitX + 3.05, pitY + 5.2, pitCenterZ);
  group.add(canopyFascia);

  [-24, 0, 24].forEach((pz) => {
    const col = new THREE.Mesh(new THREE.BoxGeometry(0.45, 5.2, 0.45), steelMat);
    col.position.set(pitX - 6.6, pitY + 2.6, pitCenterZ + pz);
    group.add(col);
  });

  const bayConfigs: Array<{
    bayNumber: 1 | 2 | 3;
    pumpType: 'octane95' | 'octane102' | 'e85_nitro';
    zOffset: number;
  }> = [
    { bayNumber: 1, pumpType: 'octane95', zOffset: -18 },
    { bayNumber: 2, pumpType: 'octane102', zOffset: 0 },
    { bayNumber: 3, pumpType: 'e85_nitro', zOffset: 18 },
  ];

  const pitBays: PitBayZone[] = [];

  for (const cfg of bayConfigs) {
    const spec = FUEL_PUMPS[cfg.pumpType];
    const bayGroup = new THREE.Group();
    bayGroup.position.set(pitX, pitY, pitCenterZ + cfg.zOffset);

    const padMat = new THREE.MeshBasicMaterial({
      color: spec.pumpColor,
      transparent: true,
      opacity: 0.32,
    });
    const pad = new THREE.Mesh(new THREE.PlaneGeometry(5.6, 10.5), padMat);
    pad.rotation.x = -Math.PI / 2;
    pad.position.set(0.8, 0.04, 0);
    bayGroup.add(pad);

    const borderMat = new THREE.MeshBasicMaterial({ color: spec.pumpColor });
    const leftEdge = new THREE.Mesh(new THREE.PlaneGeometry(0.18, 10.5), borderMat);
    leftEdge.rotation.x = -Math.PI / 2;
    leftEdge.position.set(3.6, 0.045, 0);
    bayGroup.add(leftEdge);

    const island = new THREE.Mesh(
      new THREE.BoxGeometry(1.5, 0.25, 3.6),
      new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.6 }),
    );
    island.position.set(-4.2, 0.125, 0);
    bayGroup.add(island);

    const pumpBody = new THREE.Mesh(
      new THREE.BoxGeometry(0.95, 2.15, 1.35),
      new THREE.MeshStandardMaterial({ color: 0x0f172a, metalness: 0.6, roughness: 0.35 }),
    );
    pumpBody.position.set(-4.2, 1.32, 0);
    bayGroup.add(pumpBody);

    const pumpTop = new THREE.Mesh(
      new THREE.BoxGeometry(1.02, 0.34, 1.42),
      new THREE.MeshStandardMaterial({
        color: spec.pumpColor,
        emissive: spec.pumpColor,
        emissiveIntensity: 0.45,
        roughness: 0.25,
      }),
    );
    pumpTop.position.set(-4.2, 2.52, 0);
    bayGroup.add(pumpTop);

    const hoseCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-3.7, 1.75, 0.4),
      new THREE.Vector3(-3.2, 1.15, 0.55),
      new THREE.Vector3(-3.55, 0.85, 0.15),
    ]);
    const hose = new THREE.Mesh(
      new THREE.TubeGeometry(hoseCurve, 12, 0.045, 8, false),
      new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.8 }),
    );
    bayGroup.add(hose);

    const signTex = createPumpSignTexture(cfg.bayNumber, spec.shortLabel, spec.accentHex, maxAnisotropy);
    disposables.push(signTex);
    const signBoard = new THREE.Mesh(
      new THREE.PlaneGeometry(4.4, 2.2),
      new THREE.MeshStandardMaterial({
        map: signTex,
        emissive: 0xffffff,
        emissiveMap: signTex,
        emissiveIntensity: 0.55,
        roughness: 0.3,
        side: THREE.DoubleSide,
      }),
    );
    signBoard.position.set(-1.5, 4.1, 0);
    signBoard.rotation.y = Math.PI / 2;
    bayGroup.add(signBoard);

    group.add(bayGroup);

    pitBays.push({
      bayNumber: cfg.bayNumber,
      pumpType: cfg.pumpType,
      worldPos: new THREE.Vector3(pitX + 0.8, pitY, pitCenterZ + cfg.zOffset),
      padMat,
    });
  }

  // City Skyline / Streetscape OR Natural Perimeter Foliage & Mountains
  if (isCityTheme) {
    const windowTex = createSkyscraperWindowTexture(maxAnisotropy);
    disposables.push(windowTex);

    const towerGeo = new THREE.BoxGeometry(1, 1, 1);
    const towerMat = new THREE.MeshStandardMaterial({
      map: windowTex,
      emissive: 0x94a3b8,
      emissiveMap: windowTex,
      emissiveIntensity: 0.35,
      roughness: 0.32,
      metalness: 0.48,
    });

    const buildingCount = 175;
    const towerInstanced = new THREE.InstancedMesh(towerGeo, towerMat, buildingCount);
    const colorTmp = new THREE.Color();
    let placedB = 0;
    let attemptsB = 0;
    while (placedB < buildingCount && attemptsB < 2400) {
      attemptsB++;
      const s = samples[Math.floor(Math.random() * samples.length)];
      const side = Math.random() > 0.5 ? 1 : -1;
      const latDist = roadHalfWidth + 16 + Math.random() * 145;
      const bx = s.point.x + s.right.x * side * latDist;
      const bz = s.point.z + s.right.z * side * latDist;

      let minD = Infinity;
      for (let i = 0; i < samples.length; i += 4) {
        const d = Math.hypot(bx - samples[i].point.x, bz - samples[i].point.z);
        if (d < minD) minD = d;
      }
      if (
        minD < roadHalfWidth + 12 ||
        (bx > pitX - 24 && bx < 20 && Math.abs(bz - pitCenterZ) < 88)
      ) {
        continue;
      }

      const isTallTower = latDist > roadHalfWidth + 32 && Math.random() > 0.38;
      const bw = 12 + Math.random() * 16;
      const bd = 12 + Math.random() * 18;
      const bh = isTallTower ? 46 + Math.random() * 68 : 16 + Math.random() * 26;

      dummy.position.set(bx, bh * 0.5 - 0.05, bz);
      dummy.rotation.set(0, Math.atan2(s.tangent.x, s.tangent.z), 0);
      dummy.scale.set(bw, bh, bd);
      dummy.updateMatrix();
      towerInstanced.setMatrixAt(placedB, dummy.matrix);

      colorTmp.setHSL(0.58 + Math.random() * 0.05, 0.14, 0.52 + Math.random() * 0.28);
      towerInstanced.setColorAt(placedB, colorTmp);
      placedB++;
    }
    towerInstanced.count = placedB;
    towerInstanced.computeBoundingSphere();
    group.add(towerInstanced);

    // Sidewalk urban street trees & light poles
    const treeCount = 120;
    const canopyGeo = new THREE.SphereGeometry(2.1, 8, 7);
    const canopyUrbanMat = new THREE.MeshStandardMaterial({ color: 0x2f6b3c, roughness: 0.85 });
    const trunkGeo = new THREE.CylinderGeometry(0.22, 0.3, 2.8, 7);
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x4b382a, roughness: 0.9 });
    const poleGeo = new THREE.BoxGeometry(0.22, 6.8, 0.22);
    const poleMat = new THREE.MeshStandardMaterial({ color: 0x475569, metalness: 0.7, roughness: 0.35 });

    const treeCanopyMesh = new THREE.InstancedMesh(canopyGeo, canopyUrbanMat, treeCount);
    const treeTrunkMesh = new THREE.InstancedMesh(trunkGeo, trunkMat, treeCount);
    const streetPoleMesh = new THREE.InstancedMesh(poleGeo, poleMat, treeCount);
    let placedTrees = 0;

    for (let i = 6; i < samples.length - 6 && placedTrees < treeCount; i += 8) {
      const s = samples[i];
      const side = placedTrees % 2 === 0 ? 1 : -1;
      if (side < 0 && Math.abs(s.point.z - pitCenterZ) < 84 && s.point.x < 24) continue;
      const lat = roadHalfWidth + 5.6;
      const tx = s.point.x + s.right.x * side * lat;
      const tz = s.point.z + s.right.z * side * lat;

      dummy.position.set(tx, s.point.y + 4.1, tz);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1.15, 1);
      dummy.updateMatrix();
      treeCanopyMesh.setMatrixAt(placedTrees, dummy.matrix);

      dummy.position.set(tx, s.point.y + 1.4, tz);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      treeTrunkMesh.setMatrixAt(placedTrees, dummy.matrix);

      const px = s.point.x + s.right.x * -side * (roadHalfWidth + 3.8);
      const pz = s.point.z + s.right.z * -side * (roadHalfWidth + 3.8);
      dummy.position.set(px, s.point.y + 3.4, pz);
      dummy.updateMatrix();
      streetPoleMesh.setMatrixAt(placedTrees, dummy.matrix);

      placedTrees++;
    }
    treeCanopyMesh.count = placedTrees;
    treeTrunkMesh.count = placedTrees;
    streetPoleMesh.count = placedTrees;
    treeCanopyMesh.computeBoundingSphere();
    treeTrunkMesh.computeBoundingSphere();
    streetPoleMesh.computeBoundingSphere();
    group.add(treeCanopyMesh, treeTrunkMesh, streetPoleMesh);
  } else {
    // Natural Perimeter Foliage / Rocks / Pylons
    const propCount = isAlpineTheme ? 280 : 190;
    const propGeo = isCanyonTheme
      ? new THREE.DodecahedronGeometry(3.2, 0)
      : isPylonsTheme
        ? new THREE.BoxGeometry(3.2, 9.5, 3.2)
        : new THREE.ConeGeometry(2.6, 8.5, 7);
    const propMat = new THREE.MeshStandardMaterial({
      color: isCanyonTheme
        ? 0x854d37
        : isPylonsTheme
          ? 0x1e293b
          : isAlpineTheme
            ? 0x1f4d2e
            : 0x1c3d2a,
      roughness: 0.9,
      metalness: isPylonsTheme ? 0.35 : 0.02,
    });
    const propMesh = new THREE.InstancedMesh(propGeo, propMat, propCount);
    const colorTmp = new THREE.Color();
    let placed = 0;
    let attempts = 0;
    while (placed < propCount && attempts < 2400) {
      attempts++;
      const s = samples[Math.floor(Math.random() * samples.length)];
      const side = Math.random() > 0.5 ? 1 : -1;
      const dist = roadHalfWidth + 18 + Math.random() * 210;
      const px = s.point.x + s.right.x * side * dist;
      const pz = s.point.z + s.right.z * side * dist;

      let minD = Infinity;
      let nearestY = 0;
      for (let i = 0; i < samples.length; i += 4) {
        const d = Math.hypot(px - samples[i].point.x, pz - samples[i].point.z);
        if (d < minD) {
          minD = d;
          nearestY = samples[i].point.y;
        }
      }
      if (minD < roadHalfWidth + 15 || (px > pitX - 24 && px < 14 && Math.abs(pz - pitCenterZ) < 82)) {
        continue;
      }

      const scale = 0.85 + Math.random() * 1.45;
      const baseHeightY = isAlpineTheme
        ? nearestY + Math.min(24, Math.max(0, (minD - 36) * 0.14))
        : nearestY;
      dummy.position.set(
        px,
        baseHeightY + (isCanyonTheme ? scale * 1.5 : scale * 4.1),
        pz,
      );
      dummy.rotation.set(0, Math.random() * Math.PI * 2, 0);
      dummy.scale.set(scale, scale * (0.85 + Math.random() * 0.5), scale);
      dummy.updateMatrix();
      propMesh.setMatrixAt(placed, dummy.matrix);

      if (isCanyonTheme) {
        colorTmp.setHSL(0.04 + Math.random() * 0.03, 0.42, 0.28 + Math.random() * 0.14);
      } else if (isPylonsTheme) {
        colorTmp.setHSL(0.58 + Math.random() * 0.04, 0.25, 0.18 + Math.random() * 0.1);
      } else {
        colorTmp.setHSL(0.35 + Math.random() * 0.05, 0.42, 0.16 + Math.random() * 0.12);
      }
      propMesh.setColorAt(placed, colorTmp);
      placed++;
    }
    propMesh.count = placed;
    propMesh.computeBoundingSphere();
    group.add(propMesh);

    // Rocky granite cliff outcrops along Alpine routes
    if (isAlpineTheme) {
      const cliffCount = 96;
      const cliffGeo = new THREE.DodecahedronGeometry(6.5, 0);
      const cliffMat = new THREE.MeshStandardMaterial({
        color: 0x64748b,
        roughness: 0.92,
        metalness: 0.04,
      });
      const cliffMesh = new THREE.InstancedMesh(cliffGeo, cliffMat, cliffCount);
      for (let i = 0; i < cliffCount; i++) {
        const side = i % 2 === 0 ? 1 : -1;
        const cs = samples[Math.min(samples.length - 1, Math.floor(((i + 0.5) / cliffCount) * samples.length))];
        if (Math.abs(cs.point.z - pitCenterZ) < 80 && side < 0) continue;
        const offsetLat = side * (roadHalfWidth + 16 + (i % 5) * 10);
        dummy.position.set(
          cs.point.x + cs.right.x * offsetLat,
          cs.point.y + 2.5 + (i % 4) * 2.2,
          cs.point.z + cs.right.z * offsetLat,
        );
        dummy.rotation.set((i % 3) * 0.3, i * 0.7, (i % 2) * 0.2);
        const sx = 1.1 + (i % 3) * 0.5;
        const sy = 1.2 + (i % 4) * 0.65;
        dummy.scale.set(sx, sy, sx * 1.15);
        dummy.updateMatrix();
        cliffMesh.setMatrixAt(i, dummy.matrix);
      }
      cliffMesh.computeBoundingSphere();
      group.add(cliffMesh);
    }

    // Distant mountain silhouette ring
    const mountainCount = isAlpineTheme ? 34 : 28;
    const mtnGeo = new THREE.ConeGeometry(
      isAlpineTheme ? 74 : 42,
      isAlpineTheme ? 115 : 48,
      6,
    );
    const mtnMat = new THREE.MeshStandardMaterial({
      color: isCanyonTheme ? 0x5c3629 : isAlpineTheme ? 0x334155 : 0x1e293b,
      roughness: 0.95,
    });
    const mtnInstanced = new THREE.InstancedMesh(mtnGeo, mtnMat, mountainCount);
    const snowCapGeo = new THREE.ConeGeometry(34, 46, 6);
    const snowCapMat = new THREE.MeshStandardMaterial({
      color: 0xf1f5f9,
      roughness: 0.72,
      metalness: 0.04,
    });
    const snowInstanced = isAlpineTheme
      ? new THREE.InstancedMesh(snowCapGeo, snowCapMat, mountainCount)
      : null;

    const ringRadiusBase = Math.max(480, Math.max(rawMaxX - rawMinX, rawMaxZ - rawMinZ) * 0.68);
    for (let i = 0; i < mountainCount; i++) {
      const a = (i / mountainCount) * Math.PI * 2;
      const r = ringRadiusBase + (i % 3) * 75;
      const mx = centerAllX + Math.cos(a) * r;
      const mz = centerAllZ + Math.sin(a) * r;
      const s = 0.9 + (i % 4) * 0.35;
      const mY = isAlpineTheme ? 48 * s : 18;
      dummy.position.set(mx, mY, mz);
      dummy.rotation.set(0, a, 0);
      dummy.scale.set(s * 1.4, s, s * 1.4);
      dummy.updateMatrix();
      mtnInstanced.setMatrixAt(i, dummy.matrix);

      if (snowInstanced) {
        dummy.position.set(mx, mY + 35 * s, mz);
        dummy.rotation.set(0, a, 0);
        dummy.scale.set(s * 1.38, s, s * 1.38);
        dummy.updateMatrix();
        snowInstanced.setMatrixAt(i, dummy.matrix);
      }
    }
    mtnInstanced.computeBoundingSphere();
    group.add(mtnInstanced);
    if (snowInstanced) {
      snowInstanced.computeBoundingSphere();
      group.add(snowInstanced);
    }
  }

  // Compute bounds for 2D minimap normalization
  let minX = Math.min(rawMinX, pitX - 10);
  let maxX = rawMaxX;
  let minZ = rawMinZ;
  let maxZ = rawMaxZ;
  const padBounds = 22;
  minX -= padBounds;
  maxX += padBounds;
  minZ -= padBounds;
  maxZ += padBounds;

  const span = Math.max(maxX - minX, maxZ - minZ);
  const cx = (minX + maxX) * 0.5;
  const cz = (minZ + maxZ) * 0.5;

  function normalizePoint(x: number, z: number): { x: number; z: number } {
    if (isPointToPoint && trackId !== 'custom_track') {
      const xScale = isHighwayTraffic ? 52 : 36;
      const xNorm = THREE.MathUtils.clamp((x + 6) / xScale, -0.85, 0.85);
      const zNorm = THREE.MathUtils.clamp((z - cz) / (span * 0.5), -0.96, 0.96);
      return { x: xNorm, z: zNorm };
    }
    return {
      x: (x - cx) / (span * 0.5),
      z: (z - cz) / (span * 0.5),
    };
  }

  const trackOutlineNorm: Array<{ x: number; z: number }> = [];
  for (let i = 0; i < samples.length; i += 3) {
    trackOutlineNorm.push(normalizePoint(samples[i].point.x, samples[i].point.z));
  }
  if (isPointToPoint) {
    const last = samples[samples.length - 1];
    trackOutlineNorm.push(normalizePoint(last.point.x, last.point.z));
  }

  function getClosestTrackSample(x: number, z: number) {
    let bestIdx = 0;
    let bestDistSq = Infinity;
    for (let i = 0; i < samples.length; i++) {
      const dx = x - samples[i].point.x;
      const dz = z - samples[i].point.z;
      const d2 = dx * dx + dz * dz;
      if (d2 < bestDistSq) {
        bestDistSq = d2;
        bestIdx = i;
      }
    }
    const sample = samples[bestIdx];
    const dx = x - sample.point.x;
    const dz = z - sample.point.z;
    const signedLateral = dx * sample.right.x + dz * sample.right.z;
    return {
      sample,
      distance: Math.sqrt(bestDistSq),
      signedLateral,
    };
  }

  return {
    trackId,
    isPointToPoint,
    isHighwayTraffic,
    isCityRivalMode,
    pitCenterZ,
    pitElevationY: pitY,
    pitWallX,
    finishZ,
    finishT,
    lengthMeters: blueprint.lengthMeters,
    group,
    curve,
    samples,
    roadHalfWidth,
    pitBays,
    pitLaneCenter: new THREE.Vector3(pitX, pitY, pitCenterZ),
    pitForward: new THREE.Vector3(0, 0, 1),
    startLights,
    trackOutlineNorm,
    pitPositionNorm: normalizePoint(pitX, pitCenterZ),
    normBounds: { minX, maxX, minZ, maxZ },
    getClosestTrackSample,
    normalizePoint,
    dispose: () => {
      disposables.forEach((d) => d.dispose());
      group.traverse((obj) => {
        if (obj instanceof THREE.Mesh || obj instanceof THREE.InstancedMesh) {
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
