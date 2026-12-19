import React from 'react';
import {
  Gamepad2,
  SlidersHorizontal,
  Zap,
  Bomb,
  Swords,
  Sparkles,
  PanelLeftClose,
  PanelLeft,
  type LucideIcon,
} from 'lucide-react';

export type TabId = 'server' | 'config' | 'plugins' | 'maker' | 'scene' | 'mcp';

interface SidebarProps {
  activeTab: TabId;
  onTabChange: (tab: TabId) => void;
  collapsed: boolean;
  onToggleCollapse: () => void;
}

const NAV_ITEMS: { id: TabId; label: string; icon: LucideIcon }[] = [
  { id: 'server', label: 'Server', icon: Gamepad2 },
  { id: 'config', label: 'Settings', icon: SlidersHorizontal },
  { id: 'plugins', label: 'Plugins', icon: Zap },
  { id: 'maker', label: 'Mod Maker', icon: Bomb },
  { id: 'scene', label: 'Arena', icon: Swords },
  { id: 'mcp', label: 'AI', icon: Sparkles },
];

export const Sidebar: React.FC<SidebarProps> = ({
  activeTab,
  onTabChange,
  collapsed,
  onToggleCollapse,
}) => (
  <aside className={`macos-sidebar ${collapsed ? 'collapsed' : ''}`}>
    <div className="sidebar-window-header" data-tauri-drag-region>
      <div className="sidebar-brand">
        <div className="brand-logo-mark clay" title="BombStation">
          <Bomb size={18} />
        </div>
        {!collapsed && <span className="brand-name">BombStation</span>}
      </div>

      <button
        className="sidebar-collapse-btn"
        onClick={onToggleCollapse}
        title={collapsed ? 'Expand (Ctrl+B)' : 'Collapse (Ctrl+B)'}
        aria-label="Toggle sidebar"
      >
        {collapsed ? <PanelLeft size={16} /> : <PanelLeftClose size={16} />}
      </button>
    </div>

    <nav className="sidebar-nav">
      {NAV_ITEMS.map(({ id, label, icon: Icon }) => (
        <button
          key={id}
          className={`nav-item ${activeTab === id ? 'active' : ''}`}
          onClick={() => onTabChange(id)}
          title={collapsed ? label : undefined}
        >
          <Icon size={18} className="nav-icon" />
          {!collapsed && <span className="nav-item-label">{label}</span>}
        </button>
      ))}
    </nav>
  </aside>
);
