import { Suspense, lazy, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { EditorHeader } from './EditorHeader';
import { ModList } from './ModList';
import { StatusBar } from './StatusBar';
import { TemplatePicker } from './TemplatePicker';
import type { CodeEditorHandle } from './CodeEditor';
import type { CursorPosition, OpenRequest } from './types';
import { toDiagnostics } from './utils';
import { useModMaker } from './useModMaker';
import './ModMaker.css';

const CodeEditor = lazy(() => import('./CodeEditor').then((m) => ({ default: m.CodeEditor })));

interface ModMakerProps {
  modsPath: string;
  openRequest: OpenRequest | null;
  showToast: (message: string) => void;
}

const START_CURSOR: CursorPosition = { line: 1, column: 1 };

export function ModMaker({ modsPath, openRequest, showToast }: ModMakerProps) {
  const maker = useModMaker({ modsPath, openRequest, notify: showToast });
  const { active, report } = maker;

  const editorRef = useRef<CodeEditorHandle>(null);
  const [cursor, setCursor] = useState<CursorPosition>(START_CURSOR);
  const [problemsOpen, setProblemsOpen] = useState(false);

  const hasMods = (maker.files?.length ?? 0) > 0 || maker.catalog.length > 0 || maker.buffers.length > 0;
  const diagnostics = useMemo(() => (report ? toDiagnostics(report) : null), [report]);

  const handleKeyDown = (e: KeyboardEvent) => {
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') {
      e.preventDefault();
      void maker.save();
    }
  };

  return (
    <div className="mm-root" onKeyDown={handleKeyDown}>
      {hasMods && (
        <ModList
          files={maker.files}
          catalog={maker.catalog}
          installing={maker.installing}
          onInstall={(name) => void maker.installFromCatalog(name)}
          buffers={maker.buffers}
          activeUid={active?.uid ?? null}
          onNew={maker.showChooser}
          onOpenFile={maker.openFile}
          onSelectBuffer={maker.selectBuffer}
          onDiscardDraft={maker.discardDraft}
        />
      )}

      <section className="mm-workspace">
        {active ? (
          <>
            <EditorHeader
              buffer={active}
              nameError={maker.nameError}
              busy={maker.busy}
              onRename={maker.renameDraft}
              onSave={() => void maker.save()}
              onExport={() => void maker.exportActive()}
            />

            <div className="mm-editor">
              <Suspense fallback={<div className="mm-editor-loading">Loading editor…</div>}>
                <CodeEditor
                  handleRef={editorRef}
                  documentId={active.uid}
                  value={active.content}
                  diagnostics={diagnostics ?? []}
                  onChange={maker.setContent}
                  onCursorChange={setCursor}
                />
              </Suspense>
            </div>

            <StatusBar
              diagnostics={diagnostics}
              apiTarget={report?.api_target ?? null}
              cursor={cursor}
              expanded={problemsOpen}
              onToggle={() => setProblemsOpen((open) => !open)}
              onJumpToLine={(line, column) => editorRef.current?.revealLine(line, column)}
            />
          </>
        ) : (
          <TemplatePicker templates={maker.templates} onPick={maker.createDraft} />
        )}
      </section>
    </div>
  );
}
