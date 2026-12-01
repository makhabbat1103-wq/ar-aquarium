/* AR manager: keeps the existing 8th Wall SLAM (engine binary + 8-Frame xrweb) markerless flow and
   improves placement: live reticle with tank footprint, tap / button placement, re-placement,
   pinch-to-scale and two-finger rotation around the placement point, tracking + error messages.
   Placement method: SLAM feature-point hit test at the screen point, with the estimated
   horizontal ground plane (y = 0) as fallback. The aquarium is anchored in world space. */
(function () {
  'use strict';
  if (!window.AFRAME) return;
  const Aqua = window.Aqua;
  const THREE = AFRAME.THREE;
  const U = Aqua.util;
  const byId = id => document.getElementById(id);

  function footprintTexture() {
    const c = document.createElement('canvas'); c.width = 512; c.height = 220;
    const g = c.getContext('2d');
    g.fillStyle = 'rgba(32,217,197,0.12)';
    g.strokeStyle = 'rgba(100,216,255,0.95)'; g.lineWidth = 8;
    const r = 26, w = 512 - 16, h = 220 - 16;
    g.beginPath(); g.moveTo(8 + r, 8); g.arcTo(8 + w, 8, 8 + w, 8 + h, r); g.arcTo(8 + w, 8 + h, 8, 8 + h, r); g.arcTo(8, 8 + h, 8, 8, r); g.arcTo(8, 8, 8 + w, 8, r); g.closePath();
    g.fill(); g.stroke();
    g.fillStyle = 'rgba(244,250,255,0.9)'; g.beginPath(); g.moveTo(256, 196); g.lineTo(236, 170); g.lineTo(276, 170); g.closePath(); g.fill();
    const t = new THREE.CanvasTexture(c); U.srgb(t); return t;
  }

  const AR = Aqua.ar = {
    ready: false, normal: false, placed: false, starting: false, timer: null, placing: false,
    reticlePos: new THREE.Vector3(), hasHit: false, lastHit: 0,

    init() {
      this.scene = document.querySelector('a-scene');
      this.anchor = byId('tracked-target');
      this.ui = Aqua.app.ui;
      document.body.classList.add('ar-waiting');
      byId('startBtn').addEventListener('click', () => this.begin());
      const s = this.scene;
      s.addEventListener('realityready', () => this.onReady());
      s.addEventListener('xrtrackingstatus', e => this.onTracking(e.detail || {}));
      s.addEventListener('realityerror', e => this.onError(e.detail || {}));
      window.addEventListener('pagehide', () => { try { window.XR8 && window.XR8.stop(); } catch (e) { /* ignore */ } });
      this.buildReticle();
      this.buildPlacementBar();
      this.bindGestures();
      this.ui.setStatus('Камера күтілуде', '');
      if (Aqua.state && Aqua.Storage.loadSession()) {
        const n = byId('startNote'); if (n) n.hidden = false;
      }
      this.anchor.object3D.visible = false;
    },

    // ------------------------------------------------------------ start / errors
    begin() {
      if (this.starting) return;
      const b = byId('startBtn');
      byId('startError').hidden = true;
      if (!window.isSecureContext || !navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        return this.setError('Камера үшін HTTPS байланысы қажет. Бетті GitHub Pages сілтемесі арқылы Safari-де ашыңыз.');
      }
      if (window.__xrScriptError || !window.XR8 || !AFRAME.components.xrweb) {
        return this.setError(navigator.onLine ? 'AR қозғалтқышы (8th Wall) әлі жүктелмеді немесе жүктелмей қалды. Бірнеше секундтан кейін қайта көріңіз.' : 'Интернет байланысы жоқ: AR қозғалтқышын жүктеу мүмкін емес.');
      }
      if (!this.scene.hasLoaded) return this.setError('3D сахна әлі дайын емес. Бір сәттен кейін қайта басыңыз.');
      this.starting = true; b.disabled = true; b.querySelector('span').textContent = 'AR іске қосылуда…';
      try {
        this.scene.setAttribute('xrweb', '');
        this.timer = setTimeout(() => this.fail('AR уақытында іске қосылмады. Камераға рұқсатты және интернетті тексеріңіз.'), 45000);
      } catch (e) { this.fail(String(e)); }
    },
    setError(msg) {
      const b = byId('startBtn');
      b.disabled = false; b.querySelector('span').textContent = 'Қайта көру';
      const err = byId('startError'); err.hidden = false; err.textContent = msg;
      byId('startOverlay').hidden = false;
      byId('startFallback').hidden = false;
    },
    fail(msg) {
      clearTimeout(this.timer);
      this.starting = false; this.ready = false; this.normal = false; this.placed = false;
      try { this.scene.removeAttribute('xrweb'); window.XR8 && window.XR8.stop(); } catch (e) { console.warn(e); }
      document.body.classList.add('ar-waiting');
      if (Aqua.world) Aqua.world.active = false;
      this.anchor.object3D.visible = false;
      this.setError(msg);
    },
    onError(d) {
      const text = JSON.stringify(d || {}).toLowerCase();
      let msg = 'Камера немесе AR жүйесі іске қосылмады.';
      if (d.isDeviceBrowserSupported === false || (d.compatibility && d.compatibility.isDeviceBrowserSupported === false)) {
        msg = 'Бұл құрылғы немесе браузер қажетті AR мүмкіндіктерін қолдамайды. iPhone-да Safari арқылы ашыңыз немесе 3D режимді пайдаланыңыз.';
      } else if (text.indexOf('permission') >= 0 || text.indexOf('notallowed') >= 0 || text.indexOf('denied') >= 0) {
        msg = 'Камераға рұқсат берілмеді. iPhone: Баптаулар → Safari → Камера → «Рұқсат ету», содан кейін бетті жаңартыңыз.';
      } else if (text.indexOf('motion') >= 0 || text.indexOf('orientation') >= 0) {
        msg = 'Қозғалыс датчиктеріне рұқсат қажет. Safari сұрағанда «Рұқсат ету» батырмасын басыңыз.';
      }
      this.fail(msg);
    },

    onReady() {
      clearTimeout(this.timer);
      this.ready = true; this.starting = false;
      byId('startOverlay').hidden = true;
      document.body.classList.remove('ar-waiting');
      this.startPlacement();
    },

    onTracking(d) {
      const was = this.normal;
      this.normal = d.status === 'NORMAL';
      clearTimeout(this.limitT);
      if (!this.normal) {
        this.limitT = setTimeout(() => {
          this.ui.banner(Aqua.icons.svg('warning') + '<span>Кеңістіктік бақылау әлсіреді. Телефонды баяу қозғалтып, жарығы жақсы, өрнегі бар бетке бағыттаңыз.</span>', 'warn');
        }, this.placed ? 1500 : 4000);
      } else if (!was) {
        this.ui.banner(null);
      }
      this.updateStatus();
    },

    updateStatus() {
      if (!this.ready) return;
      if (this.placing) {
        this.ui.setStatus(this.normal ? (this.hasHit ? 'Орналастыруға дайын' : 'Бетке бағыттаңыз') : 'Кеңістік ізделуде', this.normal ? 'ok' : 'warn');
        const pb = byId('placeBtn'); if (pb) pb.disabled = !(this.normal && this.hasHit);
        const hint = byId('placeHint');
        if (hint) hint.textContent = this.normal ? 'Шеңберді еденге немесе үстелге апарып, «Орналастыру» батырмасын басыңыз немесе экранды түртіңіз.' : 'Телефонды баяу жан-жаққа қозғалтыңыз: AR кеңістікті танып жатыр.';
      } else {
        this.ui.setStatus(this.normal ? 'AR белсенді' : 'Бақылау шектеулі', this.normal ? 'ok' : 'warn');
      }
    },

    // ------------------------------------------------------------ placement
    buildReticle() {
      const g = new THREE.Group(); g.name = 'PlacementReticle';
      const ring = new THREE.Mesh(new THREE.RingGeometry(0.07, 0.085, 48), new THREE.MeshBasicMaterial({ color: '#64D8FF', transparent: true, opacity: 0.95, side: THREE.DoubleSide, depthWrite: false }));
      ring.rotation.x = -Math.PI / 2;
      const dot = new THREE.Mesh(new THREE.CircleGeometry(0.018, 24), new THREE.MeshBasicMaterial({ color: '#F4FAFF', transparent: true, opacity: 0.95, depthWrite: false }));
      dot.rotation.x = -Math.PI / 2;
      const foot = new THREE.Mesh(new THREE.PlaneGeometry(1.26, 0.56), new THREE.MeshBasicMaterial({ map: footprintTexture(), transparent: true, depthWrite: false, side: THREE.DoubleSide }));
      foot.rotation.x = -Math.PI / 2; foot.position.y = 0.002;
      g.add(foot, ring, dot);
      g.visible = false;
      this.reticle = g; this.reticleRing = ring; this.reticleFoot = foot;
      this.scene.object3D.add(g);
      const self = this;
      AFRAME.registerComponent('ar-placement-tick', { tick(t, dt) { self.tick(t, dt); } });
      this.scene.setAttribute('ar-placement-tick', '');
    },
    buildPlacementBar() {
      const bar = document.createElement('div');
      bar.className = 'place-bar glass'; bar.id = 'placeBar'; bar.hidden = true;
      bar.innerHTML = `<p id="placeHint">Телефонды баяу қозғалтыңыз…</p>
        <div class="seg wide" id="placeSizes">${Aqua.SIZES.map(s => `<button data-size="${s.id}" class="${Aqua.state.size === s.id ? 'on' : ''}">${s.kk}</button>`).join('')}</div>
        <div class="btn-row"><button class="btn btn-primary btn-lg" id="placeBtn" disabled>${Aqua.icons.svg('place')} Аквариумды орналастыру</button>
        <button class="btn btn-ghost" id="placeCancel" hidden>${Aqua.icons.svg('close')}</button></div>`;
      byId('app-ui').appendChild(bar);
      byId('placeBtn').addEventListener('click', () => this.place());
      byId('placeCancel').addEventListener('click', () => this.cancelPlacement());
      byId('placeSizes').addEventListener('click', e => {
        const b = e.target.closest('[data-size]'); if (!b) return;
        Aqua.app.setSize(b.dataset.size);
        bar.querySelectorAll('[data-size]').forEach(x => x.classList.toggle('on', x === b));
      });
    },

    startPlacement() {
      this.placing = true;
      if (Aqua.world) Aqua.world.active = false;
      this.anchor.object3D.visible = false;
      this.reticle.visible = false; this.hasHit = false;
      document.body.classList.add('ar-placing');
      byId('placeBar').hidden = false;
      byId('placeCancel').hidden = !this.placed;
      this.ui.closeSheet();
      this.updateStatus();
    },
    cancelPlacement() {
      if (!this.placed) return;
      this.placing = false;
      document.body.classList.remove('ar-placing');
      byId('placeBar').hidden = true; this.reticle.visible = false;
      this.anchor.object3D.visible = true; if (Aqua.world) Aqua.world.active = true;
      this.updateStatus();
    },

    hitTestAt(nx, ny) {
      const cam = this.scene.camera; if (!cam) return null;
      cam.updateMatrixWorld(true);
      let hit = null;
      try {
        const hits = window.XR8 && window.XR8.XrController && window.XR8.XrController.hitTest(nx, ny, ['FEATURE_POINT']);
        if (hits && hits.length) hit = hits.find(h => h.position && isFinite(h.position.x) && isFinite(h.position.y) && isFinite(h.position.z));
      } catch (e) { /* engine may not expose hit test: fall back to ground plane */ }
      const rc = new THREE.Raycaster();
      rc.setFromCamera(new THREE.Vector2(nx * 2 - 1, -(ny * 2 - 1)), cam);
      if (hit) {
        const p = new THREE.Vector3(hit.position.x, hit.position.y, hit.position.z);
        if (p.distanceTo(rc.ray.origin) < 6) return p;
      }
      const p = new THREE.Vector3();
      if (rc.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), p) && p.distanceTo(rc.ray.origin) < 6) return p;
      return null;
    },

    tick(t, dtMs) {
      if (!this.placing || !this.ready) return;
      const dt = Math.min(0.05, (dtMs || 16) / 1000);
      if (t - this.lastHit > 120) {
        this.lastHit = t;
        const p = this.normal ? this.hitTestAt(0.5, 0.5) : null;
        const had = this.hasHit;
        if (p) { if (!this.hasHit) this.reticlePos.copy(p); this.target = p; this.hasHit = true; }
        else this.hasHit = false;
        if (had !== this.hasHit) this.updateStatus();
      }
      this.reticle.visible = this.hasHit;
      if (this.hasHit && this.target) {
        this.reticlePos.lerp(this.target, 1 - Math.exp(-12 * dt));
        this.reticle.position.copy(this.reticlePos);
        const cam = this.scene.camera; const eye = cam.getWorldPosition(new THREE.Vector3());
        this.reticle.rotation.y = Math.atan2(eye.x - this.reticlePos.x, eye.z - this.reticlePos.z);
        const s = Aqua.app.baseScale() * (Aqua.state.scaleAdjust || 1);
        this.reticleFoot.scale.set(s, s, 1);
        const pulse = 1 + 0.08 * Math.sin(t / 220);
        this.reticleRing.scale.set(pulse, pulse, pulse);
      }
    },

    place(pos) {
      if (!this.ready) return;
      const p = pos || (this.hasHit ? this.reticlePos.clone() : null);
      if (!p) { this.ui.toast('Камераны төмен, еденге немесе үстелге бағыттаңыз.', 'info'); return; }
      const cam = this.scene.camera; const eye = cam.getWorldPosition(new THREE.Vector3());
      const o = this.anchor.object3D;
      o.position.copy(p);
      o.rotation.set(0, Math.atan2(eye.x - p.x, eye.z - p.z), 0);
      o.visible = true;
      this.placed = true; this.placing = false;
      this.reticle.visible = false;
      document.body.classList.remove('ar-placing');
      byId('placeBar').hidden = true;
      if (Aqua.world) Aqua.world.active = true;
      // grow in from the placement point
      const root = byId('aquarium-root').object3D;
      root.scale.setScalar(Aqua.app.targetScale * 0.4);
      Aqua.app.applyTransform();
      this.ui.toast('Аквариум кеңістікке бекітілді. Енді телефонмен айналып қарауға болады.', 'success', 3200);
      this.updateStatus();
    },
    tapPlace(x, y) {
      if (!this.placing) return;
      const c = this.scene.canvas.getBoundingClientRect();
      const p = this.normal ? this.hitTestAt((x - c.left) / c.width, (y - c.top) / c.height) : null;
      if (p) this.place(p); else this.ui.toast('Бұл нүктеде бет табылмады. Телефонды баяу қозғалтып, қайта түртіңіз.', 'info');
    },

    // ------------------------------------------------------------ gestures (two fingers)
    bindGestures() {
      const attach = () => {
        const c = this.scene.canvas;
        let g = null;
        const measure = e => {
          const a = e.touches[0], b = e.touches[1];
          return { d: Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY), ang: Math.atan2(b.clientY - a.clientY, b.clientX - a.clientX) };
        };
        c.addEventListener('touchstart', e => { if (e.touches.length === 2 && this.placed && !this.placing) { g = measure(e); Aqua.app.dragLock = true; } }, { passive: true });
        c.addEventListener('touchmove', e => {
          if (!g || e.touches.length !== 2) return;
          const m = measure(e);
          if (g.d > 10) Aqua.app.scaleBy(m.d / g.d);
          let da = m.ang - g.ang; if (da > Math.PI) da -= 2 * Math.PI; if (da < -Math.PI) da += 2 * Math.PI;
          if (Math.abs(da) > 0.004) Aqua.app.rotateBy(-da * 180 / Math.PI);
          g = m;
        }, { passive: true });
        c.addEventListener('touchend', e => { if (e.touches.length < 2) { g = null; setTimeout(() => { Aqua.app.dragLock = false; }, 50); } }, { passive: true });
      };
      if (this.scene.canvas) attach(); else this.scene.addEventListener('render-target-loaded', attach, { once: true });
    }
  };
})();
