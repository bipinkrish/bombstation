import {
  Bomb,
  Code2,
  Gamepad2,
  Map as MapIcon,
  Puzzle,
  SlidersHorizontal,
  Sparkles,
  Terminal,
  type LucideIcon,
} from 'lucide-react';

export type GroupId = 'server' | 'mods';
export type ViewId = 'console' | 'settings' | 'plugins' | 'code' | 'levels' | 'ai';

export interface NavView {
  id: ViewId;
  label: string;
  icon: LucideIcon;
}

export interface NavGroup {
  id: GroupId;
  label: string;
  icon: LucideIcon;
  views: NavView[];
}

export const GROUPS: NavGroup[] = [
  {
    id: 'server',
    label: 'Server',
    icon: Gamepad2,
    views: [
      { id: 'console', label: 'Console', icon: Terminal },
      { id: 'settings', label: 'Settings', icon: SlidersHorizontal },
    ],
  },
  {
    id: 'mods',
    label: 'Mods',
    icon: Bomb,
    views: [
      { id: 'plugins', label: 'Plugins', icon: Puzzle },
      { id: 'code', label: 'Code', icon: Code2 },
      { id: 'levels', label: 'Levels', icon: MapIcon },
      { id: 'ai', label: 'AI', icon: Sparkles },
    ],
  },
];

export function groupOf(view: ViewId): NavGroup {
  return GROUPS.find((g) => g.views.some((v) => v.id === view)) ?? GROUPS[0];
}
