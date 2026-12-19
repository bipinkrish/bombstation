import { Bomb, Flag, Gift, Shapes, User, type LucideIcon } from 'lucide-react';
import type { GamePiece } from '../../services/api';
import { assetDrag } from './assetDrag';
import type { ThumbnailMap } from './sceneController';
import type { Asset, Brush, MarkerKind, Tool } from './types';

interface AssetBrowserProps {
  pieces: GamePiece[];
  thumbnails: ThumbnailMap;
  tool: Tool;
  brush: Brush;
  onPickMarker: (kind: MarkerKind) => void;
  onPickPiece: (id: string) => void;
}

const OBJECTS: { kind: MarkerKind; label: string; icon: LucideIcon }[] = [
  { kind: 'spawn', label: 'Spawn', icon: User },
  { kind: 'flag', label: 'Flag', icon: Flag },
  { kind: 'powerup', label: 'Powerup', icon: Gift },
  { kind: 'tnt', label: 'TNT', icon: Bomb },
];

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

export function AssetBrowser({ pieces, thumbnails, tool, brush, onPickMarker, onPickPiece }: AssetBrowserProps) {
  const currentPiece = brush.piece ?? pieces[0]?.id;
  return (
    <div className="lm-assets" aria-label="Assets">
      {OBJECTS.map(({ kind, label, icon }) => (
        <Tile
          key={kind}
          asset={{ type: 'marker', kind }}
          label={label}
          image={thumbnails[`marker:${kind}`]}
          icon={icon}
          active={tool === kind}
          onPick={() => onPickMarker(kind)}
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
  );
}
