import { blockSurfaceAt } from './geometry';
import type { Block, Dir, Level, Marker } from './types';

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

export interface Problem {
  severity: 'error' | 'warning';
  message: string;
}

export function findProblems(level: Level): Problem[] {
  const problems: Problem[] = [];
  if (level.blocks.length === 0) problems.push({ severity: 'error', message: 'Add a block' });
  if (!level.markers.some((m) => m.kind === 'spawn')) {
    problems.push({ severity: 'error', message: 'Add a spawn' });
  }
  const flags = new Set(level.markers.filter((m) => m.kind === 'flag').map((m) => m.team));
  if (flags.has('blue') !== flags.has('red')) {
    problems.push({ severity: 'warning', message: 'Team flags need both blue and red' });
  }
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
