import type { PluginListenerHandle } from '@capacitor/core';
import type { CapacitorAudioRecorderPlugin, StopRecordingResult } from '@capgo/capacitor-audio-recorder';
import type { MicrophoneLease } from '~/utils/mobileMicrophoneLease';
import { onBeforeUnmount, readonly, ref, shallowRef, watch, type Ref } from 'vue';
import {
  STORY_INGESTION_AUDIO_MAX_BYTES,
  STORY_INGESTION_AUDIO_MAX_DURATION_MS
} from '~~/lib/domain/storyIngestion';

export type LifeSetupRecordingTake = {
  blob: Blob;
  mimeType: string;
  durationMs: number;
  playbackUrl: string;
  nativeUri: string | null;
};

type StoredNativePath = { uri: string; createdAt: number; ownerUserId: string | null };
type StorageLike = Pick<Storage, 'getItem' | 'setItem'>;
type DocumentLike = Pick<Document, 'addEventListener' | 'removeEventListener' | 'visibilityState'>;

export type LifeSetupRecorderDependencies = {
  client: boolean;
  native: boolean;
  now: () => number;
  setInterval: typeof globalThis.setInterval;
  clearInterval: typeof globalThis.clearInterval;
  getRecorder: () => Promise<CapacitorAudioRecorderPlugin>;
  readNativeFile: (uri: string) => Promise<string>;
  deleteNativeFile: (uri: string) => Promise<'deleted' | 'missing'>;
  createObjectURL: (blob: Blob) => string;
  revokeObjectURL: (url: string) => void;
  storage: StorageLike | null;
  document: DocumentLike | null;
  addNativeAppStateListener: ((listener: (active: boolean) => void) => Promise<PluginListenerHandle>) | null;
  ownerUserId: () => string | null;
  microphoneLease: MicrophoneLease | null;
};

const NATIVE_PATHS_KEY = 'story.lifeSetup.tempAudio.v1';
const NATIVE_PATH_MAX_AGE_MS = 24 * 60 * 60 * 1000;

