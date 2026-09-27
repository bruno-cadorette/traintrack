import * as THREE from 'three';

import type { RailLivery, SmokeStyle, TrainLivery, TrainModel } from '../../content/cosmetics';
import { CellState, Direction, PuzzleDefinition } from '../types';
import {
  CUTTING_DEPTH,
  LocalPoint,
  WorldPoint,
  crossingHeight,
  partialTrack,
  trackThroughCell,
} from './trackPath';

/*
 * Low-poly pieces of the 3D board, flat-shaded like a toy diorama. Cell
 * contents are built from shared geometries, so redrawing a cell after a move
 * only swaps a few meshes.
 */

export type ZoneLook = {
  sky: number;
  horizon: number;
  water: number;
  grass: number;
  grassSide: number;
  cliff: number;
  cliffDark: number;
  leaf: number;
  leafLight: number;
  obstacle: 'oak' | 'pine' | 'cactus' | 'snowpine' | 'house';
  sun: number;
  night: boolean;
};

/** One look per campaign zone, in map order. */
export const ZONE_LOOKS: readonly ZoneLook[] = [
  { sky: 0x7fcbf5, horizon: 0xd4f1ff, water: 0x3aa0dc, grass: 0x86cc5c, grassSide: 0x5f9c40, cliff: 0xa47a52, cliffDark: 0x7d5a3b, leaf: 0x2f9a4a, leafLight: 0x55c060, obstacle: 'oak', sun: 1.15, night: false },
  { sky: 0x8fd0b8, horizon: 0xdff4e2, water: 0x2f8fb5, grass: 0x5da84c, grassSide: 0x3f7d36, cliff: 0x8d6a47, cliffDark: 0x6a4d33, leaf: 0x1f6e3a, leafLight: 0x2f8f4c, obstacle: 'pine', sun: 1.05, night: false },
  { sky: 0xf6c98a, horizon: 0xfff0cf, water: 0x2fb3c4, grass: 0xecc97c, grassSide: 0xcfa55c, cliff: 0xc58a52, cliffDark: 0x9c6638, leaf: 0x4f9a45, leafLight: 0x6cb85a, obstacle: 'cactus', sun: 1.25, night: false },
  { sky: 0xb9dcf2, horizon: 0xf2f9ff, water: 0x3f86c2, grass: 0xf1f7fb, grassSide: 0xbad4e6, cliff: 0x93b3c9, cliffDark: 0x6f8fa6, leaf: 0x2c7550, leafLight: 0x3b8c63, obstacle: 'snowpine', sun: 1.1, night: false },
  { sky: 0x0b1633, horizon: 0x2a3e6e, water: 0x16305a, grass: 0x3e6b52, grassSide: 0x2b4d3b, cliff: 0x4a4658, cliffDark: 0x33303f, leaf: 0x245c3a, leafLight: 0x2f7448, obstacle: 'house', sun: 0.35, night: true },
];

const RAIL_GAUGE = 0.12;
const SLEEPER_STEP = 0.2;
const TILE_HEIGHT = 0.18;

export function flat(color: THREE.ColorRepresentation, extra: THREE.MeshStandardMaterialParameters = {}) {
  return new THREE.MeshStandardMaterial({ color, flatShading: true, roughness: 0.9, metalness: 0, ...extra });
}

function color(value: string): THREE.Color {
  return new THREE.Color(value);
}

type Part = { geometry: THREE.BufferGeometry; matrix: THREE.Matrix4 };

/** Bakes positioned parts into one geometry, so a whole track is a single mesh. */
function merge(parts: Part[]): THREE.BufferGeometry {
  const positions: number[] = [];
  const normals: number[] = [];
  const normalMatrix = new THREE.Matrix3();
  for (const { geometry, matrix } of parts) {
    const source = geometry.index ? geometry.toNonIndexed() : geometry;
    const position = source.getAttribute('position');
    const normal = source.getAttribute('normal');
    normalMatrix.getNormalMatrix(matrix);
    const v = new THREE.Vector3();
    for (let i = 0; i < position.count; i += 1) {
      v.fromBufferAttribute(position, i).applyMatrix4(matrix);
      positions.push(v.x, v.y, v.z);
      v.fromBufferAttribute(normal, i).applyMatrix3(normalMatrix).normalize();
      normals.push(v.x, v.y, v.z);
    }
  }
  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  merged.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  return merged;
}

