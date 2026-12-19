import { Crown, Flag, Snowflake, Swords, Trophy, type LucideIcon } from 'lucide-react';
import type { Level, Marker, MarkerKind, Mode, Team } from './types';

export interface ObjectSpec {
  kind: MarkerKind;
  team: Team;
  label: string;
}

export const MODES: { id: Mode; label: string; icon: LucideIcon; objects: ObjectSpec[] }[] = [
  {
    id: 'ffa',
    label: 'Free for all',
    icon: Swords,
    objects: [
      { kind: 'spawn', team: null, label: 'Spawn' },
      { kind: 'powerup', team: null, label: 'Powerup' },
      { kind: 'tnt', team: null, label: 'TNT' },
    ],
  },
  {
    id: 'ctf',
    label: 'Capture the flag',
    icon: Flag,
    objects: [
      { kind: 'flag', team: 'blue', label: 'Blue flag' },
      { kind: 'flag', team: 'red', label: 'Red flag' },
      { kind: 'spawn', team: 'blue', label: 'Blue spawn' },
      { kind: 'spawn', team: 'red', label: 'Red spawn' },
      { kind: 'powerup', team: null, label: 'Powerup' },
      { kind: 'tnt', team: null, label: 'TNT' },
    ],
  },
  {
    id: 'koth',
    label: 'King of the hill',
    icon: Crown,
    objects: [
      { kind: 'flag', team: 'center', label: 'Hill flag' },
      { kind: 'spawn', team: null, label: 'Spawn' },
      { kind: 'powerup', team: null, label: 'Powerup' },
      { kind: 'tnt', team: null, label: 'TNT' },
    ],
  },
  ...(['hockey', 'football'] as const).map((id) => {
    const ball = id === 'hockey' ? 'Puck' : 'Ball';
    return {
      id,
      label: id === 'hockey' ? 'Ice hockey' : 'Football',
      icon: id === 'hockey' ? Snowflake : Trophy,
      objects: [
        { kind: 'goal' as const, team: 'blue' as const, label: 'Blue scores' },
        { kind: 'goal' as const, team: 'red' as const, label: 'Red scores' },
        { kind: 'flag' as const, team: 'center' as const, label: `${ball} spot` },
        { kind: 'spawn' as const, team: 'blue' as const, label: 'Blue spawn' },
        { kind: 'spawn' as const, team: 'red' as const, label: 'Red spawn' },
        { kind: 'powerup' as const, team: null, label: 'Powerup' },
      ],
    };
  }),
];

const SPORT_NEEDS = (ball: string): ObjectSpec[] => [
  { kind: 'goal', team: 'blue', label: 'Place the goal blue scores in' },
  { kind: 'goal', team: 'red', label: 'Place the goal red scores in' },
  { kind: 'flag', team: 'center', label: `Place the ${ball} spot` },
  { kind: 'spawn', team: 'blue', label: 'Place a blue spawn' },
  { kind: 'spawn', team: 'red', label: 'Place a red spawn' },
];

/** What a level must contain before it can be played in this mode. */
export const REQUIRED: Record<Mode, ObjectSpec[]> = {
  ffa: [{ kind: 'spawn', team: null, label: 'Place a spawn' }],
  ctf: [
    { kind: 'flag', team: 'blue', label: 'Place the blue flag' },
    { kind: 'flag', team: 'red', label: 'Place the red flag' },
    { kind: 'spawn', team: 'blue', label: 'Place a blue spawn' },
    { kind: 'spawn', team: 'red', label: 'Place a red spawn' },
  ],
  koth: [
    { kind: 'flag', team: 'center', label: 'Place the hill flag' },
    { kind: 'spawn', team: null, label: 'Place a spawn' },
  ],
  hockey: SPORT_NEEDS('puck'),
  football: SPORT_NEEDS('ball'),
};

export const objectKey = (kind: MarkerKind, team: Team) => `${kind}:${team ?? 'any'}`;

/** A spawn with no team satisfies a free-for-all spawn; every other requirement needs its team. */
export const satisfies = (m: Marker, spec: ObjectSpec) =>
  m.kind === spec.kind && (spec.kind === 'spawn' && spec.team === null ? true : m.team === spec.team);

export function missing(level: Level): ObjectSpec[] {
  return REQUIRED[level.mode].filter((spec) => !level.markers.some((m) => satisfies(m, spec)));
}

export function inferMode(markers: Marker[]): Mode {
  const teams = new Set(markers.filter((m) => m.kind === 'flag').map((m) => m.team));
  if (teams.has('blue') && teams.has('red')) return 'ctf';
  if (teams.has('center')) return 'koth';
  return 'ffa';
}
