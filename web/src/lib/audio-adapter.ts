import type { PvzModule } from './assets-loader';
import workletUrl from './pvz-audio-worklet.js?url&no-inline';

type ExtendedAudioContext = AudioContext & {
  state: AudioContextState | 'interrupted';
};

export interface PvzAudioBridgeDiagnostics {
  readonly mode: 'worklet' | 'buffer-source' | 'pending';
  readonly bufferSize: number;
  readonly sampleRate: number;
  readonly queuedFrames: number;
  readonly targetFrames: number;
  readonly underruns: number;
}

const contextGains = new WeakMap<AudioContext, GainNode>();
const workletModulePromises = new WeakMap<AudioContext, Promise<void>>();
let desiredMasterGain = 1;
let connectPatched = false;
let playbackShimPatched = false;
let currentGetModule: () => PvzModule | null = () => null;

function getOrCreateMasterGain(ctx: AudioContext): GainNode {
  let gain = contextGains.get(ctx);
  if (!gain) {
    gain = ctx.createGain();
    gain.gain.value = desiredMasterGain;
    contextGains.set(ctx, gain);
  }
  return gain;
}

/**
 * Wraps AudioNode.prototype.connect BEFORE module.callMain([]) so SDL3's
 * scriptProcessorNode routes through a controllable Web Audio GainNode.
 * Essential on iOS Safari where HTMLMediaElement.volume is read-only.
 */
export function installWebAudioGainHook(): void {
  if (connectPatched || typeof AudioNode === 'undefined') return;
  connectPatched = true;

  const origConnect = AudioNode.prototype.connect as unknown as (
    this: AudioNode,
    ...args: unknown[]
  ) => unknown;

  (AudioNode.prototype as unknown as { connect: (...args: unknown[]) => unknown }).connect =
    function patchedConnect(this: AudioNode, ...args: unknown[]): unknown {
      const destination = args[0];
      const ctx = this.context as AudioContext | undefined;
      if (ctx && destination instanceof AudioNode && destination === ctx.destination) {
        const existingGain = contextGains.get(ctx);
        if (this === existingGain) {
          return origConnect.apply(this, args);
        }
        const gain = getOrCreateMasterGain(ctx);
        const tagged = gain as unknown as { __pvzConnected?: boolean };
        if (!tagged.__pvzConnected) {
          tagged.__pvzConnected = true;
          origConnect.call(gain, ctx.destination);
        }
        const redirected = [gain, ...args.slice(1)];
        return origConnect.apply(this, redirected);
      }
      return origConnect.apply(this, args);
    };
}

