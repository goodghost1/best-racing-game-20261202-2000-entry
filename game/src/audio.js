// Sound: a tiny WebAudio synth, no audio files. Engine hum follows speed, the
// lights beep, and the finish plays a short fanfare. It starts on the first key
// press, so a staged screenshot never needs it.
let context = null;
let engineOsc = null;
let engineGain = null;

export function ensureAudio() {
  if (context) return;
  try {
    const AudioContext = window.AudioContext || window.webkitAudioContext;
    context = new AudioContext();
    engineOsc = context.createOscillator();
    engineOsc.type = 'sawtooth';
    engineOsc.frequency.value = 60;
    const filter = context.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 700;
    engineGain = context.createGain();
    engineGain.gain.value = 0.0;
    engineOsc.connect(filter);
    filter.connect(engineGain);
    engineGain.connect(context.destination);
    engineOsc.start();
  } catch {
    context = null;
  }
}

export function engineSound(speed, boosting) {
  if (!context || !engineOsc || !engineGain) return;
  const target = 50 + (speed / 660) * 160 + (boosting ? 40 : 0);
  engineOsc.frequency.setTargetAtTime(target, context.currentTime, 0.08);
  engineGain.gain.setTargetAtTime(0.035 + (speed / 660) * 0.03, context.currentTime, 0.1);
}

export function beep(freq, seconds, when = 0) {
  if (!context) return;
  try {
    const osc = context.createOscillator();
    const gain = context.createGain();
    osc.type = 'sine';
    osc.frequency.value = freq;
    const start = context.currentTime + when;
    gain.gain.setValueAtTime(0.12, start);
    gain.gain.exponentialRampToValueAtTime(0.001, start + seconds);
    osc.connect(gain);
    gain.connect(context.destination);
    osc.start(start);
    osc.stop(start + seconds);
  } catch {
    // Silence is a fine fallback.
  }
}

export function lightsBeeps(lightIndex) {
  beep(lightIndex >= 3 ? 880 : 440, 0.12);
}

export function finishFanfare() {
  [523, 659, 784, 1047].forEach((freq, i) => beep(freq, 0.22, i * 0.13));
}
