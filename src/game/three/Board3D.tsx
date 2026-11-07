import { ExpoWebGLRenderingContext, GLView } from 'expo-gl';
import { useEffect, useMemo, useRef, useState } from 'react';
import { GestureResponderEvent, StyleSheet, Text, View } from 'react-native';
import * as THREE from 'three';

import { AppLanguage, DEFAULT_LANGUAGE, t } from '../../app/locale';
import { Palette } from '../../app/theme';
import { makeStyles, useColors } from '../../app/ThemeProvider';
import { DEFAULT_LOOK, EquippedLook } from '../../content/cosmetics';
import { playLightHaptic } from '../haptics';
import { drawPathGrid } from '../reducer';
import {
  GridAnalysis,
  getTerrain,
  isFixedCell,
  isRailPlacementInvalid,
} from '../rules';
import { playSound } from '../sounds';
import { traceRoute } from '../trainPath';
import { CellState, GameTool, Grid, PuzzleDefinition } from '../types';
import {
  RouteSample,
  cellAtPoint,
  cellOrigin,
  sampleAt,
  sampleRoute,
  stubTrack,
} from './trackPath';
import {
  TrackLibrary,
  TrackMaterials,
  Train3D,
  ZONE_LOOKS,
  bridgeProp,
  buildTrain,
  emptyMark,
  flat,
  iceShine,
  islandProp,
  obstacleProp,
  smokeColors,
  stationProp,
  tileMeshes,
  trackGeometry,
  trackKeysFor,
  trackMaterials,
  trestle,
} from './scene';

type Board3DProps = {
  puzzle: PuzzleDefinition;
  grid: Grid;
  analysis: GridAnalysis;
  selectedTool: GameTool;
  onCellPress: (index: number) => void;
  onFixedRailPress: () => void;
  onDragPath: (indices: number[]) => void;
  /** A met clue was tapped: its line's untouched cells can be marked empty. */
  onCluePress?: (axis: 'row' | 'column', index: number) => void;
  /** Campaign zone whose scenery to use, 0 to 4. */
  zoneIndex: number;
  width: number;
  height: number;
  language?: AppLanguage;
  vibrationEnabled?: boolean;
  soundEnabled?: boolean;
  /** Setting: a stroke that retraces laid track takes it up. */
  reverseDragErases?: boolean;
  frame?: { face: string; edge: string };
  trainRunning?: boolean;
  onTrainArrived?: () => void;
  look?: EquippedLook;
};

/** How far the track stubs and the train's run reach past the entry and exit. */
const LEAD = 1.4;
/** Where the train waits, measured back from the entry side. */
const PARKED_AT = LEAD - 0.75;
const TRAIN_SPEED = 1.9;
const TENDER_GAP = 0.46;
const DRAG_THRESHOLD = 10;
const PLACE_FEEDBACK_INTERVAL_MS = 45;
/** Camera tilt from straight down: enough to read the relief, little enough to aim at cells. */
const CAMERA_TILT = 0.62;

type Scene3D = {
  gl: ExpoWebGLRenderingContext;
  renderer: THREE.WebGLRenderer;
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  cells: THREE.Group[];
  cellKeys: string[];
  library: TrackLibrary;
  materials: TrackMaterials;
  tiles: { normal: TileMaterials; light: TileMaterials; fixed: TileMaterials; invalid: TileMaterials; ice: TileMaterials };
  train: Train3D;
  puffs: THREE.Mesh[];
  dirty: boolean;
};

type TileMaterials = { top: THREE.Material; side: THREE.Material };

function clueColor(c: Palette, status: 'under' | 'match' | 'over'): string {
  return status === 'match' ? c.statusDone : status === 'over' ? c.trainRed : c.outline;
}

function cellKey(cell: CellState, invalid: boolean): string {
  switch (cell.kind) {
    case 'rail':
      return `rail:${[...cell.connections].sort().join('-')}:${invalid}`;
    case 'placeholder':
      return `placeholder:${cell.incoming}`;
    default:
      return cell.kind;
  }
}

