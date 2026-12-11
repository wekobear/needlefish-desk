// The sounds of the desk, made with WebAudio as they happen: there are no audio files.
//
// The idea: every sound is one or two short "voices" placed in the room.
//   knock   a tone that starts loud and sinks a little in pitch (a keycap's body, a plastic housing)
//   crackle a burst of white noise through a filter (a switch, a spring, air through the blinds)
// Each voice is panned to where its object stands and sent through a tiny synthetic reverb, and
// the whole desk ends in a limiter so fast typing never clips. Random spread on pitch and level
// keeps repeats from sounding machine-like.
//
// Also here: six plucked guitar strings (a delay line that loses a little energy each lap) and
// the cat's purr (noise switched on and off about twenty-five times a second, in breaths).
//
// One instance is shared by the page: `deskSound`.
const OUT_LEVEL = 0.85;                                   // master gain
const ECHO_SECONDS = 0.28, ECHO_LEVEL = 0.12;             // the room: short and mostly dry
const MIN_TICK_MS = 30;                                   // knob ticks closer than this are one tick
const LAMP_TONE = { screenbar: 1.28, nightlight: 1.06, floor: 0.82, shelf: 0.94 };   // each lamp clicks at its own pitch
const STRINGS = [82.41, 110.0, 146.83, 196.0, 246.94, 329.63];                         // E A D G B e
const STRING_LOSS = [0.9955, 0.9950, 0.9940, 0.9935, 0.9920, 0.9905];                   // thin strings die sooner
const PAD_TUNE = [[392.0, 0.08], [493.88, 0.08], [587.33, 0.08], [783.99, 0.14], [0, 0.06], [659.25, 0.07], [880.0, 0.2]];

const rand = (spread) => 1 + (Math.random() * 2 - 1) * spread;
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

function whiteNoise(audio, seconds) {
  const buffer = audio.createBuffer(1, Math.ceil(audio.sampleRate * seconds), audio.sampleRate);
  const samples = buffer.getChannelData(0);
  for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;
  return buffer;
}

/** the room's answer: two channels of noise that fade out quickly and get duller on the way */
function echoResponse(audio) {
  const count = Math.ceil(audio.sampleRate * ECHO_SECONDS), buffer = audio.createBuffer(2, count, audio.sampleRate);
  for (let channel = 0; channel < 2; channel++) {
    const samples = buffer.getChannelData(channel);
    let muffled = 0;
    for (let i = 0; i < count; i++) {
      const progress = i / count;
      muffled += (Math.random() * 2 - 1 - muffled) * (0.45 - 0.38 * progress);
      samples[i] = muffled * (1 - progress) ** 4;
    }
  }
  return buffer;
}

/**
 * A string set in motion and left to ring: the delay line is one period long, and on every lap
 * the sample is replaced by the average of itself and its neighbour (that is the damping).
 * The period is rarely a whole number of samples, so each read is interpolated between two
 * taps; that is what keeps the note in tune.
 */
function ringString(audio, hertz, loss) {
  const rate = audio.sampleRate, total = Math.round(rate * 2.6);
  const buffer = audio.createBuffer(1, total, rate), samples = buffer.getChannelData(0);
  const period = rate / hertz, whole = Math.floor(period), part = period - whole;
  const line = new Float32Array(whole + 1);
  let softened = 0;
  for (let i = 0; i <= whole; i++) {                       // excite it with noise smoothed a little, like a fingertip
    softened += (Math.random() * 2 - 1 - softened) * 0.35;
    line[i] = softened;
  }
  let read = 0, loudest = 0;
  for (let i = 0; i < total; i++) {
    const ahead = read === whole ? 0 : read + 1;
    const sample = line[read] * (1 - part) + line[ahead] * part;
    samples[i] = sample;
    line[read] = loss * (line[read] * 0.45 + line[ahead] * 0.55);
    read = ahead;
    loudest = Math.max(loudest, Math.abs(sample));
  }
  const tail = Math.round(rate * 0.25);
  samples.forEach((v, i) => {
    const release = i > total - tail ? (total - i) / tail : 1;
    samples[i] = (v / (loudest || 1)) * release;
  });
  return buffer;
}

