import { useCallback, useEffect, useRef, useState } from 'react';
import { api, type GameInstallStatus } from './api';

/** One-click install of the official game and server, with progress. */
export function useGameInstall(onDone?: (status: GameInstallStatus) => void) {
  const [status, setStatus] = useState<GameInstallStatus | null>(null);
  const [launchError, setLaunchError] = useState<string | null>(null);
  const onDoneRef = useRef(onDone);
  onDoneRef.current = onDone;
  const wasRunning = useRef(false);

  const refresh = useCallback(async () => {
    try {
      setStatus(await api.getGameInstall());
    } catch {
      // Backend still starting.
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const running = status?.job.running ?? false;

  useEffect(() => {
    if (!running) return;
    const timer = setInterval(() => void refresh(), 1000);
    return () => clearInterval(timer);
  }, [running, refresh]);

  useEffect(() => {
    if (wasRunning.current && !running && status?.job.done) onDoneRef.current?.(status);
    wasRunning.current = running;
  }, [running, status]);

  const install = useCallback(async () => {
    setLaunchError(null);
    try {
      setStatus(await api.startGameInstall());
    } catch (err) {
      setLaunchError(err instanceof Error ? err.message : String(err));
    }
  }, []);

  const launch = useCallback(async (): Promise<string> => {
    try {
      return (await api.launchGame()).message;
    } catch (err) {
      return err instanceof Error ? err.message : String(err);
    }
  }, []);

  return { status, running, install, launch, refresh, error: status?.job.error ?? launchError };
}

export type GameInstall = ReturnType<typeof useGameInstall>;
