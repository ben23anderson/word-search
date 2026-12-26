// Small sounds made in the browser, so there are no audio files to load.
import { settings } from './store.js';

let audio = null;

/** Phones only allow sound after a touch, so this runs on every tap. */
export function wakeSound() {
  if (!settings.sounds) return;
  audio ??= window.AudioContext && new AudioContext();
  if (audio && audio.state !== 'running') audio.resume().catch(() => {});
}

/** @private One soft bell note. */
function note(pitch, delay, volume = .12, length = .5) {
  if (!settings.sounds || audio?.state !== 'running') return;
  const start = audio.currentTime + delay;
  const tone = audio.createOscillator(), level = audio.createGain();
  tone.type = 'triangle';
  tone.frequency.value = pitch;
  level.gain.setValueAtTime(0, start);
  level.gain.linearRampToValueAtTime(volume, start + .012);
  level.gain.exponentialRampToValueAtTime(.0001, start + length);
  tone.connect(level).connect(audio.destination);
  tone.start(start);
  tone.stop(start + length);
}

/** A felt-tip brush of filtered noise, once per letter crossed. */
export function playSwipe() {
  if (!settings.sounds || audio?.state !== 'running') return;
  const length = .06, buffer = audio.createBuffer(1, audio.sampleRate * length, audio.sampleRate);
  const samples = buffer.getChannelData(0);
  for (let i = 0; i < samples.length; i++) samples[i] = (Math.random() * 2 - 1) * (1 - i / samples.length);
  const noise = audio.createBufferSource(), filter = audio.createBiquadFilter(), level = audio.createGain();
  noise.buffer = buffer;
  filter.type = 'bandpass';
  filter.frequency.value = 2600;
  level.gain.value = .07;
  noise.connect(filter).connect(level).connect(audio.destination);
  noise.start();
}

// A five-note scale: any order sounds pleasant, and it climbs as the puzzle fills.
const SCALE = [523, 587, 659, 784, 880, 1047, 1175, 1319, 1568];

export function playFound(share_found) {
  const step = Math.floor(share_found * (SCALE.length - 3));
  note(SCALE[step], 0);
  note(SCALE[step + 2], .09);
}

export function playFinished() {
  [523, 659, 784, 1047, 1319].forEach((pitch, i) => note(pitch, .25 + i * .13, .12, .9));
}
