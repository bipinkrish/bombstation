import { blockSurfaceAt } from './geometry';
import { missing } from './modes';
import type { Block, Dir, Level, Marker, Mode, Team } from './types';

let counter = 0;
export const newId = () => `${Date.now().toString(36)}${(counter++).toString(36)}`;

export const snap = (value: number, step: number) => Math.round(value / step) * step;
export const round3 = (value: number) => Math.round(value * 1000) / 1000;

export const DIRS: Dir[] = ['-z', '+x', '+z', '-x'];

/** Turning a piece a quarter turn swaps its footprint. */
export function turnPatch(block: Block, dir: Dir): Partial<Block> {
  const quarter = (DIRS.indexOf(dir) - DIRS.indexOf(block.dir) + 4) % 2 === 1;
  return quarter ? { dir, w: block.d, d: block.w } : { dir };
}

export const LIMIT = 60;
export const clampCoord = (value: number) => Math.max(-LIMIT, Math.min(LIMIT, value));

/** Highest block surface under (x, z), or null over the void. */
export function surfaceY(level: Level, x: number, z: number): number | null {
  let best: number | null = null;
  for (const b of level.blocks) {
    const y = blockSurfaceAt(b, x, z);
    if (y !== null && (best === null || y > best)) best = y;
  }
  return best;
}

const SNAP_DISTANCE = 1;

interface Footprint {
  x: number;
  y: number;
  z: number;
  w: number;
  h: number;
  d: number;
}

function snapAxis(pos: number, size: number, edges: [number, number][]): number {
  const lo = pos - size / 2;
  const hi = pos + size / 2;
  let best = 0;
  let distance = SNAP_DISTANCE;
  for (const [a, b] of edges) {
    // Butt against either side of a neighbour, or line up with one of its edges.
    for (const delta of [b - lo, a - hi, a - lo, b - hi]) {
      if (Math.abs(delta) < distance) {
        best = delta;
        distance = Math.abs(delta);
      }
    }
  }
  return pos + best;
}

/** Nudge a block's footprint so its edges meet or line up with nearby blocks at a similar height. */
export function snapToBlocks(level: Level, at: Footprint, ignoreId?: string): { x: number; z: number } {
  const near = level.blocks.filter(
    (o) => o.id !== ignoreId && o.y < at.y + at.h + 0.5 && o.y + o.h > at.y - 0.5,
  );
  const alongZ = (o: Block) => Math.abs(o.z - at.z) < (o.d + at.d) / 2 + SNAP_DISTANCE;
  const x = snapAxis(
    at.x,
    at.w,
    near.filter(alongZ).map((o): [number, number] => [o.x - o.w / 2, o.x + o.w / 2]),
  );
  const alongX = (o: Block) => Math.abs(o.x - x) < (o.w + at.w) / 2 + SNAP_DISTANCE;
  const z = snapAxis(
    at.z,
    at.d,
    near.filter(alongX).map((o): [number, number] => [o.z - o.d / 2, o.z + o.d / 2]),
  );
  return { x: round3(x), z: round3(z) };
}

/** Markers standing on top of a block, so they can travel with it. */
export function ridersOf(level: Level, block: Block): Marker[] {
  return level.markers.filter((m) => {
    const y = blockSurfaceAt(block, m.x, m.z);
    return y !== null && Math.abs(m.y - y) < 0.05;
  });
}

/** Switch mode and drop any missing flags and spawns onto the level: blue on the left, red on the right, the hill in the middle. */
export function withMode(level: Level, mode: Mode): Level {
  // Goals mode is the icy one by default; the floor can still be changed afterwards.
  const next: Level = { ...level, mode, ice: mode === 'goals' ? true : level.mode === 'goals' ? false : level.ice };
  const need = missing(next);
  if (need.length === 0 || level.blocks.length === 0) return next;
  const byX = [...level.blocks].sort((a, b) => a.x - b.x);
  const meanX = level.blocks.reduce((s, b) => s + b.x, 0) / level.blocks.length;
  const meanZ = level.blocks.reduce((s, b) => s + b.z, 0) / level.blocks.length;
  const middle = [...level.blocks].sort(
    (a, b) => Math.hypot(a.x - meanX, a.z - meanZ) - Math.hypot(b.x - meanX, b.z - meanZ),
  )[0];
  // A goal belongs at the far end from the team that scores in it.
  const spot = (team: Team, kind: string): Block => {
    const left = kind === 'goal' ? team === 'red' : team === 'blue';
    return team === 'center' || team === null ? middle : left ? byX[0] : byX[byX.length - 1];
  };
  const added: Marker[] = need.map((spec) => {
    const block = spot(spec.team, spec.kind);
    const offset = Math.min(1.5, block.d / 4);
    const x = block.x;
    const z = block.z + (spec.kind === 'spawn' ? offset : spec.kind === 'goal' ? 0 : -offset);
    return { id: newId(), kind: spec.kind, team: spec.team, x, y: surfaceY(level, x, z) ?? block.y + block.h, z };
  });
  return { ...next, markers: [...level.markers, ...added] };
}

