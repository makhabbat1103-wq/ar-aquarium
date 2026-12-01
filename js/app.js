/* AR Aquarium 2.0 — application controller shared by AR, 3D Demo and Ocean View.
   Holds the user state, exposes UI actions, routes taps (select fish / tap-feed / decor edit),
   handles size + rotation, session hand-off, save / load and performance monitoring. */
(function () {
  'use strict';
  const Aqua = window.Aqua = window.Aqua || {};
  const U = Aqua.util;
  let mode = 'demo';

  const SIZE_SCALE = {
    ar: { mini: 0.32, medium: 0.5, large: 0.8, ocean: 1.3 },
    demo: { mini: 0.62, medium: 0.82, large: 1.0, ocean: 1.25 },
    ocean: { mini: 7, medium: 7, large: 7, ocean: 7 }
  };

  // ------------------------------------------------------------ initial state
  function initialState() {
    const S = Aqua.Storage;
    if (U.qs.get('load') === 'saved' && S.hasSaved()) return S.loadSaved();
    if (U.qs.get('new') === '1') return S.defaultState();
    return S.loadSession() || S.defaultState();
  }
  Aqua.state = Aqua.Storage ? initialState() : null;

  const app = Aqua.app = {
    mode: 'demo',
    tapFeed: false,
    decorEdit: false,
    following: false,
    frames: 0, fpsTime: 0, slowCount: 0, perfWarned: false,
    statusTimer: 0, uiTimer: 0,
    rootEl: null,

    start() {
      mode = this.mode = document.body.dataset.mode || 'demo';
      if (!window.AFRAME || !Aqua.THREE) {
        this.ui = new Aqua.UIManager(mode);
        this.ui.fatal(mode === 'ar' ? 'AR кітапханасы жүктелмеді' : '3D кітапхана жүктелмеді',
          'Интернет байланысын тексеріп, бетті қайта ашыңыз. AR мүмкін болмаса, камерасыз 3D режимді пайдаланыңыз.',
          [{ label: '3D режимді ашу', href: 'demo.html', primary: true }, { label: 'Басты бет', href: 'index.html' }]);
        return;
      }
      if (location.protocol === 'file:') {
        this.ui = new Aqua.UIManager(mode);
        this.ui.fatal('Жергілікті сервер қажет', 'Жобаны VS Code терминалында «python -m http.server 8000» арқылы іске қосып, http://localhost:8000 мекенжайын ашыңыз.', [{ label: 'Басты бет', href: 'index.html' }]);
        return;
      }
      this.ui = new Aqua.UIManager(mode);
      this.rootEl = document.getElementById('aquarium-root');
      Aqua.audio && Aqua.audio.applyState(Aqua.state);
      this.bindBus();
      this.bindPointer();
      this.targetScale = this.baseScale();
      if (mode === 'ar') Aqua.ar && Aqua.ar.init();
      else this.ui.setStatus(mode === 'ocean' ? 'Мұхитқа саяхат' : '3D режим', 'ok');
      window.addEventListener('pagehide', () => this.saveSession());
    },

    onData() { /* data loaded: UI can now render catalogue */ this.ui && this.ui.refresh(); },

    bindBus() {
      const bus = Aqua.bus;
      bus.on('state', () => { clearTimeout(this._sessT); this._sessT = setTimeout(() => this.saveSession(), 600); });
      bus.on('aquarium-ready', () => {
        this.applyTransform(true);
        if (U.qs.get('load') === 'saved') this.ui.toast('Сақталған аквариум ашылды', 'success');
        const addId = U.qs.get('add');
        if (addId && Aqua.data.fish.some(s => s.id === addId)) {
          setTimeout(() => this.addFish(addId), 700);
          try { history.replaceState(null, '', location.pathname); } catch (e) { /* ignore */ }
        }
        if (mode === 'demo' && !Aqua.Storage.prefs().demoHint) {
          this.ui.toast('Тышқанмен немесе саусақпен айналдырыңыз, дөңгелекпен жақындатыңыз. Балықты түртіп таңдаңыз.', 'info', 5000);
          Aqua.Storage.setPref('demoHint', 1);
        }
      });
      bus.on('limit', d => {
        if (d.kind === 'fish') this.ui.toast('Балықтардың ең көп саны: ' + d.max + '. Жаңасын қосу үшін біреуін алып тастаңыз немесе шекті өзгертіңіз.', 'warn', 4200);
        else this.ui.toast('Декорацияның ең көп саны: ' + d.max + '. Өнімділік үшін шектеу қойылған.', 'warn', 4200);
      });
      bus.on('asset-error', d => this.ui.toast('3D модель жүктелмеді: ' + (d.species || (d.url || '').split('/').pop()) + '. Интернетті тексеріңіз.', 'error', 5000));
      bus.on('fatal', d => this.ui.fatal('Деректер жүктелмеді', 'Жоба файлдары табылмады (' + (d.message || '') + '). Жобаны жергілікті сервер немесе GitHub Pages арқылы ашыңыз.', [{ label: 'Қайта көру', href: location.href, primary: true }, { label: 'Басты бет', href: 'index.html' }]));
      bus.on('fed', d => { Aqua.audio && Aqua.audio.feed(); this.ui.toast(d.type.kk + ': ' + d.count + ' бөлшек. Балықтар қорекке қарай жүзеді.', 'success', 2200); });
      bus.on('fish-added', f => this.ui.toast(f.sp.kk + ' қосылды', 'success', 1600));
      window.addEventListener('offline', () => this.ui.toast('Интернет байланысы жоқ. Жүктелген бөліктер жұмыс істей береді.', 'warn', 4000));
    },

    // ------------------------------------------------------------ pointer routing
    bindPointer() {
      const scene = document.querySelector('a-scene');
      const attach = () => {
        const canvas = scene.canvas; if (!canvas) return;
        let down = null, dragging = false;
        canvas.addEventListener('pointerdown', e => {
          if (!e.isPrimary) { down = null; return; }
          down = { x: e.clientX, y: e.clientY, t: performance.now() };
          dragging = false;
          const w = Aqua.world;
          if (this.decorEdit && w && w.decor && w.decor.selected) {
            const hit = w.decor.pick(e.clientX, e.clientY);
            if (hit === w.decor.selected) { dragging = true; this.dragLock = true; }
          }
        });
        canvas.addEventListener('pointermove', e => {
          if (!down || !dragging) return;
          const p = Aqua.world.decor.surfacePoint(e.clientX, e.clientY);
          if (p) Aqua.world.decor.moveTo(p.x, p.z);
        });
        const up = e => {
          if (!down) return;
          const moved = Math.hypot(e.clientX - down.x, e.clientY - down.y);
          const quick = performance.now() - down.t < 450;
          if (!dragging && moved < 12 && quick) this.onTap(e.clientX, e.clientY);
          down = null; dragging = false; this.dragLock = false;
        };
        canvas.addEventListener('pointerup', up);
        canvas.addEventListener('pointercancel', () => { down = null; dragging = false; this.dragLock = false; });
      };
      if (scene.canvas) attach(); else scene.addEventListener('render-target-loaded', attach, { once: true });
    },

    onTap(x, y) {
      const w = Aqua.world;
      if (!w || !w.ready) return;
      if (mode === 'ar' && !w.active) { Aqua.ar && Aqua.ar.tapPlace(x, y); return; }
      if (this.tapFeed) {
        const st = Aqua.state;
        const r = w.feeding.feedAtScreen(x, y, st.food.type, st.food.portion);
        if (!r.ok) this.feedRefusal(r);
        return;
      }
      if (this.decorEdit) {
        const d = w.decor.pick(x, y);
        if (d) { w.decor.select(d); if (this.ui.sheet !== 'design') { this.ui.designTab = 'decor'; this.ui.openSheet('design'); } return; }
      }
      const f = w.fish.pick(x, y);
      this.selectFish(f || null);
    },

    feedRefusal(r) {
      if (r.reason === 'cooldown') this.ui.toast('Балықтар әлі жеп жатыр. ' + r.wait + ' секунд күтіңіз.', 'warn');
      else if (r.reason === 'full') this.ui.toast('Суда қорек жеткілікті. Артық қорек суды ластайды.', 'warn');
      else if (r.reason === 'miss') this.ui.toast('Аквариумның су бөлігін түртіңіз.', 'info');
    },

    // ------------------------------------------------------------ fish actions
    async addFish(id) { await Aqua.world.fish.spawn(id); },
    removeOneFish(id) { Aqua.world.fish.removeOne(id); },
    removeSpecies(id) { Aqua.world.fish.removeSpecies(id); },
    clearFish() { Aqua.world.fish.clearAll(); this.ui.toast('Аквариум балықтардан тазартылды', 'info'); },
    setMaxFish(n) {
      Aqua.state.maxFish = n;
      const fm = Aqua.world.fish;
      const extra = fm.count() - fm.max;
      if (extra > 0) { fm.fish.filter(f => !f.removing).slice(-extra).forEach(f => fm.remove(f)); this.ui.toast('Шек: ' + fm.max + '. Артық балықтар алынды.', 'info'); }
      Aqua.bus.emit('state');
    },
    selectFish(f) { Aqua.world.fish.select(f); if (!f) this.following = false; },
    removeSelectedFish() { const f = Aqua.world.fish.selected; if (f) { Aqua.world.fish.remove(f); this.ui.toast(f.sp.kk + ' алынды', 'info'); } },
    cycleFish() {
      const list = Aqua.world.fish.fish.filter(f => !f.removing);
      if (!list.length) return;
      const i = list.indexOf(Aqua.world.fish.selected);
      this.selectFish(list[(i + 1) % list.length]);
    },
    toggleFollow() { this.following = !this.following; this.ui.renderSelected(Aqua.world.fish.selected); },
    async watchSpecies(id) {
      const fm = Aqua.world.fish;
      let f = fm.selectSpecies(id);
      if (!f) { f = await fm.spawn(id); if (f) fm.select(f); }
      if (f) { this.ui.closeSheet(); if (mode !== 'ar') this.following = true; this.ui.renderSelected(f); }
    },

    // ------------------------------------------------------------ feeding
    setFood(type, portion) {
      const st = Aqua.state;
      if (type) st.food.type = type;
      if (portion) st.food.portion = portion;
      Aqua.bus.emit('state');
    },
    feed() {
      const st = Aqua.state;
      const r = Aqua.world.feeding.feed(st.food.type, st.food.portion);
      if (!r.ok) this.feedRefusal(r);
      else if (mode === 'ar' && this.ui.sheet === 'food') this.ui.closeSheet();
    },
    toggleTapFeed() {
      this.tapFeed = !this.tapFeed;
      if (this.tapFeed) { this.decorEdit = false; this.ui.closeSheet(); this.ui.banner(Aqua.icons.svg('tap') + '<span>Аквариумды түртіңіз: қорек сол жерге себіледі</span><button class="btn btn-sm btn-ghost" data-act="tap-feed">Тоқтату</button>', 'info'); }
      else this.ui.banner(null);
      Aqua.bus.emit('state');
    },

    // ------------------------------------------------------------ design
    async setTheme(id) { this.ui.toast('Тақырып жүктелуде…', 'info', 1200); await Aqua.world.decor.setTheme(id); },
    setGround(id) { Aqua.state.ground = id; Aqua.world.setGround(id); Aqua.bus.emit('state'); },
    async addDecor(id) { const it = await Aqua.world.decor.add(id); if (it && !this.decorEdit) this.decorEdit = true; Aqua.bus.emit('state'); },
    toggleDecorEdit() {
      this.decorEdit = !this.decorEdit;
      if (this.decorEdit && this.tapFeed) this.toggleTapFeed();
      if (!this.decorEdit) Aqua.world.decor.select(null);
      Aqua.bus.emit('state');
    },
    moveDecor(dx, dz) { Aqua.world.decor.move(dx, dz); },
    rotateDecor(d) { Aqua.world.decor.rotate(d); },
    scaleDecor(f) { Aqua.world.decor.scaleBy(f); },
    recolorDecor(c) { Aqua.world.decor.recolor(c); },
    removeDecor() { Aqua.world.decor.remove(Aqua.world.decor.selected); },
    selectNextDecor(dir) { if (!this.decorEdit) this.decorEdit = true; Aqua.world.decor.selectNext(dir); },

    // ------------------------------------------------------------ lighting / effects / audio
    setLightPreset(id) { Aqua.world.lighting.setPreset(id); },
    setLightColor(hex) { Aqua.world.lighting.setCustomColor(hex); },
    resetLight() { Aqua.world.lighting.reset(); this.ui.renderSheet(); this.ui.toast('Стандартты жарық қайтарылды', 'info'); },
    setLightValue(k, v) {
      Aqua.state.lighting[k] = v;
      Aqua.world.lighting.applyToggles(Aqua.state);
      clearTimeout(this._lv); this._lv = setTimeout(() => Aqua.bus.emit('state'), 200);
    },
    setEffect(k, v) {
      Aqua.state.effects[k] = v;
      Aqua.world.effects.applyState(Aqua.state);
      Aqua.bus.emit('state');
    },
    setQuality(q) {
      Aqua.state.effects.quality = q;
      Aqua.world.applyQuality(q);
      const fm = Aqua.world.fish;
      const extra = fm.count() - fm.max;
      if (extra > 0) fm.fish.filter(f => !f.removing).slice(-extra).forEach(f => fm.remove(f));
      this.ui.toast('Графика сапасы: ' + q.toUpperCase(), 'info', 1500);
    },
    setAudio(k, v) {
      Aqua.state.audio[k] = v;
      if (k === 'enabled') Aqua.audio.setEnabled(v); else Aqua.audio.setVolume(v);
      clearTimeout(this._av); this._av = setTimeout(() => Aqua.bus.emit('state'), 200);
    },

    // ------------------------------------------------------------ size / rotation
    baseScale() { return (SIZE_SCALE[mode] || SIZE_SCALE.demo)[Aqua.state.size] || 0.5; },
    currentScaleFactor() { return (Aqua.state.scaleAdjust || 1); },
    setSize(id) { Aqua.state.size = id; Aqua.state.scaleAdjust = 1; this.applyTransform(); Aqua.bus.emit('state'); this.ui.toast('Өлшем: ' + (Aqua.SIZES.find(s => s.id === id) || {}).kk, 'info', 1200); },
    scaleBy(f) {
      if (mode === 'ocean') return;
      const st = Aqua.state;
      st.scaleAdjust = U.clamp((st.scaleAdjust || 1) * f, 0.5, 2.2);
      this.applyTransform(); Aqua.bus.emit('state');
    },
    rotateBy(deg) { if (mode === 'ocean') return; Aqua.state.rotation = ((Aqua.state.rotation || 0) + deg) % 360; this.applyTransform(); Aqua.bus.emit('state'); },
    applyTransform(instant) {
      this.targetScale = this.baseScale() * (mode === 'ocean' ? 1 : (Aqua.state.scaleAdjust || 1));
      this.targetRot = THREE_DEG(Aqua.state.rotation || 0);
      if (instant && this.rootEl) { this.rootEl.object3D.scale.setScalar(this.targetScale); this.rootEl.object3D.rotation.y = this.targetRot; }
    },
    resetView() {
      const cam = document.querySelector('[orbit-view]');
      cam && cam.components['orbit-view'] && cam.components['orbit-view'].reset();
      this.following = false;
      Aqua.state.rotation = 0; Aqua.state.scaleAdjust = 1; this.applyTransform(); Aqua.bus.emit('state');
    },

    // ------------------------------------------------------------ save / load / navigation
    snapshot() {
      const st = Aqua.state, w = Aqua.world;
      if (w && w.fish) st.fish = w.fish.serialize();
      if (w && w.decor && st.decor) st.decor = w.decor.serialize();
      return JSON.parse(JSON.stringify(st));
    },
    saveSession() { if (Aqua.world && Aqua.world.ready) Aqua.Storage.saveSession(this.snapshot()); },
    save() {
      const ok = Aqua.Storage.save(this.snapshot());
      this.ui.toast(ok ? 'Аквариум сақталды. «Менің аквариумым» арқылы қайта ашуға болады.' : 'Сақтау мүмкін болмады (браузер жадысы).', ok ? 'success' : 'error', 3200);
      this.ui.renderSheet();
    },
    async applyFull(state) {
      const w = Aqua.world;
      Aqua.state = state;
      this.ui.toast('Аквариум жаңартылуда…', 'info', 1200);
      w.applyQuality(state.effects.quality, true);
      await w.decor.applyState(state);
      w.lighting.applyState(state);
      w.effects.applyState(state);
      await w.fish.applyState(state);
      Aqua.audio.applyState(state);
      this.applyTransform();
      Aqua.bus.emit('state');
    },
    async loadSaved() {
      const s = Aqua.Storage.loadSaved();
      if (!s) { this.ui.toast('Сақталған аквариум жоқ', 'warn'); return; }
      await this.applyFull(s);
      this.ui.toast('Менің аквариумым ашылды', 'success');
    },
    async newAquarium() {
      const prev = Aqua.state, s = Aqua.Storage.defaultState();
      s.effects.quality = prev.effects.quality; s.audio = prev.audio; s.size = prev.size;
      await this.applyFull(s);
      this.ui.toast('Жаңа аквариум дайын', 'success');
    },
    async resetAll() {
      await this.applyFull(Aqua.Storage.defaultState());
      this.ui.toast('Барлық баптаулар қалпына келтірілді', 'success');
    },
    navigate(href) { this.saveSession(); location.href = href; },
    goOceanView() { this.saveSession(); location.href = 'ocean.html?from=' + (mode === 'ocean' ? 'demo' : mode); },

    // ------------------------------------------------------------ per-frame
    tick(dt) {
      const w = Aqua.world;
      // smooth scaling / rotation around the placement point
      if (this.rootEl && this.targetScale) {
        const o = this.rootEl.object3D;
        const s = U.damp(o.scale.x, this.targetScale, 6, dt);
        o.scale.setScalar(s);
        o.rotation.y = U.damp(o.rotation.y, this.targetRot || 0, 6, dt);
      }
      // conditional game stats
      const st = Aqua.state.stats;
      st.satiety = Math.max(0.05, st.satiety - dt * 0.0009);
      st.clarity = Math.min(1, st.clarity + dt * 0.0012 - dt * 0.00004 * (w.fish ? w.fish.count() : 0));
      this.statusTimer += dt;
      if (this.statusTimer > 0.5) {
        this.statusTimer = 0;
        if (w.fish.selected) this.ui.updateSelectedState(w.fish.selected);
      }
      this.uiTimer += dt;
      if (this.uiTimer > 1) {
        this.uiTimer = 0;
        if (this.ui.sheet === 'food') this.ui.renderSheet();
        this.ui.renderMiniStatus();
      }
      // performance monitor
      this.frames++; this.fpsTime += dt;
      if (this.fpsTime > 3) {
        const fps = this.frames / this.fpsTime;
        this.fps = fps; this.frames = 0; this.fpsTime = 0;
        if (fps < 22 && Aqua.state.effects.quality !== 'low') this.slowCount++; else this.slowCount = 0;
        if (this.slowCount >= 2 && !this.perfWarned) {
          this.perfWarned = true;
          this.ui.toast('Құрылғы баяу жұмыс істеп тұр (~' + Math.round(fps) + ' FPS). Low сапасын қосу ұсынылады.', 'warn', 8000, { label: 'Low', fn: () => this.setQuality('low') });
        }
      }
    }
  };
  function THREE_DEG(d) { return d * Math.PI / 180; }

  // ------------------------------------------------------------ 3D Demo orbit camera
  if (window.AFRAME) {
    AFRAME.registerComponent('orbit-view', {
      schema: { distance: { default: 2.1 }, target: { type: 'vec3', default: { x: 0, y: 0.42, z: 0 } } },
      init() {
        this.reset();
        this.ptrs = new Map();
        const scene = this.el.sceneEl;
        const bind = () => {
          const c = scene.canvas;
          c.addEventListener('pointerdown', e => { this.ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY }); this.idle = 0; });
          window.addEventListener('pointermove', e => {
            if (!this.ptrs.has(e.pointerId) || Aqua.app.dragLock) return;
            const p = this.ptrs.get(e.pointerId);
            if (this.ptrs.size === 1) {
              this.yaw -= (e.clientX - p.x) * 0.006;
              this.pitch = U.clamp(this.pitch + (e.clientY - p.y) * 0.005, -0.15, 1.2);
            } else if (this.ptrs.size === 2) {
              const pts = [...this.ptrs.values()];
              const before = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
              p.x = e.clientX; p.y = e.clientY;
              const pts2 = [...this.ptrs.values()];
              const after = Math.hypot(pts2[0].x - pts2[1].x, pts2[0].y - pts2[1].y);
              if (before > 0) this.dist = U.clamp(this.dist * before / after, 0.5, 4.5);
              return;
            }
            p.x = e.clientX; p.y = e.clientY;
          });
          const end = e => this.ptrs.delete(e.pointerId);
          window.addEventListener('pointerup', end); window.addEventListener('pointercancel', end);
          c.addEventListener('wheel', e => { e.preventDefault(); this.dist = U.clamp(this.dist * (1 + Math.sign(e.deltaY) * 0.08), 0.5, 4.5); }, { passive: false });
        };
        if (scene.canvas) bind(); else scene.addEventListener('render-target-loaded', bind, { once: true });
        this.tgt = new AFRAME.THREE.Vector3(this.data.target.x, this.data.target.y, this.data.target.z);
        this.cur = this.tgt.clone();
        this.idle = 0;
      },
      reset() { this.yaw = 0.0; this.pitch = 0.18; this.dist = this.data.distance; this.tgt && this.tgt.set(this.data.target.x, this.data.target.y, this.data.target.z); },
      tick(t, dtMs) {
        const dt = Math.min(0.05, (dtMs || 16) / 1000);
        const THREE = AFRAME.THREE;
        const w = Aqua.world;
        this.idle += dt;
        if (Aqua.app.following && w && w.fish && w.fish.selected) {
          const p = w.fish.selected.obj.getWorldPosition(new THREE.Vector3());
          this.tgt.copy(p);
          this.dist = U.damp(this.dist, 0.55, 1.5, dt);
        } else {
          const s = w && w.root ? w.root.scale.x : 1;
          this.tgt.set(0, 0.13 * s + 0.3 * s, 0);
          // wide screens: when the side panel is open, shift the view so the tank stays visible on the left
          if (document.body.classList.contains('sheet-open') && innerWidth > 900) {
            const off = Math.min(0.42, 380 / innerWidth) * this.dist * 0.55;
            this.tgt.x += Math.cos(this.yaw) * off; this.tgt.z -= Math.sin(this.yaw) * off;
          }
        }
        this.cur.lerp(this.tgt, 1 - Math.exp(-4 * dt));
        const o = this.el.object3D;
        // portrait phones: pull the camera back so the whole panoramic tank fits the narrow view
        const aspect = innerWidth / Math.max(1, innerHeight);
        const fit = Aqua.app.following ? 1 : (aspect < 1.25 ? Math.pow(1.25 / aspect, 0.55) : 1);
        this.fitK = U.damp(this.fitK || fit, fit, 4, dt);
        const D = this.dist * this.fitK;
        o.position.set(this.cur.x + Math.sin(this.yaw) * Math.cos(this.pitch) * D,
          this.cur.y + Math.sin(this.pitch) * D,
          this.cur.z + Math.cos(this.yaw) * Math.cos(this.pitch) * D);
        o.lookAt(this.cur);
        o.rotateY(Math.PI);
      }
    });

    // ------------------------------------------------------------ Ocean View look-around camera
    AFRAME.registerComponent('ocean-look', {
      init() {
        this.yaw = 0; this.pitch = -0.05; this.fov = 70; this.ptrs = new Map(); this.t = 0; this.baseY = this.el.object3D.position.y;
        const scene = this.el.sceneEl;
        const bind = () => {
          const c = scene.canvas;
          c.addEventListener('pointerdown', e => { this.ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY }); this.lastInput = this.t; });
          window.addEventListener('pointermove', e => {
            const p = this.ptrs.get(e.pointerId); if (!p) return;
            if (this.ptrs.size === 1) {
              this.yaw += (e.clientX - p.x) * 0.005;
              this.pitch = U.clamp(this.pitch + (e.clientY - p.y) * 0.004, -1.0, 1.0);
            } else {
              const pts = [...this.ptrs.values()];
              const before = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
              p.x = e.clientX; p.y = e.clientY;
              const pts2 = [...this.ptrs.values()];
              const after = Math.hypot(pts2[0].x - pts2[1].x, pts2[0].y - pts2[1].y);
              this.fov = U.clamp(this.fov * before / after, 40, 85);
              return;
            }
            p.x = e.clientX; p.y = e.clientY; this.lastInput = this.t;
          });
          const end = e => this.ptrs.delete(e.pointerId);
          window.addEventListener('pointerup', end); window.addEventListener('pointercancel', end);
          c.addEventListener('wheel', e => { e.preventDefault(); this.fov = U.clamp(this.fov + Math.sign(e.deltaY) * 3, 40, 85); }, { passive: false });
        };
        if (scene.canvas) bind(); else scene.addEventListener('render-target-loaded', bind, { once: true });
        this.lastInput = -10;
      },
      tick(t, dtMs) {
        const dt = Math.min(0.05, (dtMs || 16) / 1000); this.t += dt;
        if (this.t - this.lastInput > 6 && !this.ptrs.size) this.yaw += dt * 0.05; // gentle idle drift
        const o = this.el.object3D;
        o.rotation.set(this.pitch, this.yaw, 0, 'YXZ');
        o.position.y = this.baseY + Math.sin(this.t * 0.4) * 0.05;
        const camEl = this.el.querySelector('[camera]') || this.el; const cam = camEl.getObject3D('camera');
        if (cam && Math.abs(cam.fov - this.fov) > 0.1) { cam.fov = U.damp(cam.fov, this.fov, 8, dt); cam.updateProjectionMatrix(); }
      }
    });
  }

  document.addEventListener('DOMContentLoaded', () => app.start());
})();
