import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { api } from '../../services/api';
import { LEGACY_MODES, inferMode } from './modes';
import { DIRS, autoFill, clampCoord, findProblems, newId, ridersOf, turnPatch, withMode } from './ops';
import { createLevel, type PresetId } from './presets';
import type { Block, Brush, CustomPowerup, Level, Marker, MarkerKind, Mode, Selection, ThemeId, Tool, Team } from './types';

const STORAGE_KEY = 'bombstation.level.v1';
const HISTORY_LIMIT = 100;

interface History {
  past: Level[];
  present: Level;
  future: Level[];
}

interface Options {
  modsPath: string;
  gameDir: string;
  notify: (message: string) => void;
}

function loadSaved(): Level {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Level;
      if (Array.isArray(parsed.blocks) && Array.isArray(parsed.markers) && typeof parsed.name === 'string') {
        const legacy = LEGACY_MODES[parsed.mode as string];
        return {
          ...parsed,
          mode: legacy ?? parsed.mode ?? inferMode(parsed.markers),
          ice: parsed.ice ?? parsed.mode === ('hockey' as string),
          powerups: parsed.powerups ?? [],
        };
      }
    }
  } catch {
    // Fall through to a fresh level.
  }
  return createLevel('arena');
}

function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

export function useLevelMaker({ modsPath, gameDir, notify }: Options) {
  const [history, setHistory] = useState<History>(() => ({ past: [], present: loadSaved(), future: [] }));
  const [tool, setToolState] = useState<Tool>('select');
  const [selection, setSelection] = useState<Selection>(null);
  const [brush, setBrush] = useState<Brush>({ h: 1, mat: 0, dir: '-z', piece: null, team: 'auto', power: 'cycle' });
  const [installing, setInstalling] = useState(false);
  const [frameToken, setFrameToken] = useState(0);

  const level = history.present;
  const pendingCheckpoint = useRef(false);
  const notifyRef = useRef(notify);
  notifyRef.current = notify;

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(level));
    } catch {
      // Storage full or unavailable; the level just won't survive a reload.
    }
  }, [level]);

  const problems = useMemo(() => findProblems(level), [level]);
  const canInstall = !installing && !problems.some((p) => p.severity === 'error');

  /** Apply a change as one undo step. */
  const commit = useCallback((fn: (level: Level) => Level) => {
    pendingCheckpoint.current = false;
    setHistory((h) => {
      const next = fn(h.present);
      if (next === h.present) return h;
      return { past: [...h.past.slice(-(HISTORY_LIMIT - 1)), h.present], present: next, future: [] };
    });
  }, []);

  /** Apply a change that belongs to a gesture started with checkpoint(). */
  const update = useCallback((fn: (level: Level) => Level) => {
    const record = pendingCheckpoint.current;
    pendingCheckpoint.current = false;
    setHistory((h) => ({
      past: record ? [...h.past.slice(-(HISTORY_LIMIT - 1)), h.present] : h.past,
      future: record ? [] : h.future,
      present: fn(h.present),
    }));
  }, []);

  const checkpoint = useCallback(() => {
    pendingCheckpoint.current = true;
  }, []);

  const undo = useCallback(() => {
    setHistory((h) => {
      const previous = h.past[h.past.length - 1];
      if (!previous) return h;
      return { past: h.past.slice(0, -1), present: previous, future: [h.present, ...h.future] };
    });
  }, []);

  const redo = useCallback(() => {
    setHistory((h) => {
      const next = h.future[0];
      if (!next) return h;
      return { past: [...h.past, h.present], present: next, future: h.future.slice(1) };
    });
  }, []);

  const setTool = useCallback((next: Tool) => {
    setToolState(next);
    setBrush((b) => (b.team === 'auto' ? b : { ...b, team: 'auto' }));
    if (next !== 'select') setSelection(null);
  }, []);

  /** Arm a spawn, flag, powerup or TNT with a specific team. */
  const pickMarker = useCallback((kind: MarkerKind, team: Team, power = 'cycle') => {
    setToolState(kind);
    setBrush((b) => ({ ...b, team, power }));
    setSelection(null);
  }, []);

  const placeBlock = useCallback(
    (spec: Omit<Block, 'id'>) => {
      const block: Block = { ...spec, id: newId() };
      commit((l) => ({ ...l, blocks: [...l.blocks, block] }));
      // Keep the piece list open so several pieces can be placed in a row.
      if (block.kind !== 'piece') setSelection({ type: 'block', id: block.id });
    },
    [commit],
  );

  const placeMarker = useCallback(
    (kind: MarkerKind, at: { x: number; y: number; z: number }, opts: { team?: Team; power?: string } = {}) => {
      const chosen = opts.team;
      let team: Team = chosen ?? null;
      if (kind === 'flag' && chosen === undefined) {
        const taken = new Set(level.markers.filter((m) => m.kind === 'flag').map((m) => m.team));
        team = !taken.has('blue') ? 'blue' : !taken.has('red') ? 'red' : 'center';
      }
      if (kind === 'goal' && chosen === undefined) {
        const taken = new Set(level.markers.filter((m) => m.kind === 'goal').map((m) => m.team));
        team = !taken.has('blue') ? 'blue' : 'red';
      }
      const marker: Marker = {
        id: newId(),
        kind,
        team,
        ...at,
        ...(kind === 'goal' ? { w: 3, h: 2.5, d: 6 } : {}),
        ...(kind === 'powerup' ? { power: opts.power ?? 'cycle' } : {}),
      };
      commit((l) => ({ ...l, markers: [...l.markers, marker] }));
      setSelection({ type: 'marker', id: marker.id });
    },
    [commit, level.markers],
  );

  const erase = useCallback(
    (target: NonNullable<Selection>) => {
      commit((l) =>
        target.type === 'block'
          ? { ...l, blocks: l.blocks.filter((b) => b.id !== target.id) }
          : { ...l, markers: l.markers.filter((m) => m.id !== target.id) },
      );
      setSelection((current) => (current?.id === target.id ? null : current));
    },
    [commit],
  );

  const patchBlock = useCallback(
    (id: string, patch: Partial<Block>) => {
      commit((l) => ({ ...l, blocks: l.blocks.map((b) => (b.id === id ? { ...b, ...patch } : b)) }));
    },
    [commit],
  );

  const patchMarker = useCallback(
    (id: string, patch: Partial<Marker>) => {
      commit((l) => ({ ...l, markers: l.markers.map((m) => (m.id === id ? { ...m, ...patch } : m)) }));
    },
    [commit],
  );

  const deleteSelected = useCallback(() => {
    if (selection) erase(selection);
  }, [selection, erase]);

  const duplicateSelected = useCallback(() => {
    if (!selection) return;
    if (selection.type === 'block') {
      const source = level.blocks.find((b) => b.id === selection.id);
      if (!source) return;
      const copy: Block = { ...source, id: newId(), x: clampCoord(source.x + 1), z: clampCoord(source.z + 1) };
      commit((l) => ({ ...l, blocks: [...l.blocks, copy] }));
      setSelection({ type: 'block', id: copy.id });
    } else {
      const source = level.markers.find((m) => m.id === selection.id);
      if (!source) return;
      const copy: Marker = { ...source, id: newId(), x: clampCoord(source.x + 1) };
      commit((l) => ({ ...l, markers: [...l.markers, copy] }));
      setSelection({ type: 'marker', id: copy.id });
    }
  }, [selection, level, commit]);

  const nudgeSelected = useCallback(
    (dx: number, dy: number, dz: number) => {
      if (!selection) return;
      if (selection.type === 'block') {
        const block = level.blocks.find((b) => b.id === selection.id);
        if (!block) return;
        const riders = new Set(ridersOf(level, block).map((m) => m.id));
        commit((l) => ({
          ...l,
          blocks: l.blocks.map((b) =>
            b.id === block.id
              ? { ...b, x: clampCoord(b.x + dx), y: Math.max(-20, b.y + dy), z: clampCoord(b.z + dz) }
              : b,
          ),
          markers: l.markers.map((m) =>
            riders.has(m.id) ? { ...m, x: m.x + dx, y: m.y + dy, z: m.z + dz } : m,
          ),
        }));
      } else {
        commit((l) => ({
          ...l,
          markers: l.markers.map((m) =>
            m.id === selection.id
              ? { ...m, x: clampCoord(m.x + dx), y: m.y + dy, z: clampCoord(m.z + dz) }
              : m,
          ),
        }));
      }
    },
    [selection, level, commit],
  );

  const rotateSelected = useCallback(() => {
    if (selection?.type !== 'block') return;
    const block = level.blocks.find((b) => b.id === selection.id);
    if (!block || block.kind === 'box') return;
    patchBlock(block.id, turnPatch(block, DIRS[(DIRS.indexOf(block.dir) + 1) % DIRS.length]));
  }, [selection, level, patchBlock]);

  const fillLevel = useCallback(() => commit((l) => autoFill(l)), [commit]);

  const setIce = useCallback((ice: boolean) => commit((l) => ({ ...l, ice })), [commit]);

  const savePowerup = useCallback(
    (powerup: CustomPowerup) =>
      commit((l) => ({
        ...l,
        powerups: l.powerups.some((p) => p.id === powerup.id)
          ? l.powerups.map((p) => (p.id === powerup.id ? powerup : p))
          : [...l.powerups, powerup],
      })),
    [commit],
  );

  const deletePowerup = useCallback(
    (id: string) =>
      commit((l) => ({
        ...l,
        powerups: l.powerups.filter((p) => p.id !== id),
        markers: l.markers.map((m) => (m.power === id ? { ...m, power: 'random' } : m)),
      })),
    [commit],
  );

  const setMode = useCallback((mode: Mode) => commit((l) => withMode(l, mode)), [commit]);
  const setName = useCallback((name: string) => commit((l) => ({ ...l, name })), [commit]);
  const setTheme = useCallback((theme: ThemeId) => commit((l) => ({ ...l, theme })), [commit]);

  /** Replace the level with one built elsewhere (a real map's layout); markers and blocks get fresh ids. */
  const loadLevel = useCallback(
    (next: Omit<Level, 'blocks' | 'markers'> & { blocks: Omit<Block, 'id'>[]; markers: Omit<Marker, 'id'>[] }) => {
      commit((l) => ({
        ...next,
        powerups: l.powerups,
        name: next.name || l.name,
        blocks: next.blocks.map((b) => ({ ...b, id: newId() })),
        markers: next.markers.map((m) => ({ ...m, id: newId() })),
      }));
      setSelection(null);
      setFrameToken((n) => n + 1);
    },
    [commit],
  );

  const startLevel = useCallback(
    (preset: PresetId) => {
      commit((l) => createLevel(preset, l.name));
      setSelection(null);
      setFrameToken((n) => n + 1);
    },
    [commit],
  );

  const frame = useCallback(() => setFrameToken((n) => n + 1), []);

  const install = useCallback(async () => {
    setInstalling(true);
    try {
      const res = await api.exportLevel(level, modsPath, gameDir);
      notifyRef.current(`Installed ${res.name}. Restart the game to play it`);
    } catch (err) {
      notifyRef.current(errorMessage(err));
    } finally {
      setInstalling(false);
    }
  }, [level, modsPath, gameDir]);

  return {
    level,
    tool,
    selection,
    brush,
    problems,
    canInstall,
    installing,
    frameToken,
    canUndo: history.past.length > 0,
    canRedo: history.future.length > 0,
    setTool,
    pickMarker,
    setMode,
    setIce,
    fillLevel,
    savePowerup,
    deletePowerup,
    setBrush,
    setSelection,
    checkpoint,
    update,
    placeBlock,
    placeMarker,
    erase,
    patchBlock,
    patchMarker,
    deleteSelected,
    duplicateSelected,
    nudgeSelected,
    rotateSelected,
    setName,
    setTheme,
    startLevel,
    loadLevel,
    frame,
    undo,
    redo,
    install,
  };
}
