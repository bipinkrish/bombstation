import { useCallback, useEffect, useRef, useState } from 'react';
import { api, type GamePiece, type GameStatus } from '../../services/api';
import type { CharacterData } from './character';
import { ATLAS_NAMES } from './palette';
import type { AtlasData, BackdropData, PropsData } from './sceneController';

const DIR_KEY = 'bombstation.gamedir';
const MAP_KEY = 'bombstation.backdrop';
const CHARACTER = 'neo_spaz';

function decodeBase64(text: string): ArrayBuffer {
  const binary = atob(text);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes.buffer;
}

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
  const [props, setProps] = useState<PropsData | null>(null);
  const [character, setCharacter] = useState<CharacterData | null>(null);
  const [pieces, setPieces] = useState<GamePiece[] | null>(null);
  const [atlases, setAtlases] = useState<AtlasData | null>(null);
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
    if (!status?.found) {
      setProps(null);
      return;
    }
    let cancelled = false;
    api
      .getGameProps(dir)
      .then((raw) => {
        if (cancelled) return;
        const next: PropsData = {};
        for (const [name, prop] of Object.entries(raw)) {
          next[name] = { mesh: prop.mesh, texture: prop.texture ? decodeBase64(prop.texture) : null };
        }
        setProps(Object.keys(next).length > 0 ? next : null);
      })
      .catch(() => !cancelled && setProps(null));
    return () => {
      cancelled = true;
    };
  }, [dir, status]);

  useEffect(() => {
    if (!status?.found) {
      setPieces(null);
      return;
    }
    let cancelled = false;
    api
      .getGamePieces(dir)
      .then((list) => !cancelled && setPieces(list.length > 0 ? list : null))
      .catch(() => !cancelled && setPieces(null));
    return () => {
      cancelled = true;
    };
  }, [dir, status]);

  useEffect(() => {
    if (!status?.found) {
      setAtlases(null);
      return;
    }
    let cancelled = false;
    const names = [...new Set([...ATLAS_NAMES, ...(pieces ?? []).map((p) => p.atlas)])];
    Promise.all(names.map(async (name) => [name, await api.getGameAtlas(dir, name)] as const))
      .then((entries) => {
        if (cancelled) return;
        const found: AtlasData = {};
        for (const [name, data] of entries) if (data) found[name] = data;
        setAtlases(Object.keys(found).length > 0 ? found : null);
      })
      .catch(() => !cancelled && setAtlases(null));
    return () => {
      cancelled = true;
    };
  }, [dir, status, pieces]);

  useEffect(() => {
    const name = status?.characters.includes(CHARACTER) ? CHARACTER : status?.characters[0];
    if (!status?.found || !name) {
      setCharacter(null);
      return;
    }
    let cancelled = false;
    api
      .getGameCharacter(dir, name)
      .then((raw) => {
        if (cancelled) return;
        setCharacter({
          parts: raw.parts,
          texture: raw.texture ? decodeBase64(raw.texture) : null,
          mask: raw.mask ? decodeBase64(raw.mask) : null,
        });
      })
      .catch(() => !cancelled && setCharacter(null));
    return () => {
      cancelled = true;
    };
  }, [dir, status]);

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

  const refresh = useCallback(() => check(dir), [check, dir]);

  return { dir, mapId, status, error, backdrop, props, character, atlases, pieces, loading, chooseDir, chooseMap, refresh };
}
