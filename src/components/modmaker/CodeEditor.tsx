import { useEffect, useImperativeHandle, useRef, useState, type Ref } from 'react';
import Editor from '@monaco-editor/react';
import { MARKER_OWNER, THEME_NAME, monaco } from './monacoSetup';
import type { CursorPosition, Diagnostic } from './types';

export interface CodeEditorHandle {
  revealLine: (line: number, column?: number) => void;
}

interface CodeEditorProps {
  /** Unique per document so each keeps its own undo history. */
  documentId: number;
  value: string;
  diagnostics: Diagnostic[];
  onChange: (value: string) => void;
  onCursorChange: (position: CursorPosition) => void;
  handleRef?: Ref<CodeEditorHandle>;
}

type StandaloneEditor = monaco.editor.IStandaloneCodeEditor;

const SEVERITY: Record<Diagnostic['severity'], monaco.MarkerSeverity> = {
  error: monaco.MarkerSeverity.Error,
  warning: monaco.MarkerSeverity.Warning,
  info: monaco.MarkerSeverity.Info,
};

const EDITOR_OPTIONS: monaco.editor.IStandaloneEditorConstructionOptions = {
  fontSize: 13,
  fontFamily: "'JetBrains Mono Variable', 'JetBrains Mono', Menlo, Monaco, Consolas, monospace",
  lineHeight: 21,
  minimap: { enabled: false },
  automaticLayout: true,
  padding: { top: 16, bottom: 16 },
  scrollBeyondLastLine: false,
  renderLineHighlight: 'line',
  overviewRulerLanes: 0,
  hideCursorInOverviewRuler: true,
  cursorBlinking: 'smooth',
  smoothScrolling: true,
  tabSize: 4,
  guides: { indentation: true },
};

export function CodeEditor({
  documentId,
  value,
  diagnostics,
  onChange,
  onCursorChange,
  handleRef,
}: CodeEditorProps) {
  const [editor, setEditor] = useState<StandaloneEditor | null>(null);
  const cursorListener = useRef(onCursorChange);
  cursorListener.current = onCursorChange;

  useImperativeHandle(
    handleRef,
    () => ({
      revealLine(line, column = 1) {
        if (!editor) return;
        editor.revealLineInCenter(line);
        editor.setPosition({ lineNumber: line, column });
        editor.focus();
      },
    }),
    [editor],
  );

  useEffect(() => {
    if (!editor) return;
    const sub = editor.onDidChangeCursorPosition((e) =>
      cursorListener.current({ line: e.position.lineNumber, column: e.position.column }),
    );
    return () => sub.dispose();
  }, [editor]);

  // Surface line-level diagnostics as editor squiggles.
  useEffect(() => {
    const model = editor?.getModel();
    if (!model) return;
    const markers: monaco.editor.IMarkerData[] = diagnostics.flatMap((d) => {
      if (d.line === undefined) return [];
      const line = Math.min(d.line, model.getLineCount());
      return [
        {
          severity: SEVERITY[d.severity],
          message: d.message,
          startLineNumber: line,
          endLineNumber: line,
          startColumn: model.getLineFirstNonWhitespaceColumn(line) || 1,
          endColumn: model.getLineMaxColumn(line),
        },
      ];
    });
    monaco.editor.setModelMarkers(model, MARKER_OWNER, markers);
  }, [editor, diagnostics, documentId]);

  return (
    <Editor
      height="100%"
      language="python"
      theme={THEME_NAME}
      path={`mod://${documentId}`}
      keepCurrentModel
      value={value}
      onChange={(next) => onChange(next ?? '')}
      onMount={setEditor}
      options={EDITOR_OPTIONS}
      loading={<div className="mm-editor-loading">Loading editor…</div>}
    />
  );
}
