import React, { useState, useEffect, useMemo } from 'react';
import { FolderOpen, Download, Trash2, Code2, Search } from 'lucide-react';
import { api, PluginsResponse } from '../services/api';

interface PluginsManagerProps {
  modsPath: string;
  onEditPlugin: (filename: string) => void;
  showToast: (msg: string) => void;
}

interface PluginRow {
  filename: string;
  name: string;
  apiTarget: number | null;
  installed: boolean;
}

type Filter = 'all' | 'installed';

export const PluginsManager: React.FC<PluginsManagerProps> = ({
  modsPath,
  onEditPlugin,
  showToast,
}) => {
  const [data, setData] = useState<PluginsResponse>({
    target_directory: modsPath,
    plugins: [],
    custom_plugins: [],
  });
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<Filter>('all');

  const load = async () => {
    try {
      setData(await api.getPlugins(modsPath));
    } catch (err: any) {
      showToast(err.message);
    }
  };

  useEffect(() => {
    void load();
  }, [modsPath]);

  const rows = useMemo<PluginRow[]>(() => {
    const curated = data.plugins.map((p) => ({
      filename: p.filename,
      name: p.name,
      apiTarget: p.api_target,
      installed: p.is_installed,
    }));
    const custom = data.custom_plugins.map((c) => ({
      filename: c.name,
      name: c.name,
      apiTarget: null,
      installed: true,
    }));
    return [...curated, ...custom];
  }, [data]);

  const visible = rows.filter(
    (r) =>
      (filter === 'all' || r.installed) &&
      `${r.name} ${r.filename}`.toLowerCase().includes(query.toLowerCase()),
  );

  const run = async (action: () => Promise<{ success?: boolean; error?: string }>, done: string) => {
    try {
      const res = await action();
      if (res.success === false) throw new Error(res.error);
      showToast(done);
      await load();
    } catch (err: any) {
      showToast(err.message);
    }
  };

  return (
    <div className="plugins-view">
      <div className="plugins-toolbar">
        <label className="search-field">
          <Search size={14} />
          <input
            type="text"
            placeholder="Search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </label>

        <div className="segmented-control">
          {(['all', 'installed'] as Filter[]).map((f) => (
            <button
              key={f}
              className={`segmented-tab ${filter === f ? 'active' : ''}`}
              onClick={() => setFilter(f)}
            >
              {f === 'all' ? 'All' : 'Installed'}
            </button>
          ))}
        </div>

        <div className="plugins-toolbar-actions">
          <button className="macos-icon-btn" onClick={() => api.openFolder(modsPath)} title="Open folder" aria-label="Open folder">
            <FolderOpen size={15} />
          </button>
          <button
            className="macos-btn macos-btn-primary"
            onClick={() => run(() => api.installPlugin('', modsPath, true), 'Installed all')}
          >
            <Download size={14} />
            <span>Install all</span>
          </button>
        </div>
      </div>

      <div className="plugin-list custom-scroll">
        {visible.map((row) => (
          <div key={row.filename} className="plugin-row">
            <span className="plugin-name">{row.name}</span>
            {row.apiTarget !== null && row.apiTarget !== 9 && (
              <span className="macos-badge warning">API {row.apiTarget}</span>
            )}

            <div className="plugin-actions">
              {row.installed ? (
                <>
                  <button className="macos-action-chip" onClick={() => onEditPlugin(row.filename)}>
                    <Code2 size={14} />
                    <span>Edit</span>
                  </button>
                  <button
                    className="macos-icon-btn macos-btn-danger"
                    onClick={() => run(() => api.uninstallPlugin(row.filename, modsPath), 'Removed')}
                    title="Remove"
                    aria-label={`Remove ${row.name}`}
                  >
                    <Trash2 size={14} />
                  </button>
                </>
              ) : (
                <button
                  className="macos-action-chip macos-btn-primary"
                  onClick={() => run(() => api.installPlugin(row.filename, modsPath), 'Installed')}
                >
                  <Download size={14} />
                  <span>Install</span>
                </button>
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};