const UP = new THREE.Vector3(0, 1, 0);
const helper = new THREE.Object3D();

function placed(geometry: THREE.BufferGeometry, at: THREE.Vector3, facing: THREE.Vector3, stretch = 1): Part {
  helper.position.copy(at);
  helper.scale.set(1, 1, stretch);
  helper.lookAt(at.clone().add(facing));
  helper.updateMatrix();
  return { geometry, matrix: helper.matrix.clone() };
}

/** Sleepers and rails along points given in board units (already placed). */
export function trackGeometry(points: readonly WorldPoint[]): {
  sleepers: THREE.BufferGeometry;
  rails: THREE.BufferGeometry;
  ballast: THREE.BufferGeometry;
} {
  const sleeper = new THREE.BoxGeometry(0.36, 0.035, 0.075);
  const bed = new THREE.BoxGeometry(0.44, 0.03, 0.22);
  const rail = new THREE.BoxGeometry(0.03, 0.035, 1);
  const sleepers: Part[] = [];
  const beds: Part[] = [];
  const rails: Part[] = [];
  let travelled = 0;
  let nextSleeper = SLEEPER_STEP / 2;
  for (let i = 1; i < points.length; i += 1) {
    const a = new THREE.Vector3(points[i - 1]!.x, points[i - 1]!.y, points[i - 1]!.z);
    const b = new THREE.Vector3(points[i]!.x, points[i]!.y, points[i]!.z);
    const direction = b.clone().sub(a);
    const length = direction.length();
    if (length < 1e-6) {
      continue;
    }
    direction.normalize();
    const side = new THREE.Vector3().crossVectors(direction, UP).normalize();
    for (const offset of [-RAIL_GAUGE, RAIL_GAUGE]) {
      const middle = a.clone().add(b).multiplyScalar(0.5).addScaledVector(side, offset);
      middle.y += 0.075;
      rails.push(placed(rail, middle, direction, length + 0.006));
    }
    while (nextSleeper <= travelled + length) {
      const at = a.clone().lerp(b, (nextSleeper - travelled) / length);
      beds.push(placed(bed, at.clone().setY(at.y + 0.012), direction));
      sleepers.push(placed(sleeper, at.clone().setY(at.y + 0.042), direction));
      nextSleeper += SLEEPER_STEP;
    }
    travelled += length;
  }
  return { sleepers: merge(sleepers), rails: merge(rails), ballast: merge(beds) };
}

function toCellPoints(points: readonly LocalPoint[]): WorldPoint[] {
  return points.map((point) => ({ x: point.x - 0.5, y: point.y, z: point.z - 0.5 }));
}

export type TrackMaterials = {
  sleeper: THREE.Material;
  rail: THREE.Material;
  ballast: THREE.Material;
  ghostSleeper: THREE.Material;
  ghostRail: THREE.Material;
};

export function trackMaterials(livery: RailLivery, night: boolean): TrackMaterials {
  return {
    sleeper: flat(color(livery.sleeper)),
    rail: new THREE.MeshStandardMaterial({ color: color(livery.rail), flatShading: true, metalness: 0.55, roughness: 0.35 }),
    ballast: flat(night ? 0x5a5550 : 0xa8927a),
    ghostSleeper: flat(color(livery.sleeper), { transparent: true, opacity: 0.45 }),
    ghostRail: new THREE.MeshStandardMaterial({ color: color(livery.rail), transparent: true, opacity: 0.5 }),
  };
}

/** Track geometries by cell content, built once and shared by every cell. */
export class TrackLibrary {
  private cache = new Map<string, ReturnType<typeof trackGeometry>>();

  get(key: string): ReturnType<typeof trackGeometry> {
    let entry = this.cache.get(key);
    if (!entry) {
      entry = this.build(key);
      this.cache.set(key, entry);
    }
    return entry;
  }

  private build(key: string): ReturnType<typeof trackGeometry> {
    const [kind, first, second] = key.split(':') as [string, Direction, Direction];
    if (kind === 'placeholder') {
      return trackGeometry(toCellPoints(partialTrack(first)));
    }
    if (kind === 'crossing-h') {
      return trackGeometry(toCellPoints(trackThroughCell('west', 'east', true)));
    }
    if (kind === 'crossing-v') {
      return trackGeometry(toCellPoints(trackThroughCell('north', 'south', true)));
    }
    return trackGeometry(toCellPoints(trackThroughCell(first, second)));
  }

