import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, Copy, MousePointer2, RotateCw, Trash2, type LucideIcon } from 'lucide-react';
import { NumberField } from './NumberField';
import { MATERIALS, TEAM_COLORS } from './palette';
import { DIRS, turnPatch } from './ops';
import type { GamePiece } from '../../services/api';
import { CYCLE_POWER, POWERUP_TYPES, RANDOM_POWER } from './powerups';
import type { CustomPowerup, Block, Brush, Dir, Level, Marker, Selection, Team, Tool } from './types';

interface InspectorProps {
  level: Level;
  tool: Tool;
  brush: Brush;
  selection: Selection;
  pieces: GamePiece[];
  powerups: CustomPowerup[];
  onBrush: (brush: Brush) => void;
  onPatchBlock: (id: string, patch: Partial<Block>) => void;
  onPatchMarker: (id: string, patch: Partial<Marker>) => void;
  onDuplicate: () => void;
  onDelete: () => void;
}

const DIR_BUTTONS: { dir: Dir; label: string; icon: LucideIcon }[] = [
  { dir: '-z', label: 'Rises away', icon: ArrowUp },
  { dir: '-x', label: 'Rises left', icon: ArrowLeft },
  { dir: '+x', label: 'Rises right', icon: ArrowRight },
  { dir: '+z', label: 'Rises towards you', icon: ArrowDown },
];

function Materials({ value, onChange }: { value: number; onChange: (mat: number) => void }) {
  return (
    <div className="lm-swatches" role="radiogroup" aria-label="Material">
      {MATERIALS.map((m, index) => (
        <button
          key={m.name}
          role="radio"
          aria-checked={value === index}
          className={`lm-swatch ${value === index ? 'active' : ''}`}
          style={{ ['--top' as string]: m.topHex, ['--side' as string]: m.sideHex }}
          onClick={() => onChange(index)}
          title={m.name}
          aria-label={m.name}
        />
      ))}
    </div>
  );
}

function Directions({ value, onChange }: { value: Dir; onChange: (dir: Dir) => void }) {
  return (
    <div className="lm-dirs" role="radiogroup" aria-label="Ramp direction">
      {DIR_BUTTONS.map(({ dir, label, icon: Icon }) => (
        <button
          key={dir}
          role="radio"
          aria-checked={value === dir}
          className={`lm-dir ${value === dir ? 'active' : ''}`}
          onClick={() => onChange(dir)}
          title={label}
          aria-label={label}
        >
          <Icon size={15} />
        </button>
      ))}
    </div>
  );
}

function Turn({ value, onChange }: { value: Dir; onChange: (dir: Dir) => void }) {
  return (
    <button
      className="macos-btn lm-turn"
      onClick={() => onChange(DIRS[(DIRS.indexOf(value) + 1) % DIRS.length])}
      title="Turn (Q)"
    >
      <RotateCw size={14} />
      <span>Turn</span>
    </button>
  );
}

function Actions({ onDuplicate, onDelete }: { onDuplicate: () => void; onDelete: () => void }) {
  return (
    <div className="lm-actions">
      <button className="macos-icon-btn" onClick={onDuplicate} title="Duplicate (Ctrl+D)" aria-label="Duplicate">
        <Copy size={15} />
      </button>
      <button className="macos-icon-btn macos-btn-danger" onClick={onDelete} title="Delete (Del)" aria-label="Delete">
        <Trash2 size={15} />
      </button>
    </div>
  );
}

const TEAM_OPTIONS: Record<'spawn' | 'flag', { team: Team; label: string; color: string }[]> = {
  spawn: [
    { team: null, label: 'Any', color: TEAM_COLORS.any },
    { team: 'blue', label: 'Blue', color: TEAM_COLORS.blue },
    { team: 'red', label: 'Red', color: TEAM_COLORS.red },
  ],
  flag: [
    { team: 'blue', label: 'Blue', color: TEAM_COLORS.blue },
    { team: 'red', label: 'Red', color: TEAM_COLORS.red },
    { team: 'center', label: 'Center', color: TEAM_COLORS.center },
  ],
};

