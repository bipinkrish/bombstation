/**
 * Bundles Monaco with the app instead of fetching it from a CDN, so the editor
 * works offline inside the desktop shell. Only the Python language is included.
 */
import { loader } from '@monaco-editor/react';
import * as monaco from 'monaco-editor/esm/vs/editor/editor.api';
import 'monaco-editor/esm/vs/editor/edcore.main';
import 'monaco-editor/esm/vs/basic-languages/python/python.contribution';
import EditorWorker from 'monaco-editor/esm/vs/editor/editor.worker?worker';

export const THEME_NAME = 'bombstation';
export const MARKER_OWNER = 'bombstation';

self.MonacoEnvironment = {
  getWorker: () => new EditorWorker(),
};

monaco.editor.defineTheme(THEME_NAME, {
  base: 'vs-dark',
  inherit: true,
  rules: [
    { token: '', foreground: 'ece7f5' },
    { token: 'comment', foreground: '7d7693', fontStyle: 'italic' },
    { token: 'keyword', foreground: '8edd8e' },
    { token: 'string', foreground: 'e6b878' },
    { token: 'string.escape', foreground: 'f2c21a' },
    { token: 'number', foreground: '6fb2f2' },
    { token: 'type', foreground: 'f0a08a' },
    { token: 'identifier', foreground: 'ece7f5' },
    { token: 'delimiter', foreground: 'a79fbd' },
    { token: 'tag', foreground: 'f2c21a' },
  ],
  colors: {
    'editor.background': '#211e2b',
    'editor.foreground': '#ece7f5',
    'editor.lineHighlightBackground': '#ffffff0a',
    'editor.lineHighlightBorder': '#00000000',
    'editor.selectionBackground': '#5b46b077',
    'editor.inactiveSelectionBackground': '#5b46b044',
    'editorCursor.foreground': '#f1ecdf',
    'editorLineNumber.foreground': '#6a647f',
    'editorLineNumber.activeForeground': '#cbc4d8',
    'editorIndentGuide.background1': '#ffffff10',
    'editorIndentGuide.activeBackground1': '#ffffff22',
    'editorGutter.background': '#211e2b',
    'editorWidget.background': '#433d54',
    'editorWidget.border': '#00000055',
    'editorSuggestWidget.background': '#433d54',
    'editorSuggestWidget.border': '#00000055',
    'editorSuggestWidget.selectedBackground': '#5b46b0',
    'scrollbarSlider.background': '#ffffff22',
    'scrollbarSlider.hoverBackground': '#ffffff3a',
    'scrollbarSlider.activeBackground': '#ffffff3a',
    'editorError.foreground': '#f0745c',
    'editorWarning.foreground': '#f2c21a',
  },
});

loader.config({ monaco });

export { monaco };