/** Places the camera over the board so the island, clues and waiting train all fit the view. */
function frameCamera(camera: THREE.PerspectiveCamera, puzzle: PuzzleDefinition) {
  const target = new THREE.Vector3(-0.3, 0, -0.15);
  const corners = [
    new THREE.Vector3(-puzzle.columns / 2 - 1, 0, -puzzle.rows / 2 - 1),
    new THREE.Vector3(puzzle.columns / 2 + 0.2, 0, -puzzle.rows / 2 - 1),
    new THREE.Vector3(-puzzle.columns / 2 - 1, 0, puzzle.rows / 2 + 0.25),
    new THREE.Vector3(puzzle.columns / 2 + 0.2, 0, puzzle.rows / 2 + 0.25),
  ];
  for (const endpoint of [puzzle.entry, puzzle.exit]) {
    const index = endpoint.position.row * puzzle.columns + endpoint.position.column;
    const tip = stubTrack(puzzle, index, endpoint.side, LEAD * 0.75).pop()!;
    corners.push(new THREE.Vector3(tip.x, 0.3, tip.z));
  }
  for (let radius = 4; radius < 60; radius += 0.25) {
    camera.position.set(target.x, target.y + radius * Math.cos(CAMERA_TILT), target.z + radius * Math.sin(CAMERA_TILT));
    camera.lookAt(target);
    camera.updateMatrixWorld();
    const fits = corners.every((corner) => {
      const p = corner.clone().project(camera);
      return Math.abs(p.x) < 0.94 && Math.abs(p.y) < 0.94;
    });
    if (fits) {
      return;
    }
  }
}

