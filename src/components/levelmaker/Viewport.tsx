import { useEffect, useRef } from 'react';
import { SceneController, type ControllerHost } from './sceneController';
import type { Brush, Level, Selection, Tool } from './types';

interface ViewportProps {
  level: Level;
  tool: Tool;
  brush: Brush;
  selection: Selection;
  frameToken: number;
  host: Omit<ControllerHost, 'getLevel' | 'getTool' | 'getBrush'>;
}

export function Viewport({ level, tool, brush, selection, frameToken, host }: ViewportProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const controllerRef = useRef<SceneController | null>(null);

  const latest = useRef({ level, tool, brush, host });
  latest.current = { level, tool, brush, host };

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const controller = new SceneController(container, {
      getLevel: () => latest.current.level,
      getTool: () => latest.current.tool,
      getBrush: () => latest.current.brush,
      select: (s) => latest.current.host.select(s),
      checkpoint: () => latest.current.host.checkpoint(),
      update: (fn) => latest.current.host.update(fn),
      placeBlock: (b) => latest.current.host.placeBlock(b),
      placeMarker: (k, at) => latest.current.host.placeMarker(k, at),
      erase: (s) => latest.current.host.erase(s),
    });
    controllerRef.current = controller;
    controller.setLevel(latest.current.level);
    controller.setTool(latest.current.tool);
    controller.frame(latest.current.level);
    return () => {
      controller.dispose();
      controllerRef.current = null;
    };
  }, []);

  useEffect(() => controllerRef.current?.setLevel(level), [level]);
  useEffect(() => controllerRef.current?.setSelection(selection), [selection, level]);
  useEffect(() => controllerRef.current?.setTool(tool), [tool]);
  useEffect(() => {
    if (frameToken > 0) controllerRef.current?.frame(latest.current.level);
  }, [frameToken]);

  return <div className="lm-canvas" ref={containerRef} />;
}
