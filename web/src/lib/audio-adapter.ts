import type { PvzModule } from './assets-loader';

type ExtendedAudioContext = AudioContext & {
  state: AudioContextState | 'interrupted';
};

const contextGains = new WeakMap<AudioContext, GainNode>();
let desiredMasterGain = 1;
let connectPatched = false;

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
