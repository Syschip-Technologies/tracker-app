import type { PluginListenerHandle } from '@capacitor/core';
import type { StopRecordingResult } from '@capgo/capacitor-audio-recorder';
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

const NATIVE_PATHS_KEY = 'story.lifeSetup.tempAudio.v1';
const NATIVE_PATH_MAX_AGE_MS = 24 * 60 * 60 * 1000;

function decodeBase64(value: string) {
  const binary = atob(value);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
  return bytes;
}

function mimeForUri(uri: string) {
  const path = uri.toLowerCase();
  if (path.endsWith('.m4a') || path.endsWith('.mp4')) return 'audio/mp4';
  if (path.endsWith('.aac')) return 'audio/aac';
  if (path.endsWith('.ogg')) return 'audio/ogg';
  return 'audio/webm';
}

async function deleteNativePath(uri: string) {
  const { Filesystem } = await import('@capacitor/filesystem');
  await Filesystem.deleteFile({ path: uri }).catch(() => undefined);
}

function readRegisteredPaths(): Array<{ uri: string; createdAt: number }> {
  try {
    const value = JSON.parse(localStorage.getItem(NATIVE_PATHS_KEY) ?? '[]');
    return Array.isArray(value) ? value.filter((item) => typeof item?.uri === 'string' && typeof item?.createdAt === 'number') : [];
  } catch { return []; }
}

function writeRegisteredPaths(paths: Array<{ uri: string; createdAt: number }>) {
  try { localStorage.setItem(NATIVE_PATHS_KEY, JSON.stringify(paths)); } catch { /* unavailable storage */ }
}

export async function cleanupStaleLifeSetupRecordings() {
  if (!import.meta.client || !isCapacitorNativeRuntime()) return;
  const now = Date.now();
  const paths = readRegisteredPaths();
  const stale = paths.filter((item) => now - item.createdAt >= NATIVE_PATH_MAX_AGE_MS);
  await Promise.all(stale.map((item) => deleteNativePath(item.uri)));
  writeRegisteredPaths(paths.filter((item) => now - item.createdAt < NATIVE_PATH_MAX_AGE_MS));
}

export async function cleanupAllLifeSetupRecordings() {
  if (!import.meta.client || !isCapacitorNativeRuntime()) return;
  const paths = readRegisteredPaths();
  await Promise.all(paths.map((item) => deleteNativePath(item.uri)));
  writeRegisteredPaths([]);
}