  dispose() {
    for (const entry of this.cache.values()) {
      entry.sleepers.dispose();
      entry.rails.dispose();
      entry.ballast.dispose();
    }
    this.cache.clear();
  }
}

/** The track pieces a cell shows, as library keys; ghosts are provisional. */
export function trackKeysFor(cell: CellState): { key: string; ghost: boolean }[] {
  switch (cell.kind) {
    case 'rail':
      return [{ key: `rail:${cell.connections[0]}:${cell.connections[1]}`, ghost: false }];
    case 'placeholder':
      return [{ key: `placeholder:${cell.incoming}`, ghost: true }];
    case 'uncertain':
      return [
        { key: 'rail:west:east', ghost: true },
        { key: 'rail:north:south', ghost: true },
      ];
    case 'crossing':
      return [
        { key: 'crossing-v', ghost: false },
        { key: 'crossing-h', ghost: false },
      ];
    default:
      return [];
  }
}

// ---------- Scenery ----------

function mesh(geometry: THREE.BufferGeometry, material: THREE.Material, x = 0, y = 0, z = 0) {
  const result = new THREE.Mesh(geometry, material);
  result.position.set(x, y, z);
  result.castShadow = true;
  result.receiveShadow = true;
  return result;
}

function box(w: number, h: number, d: number, material: THREE.Material, x = 0, y = 0, z = 0) {
  return mesh(new THREE.BoxGeometry(w, h, d), material, x, y, z);
}

export function obstacleProp(look: ZoneLook, variant: number): THREE.Group {
  const group = new THREE.Group();
  const trunk = flat(0x7a4b26);
  const leaf = flat(look.leaf);
  const leafLight = flat(look.leafLight);
  const kind = look.obstacle === 'oak' && variant % 2 === 1 ? 'pine' : look.obstacle;
  if (kind === 'oak') {
    group.add(box(0.1, 0.22, 0.1, trunk, 0, 0.11, 0));
    const crown = mesh(new THREE.IcosahedronGeometry(0.27, 0), leaf, 0, 0.42, 0);
    group.add(crown, mesh(new THREE.IcosahedronGeometry(0.16, 0), leafLight, -0.14, 0.34, 0.1));
  } else if (kind === 'pine' || kind === 'snowpine') {
    group.add(box(0.1, 0.18, 0.1, trunk, 0, 0.09, 0));
    [[0.3, 0.34, 0.26], [0.23, 0.3, 0.46], [0.15, 0.26, 0.64]].forEach(([radius, height, y], tier) => {
      const cone = mesh(new THREE.ConeGeometry(radius!, height!, 6), tier % 2 ? leafLight : leaf, 0, y!, 0);
      cone.rotation.y = tier * 0.5;
      group.add(cone);
      if (kind === 'snowpine') {
        const cap = mesh(new THREE.ConeGeometry(radius! * 0.62, height! * 0.45, 6), flat(0xffffff), 0, y! + height! * 0.3, 0);
        cap.rotation.y = tier * 0.5;
        group.add(cap);
      }
    });
  } else if (kind === 'cactus') {
    group.add(mesh(new THREE.CylinderGeometry(0.09, 0.1, 0.62, 6), leaf, 0, 0.31, 0));
    ([[-1, 0.28, 0.16], [1, 0.38, 0.13]] as const).forEach(([side, y, height]) => {
      const arm = mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.16, 6), leaf, side * 0.14, y, 0);
      arm.rotation.z = Math.PI / 2;
      group.add(arm, mesh(new THREE.CylinderGeometry(0.06, 0.06, height + 0.12, 6), leaf, side * 0.21, y + height / 2, 0));
    });
    group.add(mesh(new THREE.IcosahedronGeometry(0.05, 0), flat(0xff6f91), 0, 0.64, 0));
  } else {
    const walls = [0xe9d8b8, 0xc9d6e3, 0xe7b9a0][variant % 3]!;
    group.add(box(0.46, 0.4, 0.4, flat(walls), 0, 0.2, 0));
    const roof = mesh(new THREE.ConeGeometry(0.38, 0.28, 4), flat(0x8e3b46), 0, 0.54, 0);
    roof.rotation.y = Math.PI / 4;
    group.add(roof);
    const glow = flat(0xffd36b, { emissive: 0xffc23c, emissiveIntensity: look.night ? 1.4 : 0.15 });
    group.add(box(0.1, 0.1, 0.02, glow, -0.1, 0.22, 0.205), box(0.1, 0.1, 0.02, glow, 0.1, 0.22, 0.205));
  }
  group.rotation.y = variant * 1.3;
  return group;
}

