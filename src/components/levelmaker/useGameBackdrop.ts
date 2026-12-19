import { useCallback, useEffect, useRef, useState } from 'react';
import { api, type GameStatus } from '../../services/api';
import type { BackdropData } from './sceneController';

const DIR_KEY = 'bombstation.gamedir';
const MAP_KEY = 'bombstation.backdrop';

function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

/** Reference map scenery read from the player's own BombSquad install. */
export function useGameBackdrop() {
  const [dir, setDir] = useState(() => localStorage.getItem(DIR_KEY) ?? '');
  const [mapId, setMapId] = useState<string | null>(() => localStorage.getItem(MAP_KEY));
  const [status, setStatus] = useState<GameStatus | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [backdrop, setBackdrop] = useState<BackdropData | null>(null);
  const [loading, setLoading] = useState(false);
  const request = useRef(0);

  const check = useCallback(async (next: string) => {
    const id = ++request.current;
    setError(null);
    if (!next.trim()) {
      setStatus(null);
      return;
    }
    try {
      const result = await api.getGameStatus(next.trim());
      if (id !== request.current) return;
      setStatus(result);
      if (result.maps.length === 0) setError('No maps yet. Play the game once so it downloads them');
    } catch (err) {
      if (id !== request.current) return;
      setStatus(null);
      setError(errorMessage(err));
    }
  }, []);

  useEffect(() => {
    void check(dir);
  }, [check, dir]);

  useEffect(() => {
    if (dir) return;
    void api.detectGameDir().then((found) => {
      if (found) {
        setDir(found);
        localStorage.setItem(DIR_KEY, found);
      }
    });
  }, [dir]);

  // The game downloads its maps the first time it runs, so look again when the user comes back.
  useEffect(() => {
    const onFocus = () => void check(dir);
    window.addEventListener('focus', onFocus);
    return () => window.removeEventListener('focus', onFocus);
  }, [check, dir]);

  const chooseDir = useCallback((next: string) => {
    const value = next.trim();
    setDir(value);
    localStorage.setItem(DIR_KEY, value);
  }, []);

  const chooseMap = useCallback((id: string | null) => {
    setMapId(id);
    if (id) localStorage.setItem(MAP_KEY, id);
    else localStorage.removeItem(MAP_KEY);
  }, []);

  useEffect(() => {
    if (!mapId || !status?.maps.some((m) => m.id === mapId)) {
      setBackdrop(null);
      return;
    }
    let cancelled = false;
    setLoading(true);
    Promise.all([api.getGameMesh(dir, mapId), api.getGameTexture(dir, mapId).catch(() => null)])
      .then(([mesh, texture]) => {
        if (!cancelled) setBackdrop({ mesh, texture });
      })
      .catch((err) => {
        if (cancelled) return;
        setBackdrop(null);
        setError(errorMessage(err));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [dir, mapId, status]);

  return { dir, mapId, status, error, backdrop, loading, chooseDir, chooseMap };
}
