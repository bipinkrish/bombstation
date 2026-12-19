import React from 'react';
import { Bomb, PanelLeftClose, PanelLeft } from 'lucide-react';
import { GROUPS, type GroupId } from '../navigation';

interface SidebarProps {
  activeGroup: GroupId;
  onGroupChange: (group: GroupId) => void;
  collapsed: boolean;
  onToggleCollapse: () => void;
}

export const Sidebar: React.FC<SidebarProps> = ({
  activeGroup,
  onGroupChange,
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
      {GROUPS.map(({ id, label, icon: Icon }) => (
        <button
          key={id}
          className={`nav-item ${activeGroup === id ? 'active' : ''}`}
          onClick={() => onGroupChange(id)}
          title={collapsed ? label : undefined}
        >
          <Icon size={18} className="nav-icon" />
          {!collapsed && <span className="nav-item-label">{label}</span>}
        </button>
      ))}
    </nav>
  </aside>
);
