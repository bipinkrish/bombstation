import { CircleCheck, CircleX, ChevronDown, ChevronUp, LoaderCircle, TriangleAlert } from 'lucide-react';
import type { CursorPosition, Diagnostic } from './types';

interface StatusBarProps {
  /** null while the first validation result is pending. */
  diagnostics: Diagnostic[] | null;
  apiTarget: number | null;
  cursor: CursorPosition;
  expanded: boolean;
  onToggle: () => void;
  onJumpToLine: (line: number, column?: number) => void;
}

type Problem = Diagnostic & { severity: 'error' | 'warning' };

function summarize(diagnostics: Diagnostic[] | null) {
  if (diagnostics === null) {
    return { tone: 'neutral', icon: <LoaderCircle size={14} className="mm-spin" />, label: '' };
  }
  const error = diagnostics.find((d) => d.severity === 'error');
  if (error) {
    return { tone: 'error', icon: <CircleX size={14} />, label: error.line ? `Line ${error.line}` : 'Error' };
  }
  const warnings = diagnostics.filter((d) => d.severity === 'warning').length;
  if (warnings > 0) {
    return { tone: 'warning', icon: <TriangleAlert size={14} />, label: String(warnings) };
  }
  return { tone: 'ok', icon: <CircleCheck size={14} />, label: '' };
}

const PROBLEM_ICON = {
  error: <CircleX size={13} />,
  warning: <TriangleAlert size={13} />,
};

export function StatusBar({
  diagnostics,
  apiTarget,
  cursor,
  expanded,
  onToggle,
  onJumpToLine,
}: StatusBarProps) {
  const status = summarize(diagnostics);
  const problems = (diagnostics ?? []).filter((d): d is Problem => d.severity !== 'info');
  const hasDetails = problems.length > 0;

  return (
    <footer className="mm-status">
      {expanded && hasDetails && (
        <ul className="mm-problems custom-scroll">
          {problems.map((d, i) => (
            <li key={i}>
              <button
                className={`mm-problem ${d.severity}`}
                onClick={() => d.line && onJumpToLine(d.line, d.column)}
                disabled={!d.line}
              >
                {PROBLEM_ICON[d.severity]}
                <span>
                  {d.line ? <span className="mm-problem-line">{d.line}</span> : null}
                  {d.message}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}

      <div className="mm-status-bar">
        <button
          className={`mm-status-summary ${status.tone}`}
          onClick={onToggle}
          disabled={!hasDetails}
          aria-expanded={expanded}
          aria-label="Problems"
        >
          {status.icon}
          {status.label && <span>{status.label}</span>}
          {hasDetails && (expanded ? <ChevronDown size={12} /> : <ChevronUp size={12} />)}
        </button>

        <div className="mm-status-meta mono-text">
          <span>
            {cursor.line}:{cursor.column}
          </span>
          {apiTarget !== null && <span>API {apiTarget}</span>}
        </div>
      </div>
    </footer>
  );
}