export function useLifeSetupRecorder() {
  const status = ref<'idle' | 'recording' | 'paused' | 'stopped' | 'unavailable'>('idle');
  const elapsedMs = ref(0);
  const take = shallowRef<LifeSetupRecordingTake | null>(null);
  const error = ref<string | null>(null);
  const pauseSupported = ref(true);
  const listeners: PluginListenerHandle[] = [];
  let timer: ReturnType<typeof setInterval> | null = null;
  let activeStartedAt = 0;
  let accumulatedActiveMs = 0;
  let recorderModule: typeof import('@capgo/capacitor-audio-recorder') | null = null;
  let settling: Promise<LifeSetupRecordingTake> | null = null;
  let settledResult: LifeSetupRecordingTake | null = null;
  let appStateHandle: PluginListenerHandle | null = null;
  let isStopping = false;
  let operationGeneration = 0;

  const recorder = async () => {
    if (!import.meta.client) throw new Error('Recording is only available in the app');
    recorderModule ??= await import('@capgo/capacitor-audio-recorder');
    return recorderModule.CapacitorAudioRecorder;
  };

  const clearTimer = () => {
    if (timer) clearInterval(timer);
    timer = null;
  };

  const tick = () => {
    elapsedMs.value = Math.min(STORY_INGESTION_AUDIO_MAX_DURATION_MS,
      accumulatedActiveMs + (status.value === 'recording' ? Date.now() - activeStartedAt : 0));
    if (elapsedMs.value >= STORY_INGESTION_AUDIO_MAX_DURATION_MS && !isStopping) {
      clearTimer();
      void stop();
    }
  };

  const registerNativePath = (uri: string) => {
    const paths = readRegisteredPaths().filter((item) => item.uri !== uri);
    paths.push({ uri, createdAt: Date.now() });
    writeRegisteredPaths(paths);
  };

  const unregisterNativePath = (uri: string) => {
    writeRegisteredPaths(readRegisteredPaths().filter((item) => item.uri !== uri));
  };

  const normalizeResult = async (result: StopRecordingResult): Promise<LifeSetupRecordingTake> => {
    let blob = result.blob;
    const nativeUri = result.uri ?? null;
    const blobMime = blob?.type?.toLowerCase() ?? '';
    let mimeType = blobMime.startsWith('audio/') ? blobMime : (nativeUri ? mimeForUri(nativeUri) : 'audio/webm');
    if (nativeUri) registerNativePath(nativeUri);
    if (!blob && nativeUri) {
      try {
        const { Filesystem } = await import('@capacitor/filesystem');
        const file = await Filesystem.readFile({ path: nativeUri });
        if (typeof file.data !== 'string') throw new Error('Could not read the recording');
        blob = new Blob([decodeBase64(file.data)], { type: mimeType });
      } catch (reason) {
        await deleteNativePath(nativeUri); unregisterNativePath(nativeUri);
        throw reason;
      }
    }
    if (blob && blob.type !== mimeType) blob = new Blob([blob], { type: mimeType });
    if (!blob || blob.size === 0) {
      if (nativeUri) { await deleteNativePath(nativeUri); unregisterNativePath(nativeUri); }
      throw new Error('The recording is empty. Please record again.');
    }
    if (blob.size > STORY_INGESTION_AUDIO_MAX_BYTES) {
      if (nativeUri) { await deleteNativePath(nativeUri); unregisterNativePath(nativeUri); }
      throw new Error('The recording is too large. Please make a shorter recording.');
    }
    const durationMs = Math.min(STORY_INGESTION_AUDIO_MAX_DURATION_MS, Math.max(0, Math.round(result.duration ?? elapsedMs.value)));
    return { blob, mimeType, durationMs, playbackUrl: URL.createObjectURL(blob), nativeUri };
  };

  const settle = (result: StopRecordingResult) => {
    if (settledResult) return Promise.resolve(settledResult);
    if (settling) return settling;
    settling = normalizeResult(result).then((next) => {
      if (status.value === 'idle') {
        if (next.nativeUri) { void deleteNativePath(next.nativeUri); unregisterNativePath(next.nativeUri); }
        if (next.playbackUrl) URL.revokeObjectURL(next.playbackUrl);
        return next;
      }
      settledResult = next; take.value = next; status.value = 'stopped'; return next;
    }).finally(() => { settling = null; });
    return settling;
  };

  const ensureListeners = async () => {
    if (listeners.length) return;
    const plugin = await recorder();
    listeners.push(await plugin.addListener('recordingStopped', (result) => { void settle(result).catch((reason) => { error.value = String(reason?.message ?? reason); }); }));
    listeners.push(await plugin.addListener('recordingPaused', () => {
      if (status.value === 'recording') {
        accumulatedActiveMs += Date.now() - activeStartedAt; status.value = 'paused'; tick();
      }
    }));
    listeners.push(await plugin.addListener('recordingError', (event) => {
      clearTimer(); status.value = 'idle'; error.value = event.message || 'Recording stopped unexpectedly.';
      void plugin.cancelRecording().catch(() => undefined);
    }));
    if (isCapacitorNativeRuntime()) {
      const { App } = await import('@capacitor/app');
      appStateHandle = await App.addListener('appStateChange', ({ isActive }) => {
        if (!isActive && status.value === 'recording') void pause();
      });
    }
  };

  const discardTake = async () => {
    const current = take.value;
    if (current?.playbackUrl) URL.revokeObjectURL(current.playbackUrl);
    if (current?.nativeUri) { await deleteNativePath(current.nativeUri); unregisterNativePath(current.nativeUri); }
    take.value = null; settledResult = null; settling = null; elapsedMs.value = 0;
    if (status.value === 'stopped') status.value = 'idle';
  };

  const start = async () => {
    const currentOp = ++operationGeneration;
    error.value = null;
    await discardTake();
    if (operationGeneration !== currentOp) return;
    try {
      const plugin = await recorder();
      if (operationGeneration !== currentOp) return;
      await ensureListeners();
      if (operationGeneration !== currentOp) return;
      const permission = await plugin.requestPermissions();
      if (operationGeneration !== currentOp) return;
      if (permission.recordAudio !== 'granted') throw new Error('Microphone access was denied. You can still use Write.');
      accumulatedActiveMs = 0; activeStartedAt = Date.now(); settledResult = null;
      await plugin.startRecording(isCapacitorNativeRuntime() ? { bitRate: 64_000, sampleRate: 44_100 } : undefined);
      if (operationGeneration !== currentOp) {
        await plugin.cancelRecording().catch(() => undefined);
        return;
      }
      status.value = 'recording';
      timer = setInterval(tick, 250); tick();
    } catch (reason: any) {
      if (operationGeneration !== currentOp) return;
      status.value = 'idle'; error.value = reason?.message ?? 'Recording is unavailable. You can still use Write.';
    }
  };

  const pause = async () => {
    if (status.value !== 'recording') return;
    accumulatedActiveMs += Date.now() - activeStartedAt; status.value = 'paused'; tick();
    try { await (await recorder()).pauseRecording(); }
    catch { pauseSupported.value = false; await stop(); }
  };

  const resume = async () => {
    if (status.value !== 'paused') return;
    try { await (await recorder()).resumeRecording(); activeStartedAt = Date.now(); status.value = 'recording'; }
    catch (reason: any) { error.value = reason?.message ?? 'Could not resume. Your recording is still paused.'; }
  };

  async function stop() {
    if (isStopping) return settling ?? settledResult ?? take.value;
    if (status.value !== 'recording' && status.value !== 'paused') return take.value;
    isStopping = true;
    clearTimer();
    if (status.value === 'recording') accumulatedActiveMs += Date.now() - activeStartedAt;
    status.value = 'paused'; tick();
    try {
      const plugin = await recorder();
      return await settle(await plugin.stopRecording());
    }
    catch (reason: any) { status.value = 'idle'; error.value = reason?.message ?? 'Could not stop the recording.'; return null; }
    finally { isStopping = false; }
  }

  const cancel = async () => {
    operationGeneration++;
    clearTimer();
    isStopping = false;
    if (status.value === 'recording' || status.value === 'paused') {
      try {
        const plugin = await recorder();
        await plugin.cancelRecording().catch(() => undefined);
      } catch { /* ignore */ }
    }
    await discardTake(); status.value = 'idle';
  };

  const handleVisibilityChange = () => {
    if (typeof document !== 'undefined' && document.visibilityState === 'hidden' && status.value === 'recording') {
      void pause();
    }
  };
  if (import.meta.client && typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', handleVisibilityChange);
  }

  const teardown = async (options: { keepTake?: boolean } = {}) => {
    clearTimer();
    if (typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    }
    if (status.value === 'recording' || status.value === 'paused') await stop();
    if (!options.keepTake) await discardTake();
    await Promise.all(listeners.splice(0).map((handle) => handle.remove().catch(() => undefined)));
    await appStateHandle?.remove().catch(() => undefined); appStateHandle = null;
  };

  const user = useSupabaseUser();
  watch(user, (current, previous) => {
    if (previous?.id && current?.id !== previous.id) void teardown();
  });
  if (import.meta.client) void cleanupStaleLifeSetupRecordings();
  onBeforeUnmount(() => { void teardown(); });

  return { status: readonly(status), elapsedMs: readonly(elapsedMs), take: readonly(take), error: readonly(error), pauseSupported: readonly(pauseSupported), start, pause, resume, stop, cancel, discardTake, teardown };
}
