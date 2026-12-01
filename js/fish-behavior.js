/* Fish behaviour: individual steering agents (wander, depth zones, wall + decor avoidance,
   separation, simplified schooling, resting near favourite places, feeding). */
(function () {
  'use strict';
  const Aqua = window.Aqua;
  const THREE = Aqua.THREE;
  const U = Aqua.util;
  const T = Aqua.TANK;
  const tmp = new THREE.Vector3(), tmp2 = new THREE.Vector3(), steer = new THREE.Vector3();
  const UP = new THREE.Vector3(0, 1, 0);

  const STATE_KK = { wander: 'еркін жүзуде', rest: 'демалуда', seek: 'қорек іздеуде', feed: 'қоректенуде', school: 'үйірмен жүзуде' };
  Aqua.FISH_STATE_KK = STATE_KK;

  class FishAgent {
    constructor(species, pos) {
      this.sp = species;
      this.p = species.swim;
      this.len = species.length;
      this.pos = pos.clone();
      const a = Math.random() * Math.PI * 2;
      this.heading = new THREE.Vector3(Math.cos(a), U.rand(-0.1, 0.1), Math.sin(a)).normalize();
      this.speed = this.p.cruise * U.rand(0.6, 1.0);
      this.targetSpeed = this.speed;
      this.wanderTheta = Math.random() * Math.PI * 2;
      this.wanderPhi = 0;
      this.state = 'wander';
      this.stateTime = U.rand(2, 6);
      this.speedTimer = U.rand(1, 4);
      this.target = null;
      this.hunger = U.rand(0.4, 0.8);
      this.eatenThisMeal = 0;
      this.reaction = 0;
      this.food = null;
      this.tailPhase = Math.random() * 10;
      this.finPhase = Math.random() * 10;
      this.turnSignal = 0;
      this.bank = 0;
      this.quat = new THREE.Quaternion();
      this.personal = U.rand(0.85, 1.15); // individual variation
    }

    zone() {
      const z = this.p.zone;
      return [z[0], z[1]];
    }

    pickRestTarget(world) {
      const homes = world.decor ? world.decor.homes(this.p.home) : [];
      if (this.p.home === 'bottom') {
        const x = U.rand(-0.5, 0.5), z = U.rand(-0.16, 0.18);
        return new THREE.Vector3(x, U.groundY(x, z) + 0.03, z);
      }
      if (!homes.length || this.p.home === 'open') {
        return new THREE.Vector3(U.rand(-0.45, 0.45), U.rand(this.zone()[0] + 0.08, this.zone()[1]), U.rand(-0.14, 0.14));
      }
      const h = homes[Math.floor(Math.random() * homes.length)];
      const ang = Math.random() * Math.PI * 2;
      const off = h.r + this.len * 0.8 + 0.02;
      const t = new THREE.Vector3(h.x + Math.cos(ang) * off * 0.7, h.top + this.len * 0.4 + U.rand(0, 0.03), h.z + Math.abs(Math.sin(ang)) * off * 0.6 + 0.01);
      if (h.kind === 'cave') t.set(h.x + U.rand(-0.05, 0.05), h.y, h.z + h.r * 0.2);
      return t;
    }

    update(dt, ctx) {
      const p = this.p;
      const world = ctx.world;
      // ---------- state machine
      this.stateTime -= dt;
      this.hunger = Math.min(1, this.hunger + dt * 0.004);
      if (this.state === 'seek' || this.state === 'feed') {
        if (!this.food || this.food.eaten) {
          this.food = ctx.feeding ? ctx.feeding.nearest(this.pos, this) : null;
          if (!this.food || this.eatenThisMeal >= this.mealSize) { this.state = 'wander'; this.stateTime = U.rand(3, 6); this.food = null; }
        }
      } else if (ctx.feeding && ctx.feeding.active && this.hunger > 0.15) {
        // notice food after an individual reaction delay
        if (this.reaction <= 0) this.reaction = U.rand(0.25, 1.6) / Math.max(0.3, this.sp.food[ctx.feeding.activeType] || 0.3);
        this.reaction -= dt;
        if (this.reaction <= 0.001) {
          const pref = this.sp.food[ctx.feeding.activeType] || 0;
          if (Math.random() < pref + 0.05) {
            this.food = ctx.feeding.nearest(this.pos, this);
            if (this.food) { this.state = 'seek'; this.eatenThisMeal = 0; this.mealSize = Math.round(2 + this.hunger * 6 * pref); }
          } else { this.reaction = 3; }
        }
      }
      if (this.state === 'wander' && this.stateTime <= 0) {
        if (Math.random() < p.rest * (0.6 + 0.8 * p.homeAffinity)) {
          this.state = 'rest'; this.target = this.pickRestTarget(world); this.stateTime = U.rand(4, 9) * (0.6 + p.rest);
        } else { this.stateTime = U.rand(3, 8); }
      } else if (this.state === 'rest' && this.stateTime <= 0) {
        this.state = 'wander'; this.target = null; this.stateTime = U.rand(4, 10) * (1.2 - p.rest);
      }
      if (!ctx.feeding || !ctx.feeding.active) this.reaction = 0;

      // ---------- desired direction
      steer.set(0, 0, 0);
      const look = tmp.copy(this.heading).multiplyScalar(Math.max(this.speed, 0.04) * 0.9).add(this.pos);

      // wander
      this.wanderTheta += U.rand(-1, 1) * dt * 2.2;
      this.wanderPhi = U.clamp(this.wanderPhi + U.rand(-1, 1) * dt * 1.2, -0.35, 0.35);
      tmp2.set(Math.cos(this.wanderTheta) * Math.cos(this.wanderPhi), Math.sin(this.wanderPhi) * 0.6, Math.sin(this.wanderTheta) * Math.cos(this.wanderPhi));
      const seeking = (this.state === 'seek' || this.state === 'feed') && !!this.food;
      steer.addScaledVector(this.heading, seeking ? 0.6 : 1.2).addScaledVector(tmp2, this.state === 'rest' ? 0.3 : seeking ? 0.15 : 0.75);

      // depth zone
      const zn = this.zone();
      const gy = U.groundY(this.pos.x, this.pos.z);
      const ymin = Math.max(gy + 0.025 + this.len * 0.25, zn[0] + gy * (zn[0] < 0.05 ? 1 : 0));
      const ymax = Math.min(T.water - 0.04, zn[1] + (zn[0] < 0.05 ? gy : 0));
      // while chasing food a fish may leave its preferred depth band (it comes up to the surface for flakes)
      if (!seeking && this.pos.y < ymin) steer.y += (ymin - this.pos.y) * 18;
      if (!seeking && this.pos.y > ymax) steer.y -= (this.pos.y - ymax) * 18;

      // walls (look-ahead)
      const mx = T.halfW - 0.05 - this.len * 0.4, mz = T.halfD - 0.04 - this.len * 0.3;
      const margin = 0.1;
      if (look.x > mx - margin) steer.x -= Math.pow((look.x - (mx - margin)) / margin, 2) * 4;
      if (look.x < -mx + margin) steer.x += Math.pow(((-mx + margin) - look.x) / margin, 2) * 4;
      if (look.z > mz - margin * 0.6) steer.z -= Math.pow((look.z - (mz - margin * 0.6)) / (margin * 0.6), 2) * 4;
      if (look.z < -mz + margin * 0.6) steer.z += Math.pow(((-mz + margin * 0.6) - look.z) / (margin * 0.6), 2) * 4;
      if (!seeking && look.y > T.water - 0.05) steer.y -= 3;
      const lgy = U.groundY(look.x, look.z) + 0.02;
      if (look.y < lgy) steer.y += 3;

      // decor obstacles
      const obs = ctx.obstacles;
      for (let i = 0; i < obs.length; i++) {
        const o = obs[i];
        const dx = look.x - o.x, dy = look.y - o.y, dz = look.z - o.z;
        const d2 = dx * dx + dy * dy + dz * dz;
        const rr = o.r + this.len * 0.45 + 0.012;
        if (d2 < rr * rr * 2.2) {
          const d = Math.sqrt(d2) || 0.0001;
          const push = U.clamp((rr * 1.48 - d) / (rr * 0.6), 0, 2) * (o.soft ? 0.5 : 2.6);
          steer.x += dx / d * push; steer.y += dy / d * push * 0.6; steer.z += dz / d * push;
        }
        // hard: inside the collider -> strong push
        const dxp = this.pos.x - o.x, dyp = this.pos.y - o.y, dzp = this.pos.z - o.z;
        const dp = Math.sqrt(dxp * dxp + dyp * dyp + dzp * dzp);
        if (!o.soft && dp < o.r + this.len * 0.3) {
          steer.x += dxp / (dp || 1) * 6; steer.y += dyp / (dp || 1) * 4; steer.z += dzp / (dp || 1) * 6;
        }
      }

      // neighbours: separation + schooling
      const fishes = ctx.agents;
      let cx = 0, cy = 0, cz = 0, ax = 0, ay = 0, az = 0, n = 0;
      for (let i = 0; i < fishes.length; i++) {
        const o = fishes[i]; if (o === this) continue;
        const dx = this.pos.x - o.pos.x, dy = this.pos.y - o.pos.y, dz = this.pos.z - o.pos.z;
        const d2 = dx * dx + dy * dy + dz * dz;
        const sep = (this.len + o.len) * 0.75;
        if (d2 < sep * sep) {
          const d = Math.sqrt(d2) || 0.001;
          const k = (sep - d) / sep * 2.5;
          steer.x += dx / d * k; steer.y += dy / d * k * 0.5; steer.z += dz / d * k;
        }
        if (p.school && o.sp.id === this.sp.id && d2 < 0.06) {
          cx += o.pos.x; cy += o.pos.y; cz += o.pos.z;
          ax += o.heading.x; ay += o.heading.y; az += o.heading.z; n++;
        }
      }
      if (n > 0 && this.state !== 'seek' && this.state !== 'feed') {
        tmp2.set(cx / n - this.pos.x, cy / n - this.pos.y, cz / n - this.pos.z);
        const dist = tmp2.length();
        if (dist > this.len * 1.6) steer.addScaledVector(tmp2.normalize(), 1.1);
        tmp2.set(ax, ay, az).normalize();
        steer.addScaledVector(tmp2, 1.3);
        if (this.state === 'wander') this.state = 'school';
      } else if (this.state === 'school') this.state = 'wander';

      // targets
      if (this.state === 'rest' && this.target) {
        tmp2.subVectors(this.target, this.pos);
        const d = tmp2.length();
        steer.addScaledVector(tmp2.normalize(), d > 0.06 ? 2.2 : 0.6);
        this.targetSpeed = d > 0.08 ? p.cruise * 0.8 : p.cruise * 0.18;
      } else if ((this.state === 'seek' || this.state === 'feed') && this.food) {
        tmp2.subVectors(this.food.pos, this.pos);
        const d = tmp2.length();
        steer.addScaledVector(tmp2.normalize(), 5.5);
        this.state = d < 0.08 ? 'feed' : 'seek';
        this.targetSpeed = d < 0.06 ? p.cruise * 0.7 : p.max * 0.85;
        // slow down to turn instead of circling around the morsel
        if (this.heading.dot(tmp2) < 0.4 && d < 0.2) this.targetSpeed *= 0.4;
        // mouth reach
        const reach = 0.018 + this.len * 0.45;
        if (d < reach) {
          if (ctx.feeding.consume(this.food, this)) {
            this.eatenThisMeal++; this.hunger = Math.max(0, this.hunger - 0.12);
            this.food = null;
          }
        }
      } else {
        this.speedTimer -= dt;
        if (this.speedTimer <= 0) {
          this.speedTimer = U.rand(1.5, 5);
          this.targetSpeed = p.cruise * this.personal * U.rand(0.55, 1.35);
          if (Math.random() < 0.08) this.targetSpeed = p.max * 0.8; // short burst
        }
      }

      // ---------- integrate heading with limited turn rate
      if (steer.lengthSq() < 1e-8) steer.copy(this.heading);
      steer.normalize();
      steer.y = U.clamp(steer.y, -0.55, 0.55);
      steer.normalize();
      const prev = tmp2.copy(this.heading);
      const angle = this.heading.angleTo(steer);
      const maxTurn = p.turn * dt * (this.state === 'seek' ? 1.35 : 1.0);
      if (angle > 1e-4) {
        const t = Math.min(1, maxTurn / angle);
        this.heading.lerp(steer, t).normalize();
      }
      // signed yaw turn (for body bend + banking)
      const cross = prev.x * this.heading.z - prev.z * this.heading.x;
      this.turnSignal = U.damp(this.turnSignal, cross / Math.max(dt, 1e-3), 6, dt);

      this.speed = U.damp(this.speed, this.targetSpeed, 1.6, dt);
      this.pos.addScaledVector(this.heading, this.speed * dt);
      // hard clamps (never leave the glass, never sink into sand)
      this.pos.x = U.clamp(this.pos.x, -T.halfW + 0.03, T.halfW - 0.03);
      this.pos.z = U.clamp(this.pos.z, -T.halfD + 0.025, T.halfD - 0.025);
      const floor = U.groundY(this.pos.x, this.pos.z) + 0.012 + this.len * 0.15;
      this.pos.y = U.clamp(this.pos.y, floor, T.water - 0.025);

      // animation params
      const beat = p.tailFreq * (0.55 + 2.2 * this.speed / Math.max(p.max, 0.05));
      this.tailPhase += dt * beat * Math.PI * 2;
      this.finPhase += dt * (this.state === 'rest' || this.state === 'feed' ? 5.5 : 3.0) * Math.PI;
      this.tailAmp = 0.03 + 0.05 * U.clamp(this.speed / Math.max(p.max, 0.05), 0, 1);
      this.bend = U.clamp(-this.turnSignal * 0.04, -0.06, 0.06);
      this.bank = U.damp(this.bank, U.clamp(-this.turnSignal * 0.18, -0.45, 0.45), 4, dt);
    }

    orientation(out) {
      // heading +Z, slight pitch limit + banking
      const h = this.heading;
      const yaw = Math.atan2(h.x, h.z);
      const pitch = -Math.asin(U.clamp(h.y, -0.6, 0.6)) * 0.85;
      const e = new THREE.Euler(pitch, yaw, this.bank, 'YXZ');
      return out.setFromEuler(e);
    }
  }

  Aqua.FishAgent = FishAgent;
})();