/** A platform on both sides of the track, with a shelter and its clock on the north one. */
export function stationProp(look: ZoneLook): THREE.Group {
  const group = new THREE.Group();
  const slab = flat(look.night ? 0x8a8478 : 0xe6d3ae);
  const edge = flat(0xf2b632);
  for (const [x, z, w, d] of [[0, -0.39, 0.94, 0.16], [0, 0.39, 0.94, 0.16]] as const) {
    group.add(box(w, 0.1, d, slab, x, 0.05, z), box(w, 0.015, 0.025, edge, x, 0.105, z + (z < 0 ? 0.07 : -0.07)));
  }
  const post = flat(0x2b2d42);
  group.add(box(0.035, 0.34, 0.035, post, -0.34, 0.27, -0.42), box(0.035, 0.34, 0.035, post, 0.34, 0.27, -0.42));
  const roof = box(0.86, 0.045, 0.24, flat(0xe63946), 0, 0.46, -0.4);
  roof.rotation.x = -0.18;
  group.add(roof);
  const face = mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.025, 12), flat(0xffffff, { emissive: look.night ? 0xfff3c4 : 0x000000, emissiveIntensity: 0.6 }), 0, 0.34, -0.3);
  face.rotation.x = Math.PI / 2;
  const rim = mesh(new THREE.TorusGeometry(0.08, 0.016, 6, 12), flat(0x1d2b3a), 0, 0.34, -0.3);
  group.add(face, rim);
  if (look.night) {
    const lamp = new THREE.PointLight(0xfff0c0, 1.2, 2.2);
    lamp.position.set(0, 0.6, -0.1);
    group.add(lamp);
  }
  return group;
}

/** Stone deck humping over the east–west track, with parapets following its curve. */
export function bridgeProp(look: ZoneLook): THREE.Group {
  const group = new THREE.Group();
  const stone = flat(look.night ? 0x7b7f8a : 0xcdb893);
  const stoneDark = flat(look.night ? 0x5c5f69 : 0xa68f6a);
  const segments = 6;
  for (let k = 0; k < segments; k += 1) {
    const t0 = k / segments;
    const t1 = (k + 1) / segments;
    const y0 = crossingHeight('h', t0);
    const y1 = crossingHeight('h', t1);
    const length = Math.hypot(1 / segments, y1 - y0);
    const angle = Math.atan2(y1 - y0, 1 / segments);
    const x = (t0 + t1) / 2 - 0.5;
    const y = (y0 + y1) / 2;
    const deck = box(length + 0.01, 0.07, 0.56, stone, x, y - 0.005, 0);
    deck.rotation.z = angle;
    group.add(deck);
    for (const z of [-0.27, 0.27]) {
      const wall = box(length + 0.01, 0.1, 0.05, stoneDark, x, y + 0.08, z);
      wall.rotation.z = angle;
      group.add(wall);
    }
  }
  // Stone walls lining the cutting the lower track runs through.
  group.add(
    box(0.03, CUTTING_DEPTH + 0.02, 0.97, stoneDark, -0.2, -CUTTING_DEPTH / 2, 0),
    box(0.03, CUTTING_DEPTH + 0.02, 0.97, stoneDark, 0.2, -CUTTING_DEPTH / 2, 0),
  );
  return group;
}

/** A cell's ground slab; bridge cells are split to leave room for the cutting. */
export function tileMeshes(
  materials: { top: THREE.Material; side: THREE.Material },
  bridge: boolean,
): THREE.Mesh[] {
  const faces = [materials.side, materials.side, materials.top, materials.side, materials.side, materials.side];
  if (!bridge) {
    const slab = new THREE.Mesh(new THREE.BoxGeometry(0.97, TILE_HEIGHT, 0.97), faces);
    slab.position.y = -TILE_HEIGHT / 2;
    slab.receiveShadow = true;
    return [slab];
  }
  const halves = [-1, 1].map((sign) => {
    const half = new THREE.Mesh(new THREE.BoxGeometry(0.3, TILE_HEIGHT, 0.97), faces);
    half.position.set(sign * 0.335, -TILE_HEIGHT / 2, 0);
    half.receiveShadow = true;
    return half;
  });
  const floor = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.04, 0.97), faces);
  floor.position.y = -CUTTING_DEPTH - 0.02;
  floor.receiveShadow = true;
  return [...halves, floor];
}

