import { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FilePlus2,
  Focus,
  Gamepad2,
  Play,
  Loader2,
  Moon,
  Redo2,
  Snowflake,
  Sun,
  Sunset,
  Undo2,
  type LucideIcon,
} from 'lucide-react';
import { AssetPanel } from './AssetPanel';
import { GamePanel } from './GamePanel';
import { Inspector } from './Inspector';
import { TOOLS, Toolbar } from './Toolbar';
import { Viewport } from './Viewport';
import { PRESETS } from './presets';
import { THEMES } from './palette';
import { api } from '../../services/api';
import { useGameInstall } from '../../services/useGameInstall';
import { useGameBackdrop } from './useGameBackdrop';
import { useLevelMaker } from './useLevelMaker';
import type { ThumbnailMap } from './sceneController';
import { MODES } from './modes';
import type { Mode, ThemeId } from './types';
import './LevelMaker.css';

interface LevelMakerProps {
  modsPath: string;
  active: boolean;
  showToast: (message: string) => void;
}

const THEME_ICONS: Record<ThemeId, LucideIcon> = { day: Sun, sunset: Sunset, night: Moon };

function isTyping(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null;
  return !!el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT');
}

export function LevelMaker({ modsPath, active, showToast }: LevelMakerProps) {
  const game = useGameBackdrop();
  const maker = useLevelMaker({ modsPath, gameDir: game.dir, notify: showToast });
  const gameInstall = useGameInstall(async () => {
    const found = await api.detectGameDir();
    if (found) game.chooseDir(found);
    await game.refresh();
    showToast('Game ready');
  });
  const { level, problems } = maker;
  const realMaps = (game.status?.maps ?? []).filter(
    (m) => m.start && game.pieces?.some((p) => p.id.startsWith(`${m.id}:`)),
  );
  const [thumbnails, setThumbnails] = useState<ThumbnailMap>({});
  const [menuOpen, setMenuOpen] = useState(false);
  const [gameOpen, setGameOpen] = useState(false);
  const gameRef = useRef<HTMLDivElement>(null);
  const [problemsOpen, setProblemsOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  const keys = useRef(maker);
  keys.current = maker;
  const hasPieces = useRef(false);
  hasPieces.current = !!game.pieces;

  useEffect(() => {
    if (!active) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (isTyping(e.target)) return;
      const m = keys.current;
      const mod = e.ctrlKey || e.metaKey;
      const key = e.key.toLowerCase();

      if (mod && key === 'z') {
        e.preventDefault();
        if (e.shiftKey) m.redo();
        else m.undo();
      } else if (mod && key === 'y') {
        e.preventDefault();
        m.redo();
      } else if (mod && key === 'd') {
        e.preventDefault();
        m.duplicateSelected();
      } else if (mod || e.altKey) {
        return;
      } else if (key === 'delete' || key === 'backspace') {
        m.deleteSelected();
      } else if (key === 'escape') {
        m.setTool('select');
        m.setSelection(null);
      } else if (key === 'q') {
        m.rotateSelected();
      } else if (key === 'home') {
        m.frame();
      } else if (key.startsWith('arrow')) {
        e.preventDefault();
        const step = e.shiftKey ? 0.5 : 1;
        if (key === 'arrowleft') m.nudgeSelected(-step, 0, 0);
        if (key === 'arrowright') m.nudgeSelected(step, 0, 0);
        if (key === 'arrowup') m.nudgeSelected(0, 0, -step);
        if (key === 'arrowdown') m.nudgeSelected(0, 0, step);
      } else if (key === 'pageup' || key === 'pagedown') {
        e.preventDefault();
        m.nudgeSelected(0, key === 'pageup' ? 0.5 : -0.5, 0);
      } else {
        const tool = TOOLS.find((t) => t.key.toLowerCase() === key);
        if (tool && (tool.id !== 'piece' || hasPieces.current)) m.setTool(tool.id);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [active]);

  useEffect(() => {
    if (!gameOpen) return;
    const close = (e: MouseEvent) => {
      if (!gameRef.current?.contains(e.target as Node)) setGameOpen(false);
    };
    window.addEventListener('mousedown', close);
    return () => window.removeEventListener('mousedown', close);
  }, [gameOpen]);

  useEffect(() => {
    if (!menuOpen) return;
    const close = (e: MouseEvent) => {
      if (!menuRef.current?.contains(e.target as Node)) setMenuOpen(false);
    };
    window.addEventListener('mousedown', close);
    return () => window.removeEventListener('mousedown', close);
  }, [menuOpen]);

  return (
    <div className="lm-root">
      <Toolbar tool={maker.tool} onChange={maker.setTool} />

      <section className="lm-main">
        <div className="lm-bar">
          <input
            className="macos-input lm-name"
            value={level.name}
            onChange={(e) => maker.setName(e.target.value)}
            onKeyDown={(e) => e.stopPropagation()}
            maxLength={60}
            spellCheck={false}
            aria-label="Level name"
          />

          <div className="segmented-control" role="radiogroup" aria-label="Time of day">
            {(Object.keys(THEMES) as ThemeId[]).map((id) => {
              const Icon = THEME_ICONS[id];
              return (
                <button
                  key={id}
                  role="radio"
                  aria-checked={level.theme === id}
                  className={`segmented-tab ${level.theme === id ? 'active' : ''}`}
                  onClick={() => maker.setTheme(id)}
                  title={THEMES[id].label}
                  aria-label={THEMES[id].label}
                >
                  <Icon size={15} />
                </button>
              );
            })}
          </div>

          <div className="lm-bar-actions">
            <button className="macos-icon-btn" onClick={maker.undo} disabled={!maker.canUndo} title="Undo (Ctrl+Z)" aria-label="Undo">
              <Undo2 size={15} />
            </button>
            <button className="macos-icon-btn" onClick={maker.redo} disabled={!maker.canRedo} title="Redo (Ctrl+Shift+Z)" aria-label="Redo">
              <Redo2 size={15} />
            </button>
            <button className="macos-icon-btn" onClick={maker.frame} title="Frame level (Home)" aria-label="Frame level">
              <Focus size={15} />
            </button>

            <div className="lm-menu" ref={gameRef}>
              <button
                className={`macos-icon-btn ${game.mapId && game.backdrop ? 'lm-on' : ''}`}
                onClick={() => setGameOpen((open) => !open)}
                title="Game files"
                aria-label="Game files"
                aria-expanded={gameOpen}
              >
                <Gamepad2 size={15} />
              </button>
              {gameOpen && <GamePanel game={game} install={gameInstall} />}
            </div>

            <div className="lm-menu" ref={menuRef}>
              <button
                className="macos-icon-btn"
                onClick={() => setMenuOpen((open) => !open)}
                title="New level"
                aria-label="New level"
                aria-expanded={menuOpen}
              >
                <FilePlus2 size={15} />
              </button>
              {menuOpen && (
                <div className="lm-menu-list" role="menu">
                  {PRESETS.map(({ id, label }) => (
                    <button
                      key={id}
                      role="menuitem"
                      onClick={() => {
                        maker.startLevel(id);
                        setMenuOpen(false);
                      }}
                    >
                      {label}
                    </button>
                  ))}
                  {realMaps.length > 0 && <div className="lm-menu-divider" />}
                  {realMaps.map((m) => (
                    <button
                      key={m.id}
                      role="menuitem"
                      onClick={() => {
                        setMenuOpen(false);
                        api
                          .getGameStart(game.dir, m.id)
                          .then(maker.loadLevel)
                          .catch((err) => showToast(err instanceof Error ? err.message : String(err)));
                      }}
                    >
                      {m.label}
                    </button>
                  ))}
                </div>
              )}
            </div>

            <button
              className="macos-btn macos-btn-primary"
              onClick={() => void maker.install()}
              disabled={!maker.canInstall}
              title="Install into the mods folder"
            >
              {maker.installing ? <Loader2 size={14} className="mm-spin" /> : <Download size={14} />}
              <span>Install</span>
            </button>
            {gameInstall.status?.game_installed && (
              <button
                className="macos-icon-btn"
                onClick={() => void gameInstall.launch().then(showToast)}
                title="Play"
                aria-label="Play"
              >
                <Play size={15} />
              </button>
            )}
          </div>
        </div>

        <div className="lm-view">
          <Viewport
            level={level}
            tool={maker.tool}
            brush={maker.brush}
            selection={maker.selection}
            frameToken={maker.frameToken}
            backdrop={game.backdrop}
            props={game.props}
            character={game.character}
            atlases={game.atlases}
            pieces={game.pieces}
            onThumbnails={setThumbnails}
            host={{
              select: maker.setSelection,
              checkpoint: maker.checkpoint,
              update: maker.update,
              placeBlock: maker.placeBlock,
              placeMarker: maker.placeMarker,
              erase: maker.erase,
            }}
          />
        </div>

        <div className="lm-status">
          {problems.length === 0 ? (
            <CheckCircle2 size={16} className="lm-ok" aria-label="No problems" />
          ) : (
            <button
              className="macos-badge warning lm-problems-toggle"
              onClick={() => setProblemsOpen((open) => !open)}
              aria-expanded={problemsOpen}
            >
              <AlertTriangle size={12} />
              {problems.length} {problems.length === 1 ? 'problem' : 'problems'}
            </button>
          )}
          {problemsOpen && problems.length > 0 && (
            <ul className="lm-problems">
              {problems.map((p) => (
                <li key={p.message} className={p.severity}>
                  {p.message}
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>

      <div className="lm-side">
        <div className="lm-gametype">
          <select
            className="macos-input"
            value={level.mode}
            onChange={(e) => maker.setMode(e.target.value as Mode)}
            aria-label="Game type"
          >
            {MODES.map((m) => (
              <option key={m.id} value={m.id}>
                {m.label}
              </option>
            ))}
          </select>
          <button
            className={`macos-icon-btn ${level.ice ? 'lm-on' : ''}`}
            onClick={() => maker.setIce(!level.ice)}
            aria-pressed={!!level.ice}
            title="Icy floor"
            aria-label="Icy floor"
          >
            <Snowflake size={15} />
          </button>
        </div>
      <Inspector
        level={level}
        tool={maker.tool}
        brush={maker.brush}
        selection={maker.selection}
        pieces={game.pieces ?? []}
        powerups={level.powerups}
        onBrush={maker.setBrush}
        onPatchBlock={maker.patchBlock}
        onPatchMarker={maker.patchMarker}
        onDuplicate={maker.duplicateSelected}
        onDelete={maker.deleteSelected}
      />
        <AssetPanel
          mode={level.mode}
          pieces={game.pieces ?? []}
          powerups={level.powerups}
          thumbnails={thumbnails}
          tool={maker.tool}
          brush={maker.brush}
          onPickMarker={maker.pickMarker}
          onPickPiece={(piece) => {
            maker.setBrush({ ...maker.brush, piece });
            maker.setTool('piece');
          }}
          onPickShape={maker.setTool}
          onFill={maker.fillLevel}
          onSavePowerup={maker.savePowerup}
          onDeletePowerup={maker.deletePowerup}
        />
      </div>
    </div>
  );
}
