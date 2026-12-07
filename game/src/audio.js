// Sound, all synthesised with WebAudio: no audio files, nothing fetched. The context is
// created on the first user gesture (browsers block audio before one) and every sound is a
// short envelope over an oscillator or filtered noise.

export function createAudio() {
  let context = null;
  let master = null;
  let enabled = true;

  function ensure() {
    if (context !== null) return true;
    try {
      const AudioContext = window.AudioContext || window.webkitAudioContext;
      if (AudioContext === undefined) return false;
      context = new AudioContext();
      master = context.createGain();
      master.gain.value = 0.5;
      master.connect(context.destination);
    } catch {
      return false;
    }
    return true;
  }

  function unlock() {
    if (!ensure()) return;
    if (context.state === 'suspended') context.resume().catch(() => {});
  }

  function tone(freq, dur, type, gainValue, slideTo) {
    if (!ensure() || !enabled) return;
    const now = context.currentTime;
    const osc = context.createOscillator();
    const gain = context.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (slideTo !== undefined) osc.frequency.exponentialRampToValueAtTime(slideTo, now + dur);
    gain.gain.setValueAtTime(0, now);
    gain.gain.linearRampToValueAtTime(gainValue, now + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.001, now + dur);
    osc.connect(gain);
    gain.connect(master);
    osc.start(now);
    osc.stop(now + dur + 0.05);
  }

  function noise(dur, gainValue, filterFreq, type) {
    if (!ensure() || !enabled) return;
    const now = context.currentTime;
    const length = Math.max(1, Math.floor(context.sampleRate * dur));
    const buffer = context.createBuffer(1, length, context.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i += 1) data[i] = Math.random() * 2 - 1;
    const source = context.createBufferSource();
    source.buffer = buffer;
    const filter = context.createBiquadFilter();
    filter.type = type || 'bandpass';
    filter.frequency.value = filterFreq;
    filter.Q.value = 0.8;
    const gain = context.createGain();
    gain.gain.setValueAtTime(0, now);
    gain.gain.linearRampToValueAtTime(gainValue, now + 0.05);
    gain.gain.exponentialRampToValueAtTime(0.001, now + dur);
    source.connect(filter);
    filter.connect(gain);
    gain.connect(master);
    source.start(now);
    source.stop(now + dur);
  }

  return {
    unlock,
    /** Call on any pointer or key gesture so later sounds are allowed. */
    enable() {
      enabled = true;
      unlock();
    },
    toggle() {
      enabled = !enabled;
      return enabled;
    },
    /** A boot kick: low thump plus a short noise snap. */
    kick(power) {
      tone(140, 0.09, 'sine', 0.5 * power, 55);
      noise(0.06, 0.25 * power, 900, 'lowpass');
    },
    /** A softer pass click. */
    pass() {
      tone(320, 0.06, 'triangle', 0.25, 180);
    },
    /** A rising shot whoosh. */
    shoot() {
      noise(0.22, 0.3, 1400, 'bandpass');
      tone(220, 0.16, 'sawtooth', 0.12, 520);
    },
    /** A tackle thud. */
    tackle() {
      noise(0.08, 0.3, 500, 'lowpass');
    },
    /** A ball bounce tick. */
    bounce() {
      tone(180, 0.05, 'sine', 0.12, 90);
    },
    /** The referee's whistle: one short blast, or three for full time. */
    whistle(blasts) {
      if (!ensure() || !enabled) return;
      const now = context.currentTime;
      for (let i = 0; i < blasts; i += 1) {
        const start = now + i * 0.55;
        const osc = context.createOscillator();
        const gain = context.createGain();
        osc.type = 'square';
        osc.frequency.setValueAtTime(2350, start);
        osc.frequency.linearRampToValueAtTime(2500, start + 0.1);
        osc.frequency.linearRampToValueAtTime(2350, start + 0.3);
        gain.gain.setValueAtTime(0, start);
        gain.gain.linearRampToValueAtTime(0.14, start + 0.02);
        gain.gain.setValueAtTime(0.14, start + 0.38);
        gain.gain.linearRampToValueAtTime(0, start + 0.45);
        osc.connect(gain);
        gain.connect(master);
        osc.start(start);
        osc.stop(start + 0.5);
      }
    },
    /** The crowd roars: a swell of filtered noise with a low cheer under it. */
    cheer() {
      noise(1.8, 0.5, 900, 'bandpass');
      noise(1.2, 0.25, 300, 'lowpass');
      tone(392, 0.5, 'sawtooth', 0.05, 523);
      tone(494, 0.5, 'sawtooth', 0.04, 659);
    },
    /** A short goal horn under the cheer. */
    horn() {
      tone(220, 0.7, 'sawtooth', 0.16, 220);
      tone(277, 0.7, 'sawtooth', 0.12, 277);
      tone(330, 0.7, 'sawtooth', 0.1, 330);
    },
  };
}