/**
 * Top up spawns and powerup spots on the level's own blocks, spread as far from everything else as possible.
 * Team modes get three spawns per team (blue on the left half, red on the right); the rest get six.
 */
export function autoFill(level: Level): Level {
  const spots: { x: number; y: number; z: number }[] = [];
  for (const b of level.blocks) {
    if (b.kind !== 'box') continue;
    for (let x = b.x - b.w / 2 + 1; x <= b.x + b.w / 2 - 1 + 1e-6; x += 2) {
      for (let z = b.z - b.d / 2 + 1; z <= b.z + b.d / 2 - 1 + 1e-6; z += 2) {
        const top = b.y + b.h;
        if (Math.abs((surfaceY(level, x, z) ?? -1) - top) < 0.05) spots.push({ x: round3(x), y: round3(top), z: round3(z) });
      }
    }
  }
  if (spots.length === 0) return level;
  const xs = spots.map((s) => s.x).sort((a, b) => a - b);
  const middle = xs[Math.floor(xs.length / 2)];
  const used: { x: number; z: number }[] = level.markers.map((m) => ({ x: m.x, z: m.z }));
  const added: Marker[] = [];

  const take = (pool: typeof spots, kind: 'spawn' | 'powerup', team: Team) => {
    const free = pool.filter((s) => !used.some((u) => Math.hypot(u.x - s.x, u.z - s.z) < 1.5));
    const distance = (s: { x: number; z: number }) =>
      used.reduce((least, u) => Math.min(least, Math.hypot(u.x - s.x, u.z - s.z)), 999);
    const best = free.sort((a, b) => distance(b) - distance(a))[0];
    if (!best) return;
    used.push(best);
    added.push({ id: newId(), kind, team, x: best.x, y: best.y, z: best.z, ...(kind === 'powerup' ? { power: 'cycle' } : {}) });
  };

  const countOf = (kind: string, team: Team) => level.markers.filter((m) => m.kind === kind && m.team === team).length;
  if (level.mode === 'ctf' || level.mode === 'goals' || level.mode === 'zone') {
    for (let i = countOf('spawn', 'blue'); i < 3; i++) take(spots.filter((s) => s.x <= middle), 'spawn', 'blue');
    for (let i = countOf('spawn', 'red'); i < 3; i++) take(spots.filter((s) => s.x > middle), 'spawn', 'red');
  } else {
    for (let i = level.markers.filter((m) => m.kind === 'spawn').length; i < 6; i++) take(spots, 'spawn', null);
  }
  for (let i = level.markers.filter((m) => m.kind === 'powerup').length; i < 4; i++) take(spots, 'powerup', null);
  return added.length === 0 ? level : { ...level, markers: [...level.markers, ...added] };
}

export interface Problem {
  severity: 'error' | 'warning';
  message: string;
}

export function findProblems(level: Level): Problem[] {
  const problems: Problem[] = [];
  if (level.blocks.length === 0) problems.push({ severity: 'error', message: 'Add a block' });
  for (const spec of missing(level)) problems.push({ severity: 'error', message: spec.label });
  const floating = level.markers.filter((m) => {
    if (m.kind === 'goal') return false;
    // A game piece has rims and dips, so anything inside its outline counts as standing on it.
    const onPiece = level.blocks.some(
      (b) =>
        b.kind === 'piece' &&
        Math.abs(m.x - b.x) <= b.w / 2 &&
        Math.abs(m.z - b.z) <= b.d / 2 &&
        m.y >= b.y - 1.2 &&
        m.y <= b.y + b.h + 0.6,
    );
    if (onPiece) return false;
    const y = surfaceY(level, m.x, m.z);
    return y === null || Math.abs(y - m.y) > 0.6;
  });
  if (floating.length > 0) {
    problems.push({
      severity: 'warning',
      message: `${floating.length} marker${floating.length > 1 ? 's' : ''} not on a block`,
    });
  }
  return problems;
}
