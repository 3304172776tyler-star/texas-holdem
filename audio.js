/* Web Audio synthesized casino sound effects (no external audio files needed) */
(function (global) {
  let ctx = null;
  let enabled = true;

  function ensureCtx() {
    if (!enabled) return null;
    if (!ctx) {
      const AudioCtx = global.AudioContext || global.webkitAudioContext;
      if (!AudioCtx) return null;
      ctx = new AudioCtx();
    }
    if (ctx.state === "suspended") {
      ctx.resume().catch(() => {});
    }
    return ctx;
  }

  function playNoiseBurst(duration, freq, q, gainLevel, offset = 0) {
    const c = ensureCtx();
    if (!c) return;
    const now = c.currentTime + offset;
    const bufferSize = Math.max(1, Math.floor(c.sampleRate * duration));
    const buffer = c.createBuffer(1, bufferSize, c.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = (Math.random() * 2 - 1) * (1 - i / bufferSize);
    }
    const src = c.createBufferSource();
    src.buffer = buffer;

    const filter = c.createBiquadFilter();
    filter.type = "bandpass";
    filter.frequency.setValueAtTime(freq, now);
    filter.Q.setValueAtTime(q, now);

    const gain = c.createGain();
    gain.gain.setValueAtTime(gainLevel, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(c.destination);
    src.start(now);
    src.stop(now + duration);
  }

  function playTone(freq, duration, type, gainLevel, offset = 0, freqEnd = null) {
    const c = ensureCtx();
    if (!c) return;
    const now = c.currentTime + offset;
    const osc = c.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (freqEnd !== null) {
      osc.frequency.exponentialRampToValueAtTime(freqEnd, now + duration);
    }
    const gain = c.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(gainLevel, now + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    osc.connect(gain);
    gain.connect(c.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  const Sound = {
    setEnabled(val) {
      enabled = Boolean(val);
    },
    isEnabled() {
      return enabled;
    },
    unlock() {
      ensureCtx();
    },
    cardDeal() {
      playNoiseBurst(0.075, 1900, 1.8, 0.16);
    },
    cardFlip() {
      playNoiseBurst(0.09, 2400, 1.4, 0.18);
      playTone(520, 0.05, "triangle", 0.04, 0.01, 280);
    },
    chip() {
      playTone(2200, 0.045, "sine", 0.055, 0, 1450);
      playTone(3400, 0.035, "triangle", 0.035, 0.02, 2600);
    },
    chipRaise() {
      this.chip();
      playTone(2600, 0.045, "sine", 0.05, 0.055, 1800);
      playTone(3800, 0.035, "triangle", 0.03, 0.075, 2900);
    },
    allIn() {
      playTone(320, 0.22, "triangle", 0.12, 0, 160);
      playTone(2100, 0.05, "sine", 0.06, 0.02, 1600);
      playTone(2800, 0.05, "sine", 0.06, 0.07, 2100);
      playTone(3400, 0.06, "sine", 0.06, 0.12, 2500);
    },
    check() {
      playTone(260, 0.045, "triangle", 0.12, 0, 110);
      playTone(290, 0.045, "triangle", 0.09, 0.08, 120);
    },
    fold() {
      playNoiseBurst(0.11, 700, 1.1, 0.14);
    },
    turnNotify() {
      playTone(660, 0.09, "sine", 0.045, 0);
      playTone(880, 0.12, "sine", 0.04, 0.07);
    },
    win() {
      const notes = [523.25, 659.25, 783.99, 1046.5];
      notes.forEach((n, idx) => {
        playTone(n, 0.28, "triangle", 0.07, idx * 0.08);
      });
    },
    lose() {
      playTone(330, 0.2, "triangle", 0.05, 0, 220);
      playTone(247, 0.28, "triangle", 0.045, 0.12, 185);
    },
    click() {
      playTone(1200, 0.025, "sine", 0.025);
    },
  };

  global.Sound = Sound;
})(typeof window !== "undefined" ? window : globalThis);
