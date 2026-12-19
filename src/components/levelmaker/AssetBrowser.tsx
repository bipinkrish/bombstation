import { Bomb, Flag, Gift, Goal, Shapes, User, type LucideIcon } from 'lucide-react';
import type { GamePiece } from '../../services/api';
import { assetDrag } from './assetDrag';
import type { ThumbnailMap } from './sceneController';
import { MODES, objectKey } from './modes';
import type { Asset, Brush, MarkerKind, Mode, Team, Tool } from './types';

interface AssetBrowserProps {
  pieces: GamePiece[];
  thumbnails: ThumbnailMap;
  mode: Mode;
  onMode: (mode: Mode) => void;
  tool: Tool;
  brush: Brush;
  onPickMarker: (kind: MarkerKind, team: Team) => void;
  onPickPiece: (id: string) => void;
}

const KIND_ICONS: Record<MarkerKind, LucideIcon> = { spawn: User, flag: Flag, powerup: Gift, tnt: Bomb, goal: Goal };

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

export function AssetBrowser({ pieces, thumbnails, mode, onMode, tool, brush, onPickMarker, onPickPiece }: AssetBrowserProps) {
  const currentPiece = brush.piece ?? pieces[0]?.id;
  return (
    <div className="lm-dock">
      <div className="segmented-control lm-modes" role="radiogroup" aria-label="Game type">
        {MODES.map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            role="radio"
            aria-checked={mode === id}
            className={`segmented-tab ${mode === id ? 'active' : ''}`}
            onClick={() => onMode(id)}
          >
            <Icon size={15} />
            <span>{label}</span>
          </button>
        ))}
      </div>
      <div className="lm-assets" aria-label="Assets">
        {(MODES.find((m) => m.id === mode) ?? MODES[0]).objects.map(({ kind, team, label }) => (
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
        {pieces.length > 0 && <div className="lm-assets-divider" />}
        {pieces.map((p) => (
          <Tile
            key={p.id}
            asset={{ type: 'piece', id: p.id }}
            label={p.label}
            image={thumbnails[`piece:${p.id}`]}
            icon={Shapes}
            active={tool === 'piece' && currentPiece === p.id}
            onPick={() => onPickPiece(p.id)}
          />
        ))}
      </div>
    </div>
  );
}
