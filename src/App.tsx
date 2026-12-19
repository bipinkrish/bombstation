import { useState, useEffect, useCallback } from 'react';
import { Sidebar } from './components/Sidebar';
import { groupOf, type GroupId, type ViewId } from './navigation';
import { Header } from './components/Header';
import { ServerOps } from './components/ServerOps';
import { ConfigStudio } from './components/ConfigStudio';
import { PluginsManager } from './components/PluginsManager';
import { ModMaker } from './components/modmaker/ModMaker';
import type { OpenRequest } from './components/modmaker/types';
import { LevelMaker } from './components/levelmaker/LevelMaker';
import { McpHub } from './components/McpHub';
import { api, ServerStatus, LogEntry } from './services/api';
import './App.css';

interface Toast {
  id: number;
  message: string;
}

export function App() {
  const [activeView, setActiveView] = useState<ViewId>('plugins');
  const [lastView, setLastView] = useState<Record<GroupId, ViewId>>({
    server: 'console',
    mods: 'plugins',
  });
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [serverStatus, setServerStatus] = useState<ServerStatus>({
    running: false,
    pid: null,
    uptime_seconds: 0,
    executable_path: '',
    config_path: '',
    plugins_path: '',
    total_logs: 0,
  });

  const [executable, setExecutable] = useState('');
  const [modsPath, setModsPath] = useState('');
  const [configPath, setConfigPath] = useState('');
  const [logs, setLogs] = useState<LogEntry[]>([]);
  const [lastLogId, setLastLogId] = useState(0);
  const [makerRequest, setMakerRequest] = useState<OpenRequest | null>(null);
  const [makerVisited, setMakerVisited] = useState(false);
  const [levelsVisited, setLevelsVisited] = useState(false);
  const [toasts, setToasts] = useState<Toast[]>([]);

  const showToast = useCallback((message: string) => {
    const id = Date.now() + Math.random();
    setToasts((prev) => [...prev, { id, message }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 2800);
  }, []);

  const showView = (view: ViewId) => {
    if (view === 'code') setMakerVisited(true);
    if (view === 'levels') setLevelsVisited(true);
    setActiveView(view);
    setLastView((prev) => ({ ...prev, [groupOf(view).id]: view }));
  };

  const group = groupOf(activeView);

  // Keyboard shortcut listener for sidebar toggle (Cmd+B / Ctrl+B)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'b') {
        e.preventDefault();
        setSidebarCollapsed((prev) => !prev);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  // Initial load
  useEffect(() => {
    api.getStatus().then((st) => {
      setServerStatus(st);
      if (st.executable_path) setExecutable(st.executable_path);
      if (st.config_path) setConfigPath(st.config_path);
      if (st.plugins_path) setModsPath(st.plugins_path);
    }).catch(console.error);

    api.getPresets().then((res) => {
      if (!executable && res.executables.length > 0) setExecutable(res.executables[0].path);
      if (!configPath && res.configs.length > 0) setConfigPath(res.configs[0].path);
      if (!modsPath && res.plugin_targets.length > 0) {
        const rec = res.plugin_targets.find((t) => t.recommended) || res.plugin_targets[0];
        setModsPath(rec.path);
      }
    }).catch(console.error);
  }, []);

  // Polling loop for status and logs
  useEffect(() => {
    const timer = setInterval(async () => {
      try {
        const logData = await api.getLogs(lastLogId);
        if (logData.logs && logData.logs.length > 0) {
          setLogs((prev) => [...prev, ...logData.logs].slice(-500));
          setLastLogId(logData.logs[logData.logs.length - 1].id);
        }

        const st = await api.getStatus();
        setServerStatus(st);
      } catch (err) {
        // Backend connecting
      }
    }, 1000);

    return () => clearInterval(timer);
  }, [lastLogId]);

  const handleStartServer = async () => {
    if (!executable) {
      showToast('Choose a server executable first');
      return;
    }
    try {
      const res = await api.startServer(executable, configPath, modsPath);
      if (res.success) {
        showToast('Server started');
        setServerStatus(res.status);
      } else {
        showToast(res.message);
      }
    } catch (err: any) {
      showToast(err.message);
    }
  };

  const handleStopServer = async () => {
    try {
      const res = await api.stopServer();
      showToast(res.message || 'Server stopped');
      setServerStatus(res.status);
    } catch (err: any) {
      showToast(err.message);
    }
  };

  const handleRestartServer = async () => {
    try {
      const res = await api.restartServer(executable, configPath, modsPath);
      if (res.success) {
        showToast('Server restarted');
        setServerStatus(res.status);
      } else {
        showToast(res.message);
      }
    } catch (err: any) {
      showToast(err.message);
    }
  };

  return (
    <div className="macos-app-container">
      <Sidebar
        activeGroup={group.id}
        onGroupChange={(id) => showView(lastView[id])}
        collapsed={sidebarCollapsed}
        onToggleCollapse={() => setSidebarCollapsed((prev) => !prev)}
      />

      <div className="macos-main-area">
        <Header
          title={group.label}
          views={group.views}
          activeView={activeView}
          onViewChange={showView}
          sidebarCollapsed={sidebarCollapsed}
          onToggleSidebar={() => setSidebarCollapsed((prev) => !prev)}
        />

        <main className="macos-content-viewport">
          {activeView === 'console' && (
            <ServerOps
              executable={executable}
              setExecutable={setExecutable}
              modsPath={modsPath}
              setModsPath={setModsPath}
              configPath={configPath}
              setConfigPath={setConfigPath}
              serverStatus={serverStatus}
              onStart={handleStartServer}
              onStop={handleStopServer}
              onRestart={handleRestartServer}
              logs={logs}
              onClearLogs={() => setLogs([])}
              showToast={showToast}
            />
          )}

          {activeView === 'settings' && (
            <ConfigStudio configPath={configPath} showToast={showToast} />
          )}

          {activeView === 'plugins' && (
            <PluginsManager
              modsPath={modsPath}
              onEditPlugin={(name) => {
                setMakerRequest({ name });
                showView('code');
              }}
              showToast={showToast}
            />
          )}

          {activeView === 'ai' && <McpHub />}
          {levelsVisited && (
            <div className="tab-pane" hidden={activeView !== 'levels'}>
              <LevelMaker modsPath={modsPath} active={activeView === 'levels'} showToast={showToast} />
            </div>
          )}
          {makerVisited && (
            <div className="tab-pane" hidden={activeView !== 'code'}>
              <ModMaker modsPath={modsPath} openRequest={makerRequest} showToast={showToast} />
            </div>
          )}
        </main>
      </div>

      <div className="macos-toast-stack">
        {toasts.map((t) => (
          <div key={t.id} className="macos-toast-item">
            <span className="toast-dot" />
            <span className="toast-msg">{t.message}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

export default App;
