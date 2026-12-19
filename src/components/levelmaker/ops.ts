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

/** Markers standing on top of a block, so they can travel with it. */
export function ridersOf(level: Level, block: Block): Marker[] {
  return level.markers.filter((m) => {
    const y = blockSurfaceAt(block, m.x, m.z);
    return y !== null && Math.abs(m.y - y) < 0.05;
  });
}

/** Switch mode and drop any missing flags and spawns onto the level: blue on the left, red on the right, the hill in the middle. */
export function withMode(level: Level, mode: Mode): Level {
  const next: Level = { ...level, mode };
  const need = missing(next);
  if (need.length === 0 || level.blocks.length === 0) return next;
  const byX = [...level.blocks].sort((a, b) => a.x - b.x);
  const meanX = level.blocks.reduce((s, b) => s + b.x, 0) / level.blocks.length;
  const meanZ = level.blocks.reduce((s, b) => s + b.z, 0) / level.blocks.length;
  const middle = [...level.blocks].sort(
    (a, b) => Math.hypot(a.x - meanX, a.z - meanZ) - Math.hypot(b.x - meanX, b.z - meanZ),
  )[0];
  const spot = (team: Team): Block => (team === 'blue' ? byX[0] : team === 'red' ? byX[byX.length - 1] : middle);
  const added: Marker[] = need.map((spec) => {
    const block = spot(spec.team);
    const offset = Math.min(1.5, block.d / 4);
    const x = block.x;
    const z = block.z + (spec.kind === 'spawn' ? offset : -offset);
    return { id: newId(), kind: spec.kind, team: spec.team, x, y: surfaceY(level, x, z) ?? block.y + block.h, z };
  });
  return { ...next, markers: [...level.markers, ...added] };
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
