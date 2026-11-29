'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import { AUTH_SESSION_READY_EVENT } from '@/hooks/use-auth-store';

const POLL_INTERVAL = 15000;
const PENDING_KEY = (namespace: string) => `rc_pending_${namespace}`;
const MAX_QUEUE_ITEMS = 40;
const MAX_QUEUE_BYTES = 1.5 * 1024 * 1024;
const CONFLICT_RETRY_VERSION = 2;

type PendingOperation = {
  id: string;
  payload: any;
  timestamp: number;
  retries: number;
  blocked?: boolean;
  blockedVersion?: number;
};

function deepMerge(target: any, source: any): any {
  if (!source || typeof source !== 'object' || Array.isArray(source)) return source;
  if (!target || typeof target !== 'object' || Array.isArray(target)) return { ...source };
  const result: any = { ...target };
  for (const key of Object.keys(source)) {
    result[key] = deepMerge(result[key], source[key]);
  }
  return result;
}

function loadPendingQueue<T>(namespace: string): PendingOperation[] {
  try {
    const raw = localStorage.getItem(PENDING_KEY(namespace));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function pruneQueue(queue: PendingOperation[]): PendingOperation[] {
  if (queue.length === 0) return queue;
  const raw = JSON.stringify(queue);
  if (raw.length <= MAX_QUEUE_BYTES && queue.length <= MAX_QUEUE_ITEMS) return queue;
  console.warn(`[RC] Pruning pending queue: ${queue.length} ops, ${raw.length} bytes`);
  // Preserve the newest operation; array-state operations contain the full current collection.
  let kept = queue;
  while (kept.length > 1) {
    const serialized = JSON.stringify(kept);
    if (serialized.length <= MAX_QUEUE_BYTES && kept.length <= MAX_QUEUE_ITEMS) break;
    kept = kept.slice(1);
  }
  return kept;
}

function isQuotaExceeded(error: unknown): boolean {
  if (error instanceof DOMException && (error.name === 'QuotaExceededError' || error.code === 22)) return true;
  const message = error instanceof Error ? error.message : '';
  return message.includes('QuotaExceededError') || message.includes('exceeded the quota');
}

function clearQueryCaches(): number {
  const disposableKeys: string[] = [];
  for (let index = 0; index < localStorage.length; index++) {
    const key = localStorage.key(index);
    if (key?.startsWith('rc_q_')) disposableKeys.push(key);
  }

  disposableKeys.forEach((key) => localStorage.removeItem(key));
  if (disposableKeys.length > 0) {
    console.warn(`[RC] Cleared ${disposableKeys.length} disposable query caches to free browser storage.`);
  }
  return disposableKeys.length;
}

function savePendingQueue(namespace: string, queue: PendingOperation[]): boolean {
  try {
    localStorage.setItem(PENDING_KEY(namespace), JSON.stringify(queue));
    return true;
  } catch (error) {
    if (!isQuotaExceeded(error)) {
      console.error(`[RC] Failed to persist pending queue for ${namespace}`, error);
      return false;
    }

    let clearedCaches = 0;
    try {
      clearedCaches = clearQueryCaches();
      localStorage.setItem(PENDING_KEY(namespace), JSON.stringify(queue));
      return true;
    } catch (cacheCleanupError) {
      if (!isQuotaExceeded(cacheCleanupError)) {
        console.error(`[RC] Failed to persist pending queue for ${namespace}`, cacheCleanupError);
        return false;
      }
    }

    const trimmed = pruneQueue(queue);
    try {
      localStorage.setItem(PENDING_KEY(namespace), JSON.stringify(trimmed));
      return true;
    } catch (e) {
      console.error(`[RC] Failed to persist pruned pending queue for ${namespace} after clearing ${clearedCaches} query caches`, e);
      return false;
    }
  }
}

function deepMergeValues<T>(target: T, source: any): T {
  if (!source || typeof source !== 'object') return source;
  if (Array.isArray(source)) {
    if (!Array.isArray(target)) return source as unknown as T;
    return source as unknown as T;
  }
  if (!target || typeof target !== 'object' || Array.isArray(target)) {
    return { ...(source as object) } as T;
  }

  const result: any = { ...target };
  for (const key of Object.keys(source)) {
    const sourceValue = (source as Record<string, any>)[key];
    const targetValue = result[key];

    if (sourceValue && typeof sourceValue === 'object' && !Array.isArray(sourceValue)) {
      result[key] = deepMergeValues(targetValue, sourceValue);
      continue;
    }

    result[key] = sourceValue;
  }
  return result as T;
}

export async function prefetchRemoteCollection(
  namespace: string,
  queryParams?: Record<string, string>,
  signal?: AbortSignal,
): Promise<void> {
  const queryCacheKey = `rc_q_${namespace}_${JSON.stringify(queryParams || {})}`;
  let url = `/api/collection/${encodeURIComponent(namespace)}`;
  if (queryParams && Object.keys(queryParams).length > 0) {
    url += `?${new URLSearchParams(queryParams).toString()}`;
  }

  try {
    const response = await fetch(url, { cache: 'no-store', signal });
    if (!response.ok) {
      if (response.status !== 401 && response.status !== 403) {
        console.warn(`[RC] Background preload failed for ${namespace} (HTTP ${response.status}).`);
      }
      return;
    }

    const data = await response.json();
    try {
      localStorage.setItem(queryCacheKey, JSON.stringify({ data, timestamp: Date.now() }));
    } catch (error) {
      console.warn(`[RC] Unable to cache background data for ${namespace}.`, error);
    }
  } catch (error) {
    if (error instanceof Error && error.name === 'AbortError') return;
    console.warn(`[RC] Background preload failed for ${namespace}.`, error);
  }
}

export function useRemoteCollection<T = any>(namespace: string, initial: T, queryParams?: Record<string, string>, enabled = true) {
  const [data, setData] = useState<T>(initial);
  const [isLoaded, setIsLoaded] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [hasPendingChanges, setHasPendingChanges] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [syncError, setSyncError] = useState<string | null>(null);
  const cacheKey = `rc_${namespace}`;
  const deletedKey = `rc_del_${namespace}`;
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingRef = useRef(false);
  const deletedRef = useRef<Set<string>>(new Set());
  const firstLoadRef = useRef(true);
  const queueRef = useRef<PendingOperation[]>([]);
  const sendingRef = useRef(false);
  const queryParamsRef = useRef(queryParams);
  queryParamsRef.current = queryParams;
  const queryParamsKey = JSON.stringify(queryParams || {});
  const queryCacheKey = `rc_q_${namespace}_${queryParamsKey}`;
  const previousQueryParamsKeyRef = useRef(queryParamsKey);

  const getQueryCache = useCallback(<U = any>(key: string): U | null => {
    try {
      const raw = localStorage.getItem(key);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      return (parsed && parsed.data) || parsed;
    } catch {
      return null;
    }
  }, []);

  const setQueryCache = useCallback(<U = any>(key: string, value: U) => {
    try {
      localStorage.setItem(key, JSON.stringify({ data: value, timestamp: Date.now() }));
    } catch {
      // ignore
    }
  }, []);

  const applyDeleted = useCallback((items: any[]): any[] => {
    if (!Array.isArray(items) || deletedRef.current.size === 0) return items;
    const set = deletedRef.current;
    return items.filter((it) => !(it && set.has(String(it.id))));
  }, []);

  const persistLocal = useCallback((next: T) => {
    try {
      localStorage.setItem(cacheKey, JSON.stringify(next));
    } catch (error) {
      console.error(`[RC] Failed to persist local snapshot for ${namespace}`, error);
      setSyncError(`No se pudo guardar una copia local de "${namespace}". Verifica el espacio disponible en el navegador.`);
    }
  }, [cacheKey, namespace]);

  const enqueue = useCallback((payload: any) => {
    const item: PendingOperation = {
      id: `op_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
      payload,
      timestamp: Date.now(),
      retries: 0,
    };
    if (payload?.__partial === true && Array.isArray(payload.items)) {
      queueRef.current = [...queueRef.current, item];
      if (!savePendingQueue(namespace, queueRef.current)) {
        setSyncError(`No se pudo conservar la cola local de "${namespace}". Mantén esta página abierta hasta confirmar la sincronización.`);
      }
      return;
    }
    const last = queueRef.current[queueRef.current.length - 1];
    if (last) {
      const lastIndex = queueRef.current.length - 1;
      const activeRequestOwnsLastItem = sendingRef.current && lastIndex === 0;
      if (activeRequestOwnsLastItem) {
        queueRef.current = [...queueRef.current, item];
        if (!savePendingQueue(namespace, queueRef.current)) {
          setSyncError(`No se pudo conservar la cola local de "${namespace}". Mantén esta página abierta hasta confirmar la sincronización.`);
        }
        return;
      }
      const lastIsArrayState = last.payload && typeof last.payload === 'object' && Array.isArray(last.payload.items);
      const newIsArrayState = payload && typeof payload === 'object' && Array.isArray(payload.items);
      if (lastIsArrayState && newIsArrayState) {
        last.payload = payload;
        last.timestamp = Date.now();
        last.retries = 0;
        last.blocked = false;
        last.blockedVersion = undefined;
        setSyncError(null);
        if (!savePendingQueue(namespace, queueRef.current)) {
          setSyncError(`No se pudo conservar la cola local de "${namespace}". Mantén esta página abierta hasta confirmar la sincronización.`);
        }
        return;
      }
      if (!lastIsArrayState && !newIsArrayState && typeof payload === 'object' && typeof last.payload === 'object') {
        last.payload = deepMerge(last.payload, payload);
        last.timestamp = Date.now();
        last.retries = 0;
        last.blocked = false;
        last.blockedVersion = undefined;
        setSyncError(null);
        if (!savePendingQueue(namespace, queueRef.current)) {
          setSyncError(`No se pudo conservar la cola local de "${namespace}". Mantén esta página abierta hasta confirmar la sincronización.`);
        }
        return;
      }
    }
    if (queueRef.current.length >= MAX_QUEUE_ITEMS) {
      queueRef.current = [...queueRef.current.slice(1), item];
    } else {
      queueRef.current = [...queueRef.current, item];
    }
    if (!savePendingQueue(namespace, queueRef.current)) {
      setSyncError(`No se pudo conservar la cola local de "${namespace}". Mantén esta página abierta hasta confirmar la sincronización.`);
    }
  }, [namespace]);

  const sendToServer = useCallback(async (payload: any) => {
    const res = await fetch(`/api/collection/${encodeURIComponent(namespace)}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (!res.ok) {
      let detail = '';
      try {
        const text = await res.text();
        if (text) detail = text.slice(0, 500);
      } catch {
        // ignore
      }
      throw new Error(`HTTP ${res.status}${detail ? ': ' + detail : ''}`);
    }
    return res;
  }, [namespace]);

  const flushQueue = useCallback(async () => {
    if (sendingRef.current) return;
    sendingRef.current = true;
    setIsSaving(true);
    let authenticationRequired = false;
    let shouldRetry = true;
    try {
      while (queueRef.current.some((operation) =>
        !operation.blocked || operation.blockedVersion !== CONFLICT_RETRY_VERSION
      )) {
        const currentIndex = queueRef.current.findIndex((operation) =>
          !operation.blocked || operation.blockedVersion !== CONFLICT_RETRY_VERSION
        );
        const current = queueRef.current[currentIndex];
        current.retries += 1;
        try {
          await sendToServer(current.payload);
          queueRef.current.splice(currentIndex, 1);
          savePendingQueue(namespace, queueRef.current);
          const blockedOperationRemains = queueRef.current.some((operation) =>
            operation.blocked && operation.blockedVersion === CONFLICT_RETRY_VERSION
          );
          setSyncError(blockedOperationRemains
            ? `La sincronización de "${namespace}" conserva una operación anterior en conflicto para revisión.`
            : null);
        } catch (error) {
          const errorMessage = error instanceof Error ? error.message : '';
          authenticationRequired = errorMessage.startsWith('HTTP 401') || errorMessage.startsWith('HTTP 403');
          const conflict = errorMessage.startsWith('HTTP 409');
          if (conflict) {
            current.blocked = true;
            current.blockedVersion = CONFLICT_RETRY_VERSION;
            const queueSavedLocally = savePendingQueue(namespace, queueRef.current);
            setSyncError(
              `Conflicto al guardar cambios de "${namespace}": ${errorMessage}. La operación pendiente se conserva y los demás cambios se procesarán por separado.` +
              (queueSavedLocally ? '' : ' La cola tampoco pudo guardarse localmente; mantén esta página abierta.'),
            );
            continue;
          }
          shouldRetry = false;
          if (!authenticationRequired) {
            console.error(`[RC] Failed to sync pending changes for ${namespace}`, error);
          }
          const queueSavedLocally = savePendingQueue(namespace, queueRef.current);
          setSyncError(
            (authenticationRequired
              ? errorMessage.startsWith('HTTP 401')
                ? `Inicia sesión para sincronizar los cambios pendientes de "${namespace}".`
                : `No tienes permisos para sincronizar los cambios pendientes de "${namespace}".`
              : `No se pudieron guardar los cambios compartidos de "${namespace}". Se reintentará automáticamente.`) +
            (queueSavedLocally ? '' : ' La cola tampoco pudo guardarse localmente; mantén esta página abierta hasta confirmar la sincronización.'),
          );
          break;
        }
      }
      if (queueRef.current.length === 0) {
        if (!savePendingQueue(namespace, [])) {
          setSyncError(`No se pudo limpiar la cola local de "${namespace}" después de sincronizar.`);
        }
        pendingRef.current = false;
        setHasPendingChanges(false);
      }
    } catch (error) {
      console.error(`[RC] Unexpected synchronization failure for ${namespace}`, error);
      setSyncError(`Ocurrió un error al sincronizar "${namespace}". Se reintentará automáticamente.`);
      pendingRef.current = true;
    } finally {
      sendingRef.current = false;
      setIsSaving(false);
      setHasPendingChanges(queueRef.current.length > 0);
      const retryableOperation = queueRef.current.find((operation) =>
        !operation.blocked || operation.blockedVersion !== CONFLICT_RETRY_VERSION
      );
      if (retryableOperation && !authenticationRequired && shouldRetry) {
        const retries = retryableOperation.retries || 1;
        const retryDelay = Math.min(1000 * 2 ** Math.min(retries - 1, 5), 30000);
        timerRef.current = setTimeout(() => {
          flushQueue();
        }, retryDelay);
      }
    }
  }, [sendToServer, savePendingQueue, namespace]);

  const scheduleSave = useCallback((next: T, payload?: any) => {
    if (timerRef.current) clearTimeout(timerRef.current);
    persistLocal(next);
    const finalPayload = payload ?? (Array.isArray(next)
      ? { items: next, _deletedIds: Array.from(deletedRef.current) }
      : next);
    enqueue(finalPayload);
    pendingRef.current = true;
    setHasPendingChanges(true);
    timerRef.current = setTimeout(() => {
      flushQueue();
    }, 150);
  }, [persistLocal, enqueue, flushQueue]);

  const setDataSynced = useCallback((updater: T | ((prev: T) => T)) => {
    setData((prevData) => {
      const next = typeof updater === 'function' ? (updater as (p: T) => T)(prevData) : updater;
      if (Object.is(next, prevData)) return prevData;
      console.log('[RC] setData', namespace, 'type', Array.isArray(next) ? 'array' : 'object', 'keys', Array.isArray(next) ? next.length : Object.keys(next as Record<string, any>).slice(0, 5));
      persistLocal(next);
      const payload = Array.isArray(next)
        ? { items: next, _deletedIds: Array.from(deletedRef.current) }
        : next;
      enqueue(payload);
      pendingRef.current = true;
      setHasPendingChanges(true);
      if (timerRef.current) clearTimeout(timerRef.current);
      timerRef.current = setTimeout(() => {
        flushQueue();
      }, 150);
      return next;
    });
  }, [persistLocal, enqueue, flushQueue, namespace]);

  const setDataLocal = useCallback((updater: T | ((prev: T) => T)) => {
    setData((prevData) => {
      const next = typeof updater === 'function' ? (updater as (p: T) => T)(prevData) : updater;
      persistLocal(next);
      return next;
    });
  }, [persistLocal]);

  const upsertItems = useCallback((items: any[]) => {
    if (items.length === 0) return;
    setData((previous) => {
      if (!Array.isArray(previous)) {
        throw new Error(`La colección "${namespace}" no admite elementos individuales.`);
      }
      const next = [...previous] as any[];
      for (const item of items) {
        const index = item?.id == null
          ? -1
          : next.findIndex((existing: any) => String(existing?.id) === String(item.id));
        if (index >= 0) {
          next[index] = { ...next[index], ...item };
        } else {
          next.push(item);
        }
      }
      persistLocal(next as T);
      enqueue({
        __partial: true,
        items,
        _deletedIds: Array.from(deletedRef.current),
      });
      pendingRef.current = true;
      setHasPendingChanges(true);
      if (timerRef.current) clearTimeout(timerRef.current);
      timerRef.current = setTimeout(() => {
        flushQueue();
      }, 150);
      return next as T;
    });
  }, [enqueue, flushQueue, namespace, persistLocal]);

  // Igual que setData pero envia al servidor SOLO las claves indicadas en `patch`
  // (delta), sin sobrescribir el estado completo. El servidor hace merge por clave,
  // de modo que cambios concurrentes en otras lineas/claves no se pierden.
  // Acepta un objeto parcial o un updater basado en el estado previo local.
  const patchData = useCallback(
    (patch: Partial<T> | ((prev: T) => Partial<T>)) => {
      setData((prev) => {
        const delta = typeof patch === 'function' ? (patch as (p: T) => Partial<T>)(prev) : patch;
        if (!delta || typeof delta !== 'object' || Object.keys(delta).length === 0) return prev;
        const next = deepMergeValues(prev, delta) as T;
        console.log('[RC] patchData', namespace, 'delta keys', typeof delta === 'object' && delta ? Object.keys(delta as Record<string, any>).slice(0, 5) : 'none');
        persistLocal(next);
        enqueue(delta);
        pendingRef.current = true;
        setHasPendingChanges(true);
        if (timerRef.current) clearTimeout(timerRef.current);
        timerRef.current = setTimeout(() => {
          flushQueue();
        }, 150);
        return next;
      });
    },
    [persistLocal, enqueue, flushQueue, namespace]
  );

  const savePatch = useCallback(async (patch: T | Partial<T>) => {
    if (sendingRef.current) {
      throw new Error(`Ya hay una sincronización activa para "${namespace}". Espera a que termine y vuelve a intentar.`);
    }
    if (queueRef.current.length > 0) {
      await flushQueue();
      if (queueRef.current.length > 0) {
        throw new Error(`Hay cambios anteriores de "${namespace}" que todavía no se han guardado en la base compartida.`);
      }
    }

    await sendToServer(patch);
    setData((previous) => {
      const next = deepMergeValues(previous, patch) as T;
      persistLocal(next);
      return next;
    });
    setSyncError(null);
  }, [flushQueue, namespace, persistLocal, sendToServer]);

  const removeItem = useCallback((id: string) => {
    deletedRef.current.add(String(id));
    try {
      localStorage.setItem(deletedKey, JSON.stringify(Array.from(deletedRef.current)));
    } catch {
      // ignore
    }
    setData((prev) => {
      if (Array.isArray(prev)) {
        const next = prev.filter((it: any) => String(it?.id) !== String(id)) as unknown as T;
        const payload = { items: next, _deletedIds: Array.from(deletedRef.current) };
        persistLocal(next);
        enqueue(payload);
        pendingRef.current = true;
        setHasPendingChanges(true);
        if (timerRef.current) clearTimeout(timerRef.current);
        timerRef.current = setTimeout(() => {
          flushQueue();
        }, 150);
        return next;
      }
      return prev;
    });
  }, [deletedKey, persistLocal, enqueue, flushQueue]);

  const removeKey = useCallback((key: string) => {
    setData((prev) => {
      const next = { ...(prev as any) };
      delete next[key];
      persistLocal(next);
      enqueue(next);
      pendingRef.current = true;
      if (timerRef.current) clearTimeout(timerRef.current);
      timerRef.current = setTimeout(() => {
        flushQueue();
      }, 150);
      return next as T;
    });
  }, [persistLocal, enqueue, flushQueue]);

  const load = useCallback(async (skipQueryCache = false) => {
    setIsLoading(true);
    const isFirst = firstLoadRef.current;
    let hasLocalSnapshot = false;
    try {
      const cachedDel = localStorage.getItem(deletedKey);
      if (cachedDel) {
        try {
          deletedRef.current = new Set(JSON.parse(cachedDel));
        } catch {
          // ignore
        }
      }
      if (isFirst) {
        const cached = localStorage.getItem(cacheKey);
        if (cached) {
          hasLocalSnapshot = true;
          try {
            const parsed = JSON.parse(cached);
            setData((prev) => {
              if (Array.isArray(prev) && !Array.isArray(parsed)) return prev;
              if (Array.isArray(parsed) && Array.isArray(prev)) return applyDeleted(parsed) as T;
              if (!Array.isArray(prev) && Array.isArray(parsed)) {
                if (parsed.length === 0) return prev;
                return prev;
              }
              return { ...prev, ...parsed };
            });
          } catch {
            // ignore
          }
        }
        queueRef.current = loadPendingQueue(namespace);
        if (queueRef.current.length > 0) {
          pendingRef.current = true;
          setHasPendingChanges(true);
        }
      }

      if (!skipQueryCache) {
        const cachedQuery = getQueryCache<T>(queryCacheKey);
        if (cachedQuery && !pendingRef.current) {
          hasLocalSnapshot = true;
          // Use the cache as an initial render value, but continue to the
          // server so shared data is always authoritative after hydration.
          setData(cachedQuery);
        }
      }
    } catch {
      // ignore
    }
    if (hasLocalSnapshot) {
      setIsLoaded(true);
    }
    try {
      const params = queryParamsRef.current;
      let url = `/api/collection/${encodeURIComponent(namespace)}`;
      if (params && Object.keys(params).length > 0) {
        const searchParams = new URLSearchParams(params);
        url += `?${searchParams.toString()}`;
      }
      const res = await fetch(url, { cache: 'no-store' });
      console.log('[RC] GET', namespace, 'status', res.status);
      if (res.ok) {
        setLoadError(null);
        const remoteRaw = await res.json();
        console.log('[RC] GET raw', namespace, 'keys', Array.isArray(remoteRaw) ? remoteRaw.length : Object.keys(remoteRaw).slice(0, 5));
        const remote = Array.isArray(remoteRaw)
          ? remoteRaw
          : remoteRaw && typeof remoteRaw === 'object'
            ? remoteRaw
            : remoteRaw;
         if (remote && typeof remote === 'object') {
          setData((prev) => {
            if (pendingRef.current && !queueRef.current[0]?.blocked) {
              console.log('[RC] GET skip because pending', namespace);
              return prev;
            }
            if (Array.isArray(prev) && !Array.isArray(remote)) return prev;
             if (Array.isArray(remote) && Array.isArray(prev)) {
               const merged = applyDeleted(remote) as T;
               const prevArr = prev as any[];
               if (Array.isArray(merged)) {
                  const map = new Map<string, any>();
                  (merged as any[]).forEach((item: any) => {
                    if (item && item.id != null) {
                      const id = String(item.id);
                      const prevItem = prevArr.find((p: any) => String(p?.id) === id);
                     if (prevItem && prevItem.bloqueado === true && !('bloqueado' in item)) {
                       map.set(id, { ...item, bloqueado: true });
                     } else {
                       map.set(id, item);
                     }
                    }
                  });
                  const result = Array.from(map.values()) as T;
                  setQueryCache(queryCacheKey, result);
                  return result;
               }
               setQueryCache(queryCacheKey, merged);
               return merged;
             }
              if (!Array.isArray(prev) && Array.isArray(remote) && remote.length === 0) {
                console.log('[RC] GET skip empty array because prev is object-like', namespace);
                return prev;
              }
              if (Array.isArray(remote)) {
                const result = applyDeleted(remote) as T;
                setQueryCache(queryCacheKey, result);
                return result;
              }
              const remoteObj = remote as Record<string, any>;
             const merged = { ...(prev as Record<string, any>) };
             for (const key of Object.keys(remoteObj)) {
               const value = remoteObj[key];
               if (Array.isArray(value) && value.length === 0 && namespace !== 'sala-jarabe-consumo-lineas') continue;
               if (value && typeof value === 'object' && !Array.isArray(value) && Object.keys(value).length === 0) continue;
               merged[key] = deepMerge(merged[key], value);
             }
             console.log('[RC] GET merged', namespace, 'keys', Object.keys(merged).slice(0, 5));
             setQueryCache(queryCacheKey, merged as T);
             return merged as T;
          });
        }
      } else {
        console.log('[RC] GET failed', namespace, 'status', res.status);
        setLoadError(`No se pudieron cargar los datos compartidos de "${namespace}" (HTTP ${res.status}).`);
      }
    } catch (error) {
      console.log('[RC] GET error', namespace, error);
      setLoadError(`No se pudieron cargar los datos compartidos de "${namespace}".`);
    }
    firstLoadRef.current = false;
    setIsLoaded(true);
    setIsLoading(false);
    if (queueRef.current.length > 0) {
      flushQueue();
    }
  }, [namespace, cacheKey, deletedKey, applyDeleted, flushQueue, queryCacheKey, getQueryCache, setQueryCache]);

  useEffect(() => {
    if (previousQueryParamsKeyRef.current !== queryParamsKey) {
      previousQueryParamsKeyRef.current = queryParamsKey;
      setIsLoaded(false);
    }
    if (enabled) void load();
  }, [enabled, load, queryParamsKey]);

  useEffect(() => {
    if (!enabled) return;
    const resumeQueueAfterLogin = () => {
      if (loadError) void load(true);
      if (queueRef.current.length > 0) void flushQueue();
    };
    window.addEventListener(AUTH_SESSION_READY_EVENT, resumeQueueAfterLogin);
    return () => window.removeEventListener(AUTH_SESSION_READY_EVENT, resumeQueueAfterLogin);
  }, [enabled, flushQueue, load, loadError]);

  useEffect(() => {
    if (!enabled || !isLoaded) return;
    const interval = setInterval(() => {
      load(true);
    }, POLL_INTERVAL);
    const onVisible = () => {
      if (document.visibilityState === 'visible') load(true);
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      clearInterval(interval);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [enabled, isLoaded, load]);

  return { data, setData: setDataSynced, setDataLocal, patchData, savePatch, upsertItems, removeItem, removeKey, isLoaded, isLoading, isSaving, hasPendingChanges, loadError, syncError };
}