export function emptyMark(night: boolean): THREE.Group {
  const group = new THREE.Group();
  const ink = flat(night ? 0x9aa6b4 : 0x8a98a8);
  for (const angle of [Math.PI / 4, -Math.PI / 4]) {
    const bar = box(0.34, 0.02, 0.06, ink, 0, 0.012, 0);
    bar.rotation.y = angle;
    group.add(bar);
  }
  return group;
}

export function iceShine(): THREE.Mesh {
  const shine = box(0.46, 0.006, 0.04, flat(0xffffff), -0.1, 0.004, -0.18);
  shine.rotation.y = 0.7;
  shine.castShadow = false;
  return shine;
}

/** Island under the board: cliffs reaching out north and west to hold the clue plates. */
export function islandProp(puzzle: Pick<PuzzleDefinition, 'rows' | 'columns'>, look: ZoneLook): THREE.Group {
  const group = new THREE.Group();
  const margin = 1.1;
  const width = puzzle.columns + margin + 0.35;
  const depth = puzzle.rows + margin + 0.35;
  const x = -margin / 2 + 0.05;
  const z = -margin / 2 + 0.05;
  group.add(box(width, 0.9, depth, flat(look.cliff), x, -0.5, z));
  group.add(box(width + 0.25, 0.25, depth + 0.25, flat(look.cliffDark), x, -0.92, z));
  const plate = flat(0xffefc9);
  for (let column = 0; column < puzzle.columns; column += 1) {
    group.add(box(0.62, 0.1, 0.46, plate, column - puzzle.columns / 2 + 0.5, -0.03, -puzzle.rows / 2 - 0.52));
  }
  for (let row = 0; row < puzzle.rows; row += 1) {
    group.add(box(0.46, 0.1, 0.62, plate, -puzzle.columns / 2 - 0.52, -0.03, row - puzzle.rows / 2 + 0.5));
  }
  const water = new THREE.Mesh(new THREE.PlaneGeometry(80, 80), new THREE.MeshStandardMaterial({ color: look.water, roughness: 0.6 }));
  water.rotation.x = -Math.PI / 2;
  water.position.y = -0.62;
  water.receiveShadow = true;
  group.add(water);
  return group;
}

/** Wooden legs under the track stubs that run out over the water. */
export function trestle(points: readonly WorldPoint[], puzzle: Pick<PuzzleDefinition, 'rows' | 'columns'>): THREE.Group {
  const group = new THREE.Group();
  const wood = flat(0x6b4a33);
  points.forEach((point, index) => {
    if (index % 2 === 1 || (Math.abs(point.x) < puzzle.columns / 2 + 0.3 && Math.abs(point.z) < puzzle.rows / 2 + 0.3)) {
      return;
    }
    group.add(box(0.07, 1.2, 0.07, wood, point.x, -0.58, point.z));
  });
  return group;
}

// ---------- Train ----------

export type Train3D = {
  group: THREE.Group;
  loco: THREE.Group;
  tender: THREE.Group;
  chimney: THREE.Object3D;
};

