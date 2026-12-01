/* Effects manager: bubbles from several air stones, drifting marine particles, soft light
   rays (additive billboards) — all lightweight, quality dependent and switchable. */
(function () {
  'use strict';
  const Aqua = window.Aqua;
  const THREE = Aqua.THREE;
  const U = Aqua.util;
  const T = Aqua.TANK;
  const MAX_BUBBLES = 120, MAX_PARTICLES = 170, MAX_RAYS = 7;

  function pointsGeo(n) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
    g.setAttribute('aSize', new THREE.BufferAttribute(new Float32Array(n), 1));
    g.setAttribute('aAlpha', new THREE.BufferAttribute(new Float32Array(n), 1));
    g.setAttribute('aColor', new THREE.BufferAttribute(new Float32Array(n * 3).fill(1), 3));
    return g;
  }

  class EffectsManager {
    constructor(world) {
      this.world = world;
      const root = world.interior;
      this.sources = [[0, -0.2]];
      // bubbles
      this.bubbleMat = Aqua.makePointsMaterial(U.loadTexture('assets/textures/bubble.png'), { color: '#e8fbff', opacity: 0.9 });
      this.bubbles = new THREE.Points(pointsGeo(MAX_BUBBLES), this.bubbleMat);
      this.bubbles.frustumCulled = false; this.bubbles.renderOrder = 3; this.bubbles.name = 'Bubbles';
      this.bData = [];
      for (let i = 0; i < MAX_BUBBLES; i++) this.bData.push(this.newBubble(true));
      // air stones (small discs on the sand)
      this.stoneGroup = new THREE.Group();
      this.stoneMat = new THREE.MeshStandardMaterial({ color: '#4a5560', roughness: 0.9 });
      // marine snow particles
      this.partMat = Aqua.makePointsMaterial(U.loadTexture('assets/textures/particle.png'), { color: '#e6f6ff', opacity: 0.5 });
      this.parts = new THREE.Points(pointsGeo(MAX_PARTICLES), this.partMat);
      this.parts.frustumCulled = false; this.parts.name = 'Particles';
      this.pData = [];
      for (let i = 0; i < MAX_PARTICLES; i++) this.pData.push({ x: U.rand(-0.56, 0.56), y: U.rand(0.04, 0.58), z: U.rand(-0.22, 0.22), vx: U.rand(-0.004, 0.004), vy: U.rand(-0.003, 0.002), ph: Math.random() * 10, s: U.rand(0.0012, 0.0032), a: U.rand(0.25, 0.8) });
      // light rays
      const rayTex = U.loadTexture('assets/textures/light_ray.png');
      this.rays = [];
      this.rayGroup = new THREE.Group(); this.rayGroup.name = 'LightRays';
      for (let i = 0; i < MAX_RAYS; i++) {
        const m = new THREE.MeshBasicMaterial({ map: rayTex, color: '#cfefff', transparent: true, opacity: 0.0, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide });
        const w = U.rand(0.07, 0.15), h = U.rand(0.45, 0.6);
        const geo = new THREE.PlaneGeometry(w, h); geo.translate(0, -h / 2, 0);
        const mesh = new THREE.Mesh(geo, m);
        const x = -0.48 + (i / (MAX_RAYS - 1)) * 0.96 + U.rand(-0.05, 0.05);
        mesh.position.set(x, T.water - 0.005, U.rand(-0.12, 0.08));
        mesh.rotation.z = U.rand(-0.22, -0.08);
        mesh.renderOrder = 2;
        this.rays.push({ mesh, phase: Math.random() * 10, base: U.rand(0.5, 1), x });
        this.rayGroup.add(mesh);
      }
      root.add(this.bubbles, this.parts, this.rayGroup, this.stoneGroup);
      this.nBubbles = 60; this.nParts = 90; this.nRays = 4;
      this.rayStrength = 0.8; this.raysOn = true; this.lightColor = new THREE.Color('#ffffff'); this.lightLevel = 1;
      this.camLocal = new THREE.Vector3();
    }

    newBubble(initial) {
      const src = Math.floor(Math.random() * Math.max(1, (this.sources || [[0, 0]]).length));
      return { src, y: initial ? U.rand(0.03, 0.58) : U.rand(0.0, 0.02), speed: U.rand(0.05, 0.11), ph: Math.random() * 10, s: U.rand(0.0025, 0.0075), a: U.rand(0.55, 0.95), dx: U.rand(-0.012, 0.012), dz: U.rand(-0.01, 0.01) };
    }

    setBubbleSources(list) {
      this.sources = list && list.length ? list : [[0, -0.2]];
      this.bData.forEach(b => { b.src = Math.floor(Math.random() * this.sources.length); });
      while (this.stoneGroup.children.length) this.stoneGroup.remove(this.stoneGroup.children[0]);
      const geo = new THREE.CylinderGeometry(0.012, 0.014, 0.008, 12);
      this.sources.forEach(([x, z]) => {
        const m = new THREE.Mesh(geo, this.stoneMat);
        m.position.set(x, U.groundY(x, z) + 0.002, z);
        this.stoneGroup.add(m);
      });
    }
    setRayStrength(v) { this.rayStrength = v; }
    setRaysEnabled(on) { this.raysOn = on; }
    setLightColor(c, level) { this.lightColor.copy(c); this.lightLevel = level; }

    setQuality(q) { this.nBubbles = q.bubbles; this.nParts = q.particles; this.nRays = q.rays; }

    applyState(state) {
      const e = state.effects;
      this.bubbles.visible = e.bubbles;
      this.stoneGroup.visible = e.bubbles;
      this.parts.visible = e.particles;
      this.world.backPanel.visible = e.backPanel && this.world.mode !== 'ocean';
    }

    update(dt, time) {
      const w = this.world;
      const scale = w.worldScale();
      const r = w.el.sceneEl.renderer;
      const vp = r ? r.domElement.height / 2 : 400;
      // bubbles
      if (this.bubbles.visible) {
        const g = this.bubbles.geometry, pos = g.attributes.position, sz = g.attributes.aSize, al = g.attributes.aAlpha;
        const n = Math.min(this.nBubbles, MAX_BUBBLES);
        for (let i = 0; i < n; i++) {
          const b = this.bData[i];
          b.y += b.speed * dt * (1 + b.y * 0.8);
          if (b.y > T.water - 0.006) Object.assign(b, this.newBubble(false));
          const s = this.sources[b.src % this.sources.length];
          const spread = 0.15 + b.y * 0.9;
          const x = s[0] + b.dx * spread * 3 + Math.sin(time * 3 + b.ph) * 0.006 * spread;
          const z = s[1] + b.dz * spread * 3 + Math.cos(time * 2.6 + b.ph) * 0.005 * spread;
          const gy = U.groundY(s[0], s[1]);
          pos.setXYZ(i, x, gy + b.y, z);
          sz.setX(i, b.s * (1 + b.y * 0.6));
          const fade = Math.min(1, (T.water - 0.006 - b.y) / 0.03);
          al.setX(i, b.a * fade);
        }
        g.setDrawRange(0, n);
        pos.needsUpdate = sz.needsUpdate = al.needsUpdate = true;
        this.bubbleMat.uniforms.uScale.value = scale;
        this.bubbleMat.uniforms.uViewport.value = vp;
      }
      // particles
      if (this.parts.visible) {
        const g = this.parts.geometry, pos = g.attributes.position, sz = g.attributes.aSize, al = g.attributes.aAlpha;
        const n = Math.min(this.nParts, MAX_PARTICLES);
        for (let i = 0; i < n; i++) {
          const p = this.pData[i];
          p.x += (p.vx + Math.sin(time * 0.3 + p.ph) * 0.003) * dt;
          p.y += (p.vy + Math.cos(time * 0.25 + p.ph) * 0.002) * dt;
          p.z += Math.sin(time * 0.2 + p.ph * 2) * 0.002 * dt;
          if (p.x > 0.57) p.x = -0.57; if (p.x < -0.57) p.x = 0.57;
          if (p.y > 0.58) p.y = 0.05; if (p.y < 0.04) p.y = 0.57;
          if (p.z > 0.22) p.z = -0.22; if (p.z < -0.22) p.z = 0.22;
          pos.setXYZ(i, p.x, p.y, p.z);
          sz.setX(i, p.s); al.setX(i, p.a * (0.6 + 0.4 * Math.sin(time + p.ph)));
        }
        g.setDrawRange(0, n);
        pos.needsUpdate = sz.needsUpdate = al.needsUpdate = true;
        this.partMat.uniforms.uScale.value = scale;
        this.partMat.uniforms.uViewport.value = vp;
        this.partMat.uniforms.uColor.value.copy(this.lightColor).lerp(new THREE.Color('#ffffff'), 0.5);
      }
      // rays: billboard around Y toward the camera (in interior space)
      const cam = w.el.sceneEl.camera;
      if (cam) { cam.getWorldPosition(this.camLocal); w.interior.worldToLocal(this.camLocal); }
      const show = this.raysOn && this.nRays > 0;
      for (let i = 0; i < this.rays.length; i++) {
        const ray = this.rays[i];
        const on = show && i < this.nRays;
        ray.mesh.visible = on;
        if (!on) continue;
        const m = ray.mesh;
        m.rotation.y = Math.atan2(this.camLocal.x - m.position.x, this.camLocal.z - m.position.z);
        m.position.x = ray.x + Math.sin(time * 0.15 + ray.phase) * 0.03;
        const flick = 0.55 + 0.45 * Math.sin(time * 0.5 + ray.phase) * Math.sin(time * 0.31 + ray.phase * 2);
        m.material.opacity = 0.16 * this.rayStrength * ray.base * flick * Math.min(1.2, this.lightLevel);
        m.material.color.copy(this.lightColor).lerp(new THREE.Color('#ffffff'), 0.35);
      }
    }
  }
  Aqua.EffectsManager = EffectsManager;
})();
