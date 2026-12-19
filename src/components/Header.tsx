import React from 'react';
import { PanelLeft } from 'lucide-react';

interface HeaderProps {
  title: string;
  sidebarCollapsed: boolean;
  onToggleSidebar: () => void;
}

export const Header: React.FC<HeaderProps> = ({ title, sidebarCollapsed, onToggleSidebar }) => (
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
  </header>
);