function makeDeskSound() {
  let audio = null, bus = null, hiss = null, longNoise = null, purrNoise = null, lastTick = -1e9;
  const strings = [], sounding = [];

  /** the audio graph exists from the first sound on: browsers want a gesture before it starts */
  function open() {
    if (audio !== null) return true;
    const Context = window.AudioContext || window.webkitAudioContext;
    if (!Context) return false;
    audio = new Context();
    hiss = whiteNoise(audio, 0.1);
    bus = audio.createGain();
    bus.gain.value = OUT_LEVEL;
    const echo = audio.createConvolver();
    echo.buffer = echoResponse(audio);
    const echoSend = audio.createGain();
    echoSend.gain.value = ECHO_LEVEL;
    const guard = audio.createDynamicsCompressor();        // the limiter: loud things squeeze, quiet ones pass
    guard.threshold.value = -6; guard.knee.value = 3; guard.ratio.value = 16; guard.attack.value = 0.002; guard.release.value = 0.09;
    bus.connect(guard);
    bus.connect(echo).connect(echoSend).connect(guard);
    guard.connect(audio.destination);
    return true;
  }
  function now() {
    if (!open()) return null;
    if (audio.state !== "running") audio.resume();
    const stamp = audio.currentTime;
    return stamp;
  }
  /** the speaker a thing speaks from: -1 far left … 1 far right */
  function speaker(pan) {
    const node = audio.createStereoPanner ? audio.createStereoPanner() : audio.createGain();
    if (node.pan) node.pan.value = clamp(pan, -1, 1);
    node.connect(bus);
    return node;
  }

  function knock(at, dest, { pitch, fall = 0.7, length, loud }) {
    const osc = audio.createOscillator(), amp = audio.createGain();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(pitch, at);
    osc.frequency.exponentialRampToValueAtTime(pitch * fall, at + length);
    amp.gain.setValueAtTime(0.0001, at);
    amp.gain.linearRampToValueAtTime(loud, at + 0.002);
    amp.gain.exponentialRampToValueAtTime(0.0001, at + length);
    osc.connect(amp).connect(dest);
    osc.start(at); osc.stop(at + length + 0.02);
  }
  function crackle(at, dest, { band = "bandpass", middle, sharp = 1, length, loud, speed = 1 }) {
    const source = audio.createBufferSource(), filter = audio.createBiquadFilter(), amp = audio.createGain();
    source.buffer = hiss;
    source.playbackRate.value = speed;
    filter.type = band; filter.frequency.value = middle; filter.Q.value = sharp;
    amp.gain.setValueAtTime(loud, at);
    amp.gain.exponentialRampToValueAtTime(0.0001, at + length);
    source.connect(filter).connect(amp).connect(dest);
    source.start(at, Math.random() * 0.04); source.stop(at + length + 0.01);
  }
  /** a noise source of `seconds` whose level follows `level(u)` (u runs from 0 to 1), heard from `pan`.
   *  What filters the noise is left to the caller: it connects its chain to `amp`. */
  function swell(pan, at, seconds, level) {
    const source = audio.createBufferSource(), amp = audio.createGain();
    const steps = Math.max(2, Math.round(seconds * 240)), curve = new Float32Array(steps);
    for (let i = 0; i < steps; i++) curve[i] = Math.max(0.0001, level(i / (steps - 1)));
    amp.gain.setValueCurveAtTime(curve, at, seconds);
    amp.connect(speaker(pan));
    return { source, amp };
  }

  const api = {
    /** a key going down or coming back: size is 1 for a letter key and about 2.5 for the space bar */
    key({ up = false, size = 1, pan = 0 } = {}) {
      const at = now();
      if (at === null) return;
      const dest = speaker(pan * 0.55), scale = 1 / Math.sqrt(size), force = up ? 0.3 : 1;
      knock(at, dest, { pitch: 135 * scale * rand(0.05), fall: 0.66, length: 0.065, loud: 1.1 * force });
      crackle(at, dest, { middle: 980 * scale * rand(0.08), sharp: 0.9, length: up ? 0.02 : 0.038, loud: 2.2 * force });
      crackle(at, dest, { band: "highpass", middle: 6400, sharp: 0.6, length: 0.01, loud: 0.55 * force, speed: rand(0.08) });
    },
    /** one of the keyboard's small round buttons */
    button({ pan: where = 0 } = {}) {
      const at = now();
      if (at === null) return;
      const dest = speaker(where * 0.55);
      knock(at, dest, { pitch: 235 * rand(0.04), fall: 0.74, length: 0.045, loud: 0.8 });
      crackle(at, dest, { middle: 2050, sharp: 1.2, length: 0.026, loud: 1.5 });
    },
    /** a lamp's switch: switching on gives a bright click and a second, smaller one as the contact settles */
    lamp({ name = "", pan = 0, on } = {}) {
      const at = now();
      if (at === null) return;
      const dest = speaker(pan * 0.55), tone = (LAMP_TONE[name] ?? 1) * rand(0.025);
      if (on) {
        crackle(at, dest, { middle: 3100 * tone, sharp: 2.6, length: 0.011, loud: 3.6 });
        knock(at, dest, { pitch: 820 * tone, fall: 0.72, length: 0.028, loud: 0.4 });
        crackle(at + 0.03, dest, { middle: 4300 * tone, sharp: 3.4, length: 0.007, loud: 1.7 });
      } else {
        crackle(at, dest, { middle: 1350 * tone, sharp: 1.8, length: 0.026, loud: 3.2 });
        knock(at, dest, { pitch: 290 * tone, fall: 0.64, length: 0.045, loud: 0.6 });
      }
    },
    /** the timer being wound: clicks that come closer together, then the knob lets go */
    wind() {
      const at = now();
      if (at === null) return;
      const dest = speaker(0.25);
      let step = at;
      for (let i = 0; i < 12; i++) {
        step += 0.058 - i * 0.0018;
        crackle(step, dest, { middle: 3500 * rand(0.04), sharp: 5, length: 0.008, loud: 0.6 });
        knock(step, dest, { pitch: 640 * rand(0.03), fall: 0.82, length: 0.01, loud: 0.1 });
      }
      knock(step + 0.07, dest, { pitch: 240, fall: 0.72, length: 0.055, loud: 0.3 });
      crackle(step + 0.07, dest, { middle: 2300, sharp: 1.8, length: 0.026, loud: 0.5 });
    },
    /** the timer let go: the spring runs back in a run of ticks that fall in pitch */
    unwind() {
      const at = now();
      if (at === null) return;
      const dest = speaker(0.25);
      for (let i = 0; i < 18; i++) crackle(at + i * 0.017, dest, { middle: 3300 - i * 55, sharp: 5, length: 0.006, loud: 1.3 * (1 - i / 24) });
    },
    /** the cat, content: for `seconds`, swelling with each breath */
    purr({ seconds = 4.5 } = {}) {
      const at = now();
      if (at === null) return;
      purrNoise ??= whiteNoise(audio, 1.0);
      const chest = audio.createBiquadFilter(), rumble = audio.createBiquadFilter();
      chest.type = "lowpass"; chest.frequency.value = 390; chest.Q.value = 0.6;
      rumble.type = "peaking"; rumble.frequency.value = 96; rumble.gain.value = 10; rumble.Q.value = 1.1;
      const breath = 2.7, tremor = 24;
      const voice = swell(-0.12, at, seconds, (u) => {
        const time = u * seconds, part = ((time % breath) / breath), inbreath = part < 0.45;
        const swell = inbreath ? Math.sin(Math.PI * part / 0.45) * 0.6 : Math.sin(Math.PI * (part - 0.45) / 0.55);
        const pulse = Math.max(0, Math.sin(2 * Math.PI * time * tremor * (inbreath ? 1.08 : 1))) ** 3;
        return 0.3 * swell * (0.2 + 0.8 * pulse) * Math.min(1, time / 0.35, (seconds - time) / 0.5);
      });
      voice.source.buffer = purrNoise;
      voice.source.loop = true;
      voice.source.connect(chest).connect(rumble).connect(voice.amp);
      voice.source.start(at); voice.source.stop(at + seconds + 0.05);
    },
    /** the slats turning: a breath of noise whose band rises as they open and sinks as they close */
    blinds({ closing } = {}) {
      const at = now();
      if (at === null) return;
      longNoise ??= whiteNoise(audio, 1.5);
      const seconds = 0.7 * rand(0.05), low = 620, high = 2400;
      const band = audio.createBiquadFilter();
      band.type = "bandpass"; band.Q.value = 1.4;
      band.frequency.setValueAtTime(closing ? high : low, at);
      band.frequency.exponentialRampToValueAtTime(closing ? low : high, at + seconds);
      const voice = swell(-0.55, at, seconds, (u) => 0.11 * Math.sin(Math.PI * Math.min(1, u / 0.35) / 2) * (1 - u) ** 1.5);
      voice.source.buffer = longNoise;
      voice.source.connect(band).connect(voice.amp);
      voice.source.start(at, Math.random() * 0.5); voice.source.stop(at + seconds + 0.05);
    },
    /** an open string, 0 the low E to 5 the top e; strength 0..1 is how hard the sweep crossed it */
    pluck({ strength = 0.6, pan = 0, string } = {}) {
      const at = now();
      if (at === null || !(string in STRINGS)) return;
      strings[string] ??= ringString(audio, STRINGS[string], STRING_LOSS[string]);
      const earlier = sounding[string];
      if (earlier) { earlier.amp.gain.setTargetAtTime(0.0001, at, 0.012); earlier.source.stop(at + 0.09); }
      const force = clamp(strength, 0.15, 1);
      const source = audio.createBufferSource(), body = audio.createBiquadFilter(), amp = audio.createGain();
      source.buffer = strings[string];
      source.detune.value = (Math.random() * 2 - 1) * 5;                 // a few cents either way
      body.type = "lowpass"; body.frequency.value = 1600 + 4200 * force; body.Q.value = 0.4;
      amp.gain.value = 0.45 * (0.4 + 0.6 * force);
      source.connect(body).connect(amp).connect(speaker(pan * 0.55));
      source.start(at);
      sounding[string] = { source, amp };
      source.onended = () => { if (sounding[string]?.source === source) sounding[string] = null; };
    },
    /** the game pad: a few square-wave notes */
    chiptune() {
      const at = now();
      if (at === null) return;
      const mellow = audio.createBiquadFilter(), dest = speaker(-0.45);
      mellow.type = "lowpass"; mellow.frequency.value = 3900;
      mellow.connect(dest);
      let step = at;
      for (const [hertz, length] of PAD_TUNE) {
        if (hertz) {
          const osc = audio.createOscillator(), amp = audio.createGain();
          osc.type = "square"; osc.frequency.value = hertz;
          amp.gain.setValueAtTime(0.06, step);
          amp.gain.setValueAtTime(0.06, step + length * 0.75);
          amp.gain.exponentialRampToValueAtTime(0.0001, step + length);
          osc.connect(amp).connect(mellow);
          osc.start(step); osc.stop(step + length + 0.01);
        }
        step += length;
      }
    },
    /** the bunch of keys set swinging: small metal pings, many at first, then fewer */
    jingle() {
      const at = now();
      if (at === null) return;
      const dest = speaker(-0.45);
      for (let i = 0; i < 10; i++) {
        const when = at + 0.8 * (i / 10) ** 1.7 + Math.random() * 0.025;
        const root = 2400 + Math.random() * 2200, ring = 0.1 + Math.random() * 0.2, loud = 0.045 * (1 - i / 12);
        [1, 2.4, 4.1].forEach((ratio, n) => knock(when, dest, { pitch: root * ratio, fall: 0.996, length: ring / (1 + n), loud: loud / (1 + n) }));
        crackle(when, dest, { band: "highpass", middle: 7000, sharp: 0.6, length: 0.005, loud: loud * 5 });
      }
    },
    /** a photo lifted off the board: a soft pull */
    peelOff() {
      const at = now();
      if (at === null) return;
      crackle(at, speaker(-0.45), { middle: 1900 * rand(0.04), sharp: 1.7, length: 0.013, loud: 0.8 });
    },
    /** a photo let down on the board: its magnet meets the steel */
    stickDown() {
      const at = now();
      if (at === null) return;
      const dest = speaker(-0.45);
      crackle(at, dest, { middle: 3300 * rand(0.04), sharp: 2.6, length: 0.01, loud: 2.6 });
      knock(at, dest, { pitch: 1150 * rand(0.03), fall: 0.82, length: 0.022, loud: 0.3 });
    },
    /** the keyboard's knob, one notch; a fast spin is a rattle, not a tone */
    detent({ pan: where = 0 } = {}) {
      const stamp = performance.now();
      if (stamp - lastTick < MIN_TICK_MS) return;
      lastTick = stamp;
      const at = now();
      if (at === null) return;
      const dest = speaker(where);
      crackle(at, dest, { middle: 2450 * rand(0.03), sharp: 3.4, length: 0.012, loud: 2.6 });
      knock(at, dest, { pitch: 380, fall: 0.84, length: 0.018, loud: 0.25 });
    },
  };
  return api;
}

export const deskSound = makeDeskSound();
