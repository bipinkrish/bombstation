export type ThemeId = 'day' | 'sunset' | 'night';
export type Dir = '+x' | '-x' | '+z' | '-z';
export type MarkerKind = 'spawn' | 'flag' | 'powerup' | 'tnt';
export type Team = 'blue' | 'red' | 'center' | null;
export type Tool = 'select' | 'box' | 'ramp' | 'spawn' | 'flag' | 'powerup' | 'tnt' | 'erase';

export interface Block {
  id: string;
  kind: 'box' | 'ramp';
  /** Centre of the footprint; the block's base sits at y. */
  x: number;
  y: number;
  z: number;
  w: number;
  h: number;
  d: number;
  mat: number;
  /** Direction a ramp rises towards. */
  dir: Dir;
}

export interface Marker {
  id: string;
  kind: MarkerKind;
  team: Team;
  x: number;
  y: number;
  z: number;
}

export interface Level {
  name: string;
  theme: ThemeId;
  blocks: Block[];
  markers: Marker[];
}

export interface Brush {
  h: number;
  mat: number;
  dir: Dir;
}

export type Selection = { type: 'block' | 'marker'; id: string } | null;

export type Vec3 = [number, number, number];
