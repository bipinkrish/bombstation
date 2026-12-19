import type { Diagnostic, ModBuffer } from './types';
import type { ValidationReport } from '../../services/api';

export const BLANK_TEMPLATE = `# ba_meta require api 9
from __future__ import annotations

import babase


# ba_meta export babase.Plugin
class MyPlugin(babase.Plugin):
    def on_app_running(self) -> None:
        babase.screenmessage('Hello from my mod!')
`;

export const BLANK_FILENAME = 'my_mod.py';

export function isBufferDirty(buffer: ModBuffer): boolean {
  return buffer.savedContent === null || buffer.content !== buffer.savedContent;
}

/** Turns free text into a safe mod file stem: lowercase letters, digits and underscores. */
export function toFileStem(input: string): string {
  return input
    .toLowerCase()
    .replace(/\.py$/, '')
    .replace(/[^a-z0-9_]+/g, '_')
    .replace(/^_+/, '');
}

/** Final form of a stem once the user is done typing: no dangling separators. */
export function finalizeStem(stem: string): string {
  return toFileStem(stem).replace(/[_-]+$/, '');
}

export function stemOf(filename: string): string {
  return filename.replace(/\.py$/, '');
}

/** Returns `name` if free, otherwise the first of name_2.py, name_3.py… that is. */
export function uniqueFilename(filename: string, taken: Set<string>): string {
  if (!taken.has(filename)) return filename;
  const stem = stemOf(filename);
  for (let n = 2; ; n += 1) {
    const candidate = `${stem}_${n}.py`;
    if (!taken.has(candidate)) return candidate;
  }
}

export function toDiagnostics(report: ValidationReport): Diagnostic[] {
  if (!report.valid && report.syntax_error) {
    const { line, column, message } = report.syntax_error;
    return [{ severity: 'error', message, line, column }];
  }
  return [
    ...report.warnings.map((message): Diagnostic => ({ severity: 'warning', message })),
    ...report.info.map((message): Diagnostic => ({ severity: 'info', message })),
  ];
}

export function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

export const isMac = typeof navigator !== 'undefined' && /mac/i.test(navigator.platform);
export const SAVE_SHORTCUT_LABEL = isMac ? '⌘S' : 'Ctrl+S';
