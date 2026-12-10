/**
 * Synthesized WebAudio UI Sound Effects (Duolingo-inspired tactile audio feedback).
 * Zero external audio files required — works 100% offline inside TewaKotoba.exe.
 */

const MUTE_STORAGE_KEY = 'tewakotoba_sfx_muted';

let sharedCtx: AudioContext | null = null;

function getCtx(): AudioContext | null {
  if (typeof window === 'undefined' || typeof AudioContext === 'undefined') return null;
  if (!sharedCtx) {
    sharedCtx = new AudioContext();
  }
  if (sharedCtx.state === 'suspended') {
    sharedCtx.resume().catch(() => {});
  }
  return sharedCtx;
}

export function isSfxMuted(): boolean {
  try {
    return localStorage.getItem(MUTE_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

export function setSfxMuted(muted: boolean): void {
  try {
    localStorage.setItem(MUTE_STORAGE_KEY, muted ? '1' : '0');
  } catch {
    // ignore
  }
}

function playTone(
  freq: number,
  startOffsetSec: number,
  durationSec: number,
  type: OscillatorType = 'sine',
  peakGain = 0.14
) {
  if (isSfxMuted()) return;
  const ctx = getCtx();
  if (!ctx) return;
  const now = ctx.currentTime + startOffsetSec;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, now);
  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.exponentialRampToValueAtTime(peakGain, now + 0.015);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + durationSec);
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(now);
  osc.stop(now + durationSec + 0.02);
}

export function playTapSound() {
  playTone(540, 0, 0.06, 'triangle', 0.08);
}

export function playCorrectSound() {
  // Bright Duolingo-style ascending ding!
  playTone(587.33, 0, 0.14, 'sine', 0.14); // D5
  playTone(880.0, 0.09, 0.24, 'sine', 0.16); // A5
}

export function playWrongSound() {
  // Soft low double-bonk
  playTone(230, 0, 0.14, 'triangle', 0.14);
  playTone(185, 0.1, 0.22, 'triangle', 0.14);
}

export function playMatchSound() {
  playTone(659.25, 0, 0.1, 'sine', 0.12); // E5
  playTone(987.77, 0.07, 0.16, 'sine', 0.13); // B5
}

export function playLessonCompleteSound() {
  // Celebratory major fanfare arpeggio
  const notes = [523.25, 659.25, 783.99, 1046.5]; // C5 E5 G5 C6
  notes.forEach((n, idx) => {
    playTone(n, idx * 0.095, idx === notes.length - 1 ? 0.42 : 0.16, 'sine', 0.15);
  });
}

export function playChestSound() {
  playTone(698.46, 0, 0.11, 'triangle', 0.13);
  playTone(880.0, 0.08, 0.11, 'triangle', 0.13);
  playTone(1174.66, 0.16, 0.32, 'sine', 0.15);
}
