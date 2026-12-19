import type { ValidationReport } from '../../services/api';

/** An editable document: either a mod on disk or a draft that has never been saved. */
export interface ModBuffer {
  /** Stable identity for the lifetime of the session (survives save/rename). */
  uid: number;
  /** Absolute path once the mod exists on disk; null for drafts. */
  path: string | null;
  /** Directory the mod is (or will be) saved to. */
  directory: string;
  /** File name including the .py extension. */
  name: string;
  content: string;
  /** Content as last written to disk; null for drafts. */
  savedContent: string | null;
}

export type DiagnosticSeverity = 'error' | 'warning' | 'info';

export interface Diagnostic {
  severity: DiagnosticSeverity;
  message: string;
  line?: number;
  column?: number;
}

/** A validation result tagged with the buffer it was computed for. */
export interface BufferReport {
  uid: number;
  report: ValidationReport;
}

export interface CursorPosition {
  line: number;
  column: number;
}

export interface OpenRequest {
  name: string;
}
