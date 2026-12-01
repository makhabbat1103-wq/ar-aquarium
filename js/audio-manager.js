/* Audio manager: fully synthesised with the Web Audio API (no third-party recordings, so no
   licensing issues). Soft water ambience, random bubble blips, UI ticks and a feeding sprinkle.
   Nothing plays until the user has interacted with the page. */
(function () {
  'use strict';
  const Aqua = window.Aqua = window.Aqua || {};

  class AudioManager {
    constructor() {
      this.ctx = null; this.master = null; this.unlocked = false; this.running = false;
      this.enabled = true; this.volume = 0.5;
      const unlock = () => {
        this.unlocked = true;
        if (this.enabled) this.start();
        window.removeEventListener('pointerdown', unlock, true);
        window.removeEventListener('keydown', unlock, true);
      };
      window.addEventListener('pointerdown', unlock, true);
      window.addEventListener('keydown', unlock, true);
      document.addEventListener('visibilitychange', () => {
        if (!this.ctx) return;
        if (document.hidden) this.ctx.suspend(); else if (this.enabled) this.ctx.resume();
      });
    }

    ensure() {
      if (this.ctx) return true;
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return false;
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = 0;
      this.master.connect(this.ctx.destination);
      this.buildAmbience();
      return true;
    }

    noiseBuffer(seconds, brown) {
      const ctx = this.ctx, len = Math.floor(ctx.sampleRate * seconds);
      const buf = ctx.createBuffer(1, len, ctx.sampleRate);
      const d = buf.getChannelData(0);
      let last = 0;
      for (let i = 0; i < len; i++) {
        const w = Math.random() * 2 - 1;
        if (brown) { last = (last + 0.02 * w) / 1.02; d[i] = last * 3.5; } else d[i] = w;
      }
      return buf;
    }

    buildAmbience() {
      const ctx = this.ctx;
      const src = ctx.createBufferSource(); src.buffer = this.noiseBuffer(6, true); src.loop = true;
      const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 520; lp.Q.value = 0.4;
      const g = ctx.createGain(); g.gain.value = 0.55;
      const lfo = ctx.createOscillator(); lfo.frequency.value = 0.09;
      const lfoGain = ctx.createGain(); lfoGain.gain.value = 180;
      lfo.connect(lfoGain); lfoGain.connect(lp.frequency);
      const lfo2 = ctx.createOscillator(); lfo2.frequency.value = 0.05;
      const lfo2g = ctx.createGain(); lfo2g.gain.value = 0.15;
      lfo2.connect(lfo2g); lfo2g.connect(g.gain);
      src.connect(lp); lp.connect(g); g.connect(this.master);
      src.start(); lfo.start(); lfo2.start();
      this.ambGain = g;
    }

    start() {
      if (!this.unlocked || !this.ensure()) return;
      this.ctx.resume && this.ctx.resume();
      this.running = true;
      this.master.gain.cancelScheduledValues(this.ctx.currentTime);
      this.master.gain.setTargetAtTime(this.volume * 0.6, this.ctx.currentTime, 0.6);
      this.scheduleBubbles();
    }
    stop() {
      this.running = false;
      if (!this.ctx) return;
      this.master.gain.setTargetAtTime(0, this.ctx.currentTime, 0.2);
      clearTimeout(this.bubbleTimer);
    }
    setEnabled(on) { this.enabled = on; if (on) this.start(); else this.stop(); }
    setVolume(v) {
      this.volume = v;
      if (this.ctx && this.running) this.master.gain.setTargetAtTime(v * 0.6, this.ctx.currentTime, 0.15);
    }
    applyState(state) { this.volume = state.audio.volume; this.setEnabled(state.audio.enabled); }

    scheduleBubbles() {
      clearTimeout(this.bubbleTimer);
      if (!this.running) return;
      this.bubbleTimer = setTimeout(() => { this.bubble(); this.scheduleBubbles(); }, 500 + Math.random() * 2200);
    }

    blip(freq, dur, type, gain, sweep) {
      if (!this.running || !this.ctx) return;
      const ctx = this.ctx, t = ctx.currentTime;
      const o = ctx.createOscillator(); o.type = type || 'sine';
      o.frequency.setValueAtTime(freq, t);
      if (sweep) o.frequency.exponentialRampToValueAtTime(freq * sweep, t + dur);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(gain, t + 0.008);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.connect(g); g.connect(this.master);
      o.start(t); o.stop(t + dur + 0.02);
    }
    bubble() {
      const n = 1 + Math.floor(Math.random() * 3);
      for (let i = 0; i < n; i++) setTimeout(() => this.blip(300 + Math.random() * 500, 0.07 + Math.random() * 0.05, 'sine', 0.05, 2.6), i * 70);
    }
    ui() { this.blip(880, 0.05, 'sine', 0.04, 1.3); }
    feed() {
      if (!this.running || !this.ctx) return;
      const ctx = this.ctx;
      for (let i = 0; i < 9; i++) {
        setTimeout(() => {
          const t = ctx.currentTime;
          const s = ctx.createBufferSource(); s.buffer = this.noiseBuffer(0.05, false);
          const hp = ctx.createBiquadFilter(); hp.type = 'bandpass'; hp.frequency.value = 2500 + Math.random() * 3000; hp.Q.value = 3;
          const g = ctx.createGain(); g.gain.setValueAtTime(0.06, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.05);
          s.connect(hp); hp.connect(g); g.connect(this.master); s.start(t);
        }, i * 45 + Math.random() * 30);
      }
      setTimeout(() => this.blip(520, 0.12, 'sine', 0.05, 1.8), 300);
    }
  }
  Aqua.audio = new AudioManager();
})();
