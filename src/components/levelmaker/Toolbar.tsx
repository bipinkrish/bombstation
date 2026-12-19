import { Bomb, Goal, Box, Eraser, Flag, Gift, MousePointer2, Shapes, TriangleRight, User, type LucideIcon } from 'lucide-react';
import type { Tool } from './types';

export const TOOLS: { id: Tool; label: string; key: string; icon: LucideIcon }[] = [
  { id: 'select', label: 'Select', key: 'V', icon: MousePointer2 },
  { id: 'box', label: 'Block', key: 'B', icon: Box },
  { id: 'ramp', label: 'Ramp', key: 'R', icon: TriangleRight },
  { id: 'piece', label: 'Game block', key: 'G', icon: Shapes },
  { id: 'spawn', label: 'Spawn', key: 'S', icon: User },
  { id: 'flag', label: 'Flag', key: 'F', icon: Flag },
  { id: 'powerup', label: 'Powerup', key: 'P', icon: Gift },
  { id: 'tnt', label: 'TNT', key: 'T', icon: Bomb },
  { id: 'goal', label: 'Goal', key: 'O', icon: Goal },
  { id: 'erase', label: 'Erase', key: 'X', icon: Eraser },
];

const RAIL: Tool[] = ['select', 'box', 'ramp', 'erase'];

interface ToolbarProps {
  tool: Tool;
  onChange: (tool: Tool) => void;
}

export function Toolbar({ tool, onChange }: ToolbarProps) {
  const tools = TOOLS.filter((t) => RAIL.includes(t.id));
  return (
    <div className="lm-tools" role="toolbar" aria-label="Tools">
      {tools.map(({ id, label, key, icon: Icon }) => (
        <div key={id} className="lm-tool-slot">
          <button
            className={`lm-tool ${tool === id ? 'active' : ''}`}
            onClick={() => onChange(id)}
            title={`${label} (${key})`}
            aria-label={label}
            aria-pressed={tool === id}
          >
            <Icon size={19} />
          </button>
        </div>
      ))}
    </div>
  );
}