function isFeatureOwnedNativePath(uri: string) {
  const path = uri.split(/[?#]/, 1)[0] ?? '';
  return /\/(?:CapacitorAudioRecorder|capacitor-audio-recorder)\/[^/]+\.m4a$/i.test(path);
}

function decodeBase64(value: string) {
  const binary = atob(value);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
  return bytes;
}

function mimeForUri(uri: string) {
  const path = uri.toLowerCase().split(/[?#]/, 1)[0] ?? '';
  if (path.endsWith('.m4a') || path.endsWith('.mp4')) return 'audio/mp4';
  if (path.endsWith('.aac')) return 'audio/aac';
  if (path.endsWith('.ogg')) return 'audio/ogg';
  if (path.endsWith('.webm')) return 'audio/webm';
  return null;
}

function isMissingFileError(reason: unknown) {
  const message = reason instanceof Error ? reason.message : String(reason ?? '');
  return /not[ _-]?found|does not exist|no such file/i.test(message);
}

async function defaultDeleteNativeFile(uri: string): Promise<'deleted' | 'missing'> {
  const { Filesystem } = await import('@capacitor/filesystem');
  try {
    await Filesystem.deleteFile({ path: uri });
    return 'deleted';
  } catch (reason) {
    if (isMissingFileError(reason)) return 'missing';
    throw reason;
  }
}

function defaultStorage(): StorageLike | null {
  try { return typeof localStorage === 'undefined' ? null : localStorage; } catch { return null; }
}

function readRegisteredPaths(storage: StorageLike | null): StoredNativePath[] {
  if (!storage) return [];
  try {
    const value = JSON.parse(storage.getItem(NATIVE_PATHS_KEY) ?? '[]');
    return Array.isArray(value)
      ? value.filter((item) => typeof item?.uri === 'string' && isFeatureOwnedNativePath(item.uri) && typeof item?.createdAt === 'number')
        .map(item => ({
          uri: item.uri,
          createdAt: item.createdAt,
          ownerUserId: typeof item.ownerUserId === 'string' && item.ownerUserId ? item.ownerUserId : null
        }))
      : [];
  } catch { return []; }
}

function writeRegisteredPaths(storage: StorageLike | null, paths: StoredNativePath[]) {
  if (!storage) return;
  try { storage.setItem(NATIVE_PATHS_KEY, JSON.stringify(paths)); } catch { /* unavailable storage */ }
}

async function cleanupRegisteredPaths(args: {
  storage: StorageLike | null;
  shouldDelete: (item: StoredNativePath) => boolean;
  deleteNativeFile: LifeSetupRecorderDependencies['deleteNativeFile'];
  canContinue?: () => boolean;
}) {
  const paths = readRegisteredPaths(args.storage);
  const retained: StoredNativePath[] = [];
  const removed = new Set<string>();
  for (const item of paths) {
    if (args.canContinue?.() === false) {
      retained.push(item);
      continue;
    }
    if (!args.shouldDelete(item)) {
      retained.push(item);
      continue;
    }
    try {
      await args.deleteNativeFile(item.uri);
      removed.add(item.uri);
    } catch { retained.push(item); }
  }
  // A different recorder can register a new take while filesystem deletion is
  // in flight. Merge the latest registry so cleanup never erases its retry path.
  const latest = readRegisteredPaths(args.storage).filter((item) => !removed.has(item.uri));
  writeRegisteredPaths(args.storage, [...new Map(
    [...retained, ...latest].map((item) => [item.uri, item])
  ).values()]);
}

export async function cleanupStaleLifeSetupRecordings(overrides: Partial<LifeSetupRecorderDependencies> = {}) {
  const client = overrides.client ?? import.meta.client;
  const native = overrides.native ?? (client && isCapacitorNativeRuntime());
  if (!client || !native) return;
  const now = overrides.now?.() ?? Date.now();
  await cleanupRegisteredPaths({
    storage: overrides.storage ?? defaultStorage(),
    shouldDelete: (item) => now - item.createdAt >= NATIVE_PATH_MAX_AGE_MS,
    deleteNativeFile: overrides.deleteNativeFile ?? defaultDeleteNativeFile
  });
}

export async function cleanupAllLifeSetupRecordings(
  ownerUserId: string,
  overrides: Partial<LifeSetupRecorderDependencies> = {}
) {
  const client = overrides.client ?? import.meta.client;
  const native = overrides.native ?? (client && isCapacitorNativeRuntime());
  if (!client || !native || !ownerUserId) return;
  await cleanupRegisteredPaths({
    storage: overrides.storage ?? defaultStorage(),
    shouldDelete: item => item.ownerUserId === ownerUserId,
    deleteNativeFile: overrides.deleteNativeFile ?? defaultDeleteNativeFile,
    canContinue: () => (overrides.ownerUserId?.() ?? ownerUserId) === ownerUserId
  });
}

async function defaultRecorder() {
  const module = await import('@capgo/capacitor-audio-recorder');
  const plugin = module.CapacitorAudioRecorder;
  // Capacitor plugin proxies synthesize any property access, including `then`.
  // Returning one directly from an async function makes Promise resolution
  // mistake it for a thenable and call a nonexistent native method. Keep the
  // proxy behind a plain adapter so web recording can initialize normally.
  return {
    startRecording: options => plugin.startRecording(options),
    pauseRecording: () => plugin.pauseRecording(),
    resumeRecording: () => plugin.resumeRecording(),
    stopRecording: () => plugin.stopRecording(),
    cancelRecording: () => plugin.cancelRecording(),
    getRecordingStatus: () => plugin.getRecordingStatus(),
    getCurrentAmplitude: () => plugin.getCurrentAmplitude(),
    checkPermissions: () => plugin.checkPermissions(),
    requestPermissions: () => plugin.requestPermissions(),
    addListener: plugin.addListener.bind(plugin) as CapacitorAudioRecorderPlugin['addListener'],
    removeAllListeners: () => plugin.removeAllListeners(),
    getPluginVersion: () => plugin.getPluginVersion()
  } as CapacitorAudioRecorderPlugin;
}

async function defaultReadNativeFile(uri: string) {
  const { Filesystem } = await import('@capacitor/filesystem');
  const file = await Filesystem.readFile({ path: uri });
  if (typeof file.data !== 'string') throw new Error('Could not read the recording');
  return file.data;
}

async function defaultNativeAppStateListener(listener: (active: boolean) => void) {
  const { App } = await import('@capacitor/app');
  return await App.addListener('appStateChange', ({ isActive }) => listener(isActive));
}

function resolveDependencies(overrides: Partial<LifeSetupRecorderDependencies>): LifeSetupRecorderDependencies {
  const client = overrides.client ?? import.meta.client;
  const native = overrides.native ?? (client && isCapacitorNativeRuntime());
  return {
    client,
    native,
    now: overrides.now ?? Date.now,
    setInterval: overrides.setInterval ?? globalThis.setInterval.bind(globalThis),
    clearInterval: overrides.clearInterval ?? globalThis.clearInterval.bind(globalThis),
    getRecorder: overrides.getRecorder ?? defaultRecorder,
    readNativeFile: overrides.readNativeFile ?? defaultReadNativeFile,
    deleteNativeFile: overrides.deleteNativeFile ?? defaultDeleteNativeFile,
    createObjectURL: overrides.createObjectURL ?? URL.createObjectURL.bind(URL),
    revokeObjectURL: overrides.revokeObjectURL ?? URL.revokeObjectURL.bind(URL),
    storage: overrides.storage ?? defaultStorage(),
    document: overrides.document ?? (client && typeof document !== 'undefined' ? document : null),
    addNativeAppStateListener: overrides.addNativeAppStateListener ?? (native ? defaultNativeAppStateListener : null),
    ownerUserId: overrides.ownerUserId ?? (() => null),
    microphoneLease: overrides.microphoneLease ?? null
  };
}

export function createLifeSetupRecorderController(overrides: Partial<LifeSetupRecorderDependencies> = {}) {
  const dependencies = resolveDependencies(overrides);
  const status = ref<'idle' | 'recording' | 'paused' | 'stopped' | 'unavailable'>('idle');
  const elapsedMs = ref(0);
  const take = shallowRef<LifeSetupRecordingTake | null>(null);
  const error = ref<string | null>(null);
  const pauseSupported = ref(true);
  let listeners: PluginListenerHandle[] = [];
  let timer: ReturnType<typeof setInterval> | null = null;
  let activeStartedAt = 0;
  let accumulatedActiveMs = 0;
  let appStateHandle: PluginListenerHandle | null = null;
  let operationGeneration = 0;
  let activeGeneration: number | null = null;
  let microphoneToken: number | null = null;
  let nativeStartPending = false;
  let nativeCancellation: Promise<void> | null = null;
  const cancelPluginRecording = () => {
    if (!dependencies.native) return dependencies.getRecorder().then(plugin => plugin.cancelRecording());
    if (!nativeCancellation) {
      nativeCancellation = dependencies.getRecorder().then(plugin => plugin.cancelRecording())
        .finally(() => { nativeCancellation = null; });
    }
    return nativeCancellation;
  };
  const finishMicrophone = (token: number | null, confirmed: boolean) => {
    if (token === null || microphoneToken !== token) return;
    if (confirmed) {
      dependencies.microphoneLease?.unblock(token);
      dependencies.microphoneLease?.release(token);
    }
    else dependencies.microphoneLease?.block(token);
    if (confirmed) microphoneToken = null;
  };
  let settling: { generation: number; promise: Promise<LifeSetupRecordingTake | null> } | null = null;
  let settledResult: { generation: number; take: LifeSetupRecordingTake } | null = null;
  let stopping: { generation: number; promise: Promise<LifeSetupRecordingTake | null> } | null = null;
  let visibilityAttached = false;

  const clearTimer = () => {
    if (timer) dependencies.clearInterval(timer);
    timer = null;
  };

  const updateElapsed = () => {
    elapsedMs.value = Math.min(
      STORY_INGESTION_AUDIO_MAX_DURATION_MS,
      accumulatedActiveMs + (status.value === 'recording' ? dependencies.now() - activeStartedAt : 0)
    );
  };

  const tick = () => {
    updateElapsed();
    if (elapsedMs.value >= STORY_INGESTION_AUDIO_MAX_DURATION_MS && !stopping) {
      clearTimer();
      void stop();
    }
  };

  const recordingOwners = new Map<number, string | null>();
  const registerNativePath = (uri: string, ownerUserId: string | null) => {
    if (!isFeatureOwnedNativePath(uri)) return;
    const paths = readRegisteredPaths(dependencies.storage).filter((item) => item.uri !== uri);
    paths.push({ uri, createdAt: dependencies.now(), ownerUserId });
    writeRegisteredPaths(dependencies.storage, paths);
  };

  const releaseNativePath = async (uri: string) => {
    if (!readRegisteredPaths(dependencies.storage).some((item) => item.uri === uri)) return;
    try {
      await dependencies.deleteNativeFile(uri);
      writeRegisteredPaths(dependencies.storage, readRegisteredPaths(dependencies.storage).filter((item) => item.uri !== uri));
    } catch { /* retain registration for bounded startup cleanup */ }
  };

  const normalizeResult = async (result: StopRecordingResult, generation: number): Promise<LifeSetupRecordingTake> => {
    let blob = result.blob;
    const nativeUri = result.uri ?? null;
    const blobMime = blob?.type?.toLowerCase().split(';', 1)[0] ?? '';
    const mimeType = blobMime.startsWith('audio/') ? blobMime : (nativeUri ? mimeForUri(nativeUri) : null);
    if (!mimeType) throw new Error('The recording format is not supported. Please record again.');
    if (nativeUri) registerNativePath(nativeUri, recordingOwners.get(generation) ?? null);
    if (!blob && nativeUri) {
      try {
        blob = new Blob([decodeBase64(await dependencies.readNativeFile(nativeUri))], { type: mimeType });
      } catch (reason) {
        await releaseNativePath(nativeUri);
        throw reason;
      }
    }
    if (blob && blob.type !== mimeType) blob = new Blob([blob], { type: mimeType });
    if (!blob || blob.size === 0) {
      if (nativeUri) await releaseNativePath(nativeUri);
      throw new Error('The recording is empty. Please record again.');
    }
    if (blob.size > STORY_INGESTION_AUDIO_MAX_BYTES) {
      if (nativeUri) await releaseNativePath(nativeUri);
      throw new Error('The recording is too large. Please make a shorter recording.');
    }
    const durationMs = Math.min(STORY_INGESTION_AUDIO_MAX_DURATION_MS, Math.max(0, Math.round(result.duration ?? elapsedMs.value)));
    return { blob, mimeType, durationMs, playbackUrl: dependencies.createObjectURL(blob), nativeUri };
  };

  const releaseTake = async () => {
    const pending = settling?.promise;
    if (pending) await pending.catch(() => null);
    const current = take.value;
    if (current?.playbackUrl) dependencies.revokeObjectURL(current.playbackUrl);
    if (current?.nativeUri) await releaseNativePath(current.nativeUri);
    take.value = null;
    settledResult = null;
    elapsedMs.value = 0;
    if (status.value === 'stopped') status.value = 'idle';
  };

  const settle = (result: StopRecordingResult, generation: number) => {
    if (settledResult?.generation === generation) return Promise.resolve(settledResult.take);
    if (settling?.generation === generation) return settling.promise;
    const promise = normalizeResult(result, generation).then(async (next) => {
      if (generation !== operationGeneration || activeGeneration !== generation) {
        dependencies.revokeObjectURL(next.playbackUrl);
        if (next.nativeUri) await releaseNativePath(next.nativeUri);
        return null;
      }
      settledResult = { generation, take: next };
      take.value = next;
      status.value = 'stopped';
      return next;
    }).finally(() => {
      recordingOwners.delete(generation);
      if (settling?.generation === generation) settling = null;
    });
    settling = { generation, promise };
    return promise;
  };

  const handleStopped = async (result: StopRecordingResult, eventGeneration: number) => {
    const token = microphoneToken;
    const generation = stopping?.generation ?? eventGeneration;
    if (generation == null) return;
    if (activeGeneration !== generation || eventGeneration !== generation) return;
    if (!stopping && status.value !== 'recording' && status.value !== 'paused') return;
    if (!stopping) {
      const pluginStatus = await dependencies.getRecorder().then((plugin) => plugin.getRecordingStatus()).catch(() => null);
      if (pluginStatus?.status === 'RECORDING' || pluginStatus?.status === 'PAUSED') return;
      if (dependencies.native && pluginStatus?.status !== 'INACTIVE') { finishMicrophone(token, false); return; }
    }
    finishMicrophone(token, true);
    await settle(result, generation);
  };

  const removeListeners = async () => {
    const handles = listeners;
    listeners = [];
    await Promise.all(handles.map((handle) => handle.remove().catch(() => undefined)));
    await appStateHandle?.remove().catch(() => undefined);
    appStateHandle = null;
  };

  const handleVisibilityChange = () => {
    if (dependencies.document?.visibilityState === 'hidden' && status.value === 'recording') void pause();
  };

  const ensureListeners = async (generation: number) => {
    if (listeners.length) return;
    const plugin = await dependencies.getRecorder();
    if (generation !== operationGeneration) return;
    const added = [
      await plugin.addListener('recordingStopped', (result) => {
        void handleStopped(result, generation).catch((reason) => {
          if (generation === operationGeneration) error.value = String(reason?.message ?? reason);
        });
      }),
      await plugin.addListener('recordingPaused', () => {
        if (generation !== operationGeneration || activeGeneration !== generation) return;
        if (status.value === 'recording') {
          accumulatedActiveMs += dependencies.now() - activeStartedAt;
          status.value = 'paused';
          updateElapsed();
        }
      }),
      await plugin.addListener('recordingError', (event) => {
        if (generation !== operationGeneration || activeGeneration !== generation) return;
        clearTimer();
        operationGeneration += 1;
        activeGeneration = null;
        recordingOwners.delete(generation);
        status.value = 'idle';
        error.value = event.message || 'Recording stopped unexpectedly.';
        const token = microphoneToken;
        void cancelPluginRecording().then(() => { if (!nativeStartPending) finishMicrophone(token, true); })
          .catch(() => finishMicrophone(token, false));
      })
    ];
    if (generation !== operationGeneration) {
      await Promise.all(added.map((handle) => handle.remove().catch(() => undefined)));
      return;
    }
    listeners = added;
    if (dependencies.addNativeAppStateListener) {
      const handle = await dependencies.addNativeAppStateListener((active) => {
        if (!active && status.value === 'recording') void pause();
      });
      if (generation !== operationGeneration) await handle.remove().catch(() => undefined);
      else appStateHandle = handle;
    }
    if (dependencies.document && !visibilityAttached) {
      dependencies.document.addEventListener('visibilitychange', handleVisibilityChange);
      visibilityAttached = true;
    }
  };

  const start = async () => {
    if (status.value === 'recording' || status.value === 'paused' || (dependencies.native && nativeStartPending)) return;
    const token = dependencies.native ? dependencies.microphoneLease?.acquire('life_setup') ?? null : null;
    if (dependencies.native && dependencies.microphoneLease && token === null) {
      error.value = 'The microphone is already in use. Stop the other recording first.';
      return;
    }
    microphoneToken = token;
    nativeStartPending = dependencies.native;
    const generation = ++operationGeneration;
    recordingOwners.set(generation, dependencies.ownerUserId());
    activeGeneration = generation;
    error.value = null;
    let startIssued = false;
    try {
      await releaseTake();
      if (generation !== operationGeneration) { finishMicrophone(token, true); return; }
      await removeListeners();
      if (generation !== operationGeneration) { finishMicrophone(token, true); return; }
      const plugin = await dependencies.getRecorder();
      if (generation !== operationGeneration) { finishMicrophone(token, true); return; }
      await ensureListeners(generation);
      if (generation !== operationGeneration) { finishMicrophone(token, true); return; }
      const permission = await plugin.requestPermissions();
      if (generation !== operationGeneration) { finishMicrophone(token, true); return; }
      if (permission.recordAudio !== 'granted') throw new Error('Microphone access was denied. You can still use Write.');
      accumulatedActiveMs = 0;
      activeStartedAt = dependencies.now();
      settledResult = null;
      startIssued = true;
      await plugin.startRecording(dependencies.native ? { bitRate: 8_000, sampleRate: 44_100 } : undefined);
      if (generation !== operationGeneration) {
        const cleaned = await cancelPluginRecording().then(() => true).catch(() => false);
        finishMicrophone(token, cleaned);
        return;
      }
      status.value = 'recording';
      timer = dependencies.setInterval(tick, 250);
      tick();
    } catch (reason: any) {
      const cleaned = !dependencies.native || !startIssued || await cancelPluginRecording().then(() => true).catch(() => false);
      finishMicrophone(token, cleaned);
      if (generation !== operationGeneration) return;
      activeGeneration = null;
      status.value = 'idle';
      error.value = reason?.message ?? 'Recording is unavailable. You can still use Write.';
    } finally {
      nativeStartPending = false;
      if (generation !== operationGeneration) recordingOwners.delete(generation);
    }
  };

  const pause = async () => {
    if (status.value !== 'recording') return;
    accumulatedActiveMs += dependencies.now() - activeStartedAt;
    status.value = 'paused';
    updateElapsed();
    try { await (await dependencies.getRecorder()).pauseRecording(); }
    catch { pauseSupported.value = false; await stop(); }
  };

  const resume = async () => {
    if (status.value !== 'paused' || activeGeneration == null) return;
    try {
      await (await dependencies.getRecorder()).resumeRecording();
      activeStartedAt = dependencies.now();
      status.value = 'recording';
      if (!timer) timer = dependencies.setInterval(tick, 250);
    } catch (reason: any) { error.value = reason?.message ?? 'Could not resume. Your recording is still paused.'; }
  };

  function stop(): Promise<LifeSetupRecordingTake | null> {
    if (stopping) return stopping.promise;
    if (status.value !== 'recording' && status.value !== 'paused') return Promise.resolve(take.value);
    const generation = activeGeneration;
    const token = microphoneToken;
    if (generation == null) return Promise.resolve(null);
    clearTimer();
    if (status.value === 'recording') accumulatedActiveMs += dependencies.now() - activeStartedAt;
    status.value = 'paused';
    updateElapsed();
    const operation: { generation: number; promise: Promise<LifeSetupRecordingTake | null> } = {
      generation,
      promise: Promise.resolve(null)
    };
    operation.promise = (async () => {
      try {
        const result = await (await dependencies.getRecorder()).stopRecording();
        finishMicrophone(token, true);
        return await settle(result, generation);
      } catch (reason: any) {
        finishMicrophone(token, false);
        if (generation === operationGeneration) {
          activeGeneration = null;
          status.value = 'idle';
          error.value = reason?.message ?? 'Could not stop the recording.';
        }
        return null;
      } finally {
        recordingOwners.delete(generation);
        if (stopping === operation) stopping = null;
      }
    })();
    stopping = operation;
    return operation.promise;
  }

  const cancel = async () => {
    const token = microphoneToken;
    const generation = activeGeneration;
    const hasPendingStop = !!stopping;
    operationGeneration += 1;
    activeGeneration = null;
    if (generation != null && !hasPendingStop) recordingOwners.delete(generation);
    clearTimer();
    const shouldCancelPlugin = status.value === 'recording' || status.value === 'paused' || !!stopping || !!nativeCancellation
      || (token !== null && !!dependencies.microphoneLease?.current()?.blocked);
    status.value = 'idle';
    if (shouldCancelPlugin) {
      try { await cancelPluginRecording(); if (!nativeStartPending) finishMicrophone(token, true); }
      catch { finishMicrophone(token, false); }
    }
    if (!shouldCancelPlugin && !nativeStartPending) finishMicrophone(token, true);
    await releaseTake();
  };

  const discardTake = async () => {
    const generation = activeGeneration;
    operationGeneration += 1;
    activeGeneration = null;
    if (generation != null) recordingOwners.delete(generation);
    await releaseTake();
  };

  const teardown = async (options: { keepTake?: boolean } = {}) => {
    const token = microphoneToken;
    const generation = activeGeneration;
    const hasPendingStop = !!stopping;
    operationGeneration += 1;
    activeGeneration = null;
    if (generation != null && !hasPendingStop) recordingOwners.delete(generation);
    clearTimer();
    const shouldCancelPlugin = status.value === 'recording' || status.value === 'paused' || !!stopping || !!nativeCancellation
      || (token !== null && !!dependencies.microphoneLease?.current()?.blocked);
    status.value = 'idle';
    if (shouldCancelPlugin) {
      try { await cancelPluginRecording(); if (!nativeStartPending) finishMicrophone(token, true); }
      catch { finishMicrophone(token, false); }
    }
    if (!shouldCancelPlugin && !nativeStartPending) finishMicrophone(token, true);
    if (!options.keepTake) await releaseTake();
    await removeListeners();
    if (dependencies.document && visibilityAttached) {
      dependencies.document.removeEventListener('visibilitychange', handleVisibilityChange);
      visibilityAttached = false;
    }
  };

  return {
    status: readonly(status), elapsedMs: readonly(elapsedMs), take: readonly(take), error: readonly(error),
    pauseSupported: readonly(pauseSupported), start, pause, resume, stop, cancel, discardTake, teardown,
    /** Ticket-scoped deterministic test hook; production timing still uses the interval above. */
    advanceClock: tick
  };
}

export function useLifeSetupRecorder(options: {
  dependencies?: Partial<LifeSetupRecorderDependencies>;
  user?: Ref<{ id?: string } | null>;
  registerLifecycle?: boolean;
} = {}) {
  const user: Ref<unknown> = options.user ?? useSupabaseUser();
  const accountId = (value: unknown) => {
    if (!value || typeof value !== 'object') return null;
    const candidate = value as { id?: unknown; sub?: unknown };
    const id = typeof candidate.sub === 'string' ? candidate.sub : typeof candidate.id === 'string' ? candidate.id : null;
    return id?.trim() || null;
  };
  const controller = createLifeSetupRecorderController({
    ...options.dependencies,
    microphoneLease: options.dependencies?.microphoneLease ?? (isCapacitorNativeRuntime() ? useMobileMicrophoneLease() : null),
    ownerUserId: options.dependencies?.ownerUserId ?? (() => accountId(user.value))
  });
  watch(user, (current, previous) => {
    const previousId = accountId(previous);
    if (previousId && accountId(current) !== previousId) void controller.teardown();
  });
  if (options.dependencies?.client ?? import.meta.client) void cleanupStaleLifeSetupRecordings(options.dependencies);
  if (options.registerLifecycle !== false) onBeforeUnmount(() => { void controller.teardown(); });
  return controller;
}
