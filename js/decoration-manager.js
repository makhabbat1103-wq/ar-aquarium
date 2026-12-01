/* Decoration manager: themed 3D reef layouts, custom decor (add / remove / select / move /
   rotate / scale / recolour) constrained inside the tank, surface snapping, colliders for fish
   and "home" spots (anemones, caves, corals, plants). */
(function () {
  'use strict';
  const Aqua = window.Aqua;
  const THREE = Aqua.THREE;
  const U = Aqua.util;
  const T = Aqua.TANK;
  const DOWN = new THREE.Vector3(0, -1, 0);

  class DecorationManager {
    constructor(world) {
      this.world = world;
      this.group = new THREE.Group(); this.group.name = 'Decor';
      world.interior.add(this.group);
      this.items = [];
      this.obstacles = [];
      this._homes = [];
      this.matCache = {};
      this.selected = null;
      this.themeFluor = 0.5;
      this.raycaster = new THREE.Raycaster();
      const ring = new THREE.Mesh(new THREE.RingGeometry(0.92, 1, 48), new THREE.MeshBasicMaterial({ color: '#5ff5df', transparent: true, opacity: 0.85, depthTest: false, depthWrite: false, side: THREE.DoubleSide }));
      ring.rotation.x = -Math.PI / 2; ring.visible = false; ring.renderOrder = 30;
      this.ring = ring; world.interior.add(ring);
    }

    get types() { return Aqua.data.decor.types; }
    get maxItems() { return Aqua.state.effects.quality === 'low' ? Aqua.data.decor.maxItemsLow : Aqua.data.decor.maxItems; }
    theme(id) { return Aqua.data.themes.find(t => t.id === id) || Aqua.data.themes[0]; }

    async ensure(typeId) {
      const type = this.types[typeId];
      if (!type) throw new Error('unknown decor ' + typeId);
      const g = await U.loadGLTF(type.model);
      if (!type._geo) {
        let mesh = null;
        g.scene.traverse(o => { if (o.isMesh && !mesh) mesh = o; });
        type._geo = mesh.geometry;
        type._geo.computeBoundingBox();
        type._baseMat = mesh.material;
        const ex = (mesh.material.userData && mesh.material.userData) || {};
        type._sway = ex.sway || 0; type._fluor = ex.fluor || 0;
      }
      return type;
    }

    material(typeId, color) {
      const type = this.types[typeId];
      const key = typeId + '|' + color;
      if (!this.matCache[key]) {
        const m = type._baseMat.clone();
        m.color = new THREE.Color(color).convertSRGBToLinear();
        m.vertexColors = true;
        const local = Aqua.patchMaterial(m, { caustics: true, sway: type._sway, fluor: type._fluor * this.themeFluor });
        m.userData.baseFluor = type._fluor;
        m.userData.local = local;
        this.matCache[key] = m;
      }
      return this.matCache[key];
    }

    colorOf(item) {
      const type = this.types[item.t];
      if (typeof item.c === 'string') return item.c;
      return type.palette[(item.c || 0) % type.palette.length];
    }

    // ------------------------------------------------------------ theme / state
    async applyState(state, onProgress) {
      const theme = this.theme(state.theme);
      this.currentTheme = theme;
      this.themeFluor = theme.fluor == null ? 0.5 : theme.fluor;
      Object.values(this.matCache).forEach(m => { m.userData.local.uFluorAmt.value = m.userData.baseFluor * this.themeFluor; });
      const list = state.decor ? state.decor : theme.items;
      const types = [...new Set(list.map(i => i.t))].filter(t => this.types[t]);
      let n = 0;
      await Promise.all(types.map(t => this.ensure(t).then(() => { n++; onProgress && onProgress(n / types.length); })
        .catch(e => { console.warn(e); Aqua.bus.emit('asset-error', { url: this.types[t].model }); })));
      this.clear();
      const ordered = list.filter(i => this.types[i.t] && this.types[i.t]._geo)
        .sort((a, b) => (this.types[b.t].rock ? 1 : 0) - (this.types[a.t].rock ? 1 : 0));
      for (const it of ordered) this.place(Object.assign({}, it), false);
      this.world.setGround(state.ground || theme.ground);
      this.world.setWaterTint(theme.water || '#4fc8e8');
      this.world.backMat.color.set(theme.back || '#0b3d5c').lerp(new THREE.Color('#ffffff'), 0.35);
      this.world.effects && this.world.effects.setBubbleSources(theme.bubbles || [[0, -0.2]]);
      this.world.effects && this.world.effects.setRayStrength(theme.rays == null ? 0.8 : theme.rays);
      this.refreshQuality();
    }

    async setTheme(id) {
      const st = Aqua.state;
      st.theme = id; st.decor = null; st.ground = null;
      const theme = this.theme(id);
      st.lighting.preset = theme.lighting;
      this.select(null);
      await this.applyState(st);
      this.world.lighting.applyState(st);
      Aqua.bus.emit('state');
    }

    clear() {
      this.items.forEach(it => { this.group.remove(it.mesh); });
      this.items = []; this.select(null);
      this.rebuildColliders();
    }

    serialize() {
      return this.items.map(it => {
        const o = { t: it.t, x: +it.x.toFixed(3), z: +it.z.toFixed(3), s: +it.s.toFixed(3), r: Math.round(it.r), c: it.c };
        if (it.q) o.q = it.q; if (it.y) o.y = it.y;
        return o;
      });
    }
    markCustom() { Aqua.state.decor = this.serialize(); Aqua.bus.emit('state'); }

    // ------------------------------------------------------------ placement
    place(item, snapOthers) {
      const type = this.types[item.t];
      const mesh = new THREE.Mesh(type._geo, this.material(item.t, this.colorOf(item)));
      mesh.name = 'decor:' + item.t;
      mesh.userData.item = item;
      item.mesh = mesh; item.uid = item.uid || U.uid();
      item.s = item.s || 1; item.r = item.r || 0;
      this.group.add(mesh);
      this.items.push(item);
      this.clampItem(item);
      this.snap(item);
      this.applyTransform(item);
      return item;
    }

    footprint(item) {
      const bb = this.types[item.t]._geo.boundingBox;
      const dx = bb.max.x - bb.min.x, dz = bb.max.z - bb.min.z;
      return 0.5 * Math.max(dx, dz) * item.s * (this.types[item.t].rock ? 0.75 : 0.6);
    }

    clampItem(item) {
      // keep the whole rotated & scaled bounding box inside the glass (no part may poke through)
      const bb = this.types[item.t]._geo.boundingBox;
      const maxS = (T.water - 0.05) / Math.max(bb.max.y, 0.01);
      const a = (item.r || 0) * Math.PI / 180, c = Math.abs(Math.cos(a)), sn = Math.abs(Math.sin(a));
      const bx = Math.max(Math.abs(bb.min.x), Math.abs(bb.max.x)), bz = Math.max(Math.abs(bb.min.z), Math.abs(bb.max.z));
      const ex = c * bx + sn * bz, ez = sn * bx + c * bz; // half extents at scale 1
      const pad = 0.012;
      const fitS = Math.min((T.halfW - pad) / Math.max(ex, 1e-3), (T.halfD - pad) / Math.max(ez, 1e-3));
      item.s = U.clamp(item.s, 0.25, Math.min(2.2, maxS, fitS));
      const hx = ex * item.s, hz = ez * item.s;
      item.x = U.clamp(item.x, -T.halfW + pad + hx, T.halfW - pad - hx);
      item.z = U.clamp(item.z, -T.halfD + pad + hz, T.halfD - pad - hz);
    }

    snap(item) {
      const type = this.types[item.t];
      const targets = [this.world.ground];
      if (!type.rock || item.t === 'reef_arch' || item.t === 'reef_cave') {
        this.items.forEach(o => { if (o !== item && o.mesh.visible && this.types[o.t].rock && !type.rock) targets.push(o.mesh); });
      }
      const interior = this.world.interior;
      interior.updateMatrixWorld(true);
      const origin = interior.localToWorld(new THREE.Vector3(item.x, T.h + 0.2, item.z));
      const q = new THREE.Quaternion(); interior.getWorldQuaternion(q);
      const dir = DOWN.clone().applyQuaternion(q);
      this.raycaster.set(origin, dir);
      this.raycaster.far = 100;
      const hits = this.raycaster.intersectObjects(targets, false);
      let y = U.groundY(item.x, item.z);
      if (hits.length) {
        const local = interior.worldToLocal(hits[0].point.clone());
        y = Math.max(local.y, U.groundY(item.x, item.z));
      }
      const sink = type.rock ? 0.012 * item.s : 0.004;
      item.baseY = y - sink + (item.y || 0);
    }

    applyTransform(item) {
      const m = item.mesh;
      m.position.set(item.x, item.baseY, item.z);
      m.rotation.set(0, THREE.MathUtils.degToRad(item.r), 0);
      m.scale.setScalar(item.s);
      m.updateMatrixWorld(true);
    }

    resnapAll() {
      this.items.filter(i => this.types[i.t].rock).forEach(i => { this.snap(i); this.applyTransform(i); });
      this.items.filter(i => !this.types[i.t].rock).forEach(i => { this.snap(i); this.applyTransform(i); });
    }

    refreshQuality() {
      const q = this.world.q ? this.world.q.decorQ : 1;
      this.items.forEach(it => { it.mesh.visible = (it.q || 0) <= q; });
      this.resnapAll();
      this.rebuildColliders();
    }

    // ------------------------------------------------------------ colliders + homes
    rebuildColliders() {
      const obs = []; const homes = [];
      const v = new THREE.Vector3();
      for (const it of this.items) {
        if (!it.mesh.visible) continue;
        const type = this.types[it.t];
        const bb = type._geo.boundingBox;
        const s = it.s, rot = THREE.MathUtils.degToRad(it.r);
        const cos = Math.cos(rot), sin = Math.sin(rot);
        const toWorld = (lx, ly, lz) => ({ x: it.x + (lx * cos + lz * sin) * s, y: it.baseY + ly * s, z: it.z + (-lx * sin + lz * cos) * s });
        const dx = bb.max.x - bb.min.x, dy = bb.max.y - bb.min.y, dz = bb.max.z - bb.min.z;
        const cx = (bb.max.x + bb.min.x) / 2, cz = (bb.max.z + bb.min.z) / 2;
        const top = it.baseY + bb.max.y * s;
        const push = (p, r, soft) => obs.push({ x: p.x, y: p.y, z: p.z, r, soft: !!soft, item: it });
        switch (type.collider) {
          case 'sphere': {
            const r = 0.5 * Math.max(dx, dz) * s * 0.8;
            const c = toWorld(cx, Math.min(dy * 0.4, r / s), cz);
            push(c, Math.max(r, dy * s * 0.55)); break;
          }
          case 'column': {
            const r = 0.5 * Math.max(dx, dz) * s * 0.85;
            const n = Math.max(1, Math.ceil(dy * s / (r * 1.6)));
            for (let k = 0; k < n; k++) push(toWorld(cx, (k + 0.5) / n * dy, cz), r);
            break;
          }
          case 'flat': {
            for (let k = -1; k <= 1; k++) push(toWorld(cx + k * dx * 0.3, dy * 0.55, cz), dy * s * 0.28);
            break;
          }
          case 'soft': push(toWorld(cx, dy * 0.5, cz), 0.5 * Math.max(dx, dz) * s, true); break;
          case 'arch': case 'cave': {
            const a = type.arch;
            for (let k = 0; k <= 8; k++) {
              const th = Math.PI * k / 8;
              push(toWorld(-Math.cos(th) * a.w / 2, Math.sin(th) * a.h, 0), a.r * s);
            }
            if (type.collider === 'cave') {
              for (let k = -2; k <= 2; k++) push(toWorld(k * a.w * 0.22, a.h * 0.55, -0.13), 0.07 * s);
              homes.push({ kind: 'cave', x: it.x, y: it.baseY + a.h * 0.42 * s, z: it.z, r: a.r * s, top: it.baseY + a.h * 0.42 * s });
            } else {
              homes.push({ kind: 'cave', x: it.x, y: it.baseY + a.h * 0.45 * s, z: it.z, r: a.r * s * 0.6, top: it.baseY + a.h * 0.45 * s });
            }
            break;
          }
          default: break;
        }
        if (type.home && type.home !== 'cave') {
          homes.push({ kind: type.home, x: it.x, y: top, z: it.z, r: 0.5 * Math.max(dx, dz) * s * 0.6, top });
        }
      }
      this.obstacles = obs; this._homes = homes;
      if (this.selected) this.updateRing();
    }

    homes(kind) {
      if (kind === 'open') return [];
      const h = this._homes.filter(x => x.kind === kind);
      return h.length ? h : this._homes.filter(x => x.kind === 'coral');
    }

    // ------------------------------------------------------------ custom editing
    countVisible() { return this.items.filter(i => i.mesh.visible).length; }

    async add(typeId) {
      if (this.items.length >= this.maxItems) { Aqua.bus.emit('limit', { kind: 'decor', max: this.maxItems }); return null; }
      try { await this.ensure(typeId); } catch (e) { Aqua.bus.emit('asset-error', { url: this.types[typeId].model }); return null; }
      const free = this.findFreeSpot(typeId);
      const item = this.place({ t: typeId, x: free.x, z: free.z, s: 1, r: Math.round(U.rand(-30, 30)), c: 0 }, false);
      this.rebuildColliders();
      this.select(item);
      this.markCustom();
      Aqua.bus.emit('decor-added', item);
      return item;
    }

    findFreeSpot(typeId) {
      const type = this.types[typeId];
      let best = { x: 0, z: 0.1 }, bestScore = -Infinity;
      for (let k = 0; k < 40; k++) {
        const x = U.rand(-0.48, 0.48), z = type.rock ? U.rand(-0.16, 0.0) : U.rand(-0.06, 0.18);
        let minD = 1;
        this.items.forEach(o => { minD = Math.min(minD, Math.hypot(o.x - x, o.z - z)); });
        const score = minD - Math.abs(x) * 0.15;
        if (score > bestScore) { bestScore = score; best = { x, z }; }
      }
      return best;
    }

    remove(item) {
      if (!item) return;
      this.group.remove(item.mesh);
      this.items = this.items.filter(i => i !== item);
      if (this.selected === item) this.select(null);
      if (this.types[item.t].rock) this.resnapAll();
      this.rebuildColliders();
      this.markCustom();
    }

    select(item) {
      this.selected = item;
      this.ring.visible = !!item;
      if (item) this.updateRing();
      Aqua.bus.emit('decor-selected', item);
    }
    selectNext(dir) {
      const vis = this.items.filter(i => i.mesh.visible);
      if (!vis.length) return;
      let idx = vis.indexOf(this.selected);
      idx = (idx + (dir || 1) + vis.length) % vis.length;
      this.select(vis[idx]);
    }
    updateRing() {
      const it = this.selected; if (!it) return;
      const r = Math.max(this.footprint(it) * 1.15, 0.03);
      this.ring.scale.set(r, r, r);
      this.ring.position.set(it.x, U.groundY(it.x, it.z) + 0.004, it.z);
    }

    transformSelected(fn) {
      const it = this.selected; if (!it) return;
      fn(it);
      this.clampItem(it);
      if (this.types[it.t].rock) { this.snap(it); this.applyTransform(it); this.resnapAll(); }
      else { this.snap(it); this.applyTransform(it); }
      this.rebuildColliders();
      this.updateRing();
      this.markCustomDebounced();
    }
    markCustomDebounced() { clearTimeout(this._mc); this._mc = setTimeout(() => this.markCustom(), 250); }
    move(dx, dz) { this.transformSelected(it => { it.x += dx; it.z += dz; }); }
    moveTo(x, z) { this.transformSelected(it => { it.x = x; it.z = z; }); }
    rotate(deg) { this.transformSelected(it => { it.r = (it.r + deg) % 360; }); }
    scaleBy(f) { this.transformSelected(it => { it.s *= f; }); }
    recolor(c) {
      const it = this.selected; if (!it) return;
      it.c = c; it.mesh.material = this.material(it.t, this.colorOf(it));
      this.markCustom();
    }

    pick(clientX, clientY) {
      const r = this.world.localRay(clientX, clientY);
      if (!r) return null;
      const meshes = this.items.filter(i => i.mesh.visible).map(i => i.mesh);
      const hits = r.raycaster.intersectObjects(meshes, false);
      return hits.length ? hits[0].object.userData.item : null;
    }

    /** Ray hit on ground / rock surface in interior coordinates (used for dragging decor). */
    surfacePoint(clientX, clientY) {
      const r = this.world.localRay(clientX, clientY);
      if (!r) return null;
      const hits = r.raycaster.intersectObject(this.world.ground, false);
      if (hits.length) return this.world.interior.worldToLocal(hits[0].point.clone());
      const p = new THREE.Vector3();
      return r.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), -0.04), p) ? p : null;
    }

    update() { /* sway runs on the GPU */ }
  }
  Aqua.DecorationManager = DecorationManager;
})();
