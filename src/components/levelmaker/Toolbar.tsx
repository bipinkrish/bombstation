import { Bomb, Box, Eraser, Flag, Gift, MousePointer2, TriangleRight, User, type LucideIcon } from 'lucide-react';
import type { Tool } from './types';

export const TOOLS: { id: Tool; label: string; key: string; icon: LucideIcon }[] = [
  { id: 'select', label: 'Select', key: 'V', icon: MousePointer2 },
  { id: 'box', label: 'Block', key: 'B', icon: Box },
  { id: 'ramp', label: 'Ramp', key: 'R', icon: TriangleRight },
  { id: 'spawn', label: 'Spawn', key: 'S', icon: User },
  { id: 'flag', label: 'Flag', key: 'F', icon: Flag },
  { id: 'powerup', label: 'Powerup', key: 'P', icon: Gift },
  { id: 'tnt', label: 'TNT', key: 'T', icon: Bomb },
  { id: 'erase', label: 'Erase', key: 'X', icon: Eraser },
];

interface ToolbarProps {
  tool: Tool;
  onChange: (tool: Tool) => void;
}

export function Toolbar({ tool, onChange }: ToolbarProps) {
  return (
    <div className="lm-tools" role="toolbar" aria-label="Tools">
      {TOOLS.map(({ id, label, key, icon: Icon }, index) => (
        <div key={id} className="lm-tool-slot">
          {index === 3 && <div className="lm-tool-divider" />}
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
