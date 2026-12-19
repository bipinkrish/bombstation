import React, { useState, useEffect, useRef } from 'react';
import { FolderOpen, ExternalLink, Search, Trash2, Play, Square, RotateCw, CornerDownLeft } from 'lucide-react';
import { api, PresetsData, LogEntry, ServerStatus } from '../services/api';
import { useGameInstall } from '../services/useGameInstall';
import { InstallGame } from './InstallGame';

interface ServerOpsProps {
  executable: string;
  setExecutable: (val: string) => void;
  modsPath: string;
  setModsPath: (val: string) => void;
  configPath: string;
  setConfigPath: (val: string) => void;
  serverStatus: ServerStatus;
  onStart: () => void;
  onStop: () => void;
  onRestart: () => void;
  logs: LogEntry[];
  onClearLogs: () => void;
  showToast: (msg: string) => void;
}

interface PathFieldProps {
  label: string;
  value: string;
  placeholder: string;
  onChange: (value: string) => void;
  onBrowse: () => void;
  onOpen?: () => void;
  presets?: { name: string; path: string }[];
}

const PathField: React.FC<PathFieldProps> = ({
  label,
  value,
  placeholder,
  onChange,
  onBrowse,
  onOpen,
  presets = [],
}) => (
  <div className="path-field">
    <span className="path-label">{label}</span>
    <div className="path-control">
      <input
        type="text"
        className="macos-input mono-text"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        spellCheck={false}
      />
      <button className="macos-icon-btn" onClick={onBrowse} title="Browse" aria-label={`Browse ${label}`}>
        <FolderOpen size={15} />
      </button>
      {onOpen && (
        <button className="macos-icon-btn" onClick={onOpen} title="Open folder" aria-label="Open folder">
          <ExternalLink size={15} />
        </button>
      )}
    </div>
    {presets.length > 1 && (
      <div className="preset-strip">
        {presets.map((p) => (
          <button
            key={p.path}
            className={`preset-pill ${value === p.path ? 'selected' : ''}`}
            onClick={() => onChange(p.path)}
          >
            {p.name}
          </button>
        ))}
      </div>
    )}
  </div>
);

function formatUptime(totalSeconds: number): string {
  const s = Math.floor(totalSeconds || 0);
  const pad = (n: number) => n.toString().padStart(2, '0');
  return `${pad(Math.floor(s / 3600))}:${pad(Math.floor((s % 3600) / 60))}:${pad(s % 60)}`;
}

export const ServerOps: React.FC<ServerOpsProps> = ({
  executable,
  setExecutable,
  modsPath,
  setModsPath,
  configPath,
  setConfigPath,
  serverStatus,
  onStart,
  onStop,
  onRestart,
  logs,
  onClearLogs,
  showToast,
}) => {
  const [presets, setPresets] = useState<PresetsData>({ executables: [], plugin_targets: [], configs: [] });
  const [filterText, setFilterText] = useState('');
  const [autoScroll, setAutoScroll] = useState(true);
  const [commandInput, setCommandInput] = useState('');
  const terminalEndRef = useRef<HTMLDivElement>(null);

  const refreshPresets = () => api.getPresets().then(setPresets).catch(console.error);

  const install = useGameInstall((done) => {
    setExecutable(done.server_path);
    void refreshPresets();
    showToast('Game installed');
  });
  const needsInstall =
    install.status !== null &&
    !install.status.server_installed &&
    (!executable || executable === install.status.server_path);

  useEffect(() => {
    void refreshPresets();
  }, []);

  useEffect(() => {
    if (autoScroll) terminalEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [logs, autoScroll]);

  const browse = async (kind: 'file' | 'directory', prompt: string, apply: (path: string) => void) => {
    const chosen = await api.browsePath(kind, prompt);
    if (chosen) apply(chosen);
  };

  const handleSendCommand = async () => {
    const cmd = commandInput.trim();
    if (!cmd) return;
    setCommandInput('');
    try {
      const res = await api.sendCommand(cmd);
      if (!res.success) showToast(res.message);
    } catch (err: any) {
      showToast(err.message);
    }
  };

  const filteredLogs = logs.filter(
    (l) => !filterText || l.text.toLowerCase().includes(filterText.toLowerCase()),
  );

  return (
    <div className="server-ops">
      <section className="server-paths">
        <PathField
          label="Server"
          value={executable}
          placeholder="bombsquad_server"
          onChange={setExecutable}
          onBrowse={() => browse('file', 'Select server executable', setExecutable)}
          presets={presets.executables}
        />
        <PathField
          label="Mods"
          value={modsPath}
          placeholder="Mods folder"
          onChange={setModsPath}
          onBrowse={() => browse('directory', 'Select mods folder', setModsPath)}
          onOpen={() => modsPath && api.openFolder(modsPath)}
          presets={presets.plugin_targets}
        />
        <PathField
          label="Config"
          value={configPath}
          placeholder="config.toml"
          onChange={setConfigPath}
          onBrowse={() => browse('file', 'Select config.toml', setConfigPath)}
          presets={presets.configs}
        />
      </section>

      <section className="server-console">
        <div className="console-bar">
          <div className="console-run">
            {serverStatus.running ? (
              <>
                <button className="macos-btn macos-btn-danger" onClick={onStop}>
                  <Square size={13} fill="currentColor" />
                  <span>Stop</span>
                </button>
                <button className="macos-btn-icon" onClick={onRestart} title="Restart" aria-label="Restart server">
                  <RotateCw size={15} />
                </button>
                <span className="console-uptime">{formatUptime(serverStatus.uptime_seconds)}</span>
              </>
            ) : (
              <button className="macos-btn macos-btn-primary" onClick={onStart}>
                <Play size={13} fill="currentColor" />
                <span>Start</span>
              </button>
            )}
          </div>

          <div className="console-tools">
            <label className="search-field">
              <Search size={14} />
              <input
                type="text"
                placeholder="Filter"
                value={filterText}
                onChange={(e) => setFilterText(e.target.value)}
              />
            </label>
            <label className="console-check" title="Follow new output">
              <input type="checkbox" checked={autoScroll} onChange={(e) => setAutoScroll(e.target.checked)} />
              <span>Follow</span>
            </label>
            <button className="macos-icon-btn" onClick={onClearLogs} title="Clear" aria-label="Clear log">
              <Trash2 size={14} />
            </button>
          </div>
        </div>

        <div className="console-view custom-scroll">
          {needsInstall && filteredLogs.length === 0 && (
            <div className="console-view-empty">
              <InstallGame install={install} />
            </div>
          )}
          {filteredLogs.map((item) => (
            <div key={item.id} className={`log-line ${item.severity}`}>
              <span className="log-time">{item.timestamp}</span>
              <span className="log-text">{item.text}</span>
            </div>
          ))}
          <div ref={terminalEndRef} />
        </div>

        <div className="console-repl">
          <input
            type="text"
            className="macos-input mono-text"
            placeholder="Command"
            value={commandInput}
            onChange={(e) => setCommandInput(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && handleSendCommand()}
            spellCheck={false}
          />
          <button
            className="macos-icon-btn"
            onClick={handleSendCommand}
            disabled={!commandInput.trim()}
            title="Run"
            aria-label="Run command"
          >
            <CornerDownLeft size={15} />
          </button>
        </div>
      </section>
    </div>
  );
};
