import { useEffect, useRef } from 'react';
import { assetDrag } from './assetDrag';
import type { CharacterData } from './character';
import { SceneController, type BackdropData, type ControllerHost, type AtlasData, type PieceData, type PropsData, type ThumbnailMap } from './sceneController';
import type { Brush, Level, Selection, Tool } from './types';

interface ViewportProps {
  level: Level;
  tool: Tool;
  brush: Brush;
  selection: Selection;
  frameToken: number;
  backdrop: BackdropData | null;
  props: PropsData | null;
  character: CharacterData | null;
  atlases: AtlasData | null;
  pieces: PieceData[] | null;
  onThumbnails: (thumbnails: ThumbnailMap) => void;
  host: Omit<ControllerHost, 'getLevel' | 'getTool' | 'getBrush'>;
}

export function Viewport({ level, tool, brush, selection, frameToken, backdrop, props, character, atlases, pieces, onThumbnails, host }: ViewportProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const controllerRef = useRef<SceneController | null>(null);

  const latest = useRef({ level, tool, brush, host, backdrop, props, character, atlases, pieces });
  latest.current = { level, tool, brush, host, backdrop, props, character, atlases, pieces };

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
      placeMarker: (k, at, opts) => latest.current.host.placeMarker(k, at, opts),
      erase: (s) => latest.current.host.erase(s),
    });
    controllerRef.current = controller;
    controller.setLevel(latest.current.level);
    controller.setTool(latest.current.tool);
    controller.setBackdrop(latest.current.backdrop);
    controller.setProps(latest.current.props);
    controller.setCharacter(latest.current.character);
    controller.setAtlases(latest.current.atlases);
    controller.setPieces(latest.current.pieces);
    controller.frame(latest.current.level);
    return () => {
      controller.dispose();
      controllerRef.current = null;
    };
  }, []);

  useEffect(() => controllerRef.current?.setLevel(level), [level]);
  useEffect(() => controllerRef.current?.setSelection(selection), [selection, level]);
  useEffect(() => controllerRef.current?.setTool(tool), [tool]);
  useEffect(() => controllerRef.current?.setBackdrop(backdrop), [backdrop]);
  useEffect(() => controllerRef.current?.setProps(props), [props]);
  useEffect(() => controllerRef.current?.setCharacter(character), [character]);
  useEffect(() => controllerRef.current?.setAtlases(atlases), [atlases]);
  useEffect(() => controllerRef.current?.setPieces(pieces), [pieces]);
  const thumbsRef = useRef(onThumbnails);
  thumbsRef.current = onThumbnails;
  useEffect(() => {
    const timer = window.setTimeout(() => {
      const controller = controllerRef.current;
      if (controller) thumbsRef.current(controller.thumbnails());
    }, 250);
    return () => window.clearTimeout(timer);
  }, [props, character, atlases, pieces]);

  useEffect(() => {
    if (frameToken > 0) controllerRef.current?.frame(latest.current.level);
  }, [frameToken]);

  return (
    <div
      className="lm-canvas"
      ref={containerRef}
      onDragOver={(e) => {
        const asset = assetDrag.current;
        if (!asset) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = 'copy';
        controllerRef.current?.previewAsset(asset, e.clientX, e.clientY);
      }}
      onDragLeave={() => controllerRef.current?.clearPreview()}
      onDrop={(e) => {
        const asset = assetDrag.current;
        if (!asset) return;
        e.preventDefault();
        controllerRef.current?.dropAsset(asset, e.clientX, e.clientY);
        assetDrag.end();
      }}
    />
  );
}