export function Inspector({
  level,
  tool,
  brush,
  selection,
  pieces,
  powerups,
  onBrush,
  onPatchBlock,
  onPatchMarker,
  onDuplicate,
  onDelete,
}: InspectorProps) {
  const block = selection?.type === 'block' ? level.blocks.find((b) => b.id === selection.id) : undefined;
  const marker = selection?.type === 'marker' ? level.markers.find((m) => m.id === selection.id) : undefined;

  if (block) {
    return (
      <aside className="lm-inspector" aria-label="Properties">
        <div className="lm-inspector-head">
          <h3>{block.kind === 'ramp' ? 'Ramp' : block.kind === 'piece' ? (pieces.find((p) => p.id === block.piece)?.label ?? 'Game block') : 'Block'}</h3>
          <Actions onDuplicate={onDuplicate} onDelete={onDelete} />
        </div>
        <div className="lm-grid3">
          <NumberField label="X" value={block.x} step={1} onChange={(x) => onPatchBlock(block.id, { x })} />
          <NumberField label="Y" value={block.y} step={0.5} onChange={(y) => onPatchBlock(block.id, { y })} />
          <NumberField label="Z" value={block.z} step={1} onChange={(z) => onPatchBlock(block.id, { z })} />
          <NumberField label="W" value={block.w} min={1} step={1} onChange={(w) => onPatchBlock(block.id, { w })} />
          <NumberField label="H" value={block.h} min={0.5} step={0.5} onChange={(h) => onPatchBlock(block.id, { h })} />
          <NumberField label="D" value={block.d} min={1} step={1} onChange={(d) => onPatchBlock(block.id, { d })} />
        </div>
        {block.kind !== 'piece' && <Materials value={block.mat} onChange={(mat) => onPatchBlock(block.id, { mat })} />}
        {block.kind === 'ramp' && <Directions value={block.dir} onChange={(dir) => onPatchBlock(block.id, { dir })} />}
        {block.kind === 'piece' && <Turn value={block.dir} onChange={(dir) => onPatchBlock(block.id, turnPatch(block, dir))} />}
      </aside>
    );
  }

  if (marker) {
    const teams = marker.kind === 'spawn' || marker.kind === 'flag' ? TEAM_OPTIONS[marker.kind] : null;
    const title = { spawn: 'Spawn', flag: 'Flag', powerup: 'Powerup', tnt: 'TNT', goal: 'Goal' }[marker.kind];
    return (
      <aside className="lm-inspector" aria-label="Properties">
        <div className="lm-inspector-head">
          <h3>{title}</h3>
          <Actions onDuplicate={onDuplicate} onDelete={onDelete} />
        </div>
        {marker.kind === 'powerup' && (
          <select
            className="macos-input"
            value={marker.power ?? RANDOM_POWER}
            onChange={(e) => onPatchMarker(marker.id, { power: e.target.value })}
            onKeyDown={(e) => e.stopPropagation()}
            aria-label="Powerup"
          >
            <option value={CYCLE_POWER}>Cycle through</option>
            <option value={RANDOM_POWER}>Random</option>
            {POWERUP_TYPES.map((t) => (
              <option key={t.id} value={t.id}>
                {t.label}
              </option>
            ))}
            {powerups.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        )}
        {marker.kind === 'powerup' && marker.power === CYCLE_POWER && (
          <div className="lm-chips" aria-label="Takes turns">
            {[...POWERUP_TYPES.map((t) => ({ id: t.id as string, label: t.label as string })), ...powerups.map((p) => ({ id: p.id, label: p.name }))].map(
              ({ id, label }) => {
                const all = !marker.cycle || marker.cycle.length === 0;
                const on = all || marker.cycle!.includes(id);
                return (
                  <button
                    key={id}
                    className={`lm-chip ${on ? 'active' : ''}`}
                    aria-pressed={on}
                    onClick={() => {
                      const base = all
                        ? [...POWERUP_TYPES.map((t) => t.id as string), ...powerups.map((p) => p.id)]
                        : marker.cycle!;
                      const next = base.includes(id) ? base.filter((c) => c !== id) : [...base, id];
                      if (next.length > 0) onPatchMarker(marker.id, { cycle: next });
                    }}
                  >
                    {label}
                  </button>
                );
              },
            )}
          </div>
        )}
        {teams && (
          <div className="lm-teams" role="radiogroup" aria-label="Team">
            {teams.map(({ team, label, color }) => (
              <button
                key={label}
                role="radio"
                aria-checked={marker.team === team}
                className={`lm-team ${marker.team === team ? 'active' : ''}`}
                onClick={() => onPatchMarker(marker.id, { team })}
              >
                <span className="lm-team-dot" style={{ background: color }} />
                {label}
              </button>
            ))}
          </div>
        )}
        <div className="lm-grid3">
          <NumberField label="X" value={marker.x} step={0.5} onChange={(x) => onPatchMarker(marker.id, { x })} />
          <NumberField label="Y" value={marker.y} step={0.5} onChange={(y) => onPatchMarker(marker.id, { y })} />
          <NumberField label="Z" value={marker.z} step={0.5} onChange={(z) => onPatchMarker(marker.id, { z })} />
          {marker.kind === 'goal' && (
            <>
              <NumberField label="W" value={marker.w ?? 3} min={0.5} step={0.5} onChange={(w) => onPatchMarker(marker.id, { w })} />
              <NumberField label="H" value={marker.h ?? 2.5} min={0.5} step={0.5} onChange={(h) => onPatchMarker(marker.id, { h })} />
              <NumberField label="D" value={marker.d ?? 6} min={0.5} step={0.5} onChange={(d) => onPatchMarker(marker.id, { d })} />
            </>
          )}
        </div>
      </aside>
    );
  }

  if (tool === 'box' || tool === 'ramp') {
    return (
      <aside className="lm-inspector" aria-label="Properties">
        <div className="lm-inspector-head">
          <h3>{tool === 'ramp' ? 'Ramp' : 'Block'}</h3>
        </div>
        <div className="lm-grid3">
          <NumberField label="H" value={brush.h} min={0.5} step={0.5} onChange={(h) => onBrush({ ...brush, h })} />
        </div>
        <Materials value={brush.mat} onChange={(mat) => onBrush({ ...brush, mat })} />
        {tool === 'ramp' && <Directions value={brush.dir} onChange={(dir) => onBrush({ ...brush, dir })} />}
      </aside>
    );
  }

  if (tool === 'piece') {
    return (
      <aside className="lm-inspector" aria-label="Properties">
        <div className="lm-inspector-head">
          <h3>{pieces.find((p) => p.id === (brush.piece ?? pieces[0]?.id))?.label ?? 'Game block'}</h3>
        </div>
        <Turn value={brush.dir} onChange={(dir) => onBrush({ ...brush, dir })} />
      </aside>
    );
  }

  return (
    <aside className="lm-inspector lm-inspector-empty" aria-label="Properties">
      <MousePointer2 size={22} />
    </aside>
  );
}