function createPlaybackBridge(
  ctx: ExtendedAudioContext,
  bufferSize: number,
  outputChannels: number,
  getModule: () => PvzModule | null
): ScriptProcessorNode {
  const bridgeOutput = ctx.createGain();

  let mode: 'worklet' | 'buffer-source' | 'pending' = 'pending';
  let onaudioprocess: ((this: ScriptProcessorNode, ev: AudioProcessingEvent) => unknown) | null =
    null;
  let disconnected = false;
  let isPumping = false;
  let pumpTimer: number | null = null;
  let workletNode: AudioWorkletNode | null = null;
  let sentSeq = 0;
  let lastAckSeq = 0;
  let lastReportedQueuedFrames = 0;
  let underruns = 0;
  let nextPlayTime = 0;
  let hasStartedBufferSource = false;
  const activeSources = new Set<AudioBufferSourceNode>();
  let diagnosticsAttachedTo: object | null = null;

  const getTargetBlocks = (): number => {
    return getModule()?._pvzAdapterGetState?.(1) === 0 ? 10 : 3;
  };

  const getDiagnostics = (): PvzAudioBridgeDiagnostics => {
    const targetFrames = getTargetBlocks() * bufferSize;
    let queuedFrames = 0;
    if (mode === 'worklet') {
      queuedFrames = Math.max(
        0,
        lastReportedQueuedFrames + (sentSeq - lastAckSeq) * bufferSize
      );
    } else if (mode === 'buffer-source') {
      queuedFrames = hasStartedBufferSource
        ? Math.max(0, Math.round((nextPlayTime - ctx.currentTime) * ctx.sampleRate))
        : 0;
    }
    return {
      mode,
      bufferSize,
      sampleRate: ctx.sampleRate,
      queuedFrames,
      targetFrames,
      underruns,
    };
  };

  const syncPlaybackDiagnostics = (): void => {
    const playback = getModule()?.SDL3?.audio_playback;
    if (playback && playback !== diagnosticsAttachedTo) {
      diagnosticsAttachedTo = playback;
      Object.defineProperty(playback, '__pvzAudioBridge', {
        configurable: true,
        enumerable: true,
        get: getDiagnostics,
      });
    }
  };

  const cleanupWorkletNode = (): void => {
    if (!workletNode) return;
    try {
      workletNode.port.postMessage({ type: 'stop' });
    } catch {
      // Ignore closed port
    }
    workletNode.port.onmessage = null;
    workletNode.onprocessorerror = null;
    try {
      workletNode.disconnect();
    } catch {
      // Ignore already disconnected
    }
    workletNode = null;
  };

  const pumpWorklet = (): void => {
    if (
      disconnected ||
      mode !== 'worklet' ||
      !workletNode ||
      !onaudioprocess ||
      ctx.state !== 'running' ||
      isPumping
    ) {
      return;
    }

    isPumping = true;
    try {
      syncPlaybackDiagnostics();
      const targetBlocks = getTargetBlocks();
      const targetFrames = targetBlocks * bufferSize;
      const maxPerTick = targetBlocks >= 10 ? 6 : 4;
      let estimatedQueuedFrames = Math.max(
        0,
        lastReportedQueuedFrames + (sentSeq - lastAckSeq) * bufferSize
      );
      let pumped = 0;

      while (estimatedQueuedFrames < targetFrames && pumped < maxPerTick) {
        const channels: Float32Array[] = new Array(outputChannels);
        for (let c = 0; c < outputChannels; c++) {
          channels[c] = new Float32Array(bufferSize);
        }

        const outputBuffer = {
          numberOfChannels: outputChannels,
          length: bufferSize,
          sampleRate: ctx.sampleRate,
          duration: bufferSize / ctx.sampleRate,
          getChannelData: (c: number) => channels[c],
          copyFromChannel: (dest: Float32Array, ch: number, startInChannel = 0) => {
            dest.set(channels[ch].subarray(startInChannel, startInChannel + dest.length));
          },
          copyToChannel: (src: Float32Array, ch: number, startInChannel = 0) => {
            channels[ch].set(src, startInChannel);
          },
        };

        try {
          onaudioprocess.call(virtualNode, {
            playbackTime: ctx.currentTime + estimatedQueuedFrames / ctx.sampleRate,
            inputBuffer: null,
            outputBuffer,
          } as unknown as AudioProcessingEvent);
        } catch {
          break;
        }

        sentSeq += 1;
        const transferables = channels.map((c) => c.buffer);
        workletNode.port.postMessage(
          { type: 'chunk', seq: sentSeq, channels },
          transferables
        );
        estimatedQueuedFrames += bufferSize;
        pumped += 1;
      }
    } finally {
      isPumping = false;
    }
  };

  const pumpBufferSource = (): void => {
    if (
      disconnected ||
      mode !== 'buffer-source' ||
      !onaudioprocess ||
      ctx.state !== 'running' ||
      isPumping
    ) {
      return;
    }

    isPumping = true;
    try {
      syncPlaybackDiagnostics();
      const now = ctx.currentTime;
      if (nextPlayTime < now + 0.015) {
        if (hasStartedBufferSource) {
          underruns += 1;
        }
        nextPlayTime = now + 0.03;
      }

      const targetBlocks = getTargetBlocks();
      const maxPerTick = targetBlocks >= 10 ? 6 : 4;
      const chunkDuration = bufferSize / ctx.sampleRate;
      const targetSeconds = targetBlocks * chunkDuration;
      let pumped = 0;

      while (nextPlayTime - ctx.currentTime < targetSeconds && pumped < maxPerTick) {
        const audioBuf = ctx.createBuffer(outputChannels, bufferSize, ctx.sampleRate);
        try {
          onaudioprocess.call(virtualNode, {
            playbackTime: nextPlayTime,
            inputBuffer: null,
            outputBuffer: audioBuf,
          } as unknown as AudioProcessingEvent);
        } catch {
          break;
        }

        const src = ctx.createBufferSource();
        src.buffer = audioBuf;
        src.connect(bridgeOutput);
        activeSources.add(src);
        src.onended = () => {
          activeSources.delete(src);
          try {
            src.disconnect();
          } catch {
            // Ignore already disconnected
          }
        };
        src.start(nextPlayTime);
        hasStartedBufferSource = true;
        nextPlayTime += chunkDuration;
        pumped += 1;
      }
    } finally {
      isPumping = false;
    }
  };

  const pump = (): void => {
    if (mode === 'worklet') {
      pumpWorklet();
    } else if (mode === 'buffer-source') {
      pumpBufferSource();
    }
  };

  const startBufferSourceFallback = (): void => {
    if (disconnected || mode === 'buffer-source') return;
    if (pumpTimer !== null) {
      window.clearInterval(pumpTimer);
      pumpTimer = null;
    }
    mode = 'buffer-source';
    nextPlayTime = 0;
    hasStartedBufferSource = false;
    syncPlaybackDiagnostics();
    pumpTimer = window.setInterval(pumpBufferSource, 25);
    pumpBufferSource();
  };

  const onStateChange = (): void => {
    syncPlaybackDiagnostics();
    if (!disconnected && ctx.state === 'running') {
      pump();
    }
  };
  ctx.addEventListener('statechange', onStateChange);

  const teardown = (): void => {
    if (disconnected) return;
    disconnected = true;

    if (pumpTimer !== null) {
      window.clearInterval(pumpTimer);
      pumpTimer = null;
    }
    ctx.removeEventListener('statechange', onStateChange);
    cleanupWorkletNode();

    for (const src of activeSources) {
      src.onended = null;
      try {
        src.stop();
      } catch {
        // Ignore already stopped
      }
      try {
        src.disconnect();
      } catch {
        // Ignore already disconnected
      }
    }
    activeSources.clear();

    try {
      bridgeOutput.disconnect();
    } catch {
      // Ignore already disconnected
    }
  };

  const virtualNode = {
    bufferSize,
    numberOfInputs: 0,
    numberOfOutputs: 1,
    channelCount: outputChannels,
    channelCountMode: 'explicit' as ChannelCountMode,
    channelInterpretation: 'speakers' as ChannelInterpretation,
    context: ctx,
    get onaudioprocess() {
      return onaudioprocess;
    },
    set onaudioprocess(
      fn: ((this: ScriptProcessorNode, ev: AudioProcessingEvent) => unknown) | null
    ) {
      onaudioprocess = typeof fn === 'function' ? fn : null;
      if (onaudioprocess && !disconnected && ctx.state === 'running') {
        pump();
      }
    },
    connect(...args: unknown[]) {
      syncPlaybackDiagnostics();
      return (bridgeOutput.connect as (...a: unknown[]) => unknown).apply(bridgeOutput, args);
    },
    disconnect(...args: unknown[]) {
      if (args.length > 0) {
        (bridgeOutput.disconnect as (...a: unknown[]) => void).apply(bridgeOutput, args);
        return;
      }
      teardown();
    },
  } as unknown as ScriptProcessorNode;

  Object.defineProperty(virtualNode, '__pvzAudioBridge', {
    configurable: true,
    enumerable: true,
    get: getDiagnostics,
  });

  if (ctx.audioWorklet && typeof AudioWorkletNode !== 'undefined') {
    let loadPromise = workletModulePromises.get(ctx);
    if (!loadPromise) {
      loadPromise = ctx.audioWorklet.addModule(workletUrl).catch((err) => {
        workletModulePromises.delete(ctx);
        throw err;
      });
      workletModulePromises.set(ctx, loadPromise);
    }

    loadPromise
      .then(() => {
        if (disconnected) return;
        try {
          const node = new AudioWorkletNode(ctx, 'pvz-ring-buffer-processor', {
            numberOfInputs: 0,
            numberOfOutputs: 1,
            outputChannelCount: [outputChannels],
            processorOptions: {
              channels: outputChannels,
              blockFrames: bufferSize,
              capacityFrames: bufferSize * 14,
              fadeFrames: 256,
            },
          });
          node.onprocessorerror = () => {
            if (disconnected || mode !== 'worklet') return;
            cleanupWorkletNode();
            startBufferSourceFallback();
          };
          node.port.onmessage = (event: MessageEvent) => {
            const msg = event.data as
              | { type?: string; ackSeq?: number; queuedFrames?: number; underruns?: number }
              | undefined;
            if (!msg || msg.type !== 'level') return;
            if (typeof msg.ackSeq === 'number') lastAckSeq = msg.ackSeq;
            if (typeof msg.queuedFrames === 'number') {
              lastReportedQueuedFrames = msg.queuedFrames;
            }
            if (typeof msg.underruns === 'number') underruns = msg.underruns;
            syncPlaybackDiagnostics();
            pumpWorklet();
          };
          node.connect(bridgeOutput);
          workletNode = node;
          mode = 'worklet';
          syncPlaybackDiagnostics();
          if (pumpTimer !== null) {
            window.clearInterval(pumpTimer);
          }
          pumpTimer = window.setInterval(pumpWorklet, 35);
          pumpWorklet();
        } catch {
          startBufferSourceFallback();
        }
      })
      .catch(() => {
        if (!disconnected) {
          startBufferSourceFallback();
        }
      });
  } else {
    startBufferSourceFallback();
  }

  return virtualNode;
}

