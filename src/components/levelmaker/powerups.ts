import type { CustomPowerup } from './types';

/** The game's own powerups. `prop` is the key of the box art loaded from the game. */
export const POWERUP_TYPES = [
  { id: 'triple_bombs', label: 'Triple bombs', prop: 'powerup' },
  { id: 'ice_bombs', label: 'Ice bombs', prop: 'powerup:ice_bombs' },
  { id: 'punch', label: 'Punch', prop: 'powerup:punch' },
  { id: 'impact_bombs', label: 'Impact bombs', prop: 'powerup:impact_bombs' },
  { id: 'land_mines', label: 'Land mines', prop: 'powerup:land_mines' },
  { id: 'sticky_bombs', label: 'Sticky bombs', prop: 'powerup:sticky_bombs' },
  { id: 'shield', label: 'Shield', prop: 'powerup:shield' },
  { id: 'health', label: 'Health', prop: 'powerup:health' },
  { id: 'curse', label: 'Curse', prop: 'powerup:curse' },
] as const;

export const RANDOM_POWER = 'random';
export const CYCLE_POWER = 'cycle';

/** Which of the game's boxes a powerup marker is drawn as. */
export function powerLook(power: string | undefined, custom: CustomPowerup[]): string {
  const found = custom.find((p) => p.id === power);
  const type = found ? found.look : power;
  return POWERUP_TYPES.find((t) => t.id === type)?.prop ?? 'powerup';
}

export function powerLabel(power: string | undefined, custom: CustomPowerup[]): string {
  if (!power || power === RANDOM_POWER) return 'Random powerup';
  return custom.find((p) => p.id === power)?.name ?? POWERUP_TYPES.find((t) => t.id === power)?.label ?? 'Powerup';
}
