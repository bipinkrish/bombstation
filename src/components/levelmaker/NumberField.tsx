import { useEffect, useState, type KeyboardEvent } from 'react';

interface NumberFieldProps {
  label: string;
  value: number;
  step?: number;
  min?: number;
  max?: number;
  onChange: (value: number) => void;
}

const format = (value: number) => String(Math.round(value * 1000) / 1000);

export function NumberField({ label, value, step = 1, min = -Infinity, max = Infinity, onChange }: NumberFieldProps) {
  const [text, setText] = useState(format(value));

  useEffect(() => setText(format(value)), [value]);

  const commit = (raw: number) => {
    const next = Math.min(max, Math.max(min, raw));
    if (Number.isFinite(next) && next !== value) onChange(next);
    else setText(format(value));
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') commit(parseFloat(text));
    else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
      e.preventDefault();
      e.stopPropagation();
      commit(value + (e.key === 'ArrowUp' ? step : -step));
    } else if (e.key === 'Escape') setText(format(value));
    e.stopPropagation();
  };

  return (
    <label className="lm-field">
      <span>{label}</span>
      <input
        className="macos-input mono-text"
        inputMode="decimal"
        value={text}
        onChange={(e) => setText(e.target.value)}
        onBlur={() => commit(parseFloat(text))}
        onKeyDown={handleKeyDown}
        spellCheck={false}
      />
    </label>
  );
}