/**
 * Intercepts SDL3's playback ScriptProcessorNode creation (inCh === 0, outCh > 0)
 * and bridges it to a dedicated AudioWorklet ring buffer (with AudioBufferSourceNode
 * lookahead fallback on non-secure contexts) so main-thread stalls never starve audio.
 */
export function installWebAudioPlaybackShim(getModule: () => PvzModule | null): void {
  currentGetModule = getModule;
  if (playbackShimPatched || typeof window === 'undefined') return;
  playbackShimPatched = true;

  const win = window as unknown as {
    AudioContext?: typeof AudioContext;
    webkitAudioContext?: typeof AudioContext;
    OfflineAudioContext?: typeof OfflineAudioContext;
  };
  const OfflineCtx = win.OfflineAudioContext;
  const patchedPrototypes = new Set<object>();

  const patchConstructor = (Ctor: typeof AudioContext | undefined): void => {
    if (!Ctor || !Ctor.prototype || patchedPrototypes.has(Ctor.prototype)) return;
    const origCreateScriptProcessor = Ctor.prototype.createScriptProcessor;
    if (typeof origCreateScriptProcessor !== 'function') return;

    patchedPrototypes.add(Ctor.prototype);
    Ctor.prototype.createScriptProcessor = function patchedCreateScriptProcessor(
      this: AudioContext,
      bufferSize?: number,
      numberOfInputChannels?: number,
      numberOfOutputChannels?: number
    ): ScriptProcessorNode {
      if (
        !(this instanceof Ctor) ||
        (OfflineCtx && this instanceof OfflineCtx)
      ) {
        return origCreateScriptProcessor.call(
          this,
          bufferSize,
          numberOfInputChannels,
          numberOfOutputChannels
        );
      }

      const inCh = numberOfInputChannels ?? 2;
      const outCh = numberOfOutputChannels ?? 2;
      if (inCh !== 0 || outCh <= 0) {
        return origCreateScriptProcessor.call(
          this,
          bufferSize,
          numberOfInputChannels,
          numberOfOutputChannels
        );
      }

      const resolvedBufferSize = bufferSize && bufferSize > 0 ? bufferSize : 2048;
      return createPlaybackBridge(
        this as ExtendedAudioContext,
        resolvedBufferSize,
        outCh,
        () => currentGetModule()
      );
    };
  };

  patchConstructor(win.AudioContext);
  patchConstructor(win.webkitAudioContext);
}

