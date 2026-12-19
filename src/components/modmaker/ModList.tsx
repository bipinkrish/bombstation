import { Download, FileCode, Loader2, Plus, X } from 'lucide-react';
import type { StudioFile } from '../../services/api';
import type { ModBuffer } from './types';
import { isBufferDirty } from './utils';

interface ModListProps {
  files: StudioFile[] | null;
  catalog: string[];
  installing: string | null;
  onInstall: (filename: string) => void;
  buffers: ModBuffer[];
  activeUid: number | null;
  onNew: () => void;
  onOpenFile: (file: StudioFile) => void;
  onSelectBuffer: (uid: number) => void;
  onDiscardDraft: (uid: number) => void;
}

export function ModList({
  files,
  catalog,
  installing,
  onInstall,
  buffers,
  activeUid,
  onNew,
  onOpenFile,
  onSelectBuffer,
  onDiscardDraft,
}: ModListProps) {
  const drafts = buffers.filter((b) => b.path === null);
  const bufferByPath = new Map(buffers.filter((b) => b.path).map((b) => [b.path, b]));

  return (
    <aside className="mm-list" aria-label="Files">
      <div className="mm-list-header">
        <span className="mm-list-title">Files</span>
        <button className="macos-icon-btn" onClick={onNew} title="New mod" aria-label="New mod">
          <Plus size={14} />
        </button>
      </div>

      <div className="mm-list-body custom-scroll">
        {drafts.map((draft) => (
          <div
            key={draft.uid}
            className={`mm-list-item ${draft.uid === activeUid ? 'active' : ''}`}
          >
            <button className="mm-list-item-main" onClick={() => onSelectBuffer(draft.uid)}>
              <FileCode size={14} />
              <span className="mm-list-item-name">{draft.name}</span>
              <span className="mm-dirty-dot" title="Not saved yet" />
            </button>
            <button
              className="mm-list-item-discard"
              onClick={() => onDiscardDraft(draft.uid)}
              title="Discard draft"
              aria-label={`Discard ${draft.name}`}
            >
              <X size={12} />
            </button>
          </div>
        ))}

        {files?.map((file) => {
          const buffer = bufferByPath.get(file.path);
          const isActive = buffer !== undefined && buffer.uid === activeUid;
          return (
            <div key={file.path} className={`mm-list-item ${isActive ? 'active' : ''}`}>
              <button
                className="mm-list-item-main"
                onClick={() => (buffer ? onSelectBuffer(buffer.uid) : onOpenFile(file))}
              >
                <FileCode size={14} />
                <span className="mm-list-item-name">{file.name}</span>
                {file.api !== null && file.api < 9 && (
                  <span className="api-chip" title="Older Ballistica API">
                    API {file.api}
                  </span>
                )}
                {buffer && isBufferDirty(buffer) && (
                  <span className="mm-dirty-dot" title="Unsaved changes" />
                )}
              </button>
            </div>
          );
        })}

        {catalog
          .filter((name) => !files?.some((f) => f.name === name))
          .map((name) => (
            <div key={name} className="mm-list-item available">
              <button
                className="mm-list-item-main"
                onClick={() => onInstall(name)}
                disabled={installing !== null}
                title="Install and edit"
              >
                {installing === name ? <Loader2 size={14} className="mm-spin" /> : <Download size={14} />}
                <span className="mm-list-item-name">{name}</span>
              </button>
            </div>
          ))}
      </div>
    </aside>
  );
}
