import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { api, StudioFile, StudioTemplate, ValidationReport } from '../../services/api';
import type { BufferReport, ModBuffer, OpenRequest } from './types';
import {
  BLANK_FILENAME,
  BLANK_TEMPLATE,
  errorMessage,
  finalizeStem,
  isBufferDirty,
  stemOf,
  toFileStem,
  uniqueFilename,
} from './utils';

const VALIDATION_DELAY_MS = 400;

interface Options {
  modsPath: string;
  openRequest: OpenRequest | null;
  notify: (message: string) => void;
}

export type Busy = 'save' | 'export' | null;

export interface TemplateChoice {
  filename: string;
  code: string;
}

function baseName(path: string): string {
  return path.split(/[\\/]/).pop() ?? path;
}

export function useModMaker({ modsPath, openRequest, notify }: Options) {
  const [files, setFiles] = useState<StudioFile[] | null>(null);
  const [directory, setDirectory] = useState(modsPath);
  const [catalog, setCatalog] = useState<string[]>([]);
  const [installing, setInstalling] = useState<string | null>(null);
  const [templates, setTemplates] = useState<StudioTemplate[]>([]);
  const [buffers, setBuffers] = useState<ModBuffer[]>([]);
  const [activeUid, setActiveUid] = useState<number | null>(null);
  const [busy, setBusy] = useState<Busy>(null);
  const [bufferReport, setBufferReport] = useState<BufferReport | null>(null);

  const nextUid = useRef(1);
  const handledRequest = useRef<OpenRequest | null>(null);
  const notifyRef = useRef(notify);
  notifyRef.current = notify;

  const active = useMemo(
    () => buffers.find((b) => b.uid === activeUid) ?? null,
    [buffers, activeUid],
  );

  const refreshFiles = useCallback(async (): Promise<StudioFile[]> => {
    try {
      const res = await api.getStudioFiles(modsPath || undefined);
      setFiles(res.files);
      setDirectory(res.directory);
      try {
        const plugins = await api.getPlugins(res.directory);
        setCatalog(plugins.plugins.filter((p) => !p.is_installed).map((p) => p.filename));
      } catch {
        setCatalog([]);
      }
      return res.files;
    } catch (err) {
      setFiles((prev) => prev ?? []);
      notifyRef.current(errorMessage(err));
      return [];
    }
  }, [modsPath]);

  useEffect(() => {
    void refreshFiles();
  }, [refreshFiles]);

  useEffect(() => {
    api
      .getTemplates()
      .then((res) => setTemplates(res.templates))
      .catch(() => setTemplates([]));
  }, []);

  const taken = useMemo(
    () => new Set([...(files ?? []).map((f) => f.name), ...buffers.map((b) => b.name)]),
    [files, buffers],
  );

  const nameError = useMemo(() => {
    if (!active || active.path !== null) return null;
    if (!stemOf(active.name)) return 'Name required';
    const clash =
      (files ?? []).some((f) => f.name === active.name) ||
      buffers.some((b) => b.uid !== active.uid && b.name === active.name);
    return clash ? 'Name taken' : null;
  }, [active, files, buffers]);

  const patchBuffer = useCallback((uid: number, patch: Partial<ModBuffer>) => {
    setBuffers((prev) => prev.map((b) => (b.uid === uid ? { ...b, ...patch } : b)));
  }, []);

  const openFile = useCallback(
    async (file: StudioFile) => {
      const existing = buffers.find((b) => b.path === file.path);
      if (existing) {
        setActiveUid(existing.uid);
        return;
      }
      try {
        const res = await api.loadStudioFile(file.path);
        const buffer: ModBuffer = {
          uid: nextUid.current++,
          path: res.path,
          directory,
          name: res.filename,
          content: res.content,
          savedContent: res.content,
        };
        setBuffers((prev) => [...prev, buffer]);
        setActiveUid(buffer.uid);
      } catch (err) {
        notifyRef.current(errorMessage(err));
      }
    },
    [buffers, directory],
  );

  const installFromCatalog = useCallback(
    async (filename: string) => {
      setInstalling(filename);
      try {
        const res = await api.installPlugin(filename, directory);
        if (res.success === false) throw new Error(res.error);
        const list = await refreshFiles();
        const file = list.find((f) => f.name === filename);
        if (file) await openFile(file);
      } catch (err) {
        notifyRef.current(errorMessage(err));
      } finally {
        setInstalling(null);
      }
    },
    [directory, refreshFiles, openFile],
  );

  const createDraft = useCallback(
    (template?: TemplateChoice) => {
      const buffer: ModBuffer = {
        uid: nextUid.current++,
        path: null,
        directory,
        name: uniqueFilename(template?.filename ?? BLANK_FILENAME, taken),
        content: template?.code ?? BLANK_TEMPLATE,
        savedContent: null,
      };
      setBuffers((prev) => [...prev, buffer]);
      setActiveUid(buffer.uid);
    },
    [directory, taken],
  );

  const discardDraft = useCallback((uid: number) => {
    setBuffers((prev) => prev.filter((b) => b.uid !== uid));
    setActiveUid((current) => (current === uid ? null : current));
  }, []);

  const showChooser = useCallback(() => setActiveUid(null), []);
  const selectBuffer = useCallback((uid: number) => setActiveUid(uid), []);

  const setContent = useCallback(
    (content: string) => {
      if (activeUid !== null) patchBuffer(activeUid, { content });
    },
    [activeUid, patchBuffer],
  );

  const renameDraft = useCallback(
    (input: string) => {
      if (activeUid !== null) patchBuffer(activeUid, { name: `${toFileStem(input)}.py` });
    },
    [activeUid, patchBuffer],
  );

  const save = useCallback(async (): Promise<string | null> => {
    if (!active || nameError) return null;
    const snapshot = active.content;
    const name = active.path ? active.name : `${finalizeStem(stemOf(active.name))}.py`;
    if (name === '.py') return null;
    setBusy('save');
    try {
      const res = await api.saveStudioFile(active.directory, name, snapshot);
      patchBuffer(active.uid, { name: res.filename, path: res.path, savedContent: snapshot });
      await refreshFiles();
      notifyRef.current(`Saved ${res.filename}`);
      return res.path;
    } catch (err) {
      notifyRef.current(errorMessage(err));
      return null;
    } finally {
      setBusy(null);
    }
  }, [active, nameError, patchBuffer, refreshFiles]);

  const exportActive = useCallback(async () => {
    if (!active || nameError) return;
    const path = active.path && !isBufferDirty(active) ? active.path : await save();
    if (!path) return;
    setBusy('export');
    try {
      const res = await api.exportMod(path);
      const kb = Math.max(1, Math.round(res.manifest.package_size_bytes / 1024));
      notifyRef.current(`${baseName(res.manifest.package_zip)} · ${kb} KB`);
    } catch (err) {
      notifyRef.current(errorMessage(err));
    } finally {
      setBusy(null);
    }
  }, [active, nameError, save]);

  // Live validation of the active buffer, debounced while typing.
  const activeContent = active?.content;
  useEffect(() => {
    if (activeUid === null || activeContent === undefined) return;
    let cancelled = false;
    const timer = setTimeout(() => {
      api
        .validateCode(activeContent)
        .then((report) => {
          if (!cancelled) setBufferReport({ uid: activeUid, report });
        })
        .catch(() => {});
    }, VALIDATION_DELAY_MS);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [activeUid, activeContent]);

  const report: ValidationReport | null =
    bufferReport && bufferReport.uid === activeUid ? bufferReport.report : null;

  // Open a mod requested from elsewhere in the app (e.g. the Plugins page).
  useEffect(() => {
    if (!openRequest || files === null || handledRequest.current === openRequest) return;
    handledRequest.current = openRequest;
    const file = files.find((f) => f.name === openRequest.name);
    if (file) void openFile(file);
    else notifyRef.current(`${openRequest.name} not found`);
  }, [openRequest, files, openFile]);

  return {
    files,
    catalog,
    installing,
    installFromCatalog,
    templates,
    buffers,
    active,
    nameError,
    report,
    busy,
    openFile,
    createDraft,
    discardDraft,
    showChooser,
    selectBuffer,
    setContent,
    renameDraft,
    save,
    exportActive,
  };
}
