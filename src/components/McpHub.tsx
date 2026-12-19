import React, { useState, useEffect } from 'react';
import { Check, Copy } from 'lucide-react';
import { api, McpStatusResponse } from '../services/api';

export const McpHub: React.FC = () => {
  const [status, setStatus] = useState<McpStatusResponse | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    api.getMcpStatus().then(setStatus).catch(console.error);
  }, []);

  const config = JSON.stringify(
    {
      mcpServers: {
        ballistica: {
          command: 'python3',
          args: [status?.mcp_server_path || 'ballistica_mcp_server.py'],
        },
      },
    },
    null,
    2,
  );

  const copyConfig = () => {
    void navigator.clipboard.writeText(config);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="mcp-view custom-scroll">
      <section className="mcp-section">
        <div className="mcp-section-head">
          <h3 className="card-title">MCP config</h3>
          <button className="macos-secondary-btn mini-btn" onClick={copyConfig}>
            {copied ? <Check size={14} /> : <Copy size={14} />}
            <span>{copied ? 'Copied' : 'Copy'}</span>
          </button>
        </div>
        <pre className="mcp-code mono-text">{config}</pre>
      </section>

      {status && !status.mcp_server_present && (
        <p className="mcp-problem">Server file not found: {status.mcp_server_path}</p>
      )}
      {status && !status.has_api_key && (
        <p className="mcp-problem">
          Missing API key. Add <code>BALLISTICA_API_KEY</code> to <code>.env</code>.
        </p>
      )}

      <section className="mcp-section">
        <h3 className="card-title">Tools</h3>
        <ul className="mcp-tools">
          {status?.tools.map((t) => (
            <li key={t.name}>
              <span className="mcp-tool-name mono-text">{t.name}</span>
              <span className="mcp-tool-desc">{t.description}</span>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
};
