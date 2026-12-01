/* Lighting manager: ten presets (incl. animated RGB Ocean), custom colour, brightness,
   decorative LED intensity, light rays / LED toggles, smooth transitions. Light affects 3D
   objects (corals, fish, water, sand caustics) — not a screen filter. */
(function () {
  'use strict';
  const Aqua = window.Aqua;
  const THREE = Aqua.THREE;
  const U = Aqua.util;

  const PRESETS = {
    daylight:      { kk: 'Daylight', label: 'Күндізгі', key: '#fff6ea', sky: '#e8f4ff', ground: '#5a6d7a', water: '#8ad8f0', caustic: '#fff8e8', fluor: 0.0, level: 1.0 },
    ocean_blue:    { kk: 'Ocean Blue', label: 'Мұхит көгі', key: '#8fc8ff', sky: '#9fd2ff', ground: '#1d3c5a', water: '#3aa0ff', caustic: '#cfe8ff', fluor: 0.25, level: 0.95 },
    aqua:          { kk: 'Aqua', label: 'Бирюза', key: '#bff5ee', sky: '#b8f0ff', ground: '#24504f', water: '#4fd8d0', caustic: '#e6fffb', fluor: 0.15, level: 1.0 },
    deep_blue:     { kk: 'Deep Blue', label: 'Терең көк', key: '#4f7dff', sky: '#5a86e8', ground: '#0a1838', water: '#2a5cff', caustic: '#9fbfff', fluor: 0.55, level: 0.78 },
    purple_reef:   { kk: 'Purple Reef', label: 'Күлгін риф', key: '#a07dff', sky: '#9a86ff', ground: '#22104a', water: '#7a5cff', caustic: '#d9c8ff', fluor: 0.9, level: 0.8 },
    pink_coral:    { kk: 'Pink Coral', label: 'Қызғылт маржан', key: '#ffb0d0', sky: '#ffc8e0', ground: '#4a2038', water: '#ff8ac8', caustic: '#ffe0ee', fluor: 0.35, level: 0.92 },
    golden_sunset: { kk: 'Golden Sunset', label: 'Алтын шапақ', key: '#ffc078', sky: '#ffd8a0', ground: '#4a2e18', water: '#ffb060', caustic: '#fff0c8', fluor: 0.05, level: 0.95 },
    moonlight:     { kk: 'Moonlight', label: 'Ай сәулесі', key: '#7f9cff', sky: '#5c74c0', ground: '#0a1020', water: '#3048a8', caustic: '#b8c8ff', fluor: 0.7, level: 0.5 },
    emerald:       { kk: 'Emerald', label: 'Зүмірет', key: '#9cf0b8', sky: '#a8f0c8', ground: '#143a28', water: '#3ccf8a', caustic: '#e0ffe8', fluor: 0.2, level: 0.95 },
    rgb_ocean:     { kk: 'RGB Ocean', label: 'Түрлі түсті', key: '#80d0ff', sky: '#90d8ff', ground: '#16304a', water: '#4fc8e8', caustic: '#e8f8ff', fluor: 0.5, level: 0.95, animated: true },
    custom:        { kk: 'Custom', label: 'Өз түсім', key: '#ffffff', sky: '#ffffff', ground: '#30404a', water: '#4fc8e8', caustic: '#ffffff', fluor: 0.2, level: 1.0 }
  };
  Aqua.LIGHT_PRESETS = PRESETS;
  const RGB_CYCLE = ['#4fc8ff', '#5a6dff', '#a46bff', '#ff6fc0', '#3fe0c0', '#6fd0ff'];

  class LightingManager {
    constructor(world) {
      this.world = world;
      const root = world.interior;
      this.hemi = new THREE.HemisphereLight('#e8f4ff', '#40505a', 0.85);
      this.hemi.position.set(0, 1, 0);
      this.key = new THREE.DirectionalLight('#ffffff', 0.9);
      this.key.position.set(0.2, 1.4, 0.35);
      this.key.target.position.set(0, 0, 0);
      root.add(this.hemi, this.key, this.key.target);
      this.cur = { key: new THREE.Color('#ffffff'), sky: new THREE.Color('#e8f4ff'), ground: new THREE.Color('#40505a'), water: new THREE.Color('#4fc8e8'), caustic: new THREE.Color('#ffffff'), fluor: 0, level: 1 };
      this.tgt = { key: new THREE.Color('#ffffff'), sky: new THREE.Color('#e8f4ff'), ground: new THREE.Color('#40505a'), water: new THREE.Color('#4fc8e8'), caustic: new THREE.Color('#ffffff'), fluor: 0, level: 1 };
      this.rgbT = 0;
      this.tmp = new THREE.Color();
    }

    presetId() {
      const st = Aqua.state;
      if (st.lighting.preset) return st.lighting.preset;
      const theme = Aqua.data.themes.find(t => t.id === st.theme);
      return theme ? theme.lighting : 'aqua';
    }

    applyState(state, instant) {
      const id = this.presetId();
      const p = Object.assign({}, PRESETS[id] || PRESETS.aqua);
      if (id === 'custom') {
        const c = new THREE.Color(state.lighting.color || '#ffffff');
        p.key = '#' + c.getHexString();
        p.sky = '#' + c.clone().lerp(new THREE.Color('#ffffff'), 0.35).getHexString();
        p.water = '#' + c.clone().lerp(new THREE.Color('#4fc8e8'), 0.5).getHexString();
        p.caustic = '#' + c.clone().lerp(new THREE.Color('#ffffff'), 0.6).getHexString();
        const hsl = {}; c.getHSL(hsl);
        p.fluor = hsl.h > 0.55 && hsl.h < 0.85 ? 0.6 : 0.15;
      }
      this.animated = !!p.animated;
      this.tgt.key.set(p.key); this.tgt.sky.set(p.sky); this.tgt.ground.set(p.ground);
      this.tgt.water.set(p.water); this.tgt.caustic.set(p.caustic);
      this.tgt.fluor = p.fluor; this.tgt.level = p.level;
      if (instant) {
        ['key', 'sky', 'ground', 'water', 'caustic'].forEach(k => this.cur[k].copy(this.tgt[k]));
        this.cur.fluor = this.tgt.fluor; this.cur.level = this.tgt.level;
      }
      this.applyToggles(state);
    }

    applyToggles(state) {
      const L = state.lighting;
      const w = this.world;
      if (w.ledMaterial) w.ledMaterial.emissiveIntensity = L.led ? 0.4 + 0.9 * L.ledIntensity : 0.03;
      w.effects && w.effects.setRaysEnabled(L.rays);
    }

    setPreset(id) {
      const st = Aqua.state; st.lighting.preset = id;
      this.applyState(st); Aqua.bus.emit('state');
    }
    setCustomColor(hex) {
      const st = Aqua.state; st.lighting.preset = 'custom'; st.lighting.color = hex;
      this.applyState(st); Aqua.bus.emit('state');
    }
    reset() {
      const st = Aqua.state;
      st.lighting = Aqua.Storage.defaultState().lighting;
      this.applyState(st); Aqua.bus.emit('state');
    }

    update(dt) {
      const st = Aqua.state;
      if (!st) return;
      const L = st.lighting;
      if (this.animated) {
        this.rgbT += dt * (0.05 + L.rgbSpeed * 0.35);
        const n = RGB_CYCLE.length, i = Math.floor(this.rgbT) % n, f = this.rgbT % 1;
        const s = f * f * (3 - 2 * f);
        this.tgt.key.set(RGB_CYCLE[i]).lerp(this.tmp.set(RGB_CYCLE[(i + 1) % n]), s);
        this.tgt.sky.copy(this.tgt.key).lerp(this.tmp.set('#ffffff'), 0.3);
        this.tgt.water.copy(this.tgt.key);
        this.tgt.caustic.copy(this.tgt.key).lerp(this.tmp.set('#ffffff'), 0.6);
      }
      const k = 1 - Math.exp(-2.2 * dt);
      ['key', 'sky', 'ground', 'water', 'caustic'].forEach(c => this.cur[c].lerp(this.tgt[c], k));
      this.cur.fluor = U.lerp(this.cur.fluor, this.tgt.fluor, k);
      this.cur.level = U.lerp(this.cur.level, this.tgt.level, k);
      const b = L.brightness * this.cur.level;
      this.hemi.color.copy(this.cur.sky); this.hemi.groundColor.copy(this.cur.ground);
      this.hemi.intensity = 0.75 * b;
      this.key.color.copy(this.cur.key); this.key.intensity = 0.95 * b;
      const u = Aqua.uniforms;
      u.uCausticColor.value.copy(this.cur.caustic);
      const ledK = L.led ? (0.5 + 0.5 * L.ledIntensity) : 0.35;
      u.uCausticStrength.value = st.effects.caustics ? 0.55 * b * ledK : 0;
      const fl = this.cur.fluor * (0.6 + 0.6 * L.ledIntensity);
      u.uFluorColor.value.copy(this.cur.key).multiplyScalar(0.35 * fl);
      u.uWaterTint.value.copy(this.cur.water);
      // keep fish readable in dim / night modes
      const lum = (this.cur.key.r * 0.3 + this.cur.key.g * 0.59 + this.cur.key.b * 0.11) * b;
      u.uNightBoost.value = U.clamp(0.42 - lum * 0.5, 0, 0.22);
      const w = this.world;
      if (w.waterUniforms) w.waterUniforms.uLight.value.copy(this.cur.sky).multiplyScalar(Math.min(1.2, 0.5 + b * 0.6));
      if (w.volumeMat) { w.volumeMat.color.copy(this.cur.water); }
      if (w.ledMaterial && L.led) w.ledMaterial.emissive.copy(this.cur.key).lerp(this.tmp.set('#ffffff'), 0.45);
      w.effects && w.effects.setLightColor(this.cur.key, b * (L.led ? (0.5 + 0.6 * L.ledIntensity) : 0.5));
    }
  }
  Aqua.LightingManager = LightingManager;
})();
