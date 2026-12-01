/* Ocean Explorer: educational species cards, "My fish collection" progress and an isolated
   rotatable 3D viewer (small separate WebGL canvas, created on demand and released on close). */
(function () {
  'use strict';
  const Aqua = window.Aqua;
  const THREE = Aqua.THREE;
  const U = Aqua.util;

  const DIET_KK = { omnivore: 'Барлық қоректі', herbivore: 'Өсімдік қоректі', carnivore: 'Жануар қоректі', planktivore: 'Планктон қоректі' };
  Aqua.DIET_KK = DIET_KK;

  class FishViewer {
    constructor(canvas) {
      this.canvas = canvas;
      this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'low-power' });
      this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      if ('outputColorSpace' in this.renderer) this.renderer.outputColorSpace = 'srgb'; else this.renderer.outputEncoding = THREE.sRGBEncoding;
      this.scene = new THREE.Scene();
      this.camera = new THREE.PerspectiveCamera(30, 1, 0.01, 10);
      this.camera.position.set(0, 0.02, 0.62);
      this.scene.add(new THREE.HemisphereLight('#eaf6ff', '#29465c', 1.0));
      const d = new THREE.DirectionalLight('#ffffff', 1.0); d.position.set(0.4, 1, 0.8); this.scene.add(d);
      const d2 = new THREE.DirectionalLight('#7fd8ff', 0.5); d2.position.set(-0.6, 0.2, -0.6); this.scene.add(d2);
      this.env = Aqua.getEnvMap(this.renderer);
      this.pivot = new THREE.Group(); this.scene.add(this.pivot);
      this.yaw = 0.9; this.pitch = 0.08; this.dist = 0.62; this.auto = true; this.t = 0; this.mats = [];
      this.bind();
      this.loop = this.loop.bind(this);
      this.running = true; this.last = performance.now();
      requestAnimationFrame(this.loop);
    }
    bind() {
      const c = this.canvas; let start = null, pinch = null;
      this.onDown = e => { c.setPointerCapture && c.setPointerCapture(e.pointerId); start = { x: e.clientX, y: e.clientY, yaw: this.yaw, pitch: this.pitch }; this.auto = false; };
      this.onMove = e => { if (!start) return; this.yaw = start.yaw + (e.clientX - start.x) * 0.012; this.pitch = U.clamp(start.pitch + (e.clientY - start.y) * 0.008, -0.9, 0.9); };
      this.onUp = () => { start = null; clearTimeout(this.autoT); this.autoT = setTimeout(() => { this.auto = true; }, 4000); };
      this.onWheel = e => { e.preventDefault(); this.dist = U.clamp(this.dist + Math.sign(e.deltaY) * 0.05, 0.32, 1.1); };
      this.onTouch = e => {
        if (e.touches.length === 2) {
          const d = Math.hypot(e.touches[0].clientX - e.touches[1].clientX, e.touches[0].clientY - e.touches[1].clientY);
          if (!pinch) pinch = { d, dist: this.dist }; else this.dist = U.clamp(pinch.dist * pinch.d / d, 0.32, 1.1);
          e.preventDefault();
        } else pinch = null;
      };
      c.addEventListener('pointerdown', this.onDown); c.addEventListener('pointermove', this.onMove);
      c.addEventListener('pointerup', this.onUp); c.addEventListener('pointercancel', this.onUp);
      c.addEventListener('wheel', this.onWheel, { passive: false });
      c.addEventListener('touchmove', this.onTouch, { passive: false });
    }
    async show(sp) {
      this.sp = sp;
      while (this.pivot.children.length) this.pivot.remove(this.pivot.children[0]);
      this.mats = [];
      let g;
      try { g = await U.loadGLTF(sp.model); } catch (e) { Aqua.bus.emit('asset-error', { url: sp.model }); return; }
      if (this.sp !== sp || !this.running) return;
      const obj = g.scene.clone(true);
      obj.traverse(o => {
        if (!o.isMesh) return;
        const m = o.material.clone(); o.userData.ownMaterial = true;
        if (m.name !== 'FishFin') { m.envMap = this.env; m.envMapIntensity = 0.7; }
        const isFish = m.name !== 'FishEye' && o.name !== 'FinL' && o.name !== 'FinR';
        const local = Aqua.patchMaterial(m, { caustics: false, fish: isFish });
        o.material = m; this.mats.push(local);
        if (o.name === 'FinL') this.finL = o; if (o.name === 'FinR') this.finR = o;
      });
      const h = sp.id === 'scalare' ? 0.36 : 0.42;
      obj.scale.setScalar(h);
      this.pivot.add(obj); this.obj = obj;
    }
    loop(now) {
      if (!this.running) return;
      const dt = Math.min(0.05, (now - this.last) / 1000); this.last = now; this.t += dt;
      const c = this.canvas;
      const w = c.clientWidth, h = c.clientHeight;
      if (w && h && (c.width !== Math.floor(w * this.renderer.getPixelRatio()) || c.height !== Math.floor(h * this.renderer.getPixelRatio()))) {
        this.renderer.setSize(w, h, false); this.camera.aspect = w / h; this.camera.updateProjectionMatrix();
      }
      if (this.auto) this.yaw += dt * 0.45;
      this.pivot.rotation.set(this.pitch, this.yaw, 0);
      this.camera.position.set(0, 0.02, this.dist);
      const sw = this.sp ? this.sp.swim.tailFreq : 2;
      for (const m of this.mats) { m.uFishPhase.value = this.t * sw * Math.PI * 2 * 0.6; m.uFishAmp.value = 0.035; m.uFishBend.value = 0; }
      if (this.finR) this.finR.rotation.y = 0.45 + Math.sin(this.t * 6) * 0.3;
      if (this.finL) this.finL.rotation.y = -0.45 - Math.sin(this.t * 6) * 0.3;
      if (this.obj) this.obj.position.y = Math.sin(this.t * 1.2) * 0.006;
      Aqua.uniforms.uTime.value = Aqua.uniforms.uTime.value || this.t;
      this.renderer.render(this.scene, this.camera);
      requestAnimationFrame(this.loop);
    }
    dispose() {
      this.running = false;
      const c = this.canvas;
      c.removeEventListener('pointerdown', this.onDown); c.removeEventListener('pointermove', this.onMove);
      c.removeEventListener('pointerup', this.onUp); c.removeEventListener('wheel', this.onWheel); c.removeEventListener('touchmove', this.onTouch);
      if (this.obj) U.disposeObject(this.obj, true);
      this.renderer.dispose();
      try { this.renderer.forceContextLoss(); } catch (e) { /* ignore */ }
    }
  }
  Aqua.FishViewer = FishViewer;

  Aqua.Explorer = {
    species() { return (Aqua.data && Aqua.data.fish) || []; },
    explored() { return Aqua.Storage.explored(); },
    progressText() { return this.explored().filter(id => this.species().some(s => s.id === id)).length + ' / ' + this.species().length; },
    open(id) {
      const isNew = Aqua.Storage.markExplored(id);
      if (isNew) Aqua.bus.emit('explored', id);
      Aqua.bus.emit('state');
      return isNew;
    },
    collectionHTML(opts) {
      const ex = this.explored();
      const n = this.species().filter(s => ex.includes(s.id)).length;
      const total = this.species().length;
      let html = '<div class="collection-head"><div><span class="eyebrow">Менің балықтар коллекциям</span><strong class="collection-count">' + n + ' / ' + total + '</strong><span class="muted"> түр зерттелді</span></div>' +
        '<div class="progress"><span style="width:' + Math.round(n / total * 100) + '%"></span></div></div><div class="collection-grid">';
      for (const s of this.species()) {
        const done = ex.includes(s.id);
        html += '<button class="collect-card ' + (done ? 'is-done' : '') + '" data-explore="' + s.id + '">' +
          '<img src="' + s.preview + '" alt="" loading="lazy" onerror="this.style.visibility=\'hidden\'">' +
          '<span class="collect-name">' + U.esc(s.kk) + '</span>' +
          '<span class="collect-state">' + (done ? Aqua.icons.svg('check') + ' зерттелді' : 'жаңа түр') + '</span>' +
          (s.freshwater ? '<span class="tag tag-warn">оқу экспонаты</span>' : '') + '</button>';
      }
      return html + '</div>';
    },
    cardHTML(id, opts) {
      opts = opts || {};
      const s = this.species().find(x => x.id === id);
      if (!s) return '';
      const row = (icon, k, v) => '<div class="fact-row">' + Aqua.icons.svg(icon) + '<div><span class="fact-k">' + k + '</span><span class="fact-v">' + U.esc(v) + '</span></div></div>';
      return '<div class="explore-card">' +
        '<div class="viewer-wrap"><canvas class="fish-viewer" aria-label="' + U.esc(s.kk) + ' 3D моделі"></canvas><span class="viewer-hint">' + Aqua.icons.svg('rotate') + ' Айналдыру үшін сүйреңіз</span></div>' +
        '<div class="explore-title"><h3>' + U.esc(s.kk) + '</h3><p class="muted">' + U.esc(s.ru) + ' · <i>' + U.esc(s.sci) + '</i></p>' +
        (s.freshwater ? '<p class="note-warn">' + Aqua.icons.svg('info') + ' Тұщы су балығы: теңіз аквариумында тұрмайды, мұнда тек оқу экспонаты ретінде көрсетілген.</p>' : '') + '</div>' +
        '<div class="fact-list">' +
        row('globe', 'Мекені', s.habitat) +
        row('food', 'Қоректенуі', s.diet) +
        row('ruler', 'Шамамен өлшемі', s.sizeText) +
        row('palette', 'Түсі', s.coloration) +
        row('fish', 'Мінез-құлқы', s.behavior) +
        '</div><div class="fact-highlight">' + Aqua.icons.svg('spark') + '<div><strong>Қызықты дерек</strong><span>' + U.esc(s.fact) + '</span></div></div>' +
        (opts.actions !== false ? '<div class="btn-row"><button class="btn btn-primary" data-act="watch-species" data-id="' + s.id + '">' + Aqua.icons.svg('eye') + ' Аквариумда бақылау</button>' +
          '<button class="btn btn-ghost" data-act="add-fish" data-id="' + s.id + '">' + Aqua.icons.svg('plus') + ' Қосу</button></div>' : '') +
        '</div>';
    }
  };
})();