/**
 * Installs persistent user-gesture and visibilitychange listeners to unlock
 * iOS Safari AudioContext and recover from WebKit's "interrupted" state.
 */
export function installAudioResumeListeners(getModule: () => PvzModule | null): () => void {
  const resume = () => {
    const mod = getModule();
    const ctx = mod?.SDL3?.audioContext as ExtendedAudioContext | undefined;
    if (!ctx) return;

    const gain = getOrCreateMasterGain(ctx);
    gain.gain.value = desiredMasterGain;

    if (ctx.state !== 'running') {
      ctx.resume().catch(() => {
        // Retry on next user gesture
      });
    }
  };

  const onVisibility = () => {
    if (document.visibilityState === 'visible') {
      resume();
    }
  };

  const gestureEvents: Array<keyof WindowEventMap> = ['pointerdown', 'touchend', 'keydown'];
  for (const evt of gestureEvents) {
    window.addEventListener(evt, resume, { capture: true, passive: true });
  }
  document.addEventListener('visibilitychange', onVisibility);

  return () => {
    for (const evt of gestureEvents) {
      window.removeEventListener(evt, resume, { capture: true });
    }
    document.removeEventListener('visibilitychange', onVisibility);
  };
}

export function applyAudioVolumes(
  module: PvzModule | null,
  musicVolume: number,
  sfxVolume: number
): void {
  desiredMasterGain = musicVolume <= 0 && sfxVolume <= 0 ? 0 : 1;

  const ctx = module?.SDL3?.audioContext;
  if (ctx) {
    const gain = contextGains.get(ctx);
    if (gain) {
      gain.gain.value = desiredMasterGain;
    }
  }

  if (module && typeof module._pvzSetVolume === 'function') {
    try {
      module._pvzSetVolume(musicVolume, sfxVolume);
    } catch {
      // Ignore if gLawnApp not ready yet
    }
  }
}
