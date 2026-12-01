/* Fish manager: loads species GLB models (preload + async on demand), spawns / removes fish
   without restarting the scene, selection marker, follow target and per-fish shader animation. */
(function () {
  'use strict';
  const Aqua = window.Aqua;
  const THREE = Aqua.THREE;
  const U = Aqua.util;
  const T = Aqua.TANK;

  function markerTexture() {
    const c = document.createElement('canvas'); c.width = c.height = 128;
    const g = c.getContext('2d');
    const grd = g.createRadialGradient(64, 64, 4, 64, 64, 60);
    grd.addColorStop(0, 'rgba(100,255,235,0.55)'); grd.addColorStop(1, 'rgba(100,255,235,0)');
    g.fillStyle = grd; g.beginPath(); g.arc(64, 64, 60, 0, Math.PI * 2); g.fill();
    g.strokeStyle = 'rgba(255,255,255,0.95)'; g.lineWidth = 7; g.lineJoin = 'round'; g.lineCap = 'round';
    g.beginPath(); g.moveTo(40, 50); g.lineTo(64, 76); g.lineTo(88, 50); g.stroke();
    const t = new THREE.CanvasTexture(c); U.srgb(t); return t;
  }

  class FishManager {
    constructor(world) {
      this.world = world;
      this.group = new THREE.Group(); this.group.name = 'Fish';
      world.interior.add(this.group);
      this.fish = [];
      this.selected = null;
      this.speciesById = {};
      (Aqua.data.fish || []).forEach(s => { this.speciesById[s.id] = s; });
      this.marker = new THREE.Sprite(new THREE.SpriteMaterial({ map: markerTexture(), transparent: true, depthWrite: false, depthTest: false }));
      this.marker.scale.set(0.035, 0.035, 0.035); this.marker.visible = false; this.marker.renderOrder = 20;
      world.interior.add(this.marker);
      this.loading = {};
    }

    get max() {
      const st = Aqua.state;
      const qmax = (Aqua.QUALITY[st.effects.quality] || Aqua.QUALITY.medium).maxFish;
      return Math.min(st.maxFish || 15, Math.max(qmax, 10), 20);
    }

    count(id) { return id ? this.fish.filter(f => f.sp.id === id && !f.removing).length : this.fish.filter(f => !f.removing).length; }
    speciesCount() { return new Set(this.fish.filter(f => !f.removing).map(f => f.sp.id)).size; }

    preload(ids) { return Promise.all(ids.map(id => this.model(id).catch(() => null))); }

    model(id) {
      const sp = this.speciesById[id];
      if (!sp) return Promise.reject(new Error('unknown species ' + id));
      return U.loadGLTF(sp.model);
    }

    async applyState(state, onProgress) {
      this.clearAll(true);
      const ids = [...new Set(state.fish.map(f => f.species))].filter(id => this.speciesById[id]);
      let done = 0;
      await Promise.all(ids.map(id => this.model(id).then(() => { done++; onProgress && onProgress(done / Math.max(ids.length, 1)); })
        .catch(e => { console.warn(e); Aqua.bus.emit('asset-error', { url: this.speciesById[id].model, species: id }); })));
      for (const f of state.fish.slice(0, this.max)) await this.spawn(f.species, { silent: true, instant: true });
      // other species load quietly in the background (asynchronous catalogue)
      setTimeout(() => Object.keys(this.speciesById).forEach(id => this.model(id).catch(() => null)), 2500);
    }

    serialize() { return this.fish.filter(f => !f.removing).map(f => ({ species: f.sp.id })); }

    spawnPoint(sp) {
      const obs = this.world.decor ? this.world.decor.obstacles : [];
      for (let k = 0; k < 30; k++) {
        const x = U.rand(-0.45, 0.45), z = U.rand(-0.15, 0.17);
        const gy = U.groundY(x, z);
        const zn = sp.swim.zone;
        const y = zn[0] < 0.05 ? gy + U.rand(0.03, 0.08) : U.rand(Math.max(zn[0], gy + 0.05), zn[1]);
        const ok = obs.every(o => (x - o.x) ** 2 + (y - o.y) ** 2 + (z - o.z) ** 2 > (o.r + 0.04) ** 2);
        if (ok) return new THREE.Vector3(x, y, z);
      }
      return new THREE.Vector3(0, 0.4, 0.1);
    }

    async spawn(id, opts) {
      opts = opts || {};
      const sp = this.speciesById[id];
      if (!sp) return null;
      if (this.count() >= this.max) {
        if (!opts.silent) Aqua.bus.emit('limit', { kind: 'fish', max: this.max });
        return null;
      }
      let gltf;
      try { gltf = await this.model(id); }
      catch (e) { Aqua.bus.emit('asset-error', { url: sp.model, species: id }); return null; }
      if (this.count() >= this.max) return null;
      const obj = gltf.scene.clone(true);
      const mats = [];
      let finL = null, finR = null;
      obj.traverse(o => {
        if (o.name === 'FinL') finL = o;
        if (o.name === 'FinR') finR = o;
        if (!o.isMesh) return;
        const orig = o.material;
        const m = orig.clone();
        const isBody = orig.name === 'FishBody';
        const isEye = orig.name === 'FishEye';
        if (isBody || isEye) { m.envMap = this.world.envMap; m.envMapIntensity = isEye ? 1.2 : 0.55; }
        const local = Aqua.patchMaterial(m, { caustics: !isEye, fish: !isEye && o.name !== 'FinL' && o.name !== 'FinR' && (!o.parent || (o.parent.name !== 'FinL' && o.parent.name !== 'FinR')) });
        o.material = m; o.userData.ownMaterial = true;
        o.frustumCulled = false;
        mats.push(local);
      });
      const agent = new Aqua.FishAgent(sp, opts.pos || this.spawnPoint(sp));
      const fish = { id: U.uid(), sp, agent, obj, mats, finL, finR, grow: opts.instant ? 1 : 0, removing: false };
      obj.scale.setScalar(sp.length * fish.grow);
      obj.position.copy(agent.pos);
      this.group.add(obj);
      this.fish.push(fish);
      if (!opts.silent) { Aqua.bus.emit('fish-added', fish); Aqua.bus.emit('state'); }
      return fish;
    }

    remove(fish) {
      if (!fish || fish.removing) return;
      fish.removing = true;
      if (this.selected === fish) this.select(null);
      Aqua.bus.emit('state');
    }

    removeOne(id) {
      const list = this.fish.filter(f => f.sp.id === id && !f.removing);
      if (!list.length) return false;
      this.remove(this.selected && this.selected.sp.id === id ? this.selected : list[list.length - 1]);
      return true;
    }
    removeSpecies(id) { this.fish.filter(f => f.sp.id === id).forEach(f => this.remove(f)); }
    clearAll(instant) {
      if (instant) {
        this.fish.forEach(f => { this.group.remove(f.obj); U.disposeObject(f.obj, true); });
        this.fish = []; this.select(null); return;
      }
      this.fish.forEach(f => this.remove(f));
    }

    select(fish) {
      if (this.selected) this.selected.mats.forEach(m => { m.uHighlight.value = 0; });
      this.selected = fish;
      this.marker.visible = !!fish;
      Aqua.bus.emit('fish-selected', fish);
    }
    selectSpecies(id) {
      const f = this.fish.find(x => x.sp.id === id && !x.removing);
      if (f) this.select(f);
      return f;
    }

    /** Pick a fish under a screen point (forgiving distance test for small fish on phones). */
    pick(clientX, clientY) {
      const r = this.world.localRay(clientX, clientY);
      if (!r) return null;
      let best = null, bestD = Infinity;
      const v = new THREE.Vector3();
      for (const f of this.fish) {
        if (f.removing) continue;
        const d = r.ray.distanceSqToPoint(f.agent.pos);
        const along = v.subVectors(f.agent.pos, r.ray.origin).dot(r.ray.direction);
        const tol = Math.max(f.sp.length * 0.75, 0.035);
        if (along > 0 && d < tol * tol && along < bestD) { best = f; bestD = along; }
      }
      return best;
    }

    update(dt, time) {
      const ctx = { world: this.world, agents: this.fish.filter(f => !f.removing).map(f => f.agent), obstacles: this.world.decor ? this.world.decor.obstacles : [], feeding: this.world.feeding };
      for (let i = this.fish.length - 1; i >= 0; i--) {
        const f = this.fish[i];
        if (f.removing) {
          f.grow -= dt * 2.2;
          if (f.grow <= 0) { this.group.remove(f.obj); U.disposeObject(f.obj, true); this.fish.splice(i, 1); continue; }
        } else if (f.grow < 1) f.grow = Math.min(1, f.grow + dt * 1.6);
        const a = f.agent;
        a.update(dt, ctx);
        f.obj.position.copy(a.pos);
        a.orientation(f.obj.quaternion);
        const s = f.sp.length * (f.grow < 1 ? (1 - Math.pow(1 - f.grow, 3)) : 1);
        f.obj.scale.setScalar(Math.max(s, 0.0001));
        for (const m of f.mats) { m.uFishPhase.value = a.tailPhase; m.uFishAmp.value = a.tailAmp; m.uFishBend.value = a.bend; }
        const flap = Math.sin(a.finPhase) * 0.35;
        if (f.finR) f.finR.rotation.y = 0.45 + flap;
        if (f.finL) f.finL.rotation.y = -0.45 - flap;
      }
      if (this.selected) {
        const f = this.selected;
        const bob = Math.sin(time * 3) * 0.004;
        this.marker.position.set(f.agent.pos.x, f.agent.pos.y + f.sp.length * 0.55 + 0.03 + bob, f.agent.pos.z);
        const ws = Math.max(f.sp.length * 0.32, 0.028);
        this.marker.scale.set(ws, ws, ws);
        const pulse = 0.04 + 0.03 * Math.sin(time * 4);
        f.mats.forEach(m => { m.uHighlight.value = pulse; });
      }
    }
  }
  Aqua.FishManager = FishManager;
})();
