import { useState } from 'react';
import {
  Bomb,
  Box,
  Flag,
  Gamepad2,
  Gift,
  Goal,
  Layers,
  Pencil,
  Plus,
  RefreshCw,
  Wand2,
  Shapes,
  TriangleRight,
  User,
  type LucideIcon,
} from 'lucide-react';
import type { GamePiece } from '../../services/api';
import { assetDrag } from './assetDrag';
import { MODES, objectKey } from './modes';
import { NumberField } from './NumberField';
import { CYCLE_POWER, POWERUP_TYPES, RANDOM_POWER } from './powerups';
import type { ThumbnailMap } from './sceneController';
import type { Asset, Brush, CustomPowerup, MarkerKind, Mode, Team, Tool } from './types';

type CategoryId = 'game' | 'powerups' | 'shapes' | 'platforms' | 'pillars';

const KIND_ICONS: Record<MarkerKind, LucideIcon> = { spawn: User, flag: Flag, powerup: Gift, tnt: Bomb, goal: Goal };

interface AssetPanelProps {
  mode: Mode;
  pieces: GamePiece[];
  powerups: CustomPowerup[];
  thumbnails: ThumbnailMap;
  tool: Tool;
  brush: Brush;
  onPickMarker: (kind: MarkerKind, team: Team, power?: string) => void;
  onPickPiece: (id: string) => void;
  onPickShape: (kind: 'box' | 'ramp') => void;
  onFill: () => void;
  onSavePowerup: (powerup: CustomPowerup) => void;
  onDeletePowerup: (id: string) => void;
}

interface TileProps {
  asset: Asset;
  label: string;
  image?: string;
  icon: LucideIcon;
  active: boolean;
  onPick: () => void;
}

function Tile({ asset, label, image, icon: Icon, active, onPick }: TileProps) {
  return (
    <button
      className={`lm-tile ${active ? 'active' : ''}`}
      draggable
      onDragStart={(e) => {
        assetDrag.start(asset);
        e.dataTransfer.effectAllowed = 'copy';
        e.dataTransfer.setData('text/plain', label);
        if (image) {
          const preview = new Image();
          preview.src = image;
          e.dataTransfer.setDragImage(preview, 32, 32);
        }
      }}
      onDragEnd={() => assetDrag.end()}
      onClick={onPick}
      title={label}
    >
      <span className="lm-tile-image">{image ? <img src={image} alt="" draggable={false} /> : <Icon size={24} />}</span>
      <span className="lm-tile-label">{label}</span>
    </button>
  );
}

function newPowerup(): CustomPowerup {
  return { id: `p${Date.now().toString(36)}`, name: 'My powerup', look: 'punch', effects: ['shield'], respawn: 20 };
}

