import React from 'react';
import { PanelLeft } from 'lucide-react';
import type { NavView, ViewId } from '../navigation';

interface HeaderProps {
  title: string;
  views: NavView[];
  activeView: ViewId;
  onViewChange: (view: ViewId) => void;
  sidebarCollapsed: boolean;
  onToggleSidebar: () => void;
}

export const Header: React.FC<HeaderProps> = ({
  title,
  views,
  activeView,
  onViewChange,
  sidebarCollapsed,
  onToggleSidebar,
}) => (
  <header className="macos-header" data-tauri-drag-region>
    {sidebarCollapsed && (
      <button
        className="header-sidebar-toggle"
        onClick={onToggleSidebar}
        title="Expand (Ctrl+B)"
        aria-label="Expand sidebar"
      >
        <PanelLeft size={16} />
      </button>
    )}
    <span className="active-view-name">{title}</span>

    <nav className="segmented-control" aria-label={title}>
      {views.map(({ id, label, icon: Icon }) => (
        <button
          key={id}
          className={`segmented-tab ${activeView === id ? 'active' : ''}`}
          onClick={() => onViewChange(id)}
        >
          <Icon size={14} />
          <span>{label}</span>
        </button>
      ))}
    </nav>
  </header>
);
