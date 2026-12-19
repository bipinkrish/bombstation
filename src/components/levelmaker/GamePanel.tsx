import { useEffect, useState } from 'react';
import { FolderOpen, Loader2, Search } from 'lucide-react';
import { api } from '../../services/api';
import type { GameInstall } from '../../services/useGameInstall';
import { InstallGame } from '../InstallGame';
import type { useGameBackdrop } from './useGameBackdrop';

type GameBackdrop = ReturnType<typeof useGameBackdrop>;

export function GamePanel({ game, install }: { game: GameBackdrop; install: GameInstall }) {
  const [text, setText] = useState(game.dir);

  useEffect(() => setText(game.dir), [game.dir]);

  const browse = async () => {
    const chosen = await api.browsePath('directory', 'Select the BombSquad folder');
    if (chosen) game.chooseDir(chosen);
  };

  const detect = async () => {
    const found = await api.detectGameDir();
    if (found) game.chooseDir(found);
  };

  return (
    <div className="lm-popover lm-game" role="dialog" aria-label="Game folder">
      <label className="lm-game-label" htmlFor="lm-game-dir">
        Game folder
      </label>
      <div className="lm-game-path">
        <input
          id="lm-game-dir"
          className="macos-input mono-text"
          value={text}
          onChange={(e) => setText(e.target.value)}
          onBlur={() => text !== game.dir && game.chooseDir(text)}
          onKeyDown={(e) => {
            e.stopPropagation();
            if (e.key === 'Enter') game.chooseDir(text);
          }}
          placeholder="BombSquad"
          spellCheck={false}
        />
        <button className="macos-icon-btn" onClick={() => void browse()} title="Browse" aria-label="Browse">
          <FolderOpen size={15} />
        </button>
        <button className="macos-icon-btn" onClick={() => void detect()} title="Find the game" aria-label="Find the game">
          <Search size={15} />
        </button>
      </div>

      {install.status && install.status.game_available && (!install.status.game_installed || !install.status.art_ready) && (
        <InstallGame install={install} label={install.status.game_installed ? 'Download maps' : 'Install game'} />
      )}

      {game.error && <p className="lm-game-error">{game.error}</p>}

      {game.status && game.status.maps.length > 0 && (
        <div className="lm-game-maps" role="radiogroup" aria-label="Reference map">
          <button
            role="radio"
            aria-checked={game.mapId === null}
            className={`lm-chip ${game.mapId === null ? 'active' : ''}`}
            onClick={() => game.chooseMap(null)}
          >
            None
          </button>
          {game.status.maps.map((m) => (
            <button
              key={m.id}
              role="radio"
              aria-checked={game.mapId === m.id}
              className={`lm-chip ${game.mapId === m.id ? 'active' : ''}`}
              onClick={() => game.chooseMap(m.id)}
            >
              {game.loading && game.mapId === m.id ? <Loader2 size={12} className="mm-spin" /> : null}
              {m.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
