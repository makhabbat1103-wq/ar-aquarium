/* Storage manager: user aquarium in localStorage, session hand-off between AR / 3D / Ocean View,
   and the explored-species collection. */
(function () {
  'use strict';
  const Aqua = window.Aqua = window.Aqua || {};
  const KEY_SAVED = 'arAquarium2.saved';
  const KEY_SESSION = 'arAquarium2.session';
  const KEY_EXPLORED = 'arAquarium2.explored';
  const KEY_PREFS = 'arAquarium2.prefs';
  const VERSION = 2;

  function safeGet(store, key) {
    try { const v = store.getItem(key); return v ? JSON.parse(v) : null; } catch (e) { return null; }
  }
  function safeSet(store, key, val) {
    try { store.setItem(key, JSON.stringify(val)); return true; } catch (e) { console.warn('storage failed', e); return false; }
  }

  function defaultState() {
    return {
      version: VERSION,
      fish: [
        { species: 'clownfish' }, { species: 'clownfish' }, { species: 'blue_tang' },
        { species: 'yellow_tang' }, { species: 'royal_gramma' }, { species: 'emperor_angelfish' }
      ],
      maxFish: 15,
      theme: 'coral_paradise',
      decor: null,             // null = use theme layout; array = custom layout
      ground: null,            // null = theme default
      lighting: { preset: null, color: '#ffffff', brightness: 1.0, led: true, ledIntensity: 1.0, rays: true, rgbSpeed: 0.5 },
      effects: { bubbles: true, particles: true, caustics: true, backPanel: true, quality: 'medium' },
      size: 'medium', scaleAdjust: 1.0, rotation: 0,
      audio: { enabled: true, volume: 0.5 },
      food: { type: 'flakes', portion: 'medium' },
      lastFed: 0,
      stats: { satiety: 0.7, clarity: 0.95 }
    };
  }

  function sanitize(s) {
    const d = defaultState();
    if (!s || typeof s !== 'object') return d;
    const out = Object.assign(d, s);
    out.lighting = Object.assign(defaultState().lighting, s.lighting || {});
    out.effects = Object.assign(defaultState().effects, s.effects || {});
    out.audio = Object.assign(defaultState().audio, s.audio || {});
    out.food = Object.assign(defaultState().food, s.food || {});
    out.stats = Object.assign(defaultState().stats, s.stats || {});
    if (!Array.isArray(out.fish)) out.fish = d.fish;
    out.fish = out.fish.filter(f => f && typeof f.species === 'string').map(f => ({ species: f.species }));
    if (out.decor && !Array.isArray(out.decor)) out.decor = null;
    out.version = VERSION;
    return out;
  }

  Aqua.Storage = {
    defaultState,
    sanitize,
    hasSaved: () => !!safeGet(localStorage, KEY_SAVED),
    savedSummary() {
      const s = safeGet(localStorage, KEY_SAVED);
      if (!s) return null;
      return { fish: (s.state.fish || []).length, theme: s.state.theme, savedAt: s.savedAt };
    },
    save(state) {
      return safeSet(localStorage, KEY_SAVED, { savedAt: Date.now(), state: JSON.parse(JSON.stringify(state)) });
    },
    loadSaved() {
      const s = safeGet(localStorage, KEY_SAVED);
      return s ? sanitize(s.state) : null;
    },
    clearSaved() { try { localStorage.removeItem(KEY_SAVED); } catch (e) { /* ignore */ } },
    saveSession(state) { return safeSet(sessionStorage, KEY_SESSION, state); },
    loadSession() { const s = safeGet(sessionStorage, KEY_SESSION); return s ? sanitize(s) : null; },
    explored() { const e = safeGet(localStorage, KEY_EXPLORED); return Array.isArray(e) ? e : []; },
    markExplored(id) {
      const e = this.explored();
      if (e.indexOf(id) >= 0) return false;
      e.push(id); safeSet(localStorage, KEY_EXPLORED, e); return true;
    },
    resetExplored() { try { localStorage.removeItem(KEY_EXPLORED); } catch (e) { /* ignore */ } },
    prefs() { return safeGet(localStorage, KEY_PREFS) || {}; },
    setPref(k, v) { const p = this.prefs(); p[k] = v; safeSet(localStorage, KEY_PREFS, p); }
  };
})();
