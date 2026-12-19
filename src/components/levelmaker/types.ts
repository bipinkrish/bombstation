export type ThemeId = 'day' | 'sunset' | 'night';
export type Dir = '+x' | '-x' | '+z' | '-z';
export type MarkerKind = 'spawn' | 'flag' | 'powerup' | 'tnt' | 'goal';
export type Team = 'blue' | 'red' | 'center' | null;
export type Mode = 'ffa' | 'ctf' | 'koth' | 'hockey' | 'football';
export type Tool = 'select' | 'box' | 'ramp' | 'piece' | 'spawn' | 'flag' | 'powerup' | 'tnt' | 'goal' | 'erase';

export interface Block {
  id: string;
  kind: 'box' | 'ramp' | 'piece';
  /** Centre of the footprint; the block's base sits at y. */
  x: number;
  y: number;
  z: number;
  w: number;
  h: number;
  d: number;
  mat: number;
  /** Direction a ramp rises towards, or which way a piece is turned. */
  dir: Dir;
  /** For kind 'piece': id of a chunk of the game's own map art. */
  piece?: string;
}

export interface Marker {
  id: string;
  kind: MarkerKind;
  team: Team;
  x: number;
  y: number;
  z: number;
  /** Size of a goal zone. */
  w?: number;
  h?: number;
  d?: number;
}

export interface Level {
  name: string;
  theme: ThemeId;
  mode: Mode;
  blocks: Block[];
  markers: Marker[];
}

export interface Brush {
  h: number;
  mat: number;
  dir: Dir;
  piece: string | null;
  /** Team for the next spawn or flag; 'auto' picks one. */
  team: Team | 'auto';
}

/** Something that can be dragged out of the asset browser into the level. */
export type Asset = { type: 'piece'; id: string } | { type: 'marker'; kind: MarkerKind; team: Team };

export type Selection = { type: 'block' | 'marker'; id: string } | null;

export type Vec3 = [number, number, number];
