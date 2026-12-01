/* Feeding manager: five food types with their own 3D particles and motion, portion sizes,
   cooldown / particle limits, tap-to-feed on the 3D water volume, uneaten food settling. */
(function () {
  'use strict';
  const Aqua = window.Aqua;
  const THREE = Aqua.THREE;
  const U = Aqua.util;
  const T = Aqua.TANK;
  const MAX_PER_TYPE = 160;

  function makeGeometry(shape, size) {
    let g;
    if (shape === 'flake') { g = new THREE.CircleGeometry(size, 5); }
    else if (shape === 'pellet') { g = new THREE.IcosahedronGeometry(size, 1); }
    else if (shape === 'shrimp') { g = new THREE.CylinderGeometry(size * 0.28, size * 0.18, size * 2.2, 5, 2); g.rotateX(Math.PI / 2); }
    else if (shape === 'leaf') { g = new THREE.PlaneGeometry(size, size * 0.65, 2, 1); const p = g.attributes.position; for (let i = 0; i < p.count; i++) p.setZ(i, Math.sin(p.getX(i) / size * 3) * size * 0.15); g.computeVertexNormals(); }
    return g;
  }

  class FeedingManager {
    constructor(world) {
      this.world = world;
      this.cfg = Aqua.data.food;
      this.group = new THREE.Group(); this.group.name = 'Food';
      world.interior.add(this.group);
      this.particles = [];
      this.cooldown = 0;
      this.active = false;
      this.activeType = null;
      this.meshes = {};
      const dummy = new THREE.Object3D();
      this.dummy = dummy;
      for (const t of this.cfg.types) {
        if (t.shape === 'cloud') continue;
        const mat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.75, side: THREE.DoubleSide });
        Aqua.patchMaterial(mat, { caustics: false });
        const im = new THREE.InstancedMesh(makeGeometry(t.shape, t.size), mat, MAX_PER_TYPE);
        im.count = 0; im.frustumCulled = false; im.name = 'food:' + t.id;
        this.meshes[t.id] = im; this.group.add(im);
      }
      // plankton cloud as points
      const n = MAX_PER_TYPE;
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
      geo.setAttribute('aSize', new THREE.BufferAttribute(new Float32Array(n), 1));
      geo.setAttribute('aAlpha', new THREE.BufferAttribute(new Float32Array(n), 1));
      geo.setAttribute('aColor', new THREE.BufferAttribute(new Float32Array(n * 3).fill(1), 3));
      this.cloudMat = Aqua.makePointsMaterial(U.loadTexture('assets/textures/particle.png'), { color: '#ffffff' });
      this.cloud = new THREE.Points(geo, this.cloudMat); this.cloud.frustumCulled = false;
      this.group.add(this.cloud);
      this.color = new THREE.Color();
    }

    typeById(id) { return this.cfg.types.find(t => t.id === id) || this.cfg.types[0]; }
    portion(id) { return this.cfg.portions.find(p => p.id === id) || this.cfg.portions[1]; }

    canFeed() {
      if (this.cooldown > 0) return { ok: false, reason: 'cooldown', wait: Math.ceil(this.cooldown) };
      if (this.particles.length > this.cfg.maxParticles * 0.75) return { ok: false, reason: 'full' };
      return { ok: true };
    }

    /** Drop food. point: optional {x,z} in interior coords (tap feeding). */
    feed(typeId, portionId, point) {
      const chk = this.canFeed();
      if (!chk.ok) return chk;
      const t = this.typeById(typeId), por = this.portion(portionId);
      const count = Math.min(Math.round(t.count * por.factor), this.cfg.maxParticles - this.particles.length);
      const cx = point ? U.clamp(point.x, -T.halfW + 0.06, T.halfW - 0.06) : U.rand(-0.25, 0.25);
      const cz = point ? U.clamp(point.z, -T.halfD + 0.05, T.halfD - 0.05) : U.rand(-0.05, 0.08);
      for (let i = 0; i < count; i++) {
        const a = Math.random() * Math.PI * 2, r = Math.sqrt(Math.random()) * t.spread;
        const p = {
          type: t.id, cfg: t,
          pos: new THREE.Vector3(cx + Math.cos(a) * r, T.water - 0.004 - Math.random() * 0.006, cz + Math.sin(a) * r * 0.7),
          vel: new THREE.Vector3(Math.cos(a) * t.drift * 0.5, 0, Math.sin(a) * t.drift * 0.5),
          rot: new THREE.Euler(Math.random() * 6, Math.random() * 6, Math.random() * 6),
          spin: new THREE.Vector3(U.rand(-2, 2), U.rand(-2, 2), U.rand(-2, 2)),
          color: t.colors[Math.floor(Math.random() * t.colors.length)],
          age: 0, delay: i * 0.012 + Math.random() * 0.15, settled: 0, eaten: false, alpha: 1, phase: Math.random() * 10,
          float: t.shape === 'flake' ? U.rand(0.8, 2.6) : 0
        };
        this.particles.push(p);
      }
      this.cooldown = por.cooldown;
      this.active = true; this.activeType = t.id;
      Aqua.state.lastFed = Date.now();
      Aqua.state.stats.satiety = Math.min(1, Aqua.state.stats.satiety + 0.04 * por.factor);
      Aqua.bus.emit('fed', { type: t, portion: por, count, point: !!point });
      Aqua.bus.emit('state');
      return { ok: true, count };
    }

    /** Tap feeding: returns interior point at the water surface above the tapped 3D location. */
    feedAtScreen(clientX, clientY, typeId, portionId) {
      const r = this.world.localRay(clientX, clientY);
      if (!r) return { ok: false, reason: 'miss' };
      const hit = this.world.hitWaterVolume(r.ray);
      if (!hit) return { ok: false, reason: 'miss' };
      // aim a little inside the water along the ray for a natural target
      const inside = hit.clone().addScaledVector(r.ray.direction, 0.08);
      return this.feed(typeId, portionId, { x: inside.x, z: inside.z });
    }

    nearest(pos, agent) {
      let best = null, bd = Infinity;
      for (const p of this.particles) {
        if (p.eaten || p.age < p.delay || p.settled > 6) continue;
        const d = p.pos.distanceToSquared(pos) * (p.claimedBy && p.claimedBy !== agent ? 2.5 : 1);
        if (d < bd) { bd = d; best = p; }
      }
      if (best) best.claimedBy = agent;
      return best;
    }

    consume(p, agent) {
      if (!p || p.eaten) return false;
      p.eaten = true;
      Aqua.state.stats.satiety = Math.min(1, Aqua.state.stats.satiety + 0.006);
      Aqua.bus.emit('food-eaten', { agent, type: p.type });
      return true;
    }

    clear() { this.particles = []; this.active = false; this.render(); }

    update(dt) {
      this.cooldown = Math.max(0, this.cooldown - dt);
      const tnow = Aqua.uniforms.uTime.value;
      for (let i = this.particles.length - 1; i >= 0; i--) {
        const p = this.particles[i];
        p.age += dt;
        if (p.eaten) { p.alpha -= dt * 8; if (p.alpha <= 0) this.particles.splice(i, 1); continue; }
        if (p.age < p.delay) continue;
        const c = p.cfg;
        const gy = U.groundY(p.pos.x, p.pos.z) + 0.003;
        if (p.pos.y <= gy) {
          p.settled += dt;
          p.pos.y = gy;
          if (p.settled > 9) { p.alpha -= dt * 0.5; if (p.alpha <= 0) { this.particles.splice(i, 1); Aqua.state.stats.clarity = Math.max(0.3, Aqua.state.stats.clarity - 0.004); } }
          continue;
        }
        if (p.float > 0) { p.float -= dt; p.pos.x += Math.sin(tnow * 1.5 + p.phase) * dt * 0.004; continue; }
        let sink = c.sink;
        if (c.shape === 'shrimp') { sink *= 0.6 + 0.8 * Math.max(0, Math.sin(tnow * 6 + p.phase)); p.vel.x += Math.sin(tnow * 9 + p.phase) * dt * 0.02; }
        if (c.shape === 'cloud') { p.vel.multiplyScalar(1 - dt * 0.25); p.vel.y = 0; p.pos.y += Math.sin(tnow + p.phase) * dt * 0.002; }
        p.pos.y -= sink * dt * (0.8 + 0.4 * Math.sin(p.phase));
        p.pos.x += (p.vel.x + Math.sin(tnow * 0.9 + p.phase) * c.drift * 0.3) * dt;
        p.pos.z += (p.vel.z + Math.cos(tnow * 0.7 + p.phase) * c.drift * 0.2) * dt;
        p.vel.multiplyScalar(1 - dt * 0.6);
        p.pos.x = U.clamp(p.pos.x, -T.halfW + 0.01, T.halfW - 0.01);
        p.pos.z = U.clamp(p.pos.z, -T.halfD + 0.01, T.halfD - 0.01);
        p.rot.x += p.spin.x * dt; p.rot.y += p.spin.y * dt; p.rot.z += p.spin.z * dt;
        if (c.shape === 'pellet') p.rot.set(0, 0, 0);
      }
      if (!this.particles.some(p => !p.eaten && p.settled < 6)) { this.active = false; }
      this.render();
    }

    render() {
      const counts = {};
      for (const id in this.meshes) counts[id] = 0;
      const pos = this.cloud.geometry.attributes.position, sz = this.cloud.geometry.attributes.aSize, al = this.cloud.geometry.attributes.aAlpha, col = this.cloud.geometry.attributes.aColor;
      let nc = 0;
      for (const p of this.particles) {
        if (p.age < p.delay) continue;
        if (p.cfg.shape === 'cloud') {
          if (nc >= MAX_PER_TYPE) continue;
          pos.setXYZ(nc, p.pos.x, p.pos.y, p.pos.z);
          sz.setX(nc, p.cfg.size * 2.4); al.setX(nc, Math.max(0, p.alpha) * 0.9);
          this.color.set(p.color); col.setXYZ(nc, this.color.r, this.color.g, this.color.b);
          nc++; continue;
        }
        const im = this.meshes[p.type]; const k = counts[p.type];
        if (k >= MAX_PER_TYPE) continue;
        this.dummy.position.copy(p.pos); this.dummy.rotation.copy(p.rot);
        this.dummy.scale.setScalar(Math.max(0.001, p.alpha));
        this.dummy.updateMatrix();
        im.setMatrixAt(k, this.dummy.matrix);
        im.setColorAt(k, this.color.set(p.color));
        counts[p.type] = k + 1;
      }
      for (const id in this.meshes) {
        const im = this.meshes[id]; im.count = counts[id];
        im.instanceMatrix.needsUpdate = true; if (im.instanceColor) im.instanceColor.needsUpdate = true;
      }
      this.cloud.geometry.setDrawRange(0, nc);
      pos.needsUpdate = sz.needsUpdate = al.needsUpdate = col.needsUpdate = true;
      this.cloudMat.uniforms.uScale.value = this.world.worldScale();
      const r = this.world.el.sceneEl.renderer;
      if (r) this.cloudMat.uniforms.uViewport.value = r.domElement.height / 2;
    }
  }
  Aqua.FeedingManager = FeedingManager;
})();
