import { Download, Loader2 } from 'lucide-react';
import type { GameInstall } from '../services/useGameInstall';

export function InstallGame({ install, label = 'Install game' }: { install: GameInstall; label?: string }) {
  const { status, running, error } = install;
  if (!status) return null;

  if (running) {
    return (
      <div className="install-game" role="status">
        <div className="install-progress" role="progressbar" aria-valuenow={status.job.percent} aria-valuemin={0} aria-valuemax={100}>
          <div style={{ width: `${status.job.percent}%` }} />
        </div>
        <span className="install-step">
          <Loader2 size={13} className="mm-spin" />
          {status.job.step || 'Working'}
        </span>
      </div>
    );
  }

  return (
    <div className="install-game">
      <button className="macos-btn macos-btn-primary" onClick={() => void install.install()}>
        <Download size={14} />
        <span>{label}</span>
      </button>
      {error && <p className="install-error">{error}</p>}
      {status.job.notes.map((note) => (
        <p key={note} className="install-note">
          {note}
        </p>
      ))}
    </div>
  );
}