function PowerupEditor({
  draft,
  isNew,
  onChange,
  onSave,
  onDelete,
  onCancel,
}: {
  draft: CustomPowerup;
  isNew: boolean;
  onChange: (next: CustomPowerup) => void;
  onSave: () => void;
  onDelete: () => void;
  onCancel: () => void;
}) {
  const toggle = (id: string) =>
    onChange({
      ...draft,
      effects: draft.effects.includes(id) ? draft.effects.filter((e) => e !== id) : [...draft.effects, id],
    });
  return (
    <div className="lm-editor">
      <input
        className="macos-input"
        value={draft.name}
        maxLength={30}
        spellCheck={false}
        aria-label="Powerup name"
        onChange={(e) => onChange({ ...draft, name: e.target.value })}
        onKeyDown={(e) => e.stopPropagation()}
      />
      <label className="lm-field">
        <span>Looks like</span>
        <select
          className="macos-input"
          value={draft.look}
          onChange={(e) => onChange({ ...draft, look: e.target.value })}
          onKeyDown={(e) => e.stopPropagation()}
        >
          {POWERUP_TYPES.map((t) => (
            <option key={t.id} value={t.id}>
              {t.label}
            </option>
          ))}
        </select>
      </label>
      <div className="lm-field">
        <span>Gives</span>
        <div className="lm-chips">
          {POWERUP_TYPES.map((t) => (
            <button
              key={t.id}
              className={`lm-chip ${draft.effects.includes(t.id) ? 'active' : ''}`}
              aria-pressed={draft.effects.includes(t.id)}
              onClick={() => toggle(t.id)}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>
      <NumberField label="Back after (seconds)" value={draft.respawn} min={3} step={1} onChange={(respawn) => onChange({ ...draft, respawn })} />
      <div className="lm-editor-actions">
        <button className="macos-btn macos-btn-primary" onClick={onSave} disabled={draft.effects.length === 0 || !draft.name.trim()}>
          Save
        </button>
        <button className="macos-btn" onClick={onCancel}>
          Cancel
        </button>
        {!isNew && (
          <button className="macos-btn macos-btn-danger" onClick={onDelete}>
            Delete
          </button>
        )}
      </div>
    </div>
  );
}

export function AssetPanel({
  mode,
  pieces,
  powerups,
  thumbnails,
  tool,
  brush,
  onPickMarker,
  onPickPiece,
  onPickShape,
  onFill,
  onSavePowerup,
  onDeletePowerup,
}: AssetPanelProps) {
  const [category, setCategory] = useState<CategoryId>('game');
  const [draft, setDraft] = useState<{ powerup: CustomPowerup; isNew: boolean } | null>(null);

  const platforms = pieces.filter((p) => p.category === 'platform');
  const others = pieces.filter((p) => p.category !== 'platform');
  const categories: { id: CategoryId; label: string; icon: LucideIcon }[] = [
    { id: 'game', label: 'Game', icon: Gamepad2 },
    { id: 'powerups', label: 'Powerups', icon: Gift },
    { id: 'shapes', label: 'Shapes', icon: Box },
    ...(platforms.length ? [{ id: 'platforms' as const, label: 'Platforms', icon: Layers }] : []),
    ...(others.length ? [{ id: 'pillars' as const, label: 'Pillars', icon: Shapes }] : []),
  ];

  const currentPiece = brush.piece ?? pieces[0]?.id;
  const pieceTiles = (list: GamePiece[]) =>
    list.map((p) => (
      <Tile
        key={p.id}
        asset={{ type: 'piece', id: p.id }}
        label={p.label}
        image={thumbnails[`piece:${p.id}`]}
        icon={Shapes}
        active={tool === 'piece' && currentPiece === p.id}
        onPick={() => onPickPiece(p.id)}
      />
    ));

  const powerTile = (power: string, label: string, look: string, icon: LucideIcon = Gift) => (
    <Tile
      key={power}
      asset={{ type: 'marker', kind: 'powerup', team: null, power }}
      label={label}
      image={thumbnails[`power:${look}`]}
      icon={icon}
      active={tool === 'powerup' && brush.power === power}
      onPick={() => onPickMarker('powerup', null, power)}
    />
  );

  return (
    <section className="lm-assets" aria-label="Assets">
      <div className="lm-categories" role="tablist" aria-label="Categories">
        {categories.map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            role="tab"
            aria-selected={category === id}
            className={`lm-category ${category === id ? 'active' : ''}`}
            onClick={() => setCategory(id)}
          >
            <Icon size={14} />
            <span>{label}</span>
          </button>
        ))}
      </div>

      {category === 'powerups' && draft ? null : (
      <div className="lm-grid">
        {category === 'game' && (
          <button className="macos-btn lm-fill" onClick={onFill} title="Add spawns and powerups where there is room">
            <Wand2 size={14} />
            <span>Auto fill</span>
          </button>
        )}
        {category === 'game' &&
          (MODES.find((m) => m.id === mode) ?? MODES[0]).objects.map(({ kind, team, label }) => (
            <Tile
              key={objectKey(kind, team)}
              asset={{ type: 'marker', kind, team }}
              label={label}
              image={thumbnails[`marker:${objectKey(kind, team)}`]}
              icon={KIND_ICONS[kind]}
              active={tool === kind && brush.team === team}
              onPick={() => onPickMarker(kind, team)}
            />
          ))}

        {category === 'powerups' && (
          <>
            {powerTile(CYCLE_POWER, 'Cycle', 'none', RefreshCw)}
            {powerTile(RANDOM_POWER, 'Random', 'triple_bombs')}
            {POWERUP_TYPES.map((t) => powerTile(t.id, t.label, t.id))}
            {powerups.map((p) => (
              <div key={p.id} className="lm-tile-wrap">
                {powerTile(p.id, p.name, p.look)}
                <button
                  className="lm-tile-edit"
                  title="Edit powerup"
                  aria-label={`Edit ${p.name}`}
                  onClick={() => setDraft({ powerup: p, isNew: false })}
                >
                  <Pencil size={12} />
                </button>
              </div>
            ))}
            <button className="lm-tile lm-tile-new" onClick={() => setDraft({ powerup: newPowerup(), isNew: true })} title="New powerup">
              <span className="lm-tile-image">
                <Plus size={24} />
              </span>
              <span className="lm-tile-label">New powerup</span>
            </button>
          </>
        )}

        {category === 'shapes' && (
          <>
            <Tile
              asset={{ type: 'shape', kind: 'box' }}
              label="Block"
              icon={Box}
              active={tool === 'box'}
              onPick={() => onPickShape('box')}
            />
            <Tile
              asset={{ type: 'shape', kind: 'ramp' }}
              label="Ramp"
              icon={TriangleRight}
              active={tool === 'ramp'}
              onPick={() => onPickShape('ramp')}
            />
          </>
        )}

        {category === 'platforms' && pieceTiles(platforms)}
        {category === 'pillars' && pieceTiles(others)}
      </div>
      )}

      {category === 'powerups' && draft && (
        <PowerupEditor
          draft={draft.powerup}
          isNew={draft.isNew}
          onChange={(powerup) => setDraft({ ...draft, powerup })}
          onSave={() => {
            onSavePowerup({ ...draft.powerup, name: draft.powerup.name.trim() });
            setDraft(null);
          }}
          onDelete={() => {
            onDeletePowerup(draft.powerup.id);
            setDraft(null);
          }}
          onCancel={() => setDraft(null)}
        />
      )}
    </section>
  );
}