export function Board3D({
  puzzle,
  grid,
  analysis,
  selectedTool,
  onCellPress,
  onFixedRailPress,
  onDragPath,
  onCluePress,
  zoneIndex,
  width,
  height,
  language = DEFAULT_LANGUAGE,
  vibrationEnabled = true,
  soundEnabled = true,
  reverseDragErases = false,
  frame,
  trainRunning = false,
  onTrainArrived = () => undefined,
  look = DEFAULT_LOOK,
}: Board3DProps) {
  const c = useColors();
  const styles = useStyles();
  const zone = ZONE_LOOKS[zoneIndex % ZONE_LOOKS.length]!;
  const sceneRef = useRef<Scene3D | null>(null);
  const [ready, setReady] = useState(false);
  const [dragPath, setDragPath] = useState<number[] | null>(null);
  const [cluePositions, setCluePositions] = useState<{ rows: { x: number; y: number }[]; columns: { x: number; y: number }[] } | null>(null);
  const latest = useRef({ puzzle, grid, selectedTool, onCellPress, onFixedRailPress, onDragPath, soundEnabled, vibrationEnabled, onTrainArrived });
  latest.current = { puzzle, grid, selectedTool, onCellPress, onFixedRailPress, onDragPath, soundEnabled, vibrationEnabled, onTrainArrived };

  const displayGrid = useMemo(
    () => (dragPath && selectedTool === 'rail'
        ? drawPathGrid(puzzle, grid, dragPath, reverseDragErases)
        : grid),
    [dragPath, grid, puzzle, reverseDragErases, selectedTool],
  );

  // ---------- Scene setup ----------
  const onContextCreate = (gl: ExpoWebGLRenderingContext) => {
    const canvas = {
      width: gl.drawingBufferWidth,
      height: gl.drawingBufferHeight,
      style: {},
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
      clientWidth: gl.drawingBufferWidth,
      clientHeight: gl.drawingBufferHeight,
      getContext: () => gl,
    } as unknown as HTMLCanvasElement;
    const renderer = new THREE.WebGLRenderer({ canvas, context: gl as unknown as WebGL2RenderingContext, antialias: true });
    renderer.setPixelRatio(1);
    renderer.setSize(gl.drawingBufferWidth, gl.drawingBufferHeight, false);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(zone.sky);
    scene.fog = new THREE.Fog(zone.horizon, 18, 40);
    const camera = new THREE.PerspectiveCamera(32, gl.drawingBufferWidth / gl.drawingBufferHeight, 0.1, 100);

    scene.add(new THREE.HemisphereLight(zone.night ? 0x6a7fb8 : 0xffffff, zone.night ? 0x10182c : 0x6d6a4f, zone.night ? 1 : 1.5));
    const sun = new THREE.DirectionalLight(zone.night ? 0x9fb6ff : 0xfff1d6, zone.sun * 2.4);
    sun.position.set(-5, 10, 4);
    sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024);
    const reach = Math.max(puzzle.rows, puzzle.columns) / 2 + 2;
    Object.assign(sun.shadow.camera, { left: -reach, right: reach, top: reach, bottom: -reach, near: 1, far: 30 });
    sun.shadow.bias = -0.0008;
    sun.shadow.normalBias = 0.02;
    scene.add(sun);

    scene.add(islandProp(puzzle, zone));
    const library = new TrackLibrary();
    const materials = trackMaterials(look.rail, zone.night);

    // Track stubs leading on and off the board, on trestles over the water.
    for (const endpoint of [puzzle.entry, puzzle.exit]) {
      const index = endpoint.position.row * puzzle.columns + endpoint.position.column;
      const stub = stubTrack(puzzle, index, endpoint.side, LEAD + 0.4);
      const geometry = trackGeometry(stub);
      scene.add(
        new THREE.Mesh(geometry.ballast, materials.ballast),
        new THREE.Mesh(geometry.sleepers, materials.sleeper),
        new THREE.Mesh(geometry.rails, materials.rail),
        trestle(stub, puzzle),
      );
    }

    const tileSide = flat(zone.grassSide);
    // Every other cell a shade lighter, so cells read apart like a draughtboard.
    const tiles = {
      normal: { top: flat(zone.grass), side: tileSide },
      light: { top: flat(new THREE.Color(zone.grass).lerp(new THREE.Color(0xffffff), zone.night ? 0.06 : 0.12)), side: tileSide },
      fixed: { top: flat(new THREE.Color(zone.grass).lerp(new THREE.Color(0xffd36b), 0.45)), side: tileSide },
      invalid: { top: flat(0xff8a80), side: tileSide },
      ice: { top: new THREE.MeshStandardMaterial({ color: 0xcfeeff, flatShading: true, roughness: 0.15, metalness: 0.1 }), side: flat(0x9fcde8) },
    };

    // Static scenery per cell: props that never change during the game.
    const cells: THREE.Group[] = [];
    for (let index = 0; index < puzzle.rows * puzzle.columns; index += 1) {
      const origin = cellOrigin(puzzle, index);
      const terrain = getTerrain(puzzle, index);
      if (terrain === 'obstacle') {
        const tree = obstacleProp(zone, index * 7);
        tree.position.set(origin.x + 0.5, 0, origin.z + 0.5);
        scene.add(tree);
      } else if (terrain === 'station') {
        const station = stationProp(zone);
        station.position.set(origin.x + 0.5, 0, origin.z + 0.5);
        scene.add(station);
      } else if (terrain === 'bridge') {
        const bridge = bridgeProp(zone);
        bridge.position.set(origin.x + 0.5, 0, origin.z + 0.5);
        scene.add(bridge);
      } else if (terrain === 'ice') {
        const shine = iceShine();
        shine.position.x += origin.x + 0.5;
        shine.position.z += origin.z + 0.5;
        scene.add(shine);
      }
      const group = new THREE.Group();
      group.position.set(origin.x + 0.5, 0, origin.z + 0.5);
      scene.add(group);
      cells.push(group);
    }

    const train = buildTrain(look.train, look.model, zone.night);
    scene.add(train.group);

    sceneRef.current = {
      gl,
      renderer,
      scene,
      camera,
      cells,
      cellKeys: cells.map(() => ''),
      library,
      materials,
      tiles,
      train,
      puffs: [],
      dirty: true,
    };
    setReady(true);
  };

  // ---------- Sizing: fit the camera and place the clue numbers ----------
  useEffect(() => {
    const s = sceneRef.current;
    if (!s || !ready) {
      return;
    }
    // The drawing buffer follows the view's layout a moment after it changes.
    const timer = setTimeout(() => {
      const bufferWidth = s.gl.drawingBufferWidth;
      const bufferHeight = s.gl.drawingBufferHeight;
      s.renderer.setSize(bufferWidth, bufferHeight, false);
      s.camera.aspect = bufferWidth / bufferHeight;
      s.camera.updateProjectionMatrix();
      frameCamera(s.camera, puzzle);
      // Clue numbers are drawn by React Native over the canvas, at the plates' projected spots.
      const project = (x: number, z: number) => {
        const p = new THREE.Vector3(x, 0.03, z).project(s.camera);
        return { x: ((p.x + 1) / 2) * width, y: ((1 - p.y) / 2) * height };
      };
      setCluePositions({
        columns: puzzle.columnClues.map((_, column) => project(column - puzzle.columns / 2 + 0.5, -puzzle.rows / 2 - 0.52)),
        rows: puzzle.rowClues.map((_, row) => project(-puzzle.columns / 2 - 0.52, row - puzzle.rows / 2 + 0.5)),
      });
      s.dirty = true;
    }, 50);
    return () => clearTimeout(timer);
  }, [height, puzzle, ready, width]);

  // ---------- Cells follow the grid ----------
  useEffect(() => {
    const s = sceneRef.current;
    if (!s || !ready) {
      return;
    }
    displayGrid.forEach((cell, index) => {
      const terrain = getTerrain(puzzle, index);
      const fixed = isFixedCell(puzzle, index);
      const invalid = !fixed && isRailPlacementInvalid(puzzle, displayGrid, index);
      const key = cellKey(cell, invalid);
      if (s.cellKeys[index] === key) {
        return;
      }
      s.cellKeys[index] = key;
      const group = s.cells[index]!;
      group.clear();
      const checker = (Math.floor(index / puzzle.columns) + (index % puzzle.columns)) % 2 === 1;
      const tile = invalid
        ? s.tiles.invalid
        : terrain === 'ice'
          ? s.tiles.ice
          : fixed && cell.kind === 'rail'
            ? s.tiles.fixed
            : checker
              ? s.tiles.light
              : s.tiles.normal;
      tileMeshes(tile, terrain === 'bridge').forEach((slab) => group.add(slab));
      if (cell.kind === 'empty' && terrain !== 'obstacle') {
        group.add(emptyMark(zone.night));
      }
      for (const piece of trackKeysFor(cell)) {
        const geometry = s.library.get(piece.key);
        const sleepers = new THREE.Mesh(geometry.sleepers, piece.ghost ? s.materials.ghostSleeper : s.materials.sleeper);
        const rails = new THREE.Mesh(geometry.rails, piece.ghost ? s.materials.ghostRail : s.materials.rail);
        sleepers.castShadow = rails.castShadow = !piece.ghost;
        sleepers.receiveShadow = true;
        group.add(sleepers, rails);
        if (!piece.ghost) {
          group.add(new THREE.Mesh(geometry.ballast, s.materials.ballast));
        }
      }
    });
    s.dirty = true;
  }, [displayGrid, puzzle, ready, zone.night]);

  // ---------- The train: parked at the entry, then running the route ----------
  const runRef = useRef<{ samples: RouteSample[]; distance: number; arrivedAt: number | null } | null>(null);
  useEffect(() => {
    if (!trainRunning) {
      runRef.current = null;
      return;
    }
    if (!ready) {
      // Without a 3D view there is no train to watch: the win must not wait for it.
      const timer = setTimeout(() => {
        if (!sceneRef.current) {
          latest.current.onTrainArrived();
        }
      }, 1500);
      return () => clearTimeout(timer);
    }
    const route = traceRoute(puzzle, grid);
    if (!route) {
      latest.current.onTrainArrived();
      return;
    }
    runRef.current = { samples: sampleRoute(puzzle, grid, route, LEAD), distance: PARKED_AT, arrivedAt: null };
    playSound('choo', soundEnabled);
  }, [grid, puzzle, ready, soundEnabled, trainRunning]);

  useEffect(() => {
    if (!ready) {
      return;
    }
    let frameId = 0;
    let last = Date.now();
    let puffTimer = 0;
    const parked = (() => {
      const index = puzzle.entry.position.row * puzzle.columns + puzzle.entry.position.column;
      const stub = stubTrack(puzzle, index, puzzle.entry.side, LEAD);
      return [...stub].reverse().map((point, k, all) => ({
        ...point,
        distance: k === 0 ? 0 : all.slice(1, k + 1).reduce((sum, p, j) => sum + Math.hypot(p.x - all[j]!.x, p.z - all[j]!.z), 0),
      }));
    })();
    const loop = () => {
      frameId = requestAnimationFrame(loop);
      const s = sceneRef.current;
      if (!s) {
        return;
      }
      const now = Date.now();
      const dt = Math.min(0.25, (now - last) / 1000);
      last = now;
      const run = runRef.current;
      const samples = run?.samples ?? parked;
      let distance = PARKED_AT;
      if (run) {
        if (run.arrivedAt === null) {
          run.distance += TRAIN_SPEED * dt;
          const end = samples[samples.length - 1]!.distance;
          if (run.distance >= end) {
            run.distance = end;
            run.arrivedAt = now;
          }
        } else if (now - run.arrivedAt > 400) {
          runRef.current = null;
          latest.current.onTrainArrived();
        }
        distance = run.distance;
      }
      const place = (object: THREE.Object3D, at: number) => {
        const p = sampleAt(samples, at);
        const q = sampleAt(samples, at + 0.12);
        object.position.set(p.x, p.y, p.z);
        object.lookAt(q.x, q.y, q.z);
      };
      place(s.train.loco, distance);
      place(s.train.tender, distance - TENDER_GAP);

      let animating = Boolean(run);
      if (run && run.arrivedAt === null) {
        puffTimer -= dt;
        if (puffTimer <= 0) {
          puffTimer = 0.14;
          const colors = smokeColors(look.smoke);
          const puff = new THREE.Mesh(
            new THREE.IcosahedronGeometry(0.06, 0),
            new THREE.MeshStandardMaterial({ color: colors[Math.floor(Math.random() * colors.length)], flatShading: true, transparent: true, opacity: 0.9 }),
          );
          s.train.chimney.getWorldPosition(puff.position);
          puff.position.y += 0.06;
          puff.userData.age = 0;
          s.scene.add(puff);
          s.puffs.push(puff);
        }
      }
      s.puffs = s.puffs.filter((puff) => {
        const age = (puff.userData.age as number) + dt;
        puff.userData.age = age;
        puff.position.y += dt * 0.4;
        puff.scale.setScalar(1 + age * 2.2);
        const material = puff.material as THREE.MeshStandardMaterial;
        material.opacity = Math.max(0, 0.9 - age * 0.8);
        if (age > 1.1) {
          s.scene.remove(puff);
          puff.geometry.dispose();
          material.dispose();
          return false;
        }
        return true;
      });
      animating ||= s.puffs.length > 0;

      if (s.dirty || animating) {
        s.renderer.render(s.scene, s.camera);
        s.gl.endFrameEXP();
        s.dirty = false;
      }
    };
    loop();
    return () => cancelAnimationFrame(frameId);
  }, [look.smoke, puzzle, ready]);

  useEffect(
    () => () => {
      const s = sceneRef.current;
      if (s) {
        s.library.dispose();
        s.renderer.dispose();
        sceneRef.current = null;
      }
    },
    [],
  );

  // ---------- Touch: tap a cell, or drag a path across the board ----------
  const gesture = useRef<{
    startX: number;
    startY: number;
    startIndex: number | null;
    dragging: boolean;
    path: number[];
    tool: GameTool;
    lastPlacedAt: number;
  } | null>(null);

  const pick = (x: number, y: number): number | null => {
    const s = sceneRef.current;
    if (!s) {
      return null;
    }
    const raycaster = new THREE.Raycaster();
    raycaster.setFromCamera(new THREE.Vector2((x / width) * 2 - 1, -(y / height) * 2 + 1), s.camera);
    const hit = new THREE.Vector3();
    if (!raycaster.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), hit)) {
      return null;
    }
    return cellAtPoint(latest.current.puzzle, hit.x, hit.z);
  };

  const feedback = () => {
    const g = gesture.current;
    const now = Date.now();
    if (!g || now - g.lastPlacedAt < PLACE_FEEDBACK_INTERVAL_MS) {
      return;
    }
    g.lastPlacedAt = now;
    playLightHaptic(latest.current.vibrationEnabled);
    playSound('place', latest.current.soundEnabled);
  };

  const extendTo = (index: number) => {
    const g = gesture.current;
    const { puzzle: p } = latest.current;
    if (!g) {
      return;
    }
    const lastIndex = g.path[g.path.length - 1];
    if (lastIndex === undefined || lastIndex === index) {
      return;
    }
    // Fill skipped cells so a fast swipe still lays a continuous track.
    let row = Math.floor(lastIndex / p.columns);
    let column = lastIndex % p.columns;
    const targetRow = Math.floor(index / p.columns);
    const targetColumn = index % p.columns;
    const horizontalFirst = Math.abs(targetColumn - column) >= Math.abs(targetRow - row);
    while (row !== targetRow || column !== targetColumn) {
      if (column !== targetColumn && (horizontalFirst || row === targetRow)) {
        column += Math.sign(targetColumn - column);
      } else {
        row += Math.sign(targetRow - row);
      }
      const next = row * p.columns + column;
      const seen = g.path.lastIndexOf(next);
      const crossingBridge = seen >= 0 && getTerrain(p, next) === 'bridge' && g.path.indexOf(next) === seen && seen !== g.path.length - 1;
      if (seen >= 0 && !crossingBridge) {
        g.path = g.path.slice(0, seen + 1);
      } else {
        g.path = [...g.path, next];
        feedback();
      }
    }
    setDragPath(g.path);
  };

  const onGrant = (event: GestureResponderEvent) => {
    const { locationX, locationY } = event.nativeEvent;
    gesture.current = {
      startX: locationX,
      startY: locationY,
      startIndex: pick(locationX, locationY),
      dragging: false,
      path: [],
      tool: latest.current.selectedTool,
      lastPlacedAt: 0,
    };
  };

  const onMove = (event: GestureResponderEvent) => {
    const g = gesture.current;
    if (!g || g.startIndex === null) {
      return;
    }
    const { locationX, locationY } = event.nativeEvent;
    if (!g.dragging) {
      if (Math.max(Math.abs(locationX - g.startX), Math.abs(locationY - g.startY)) < DRAG_THRESHOLD) {
        return;
      }
      g.dragging = true;
      g.path = [g.startIndex];
      if (g.tool !== 'rail') {
        latest.current.onCellPress(g.startIndex);
      }
    }
    const index = pick(locationX, locationY);
    if (index === null) {
      return;
    }
    if (g.tool === 'rail') {
      extendTo(index);
    } else if (g.path[g.path.length - 1] !== index) {
      g.path.push(index);
      latest.current.onCellPress(index);
    }
  };

  const onRelease = () => {
    const g = gesture.current;
    gesture.current = null;
    setDragPath(null);
    if (!g || g.startIndex === null) {
      return;
    }
    if (!g.dragging) {
      if (isFixedCell(latest.current.puzzle, g.startIndex)) {
        latest.current.onFixedRailPress();
      } else {
        latest.current.onCellPress(g.startIndex);
      }
      return;
    }
    if (g.tool === 'rail' && g.path.length > 1) {
      latest.current.onDragPath(g.path);
    }
  };

  const clueFont = Math.max(14, Math.min(24, (width / (puzzle.columns + 1.5)) * 0.42));

  // Only a met clue takes the tap; the others let it through to the board.
  const clueHandler = (axis: 'row' | 'column', index: number) => {
    const counts = axis === 'row' ? analysis.rowCounts : analysis.columnCounts;
    return onCluePress && !trainRunning && counts[index]?.status === 'match'
      ? () => onCluePress(axis, index)
      : undefined;
  };

  return (
    <View style={[styles.frame, { backgroundColor: frame?.edge ?? c.ribbonDark }]}>
      <View style={[styles.face, { backgroundColor: frame?.face ?? c.ribbon }]}>
        <View
          accessibilityHint={t(language, 'board3dHint')}
          accessibilityLabel={t(language, 'board3dLabel')}
          onResponderGrant={onGrant}
          onResponderMove={onMove}
          onResponderRelease={onRelease}
          onResponderTerminate={() => {
            gesture.current = null;
            setDragPath(null);
          }}
          onResponderTerminationRequest={() => false}
          onStartShouldSetResponder={() => !trainRunning}
          onMoveShouldSetResponder={() => !trainRunning}
          style={[styles.viewport, { height, width }]}
        >
          <GLView onContextCreate={onContextCreate} style={{ height, width }} />
          {cluePositions ? (
            <View pointerEvents="box-none" style={StyleSheet.absoluteFill}>
              {cluePositions.columns.map((position, column) => (
                <Text
                  key={`c${column}`}
                  onPress={clueHandler('column', column)}
                  style={[styles.clue, { color: clueColor(c, analysis.columnCounts[column]?.status ?? 'under'), fontSize: clueFont, left: position.x - 20, top: position.y - clueFont * 0.72 }]}
                >
                  {puzzle.columnClues[column]}
                </Text>
              ))}
              {cluePositions.rows.map((position, row) => (
                <Text
                  key={`r${row}`}
                  onPress={clueHandler('row', row)}
                  style={[styles.clue, { color: clueColor(c, analysis.rowCounts[row]?.status ?? 'under'), fontSize: clueFont, left: position.x - 20, top: position.y - clueFont * 0.72 }]}
                >
                  {puzzle.rowClues[row]}
                </Text>
              ))}
            </View>
          ) : null}
        </View>
      </View>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  frame: {
    alignSelf: 'center',
    borderColor: c.outline,
    borderRadius: 18,
    borderWidth: 3,
    paddingBottom: 6,
  },
  face: {
    borderRadius: 15,
    overflow: 'hidden',
    padding: 5,
  },
  viewport: {
    borderColor: c.outline,
    borderRadius: 10,
    borderWidth: 2.5,
    overflow: 'hidden',
  },
  clue: {
    fontVariant: ['tabular-nums'],
    fontWeight: '900',
    position: 'absolute',
    textAlign: 'center',
    width: 40,
  },
}));