export function buildTrain(livery: TrainLivery, model: TrainModel, night: boolean): Train3D {
  const body = flat(color(livery.body));
  const bodyDark = flat(color(livery.bodyDark));
  const iron = flat(color(livery.iron));
  const trim = flat(color(livery.trim));
  const glass = flat(color(livery.window), { emissive: night ? 0xffe9a8 : 0x000000, emissiveIntensity: 0.8 });
  const wheel = new THREE.CylinderGeometry(0.075, 0.075, 0.04, 8);
  const wheels = (group: THREE.Group, zs: number[], spread: number) => {
    for (const z of zs) {
      for (const side of [-1, 1]) {
        const w = mesh(wheel, iron, side * spread, 0.08, z);
        w.rotation.z = Math.PI / 2;
        group.add(w);
      }
    }
  };

  // Built along +z so lookAt points it down the track.
  const loco = new THREE.Group();
  let chimney: THREE.Object3D;
  loco.add(box(0.3, 0.06, 0.66, iron, 0, 0.1, 0));
  if (model === 'steam') {
    const boiler = mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.42, 8), body, 0, 0.24, 0.1);
    boiler.rotation.x = Math.PI / 2;
    const band = mesh(new THREE.CylinderGeometry(0.125, 0.125, 0.04, 8), trim, 0, 0.24, 0.02);
    band.rotation.x = Math.PI / 2;
    const front = mesh(new THREE.CylinderGeometry(0.1, 0.12, 0.05, 8), iron, 0, 0.24, 0.33);
    front.rotation.x = Math.PI / 2;
    chimney = mesh(new THREE.CylinderGeometry(0.06, 0.04, 0.14, 6), iron, 0, 0.42, 0.22);
    loco.add(boiler, band, front, chimney, mesh(new THREE.SphereGeometry(0.055, 6, 4), trim, 0, 0.36, 0.05));
    loco.add(box(0.3, 0.3, 0.22, body, 0, 0.28, -0.18), box(0.34, 0.05, 0.28, iron, 0, 0.45, -0.18), box(0.31, 0.09, 0.1, glass, 0, 0.33, -0.17));
    const catcher = mesh(new THREE.ConeGeometry(0.14, 0.12, 4), iron, 0, 0.1, 0.38);
    catcher.rotation.x = Math.PI / 2;
    catcher.rotation.z = Math.PI / 4;
    loco.add(catcher);
    wheels(loco, [-0.2, 0, 0.2], 0.16);
  } else {
    // Diesel, electric and high-speed share a boxy body; the nose and roof tell them apart.
    loco.add(box(0.3, 0.26, 0.6, body, 0, 0.27, 0));
    loco.add(box(0.31, 0.05, 0.6, trim, 0, 0.2, 0));
    loco.add(box(0.31, 0.08, 0.14, glass, 0, 0.34, 0.22));
    if (model === 'bullet') {
      const nose = mesh(new THREE.ConeGeometry(0.17, 0.3, 4), bodyDark, 0, 0.26, 0.44);
      nose.rotation.x = Math.PI / 2;
      nose.rotation.y = Math.PI / 4;
      loco.add(nose);
    } else if (model === 'electric') {
      const pantograph = box(0.02, 0.16, 0.2, iron, 0, 0.48, -0.05);
      pantograph.rotation.x = 0.6;
      loco.add(pantograph);
    }
    chimney = new THREE.Object3D();
    chimney.position.set(0, 0.42, 0.1);
    loco.add(chimney);
    wheels(loco, [-0.2, 0.2], 0.16);
  }
  const lamp = mesh(new THREE.SphereGeometry(0.035, 6, 4), flat(0xfff3c4, { emissive: 0xfff3c4, emissiveIntensity: night ? 2 : 0.4 }), 0, 0.3, 0.37);
  loco.add(lamp);
  if (night) {
    const light = new THREE.SpotLight(0xfff0c0, 2.4, 5, 0.55, 0.6);
    light.position.set(0, 0.3, 0.4);
    const target = new THREE.Object3D();
    target.position.set(0, 0, 3);
    loco.add(light, target);
    light.target = target;
  }

  const tender = new THREE.Group();
  const tenderBody = flat(color(livery.tender));
  tender.add(box(0.28, 0.05, 0.36, iron, 0, 0.1, 0), box(0.28, 0.2, 0.34, tenderBody, 0, 0.23, 0));
  if (model === 'steam') {
    const coal = mesh(new THREE.DodecahedronGeometry(0.13, 0), flat(0x3a3a48), 0, 0.34, 0);
    coal.scale.set(1, 0.4, 1.1);
    tender.add(coal);
  } else {
    tender.add(box(0.29, 0.04, 0.35, flat(color(livery.tenderDark)), 0, 0.35, 0));
  }
  wheels(tender, [-0.1, 0.1], 0.15);

  const group = new THREE.Group();
  loco.scale.setScalar(0.85);
  tender.scale.setScalar(0.85);
  group.add(loco, tender);
  return { group, loco, tender, chimney };
}

const SMOKE_COLORS: Record<SmokeStyle, number[]> = {
  classic: [0xffffff],
  sparkle: [0xfff3b0, 0xffd36b],
  hearts: [0xff8fb1, 0xff5c8a],
  bubbles: [0xbfe9ff, 0x8fd3ff],
  rainbow: [0xff6b6b, 0xffc23c, 0x6cd46c, 0x5ab0ff, 0xb57cff],
};

export function smokeColors(style: SmokeStyle): number[] {
  return SMOKE_COLORS[style];
}
