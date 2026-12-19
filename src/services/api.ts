import type { Block, Level, Marker } from '../components/levelmaker/types';
/**
 * src/services/api.ts — Typed REST Client for BombStation Backend
 */

const API_BASE = 'http://127.0.0.1:8080';

export class ApiError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
    this.name = 'ApiError';
  }
}

/** JSON request that rejects with the server's own error message on non-2xx responses. */
async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, init);
  let body: unknown = null;
  try {
    body = await res.json();
  } catch {
    // Non-JSON body; fall through to the status-based message.
  }
  if (!res.ok) {
    const detail = body as { error?: string; message?: string } | null;
    throw new ApiError(detail?.error ?? detail?.message ?? `Request failed (${res.status})`, res.status);
  }
  return body as T;
}

function postJson<T>(path: string, payload: unknown): Promise<T> {
  return request<T>(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
}

export interface ServerStatus {
  running: boolean;
  pid: number | null;
  uptime_seconds: number;
  executable_path: string;
  config_path: string;
  plugins_path: string;
  total_logs: number;
}

export interface PresetsData {
  executables: { name: string; path: string }[];
  plugin_targets: { name: string; path: string; exists: boolean; recommended: boolean }[];
  configs: { name: string; path: string }[];
}

export interface LogEntry {
  id: number;
  timestamp: string;
  severity: 'info' | 'warn' | 'error' | 'success' | 'system' | 'stdin';
  text: string;
}

export interface PluginItem {
  filename: string;
  name: string;
  description: string;
  api_target: number;
  is_installed: boolean;
}

export interface CustomPluginItem {
  name: string;
  path: string;
  size: number;
  modified: number;
}

export interface PluginsResponse {
  target_directory: string;
  plugins: PluginItem[];
  custom_plugins: CustomPluginItem[];
}

export interface StudioTemplate {
  id: string;
  name: string;
  description: string;
  filename: string;
  code: string;
}

export interface LevelExportResult {
  name: string;
  slug: string;
  path: string;
  files: string[];
}

export interface GameStatus {
  found: boolean;
  directory: string;
  maps: { id: string; label: string; start: boolean }[];
  characters: string[];
  cache_searched: string[];
}

export interface GameInstallStatus {
  server_installed: boolean;
  game_installed: boolean;
  game_available: boolean;
  art_ready: boolean;
  server_path: string;
  job: {
    running: boolean;
    step: string;
    percent: number;
    error: string | null;
    done: boolean;
    notes: string[];
  };
}

export interface GameCharacter {
  parts: Record<string, GameMesh>;
  texture: string | null;
  mask: string | null;
}

export interface GamePiece extends GameMesh {
  id: string;
  label: string;
  category: 'platform' | 'pillar' | 'block';
  atlas: string;
  /** Native width, height and depth. */
  size: [number, number, number];
}

export interface GameMesh {
  positions: number[];
  normals: number[];
  uvs: number[];
  indices: number[];
}

export interface StudioFile {
  name: string;
  path: string;
  size: number;
  modified: number;
  api: number | null;
}

export interface StudioFileList {
  directory: string;
  files: StudioFile[];
}

export interface StudioSaveResult {
  success: boolean;
  filename: string;
  path: string;
}

export interface ExportManifest {
  package_zip: string;
  package_size_bytes: number;
}

export interface ValidationReport {
  valid: boolean;
  syntax_error?: {
    line: number;
    column: number;
    message: string;
    text: string;
  };
  api_target?: number;
  warnings: string[];
  info: string[];
  classes: { name: string; line: number; bases: string[] }[];
}

export interface McpStatusResponse {
  mcp_server_present: boolean;
  mcp_server_path: string;
  has_api_key: boolean;
  env_file_exists: boolean;
  tools: { name: string; description: string }[];
}

export const api = {
  async getStatus(): Promise<ServerStatus> {
    const res = await fetch(`${API_BASE}/api/status`);
    return res.json();
  },

  async getPresets(): Promise<PresetsData> {
    const res = await fetch(`${API_BASE}/api/presets`);
    return res.json();
  },

  async browsePath(type: 'file' | 'directory', prompt: string): Promise<string | null> {
    const res = await fetch(`${API_BASE}/api/browse?type=${type}&prompt=${encodeURIComponent(prompt)}`);
    const data = await res.json();
    return data.path;
  },

  async getConfig(path?: string): Promise<{ path: string; raw: string; config: any }> {
    const query = path ? `?path=${encodeURIComponent(path)}` : '';
    const res = await fetch(`${API_BASE}/api/config${query}`);
    return res.json();
  },

  async saveConfig(payload: { path: string; raw?: string; config?: any }): Promise<any> {
    const res = await fetch(`${API_BASE}/api/config`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    return res.json();
  },

  async getPlugins(target?: string): Promise<PluginsResponse> {
    const query = target ? `?target=${encodeURIComponent(target)}` : '';
    const res = await fetch(`${API_BASE}/api/plugins${query}`);
    return res.json();
  },

  async installPlugin(plugin: string, target: string, all: boolean = false): Promise<any> {
    const res = await fetch(`${API_BASE}/api/plugins/install`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ plugin, target, all }),
    });
    return res.json();
  },

  async uninstallPlugin(plugin: string, target: string): Promise<any> {
    const res = await fetch(`${API_BASE}/api/plugins/uninstall`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ plugin, target }),
    });
    return res.json();
  },

  async openFolder(path: string): Promise<any> {
    const res = await fetch(`${API_BASE}/api/plugins/open-folder`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ path }),
    });
    return res.json();
  },

  async startServer(executable: string, config: string, plugins_path: string): Promise<any> {
    const res = await fetch(`${API_BASE}/api/server/start`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ executable, config, plugins_path }),
    });
    return res.json();
  },

  async stopServer(): Promise<any> {
    const res = await fetch(`${API_BASE}/api/server/stop`, { method: 'POST' });
    return res.json();
  },

  async restartServer(executable: string, config: string, plugins_path: string): Promise<any> {
    const res = await fetch(`${API_BASE}/api/server/restart`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ executable, config, plugins_path }),
    });
    return res.json();
  },

  async getLogs(sinceId: number = 0): Promise<{ logs: LogEntry[]; total: number; running: boolean }> {
    const res = await fetch(`${API_BASE}/api/server/logs?since=${sinceId}`);
    return res.json();
  },

  async sendCommand(command: string): Promise<any> {
    const res = await fetch(`${API_BASE}/api/server/command`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ command }),
    });
    return res.json();
  },

  getTemplates(): Promise<{ templates: StudioTemplate[] }> {
    return request('/api/studio/templates');
  },

  getStudioFiles(dir?: string): Promise<StudioFileList> {
    const query = dir ? `?dir=${encodeURIComponent(dir)}` : '';
    return request(`/api/studio/files${query}`);
  },

  loadStudioFile(path: string): Promise<{ filename: string; path: string; content: string }> {
    return postJson('/api/studio/load', { path });
  },

  saveStudioFile(directory: string, filename: string, content: string): Promise<StudioSaveResult> {
    return postJson('/api/studio/save', { path: directory, filename, content });
  },

  validateCode(code: string): Promise<ValidationReport> {
    return postJson('/api/studio/validate', { code });
  },

  exportMod(source: string, deploy: boolean = false): Promise<{ success: boolean; manifest: ExportManifest }> {
    return postJson('/api/studio/export', { source, deploy });
  },

  async getGameInstall(): Promise<GameInstallStatus> {
    return request('/api/game/install');
  },

  async startGameInstall(): Promise<GameInstallStatus> {
    return request('/api/game/install', { method: 'POST' });
  },

  async launchGame(): Promise<{ success: boolean; message: string }> {
    return request('/api/game/launch', { method: 'POST' });
  },

  async detectGameDir(): Promise<string | null> {
    return (await request<{ path: string | null }>('/api/game/detect')).path;
  },

  async getGameStatus(dir: string): Promise<GameStatus> {
    return request(`/api/game/status?dir=${encodeURIComponent(dir)}`);
  },

  async getGameMesh(dir: string, map: string): Promise<GameMesh> {
    return request(`/api/game/mesh?dir=${encodeURIComponent(dir)}&map=${encodeURIComponent(map)}`);
  },

  async getGameCharacter(dir: string, name: string): Promise<GameCharacter> {
    return request(`/api/game/character?dir=${encodeURIComponent(dir)}&name=${encodeURIComponent(name)}`);
  },

  async getGameAtlas(dir: string, name: string): Promise<ArrayBuffer | null> {
    const res = await fetch(`${API_BASE}/api/game/texture?dir=${encodeURIComponent(dir)}&name=${encodeURIComponent(name)}`);
    return res.ok ? res.arrayBuffer() : null;
  },

  async getGameStart(dir: string, map: string): Promise<Omit<Level, 'blocks' | 'markers'> & { blocks: Omit<Block, 'id'>[]; markers: Omit<Marker, 'id'>[] }> {
    return request(`/api/game/start?dir=${encodeURIComponent(dir)}&map=${encodeURIComponent(map)}`);
  },

  async getGamePieces(dir: string): Promise<GamePiece[]> {
    return request(`/api/game/pieces?dir=${encodeURIComponent(dir)}`);
  },

  async getGameProps(dir: string): Promise<Record<string, { mesh: GameMesh; texture: string | null }>> {
    return request(`/api/game/props?dir=${encodeURIComponent(dir)}`);
  },

  async getGameTexture(dir: string, map: string): Promise<ArrayBuffer | null> {
    const res = await fetch(`${API_BASE}/api/game/texture?dir=${encodeURIComponent(dir)}&map=${encodeURIComponent(map)}`);
    return res.ok ? res.arrayBuffer() : null;
  },

  async exportLevel(level: unknown, target: string, gameDir = ''): Promise<LevelExportResult> {
    return postJson('/api/level/export', { level, target, gameDir });
  },

  async getMcpStatus(): Promise<McpStatusResponse> {
    const res = await fetch(`${API_BASE}/api/mcp/status`);
    return res.json();
  }
};
