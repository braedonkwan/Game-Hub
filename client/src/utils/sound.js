// Short tones made in the browser, so there are no audio files to download.
const CUES = {
  turn: { notes: [[660, 0], [880, 0.12]], length: 0.22, type: 'triangle', volume: 0.2 },
  tick: { notes: [[1100, 0]], length: 0.07, type: 'square', volume: 0.05 },
  win: { notes: [[523, 0], [659, 0.11], [784, 0.22], [1047, 0.33]], length: 0.32, type: 'triangle', volume: 0.2 },
  putt: { notes: [[210, 0], [140, 0.03]], length: 0.09, type: 'triangle', volume: 0.3 },
  knock: { notes: [[420, 0]], length: 0.05, type: 'triangle', volume: 0.14 },
  warp: { notes: [[220, 0], [440, 0.05], [880, 0.1], [660, 0.16]], length: 0.16, type: 'sine', volume: 0.2 },
  sink: { notes: [[784, 0], [988, 0.07], [1319, 0.14]], length: 0.24, type: 'triangle', volume: 0.2 },
  splash: { notes: [[300, 0], [190, 0.07], [120, 0.14]], length: 0.2, type: 'sine', volume: 0.22 },
  munch: { notes: [[300, 0], [420, 0.035]], length: 0.045, type: 'triangle', volume: 0.07 },
  power: { notes: [[330, 0], [440, 0.06], [554, 0.12], [659, 0.18]], length: 0.14, type: 'square', volume: 0.06 },
  frenzy: { notes: [[660, 0], [880, 0.09], [660, 0.18], [880, 0.27]], length: 0.1, type: 'square', volume: 0.06 },
  snatch: { notes: [[523, 0], [784, 0.05], [1047, 0.1]], length: 0.16, type: 'triangle', volume: 0.2 },
  caught: { notes: [[392, 0], [311, 0.08], [233, 0.16], [156, 0.24]], length: 0.2, type: 'triangle', volume: 0.2 },
  over: { notes: [[440, 0], [330, 0.16]], length: 0.3, type: 'sine', volume: 0.16 },
};
const STORAGE_KEY = 'game-hub-muted';

let context = null;

// Browsers only allow sound after a click or key press.
export const unlockSound = () => {
  try {
    context ??= new window.AudioContext();
    if (context.state !== 'running') context.resume().catch(() => {});
  } catch {
    // The game plays the same without sound.
  }
};

export const playCue = (name) => {
  if (context?.state !== 'running') return;
  const { notes, length, type, volume } = CUES[name];
  for (const [frequency, offset] of notes) {
    const start = context.currentTime + offset;
    const tone = context.createOscillator();
    const gain = context.createGain();
    tone.type = type;
    tone.frequency.value = frequency;
    gain.gain.setValueAtTime(volume, start);
    gain.gain.exponentialRampToValueAtTime(0.001, start + length);
    tone.connect(gain).connect(context.destination);
    tone.start(start);
    tone.stop(start + length);
  }
};

export const loadMuted = () => {
  try {
    return window.localStorage.getItem(STORAGE_KEY) === '1';
  } catch {
    return false;
  }
};

export const saveMuted = (muted) => {
  try {
    window.localStorage.setItem(STORAGE_KEY, muted ? '1' : '0');
  } catch {
    // The choice still applies until the page closes.
  }
};
