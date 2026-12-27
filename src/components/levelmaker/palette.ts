import spec from '../../../studio/level_materials.json';
import type { ThemeId } from './types';

/** Keep in sync with PALETTE in studio/level_export.py. */
const RAW: { name: string; top: [number, number, number]; side: [number, number, number] }[] = [
  { name: 'Grass', top: [0.45, 0.78, 0.3], side: [0.58, 0.4, 0.26] },
  { name: 'Stone', top: [0.64, 0.62, 0.74], side: [0.46, 0.44, 0.57] },
  { name: 'Wood', top: [0.88, 0.68, 0.42], side: [0.68, 0.47, 0.29] },
  { name: 'Ice', top: [0.76, 0.91, 1.0], side: [0.55, 0.76, 0.96] },
  { name: 'Brick', top: [0.82, 0.42, 0.36], side: [0.63, 0.31, 0.29] },
];

const hex = (c: [number, number, number]) =>
  '#' + c.map((v) => Math.round(v * 255).toString(16).padStart(2, '0')).join('');

/** A patch of one of the game's own textures, tiled over a face (shared with the exporter). */
export interface FaceTexture {
  atlas: string;
  rect: [number, number, number, number];
  tile: [number, number];
  tint: [number, number, number];
  /** Colour used by exported maps, where the game does its own lighting. */
  gameTint?: number[];
}

export const FACE_TEXTURES = spec.materials as unknown as { name: string; top: FaceTexture; side: FaceTexture }[];
export const ATLAS_NAMES = [...new Set(FACE_TEXTURES.flatMap((m) => [m.top.atlas, m.side.atlas]))];

export const MATERIALS = RAW.map((m) => ({
  name: m.name,
  top: m.top,
  side: m.side,
  topHex: hex(m.top),
  sideHex: hex(m.side),
}));

export const TEAM_COLORS = {
  blue: '#3f7fd6',
  red: '#d6523f',
  center: '#f2c21a',
  any: '#52e070',
} as const;

export interface ThemeLook {
  label: string;
  skyTop: string;
  skyBottom: string;
  fog: string;
  hemiSky: string;
  hemiGround: string;
  sun: string;
  sunIntensity: number;
  hemiIntensity: number;
  grid: string;
}

export const THEMES: Record<ThemeId, ThemeLook> = {
  day: {
    label: 'Day',
    skyTop: '#4a96e6',
    skyBottom: '#cfe8ff',
    fog: '#cfe8ff',
    hemiSky: '#ffffff',
    hemiGround: '#b4a89a',
    sun: '#ffeac4',
    sunIntensity: 1.35,
    hemiIntensity: 1.7,
    grid: '#ffffff',
  },
  sunset: {
    label: 'Sunset',
    skyTop: '#59407d',
    skyBottom: '#ffb27a',
    fog: '#e8a07c',
    hemiSky: '#ffd9b8',
    hemiGround: '#7a5870',
    sun: '#ffb070',
    sunIntensity: 1.3,
    hemiIntensity: 1.5,
    grid: '#ffe3c8',
  },
  night: {
    label: 'Night',
    skyTop: '#080c22',
    skyBottom: '#3a4080',
    fog: '#2a3068',
    hemiSky: '#7f8fe8',
    hemiGround: '#2a2a50',
    sun: '#a8b8ff',
    sunIntensity: 0.9,
    hemiIntensity: 1.2,
    grid: '#9aa6ff',
  },
};
