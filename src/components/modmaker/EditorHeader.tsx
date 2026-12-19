import { Loader2, Package, Save } from 'lucide-react';
import type { Busy } from './useModMaker';
import type { ModBuffer } from './types';
import { SAVE_SHORTCUT_LABEL, finalizeStem, isBufferDirty, stemOf } from './utils';

interface EditorHeaderProps {
  buffer: ModBuffer;
  nameError: string | null;
  busy: Busy;
  onRename: (name: string) => void;
  onSave: () => void;
  onExport: () => void;
}

export function EditorHeader({
  buffer,
  nameError,
  busy,
  onRename,
  onSave,
  onExport,
}: EditorHeaderProps) {
  const isDraft = buffer.path === null;
  const dirty = isBufferDirty(buffer);
  const canSave = dirty && !nameError && busy === null;
  const canExport = !nameError && busy === null;

  return (
    <header className="mm-header">
      <div className="mm-header-title">
        {isDraft ? (
          <div className="mm-name-field">
            <input
              className={`mm-name-input mono-text ${nameError ? 'invalid' : ''}`}
              value={stemOf(buffer.name)}
              onChange={(e) => onRename(e.target.value)}
              onBlur={() => onRename(finalizeStem(stemOf(buffer.name)))}
              spellCheck={false}
              aria-label="Mod file name"
              aria-invalid={nameError !== null}
              size={Math.max(8, stemOf(buffer.name).length + 1)}
            />
            <span className="mm-name-ext mono-text">.py</span>
          </div>
        ) : (
          <span className="mm-file-name mono-text">{buffer.name}</span>
        )}

        {nameError ? (
          <span className="mm-save-state error">{nameError}</span>
        ) : (
          dirty && <span className="mm-dirty-dot" title="Unsaved" />
        )}
      </div>

      <div className="mm-header-actions">
        <button
          className="macos-secondary-btn"
          onClick={onExport}
          disabled={!canExport}
          title="Export ZIP"
        >
          {busy === 'export' ? <Loader2 size={13} className="mm-spin" /> : <Package size={13} />}
          <span className="mm-btn-label">Export</span>
        </button>
        <button
          className="macos-btn macos-btn-primary"
          onClick={onSave}
          disabled={!canSave}
          title={SAVE_SHORTCUT_LABEL}
        >
          {busy === 'save' ? <Loader2 size={13} className="mm-spin" /> : <Save size={13} />}
          <span>Save</span>
        </button>
      </div>
    </header>
  );
}
