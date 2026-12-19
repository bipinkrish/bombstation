import { newId } from './ops';
import { inferMode } from './modes';
import type { Block, Dir, Level, Marker, MarkerKind, Team } from './types';

export type PresetId = 'arena' | 'islands' | 'pyramid' | 'flat';

export const PRESETS: { id: PresetId; label: string }[] = [
  { id: 'arena', label: 'Arena' },
  { id: 'islands', label: 'Islands' },
  { id: 'pyramid', label: 'Pyramid' },
  { id: 'flat', label: 'Flat' },
];

const box = (x: number, y: number, z: number, w: number, h: number, d: number, mat: number): Block => ({
  id: newId(), kind: 'box', x, y, z, w, h, d, mat, dir: '+z',
});

const ramp = (x: number, y: number, z: number, w: number, h: number, d: number, mat: number, dir: Dir): Block => ({
  id: newId(), kind: 'ramp', x, y, z, w, h, d, mat, dir,
});

const marker = (kind: MarkerKind, x: number, y: number, z: number, team: Team = null): Marker => ({
  id: newId(), kind, team, x, y, z, ...(kind === 'powerup' ? { power: 'cycle' } : {}),
});

export function createLevel(preset: PresetId, name = 'My Level'): Level {
  const level = buildPreset(preset, name);
  return { ...level, mode: inferMode(level.markers), powerups: [] };
}

function buildPreset(preset: PresetId, name: string): Omit<Level, 'mode' | 'powerups'> {
  switch (preset) {
    case 'arena':
      return {
        name,
        theme: 'day',
        blocks: [
          box(0, 0, 0, 20, 1, 20, 0),
          box(0, 1, 0, 6, 1, 6, 1),
          ramp(-5, 1, 0, 4, 1, 6, 1, '+x'),
          ramp(5, 1, 0, 4, 1, 6, 1, '-x'),
          ramp(0, 1, -5, 6, 1, 4, 1, '+z'),
          ramp(0, 1, 5, 6, 1, 4, 1, '-z'),
        ],
        markers: [
          marker('spawn', -7, 1, 7, 'blue'),
          marker('spawn', 7, 1, 7, 'red'),
          marker('spawn', -7, 1, -7),
          marker('spawn', 7, 1, -7),
          marker('flag', -8, 1, 0, 'blue'),
          marker('flag', 8, 1, 0, 'red'),
          marker('powerup', 0, 2, 0),
          marker('tnt', -3, 1, 7),
          marker('tnt', 3, 1, -7),
        ],
      };
    case 'islands':
      return {
        name,
        theme: 'sunset',
        blocks: [
          box(0, 0, 0, 8, 1, 8, 1),
          box(-14, 0, 0, 6, 1, 6, 0),
          box(14, 0, 0, 6, 1, 6, 0),
          box(-7.5, 0, 0, 7, 1, 2, 2),
          box(7.5, 0, 0, 7, 1, 2, 2),
        ],
        markers: [
          marker('spawn', -14, 1, 0, 'blue'),
          marker('spawn', 14, 1, 0, 'red'),
          marker('flag', -14, 1, -2, 'blue'),
          marker('flag', 14, 1, -2, 'red'),
          marker('powerup', 0, 1, 0),
          marker('tnt', -7.5, 1, 0),
          marker('tnt', 7.5, 1, 0),
        ],
      };
    case 'pyramid':
      return {
        name,
        theme: 'night',
        blocks: [
          box(0, 0, 0, 20, 1, 20, 1),
          box(0, 1, 0, 14, 1, 14, 1),
          box(0, 2, 0, 8, 1, 8, 4),
          box(0, 3, 0, 4, 1, 4, 4),
        ],
        markers: [
          marker('spawn', -8, 1, -8),
          marker('spawn', 8, 1, -8),
          marker('spawn', -8, 1, 8),
          marker('spawn', 8, 1, 8),
          marker('flag', 0, 4, 0, 'center'),
          marker('powerup', -5, 2, 0),
          marker('powerup', 5, 2, 0),
        ],
      };
    default:
      return {
        name,
        theme: 'day',
        blocks: [box(0, 0, 0, 16, 1, 16, 0)],
        markers: [marker('spawn', -4, 1, 0), marker('spawn', 4, 1, 0)],
      };
  }
}
