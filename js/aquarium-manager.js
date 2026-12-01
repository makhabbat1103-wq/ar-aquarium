/* Aquarium manager: A-Frame component that owns the panoramic tank, interior, ground, water
   and orchestrates fish / decor / feeding / lighting / effects managers. Shared by every mode. */
(function () {
  'use strict';
  if (!window.AFRAME) return;
  const Aqua = window.Aqua;
  const THREE = AFRAME.THREE;
  const U = Aqua.util;
  const T = Aqua.TANK;

  const GROUND_TYPES = {
    white_sand: { kk: 'Ақ теңіз құмы', tex: 'assets/textures/ground/white_sand.jpg', rough: 0.95, tint: '#e9e6df', rep: 3.2 },
    golden_sand: { kk: 'Алтын түсті құм', tex: 'assets/textures/ground/golden_sand.jpg', rough: 0.95, tint: '#ece4d4', rep: 3.2 },
    black_sand: { kk: 'Қара вулкан құмы', tex: 'assets/textures/ground/black_sand.jpg', rough: 0.7, tint: '#ffffff', rep: 3.2 },
    gravel: { kk: 'Ұсақ малтатас', tex: 'assets/textures/ground/gravel.jpg', rough: 0.8, tint: '#e6e2dc', rep: 6.5 },
    mixed: { kk: 'Аралас теңіз топырағы', tex: 'assets/textures/ground/mixed.jpg', rough: 0.9, tint: '#ffffff', rep: 4 },
    coral_rubble: { kk: 'Ашық маржан үгіндісі', tex: 'assets/textures/ground/coral_rubble.jpg', rough: 0.9, tint: '#e2ddd5', rep: 7 }
  };
  Aqua.GROUND_TYPES = GROUND_TYPES;

  const QUALITY = {
    low: { bubbles: 26, particles: 40, rays: 0, sandBits: 30, decorQ: 0, pixelRatio: 1.0, maxFish: 10 },
    medium: { bubbles: 60, particles: 90, rays: 4, sandBits: 70, decorQ: 1, pixelRatio: 1.5, maxFish: 15 },
    high: { bubbles: 110, particles: 160, rays: 6, sandBits: 130, decorQ: 2, pixelRatio: 2.0, maxFish: 20 }
  };
  Aqua.QUALITY = QUALITY;

  AFRAME.registerComponent('reef-aquarium', {
    schema: { mode: { type: 'string', default: 'demo' } },

    init() {
      const el = this.el;
      this.mode = this.data.mode;
      this.ready = false;
      this.active = this.mode !== 'ar'; // AR: simulation runs after placement
      this.root = el.object3D;
      this.tank = new THREE.Group(); this.tank.name = 'TankShell';
      this.interior = new THREE.Group(); this.interior.name = 'Interior';
      this.interior.position.y = T.floorOffset;
      this.root.add(this.tank, this.interior);
      this.clock = 0;
      Aqua.world = this;
      Aqua.uniforms.uCaustics.value = U.loadTexture('assets/textures/caustics.png', { repeat: true });
      if (this.mode === 'demo') {
        // studio backdrop (opaque renderer: reliable on every GPU)
        const c = document.createElement('canvas'); c.width = 16; c.height = 512;
        const g = c.getContext('2d');
        const grd = g.createLinearGradient(0, 0, 0, 512);
        grd.addColorStop(0, '#0d3a5a'); grd.addColorStop(0.55, '#0a2740'); grd.addColorStop(1, '#040c16');
        g.fillStyle = grd; g.fillRect(0, 0, 16, 512);
        const bg = new THREE.CanvasTexture(c); U.srgb(bg);
        this.el.sceneEl.object3D.background = bg;
      }
      this.load().catch(err => {
        console.error(err);
        Aqua.bus.emit('fatal', { kind: 'data', message: err && err.message });
      });
    },

    async load() {
      const progress = (p, label) => Aqua.bus.emit('loading', { p, label });
      progress(0.05, 'Деректер жүктелуде');
      const [fishData, foodData, themes, decor] = await Promise.all([
        U.loadJSON('data/fish.json'), U.loadJSON('data/food.json'), U.loadJSON('data/themes.json'), U.loadJSON('data/decorations.json')
      ]);
      Aqua.data = { fish: fishData.species, fishNote: fishData.note, food: foodData, themes: themes.themes, decor };
      Aqua.app && Aqua.app.onData && Aqua.app.onData();
      const state = Aqua.state;
      const renderer = this.el.sceneEl.renderer;
      this.envMap = Aqua.getEnvMap(renderer);

      progress(0.15, 'Аквариум жүктелуде');
      await this.buildTank();
      this.buildGround();
      this.buildWater();

      this.lighting = new Aqua.LightingManager(this);
      this.effects = new Aqua.EffectsManager(this);
      this.decor = new Aqua.DecorationManager(this);
      this.fish = new Aqua.FishManager(this);
      this.feeding = new Aqua.FeedingManager(this);

      this.applyQuality(state.effects.quality, true);
      progress(0.35, 'Риф құрастырылуда');
      await this.decor.applyState(state, (p) => progress(0.35 + p * 0.35, 'Риф құрастырылуда'));
      this.lighting.applyState(state, true);
      this.effects.applyState(state);
      progress(0.72, 'Балықтар жүктелуде');
      await this.fish.applyState(state, (p) => progress(0.72 + p * 0.26, 'Балықтар жүктелуде'));
      progress(1, 'Дайын');
      this.ready = true;
      Aqua.bus.emit('aquarium-ready', this);
      Aqua.bus.emit('state');
    },

    // ------------------------------------------------------------ tank shell
    async buildTank() {
      let gltf;
      try { gltf = await U.loadGLTF('assets/models/aquarium/aquarium_panorama.glb'); }
      catch (e) { Aqua.bus.emit('asset-error', { url: 'aquarium_panorama.glb' }); return; }
      const shell = gltf.scene;
      this.glassMeshes = [];
      shell.traverse(o => {
        if (!o.isMesh) return;
        const name = o.material && o.material.name;
        if (name === 'Glass') {
          o.material = new THREE.MeshStandardMaterial({ color: '#cfeef5', transparent: true, opacity: 0.07, roughness: 0.05, metalness: 0.0,
            envMap: this.envMap, envMapIntensity: 0.35, depthWrite: false, side: THREE.DoubleSide });
          o.renderOrder = 5; this.glassMeshes.push(o);
        } else if (name === 'GlassEdge') {
          o.material = new THREE.MeshStandardMaterial({ color: '#4fa59a', transparent: true, opacity: 0.28, roughness: 0.1,
            envMap: this.envMap, envMapIntensity: 0.6, depthWrite: false });
          o.renderOrder = 6;
        } else if (name === 'LED') {
          this.ledMaterial = o.material;
          o.material.emissive = new THREE.Color('#bfe9ff');
          o.material.emissiveIntensity = 1;
        } else if (name === 'Cabinet') {
          o.material.color.setRGB(0.012, 0.018, 0.026); o.material.roughness = 0.42;
          o.material.envMap = this.envMap; o.material.envMapIntensity = 0.08;
        } else if (name === 'Trim' || name === 'CabinetAccent') {
          o.material.envMap = this.envMap; o.material.envMapIntensity = 0.22;
        }
      });
      this.tank.add(shell);
      this.shell = shell;
      // soft contact shadow under the cabinet (grounds the tank in AR and in the 3D studio)
      const c = document.createElement('canvas'); c.width = 256; c.height = 128;
      const g = c.getContext('2d');
      const grd = g.createRadialGradient(128, 64, 10, 128, 64, 124);
      grd.addColorStop(0, 'rgba(0,10,20,0.75)'); grd.addColorStop(0.55, 'rgba(0,10,20,0.35)'); grd.addColorStop(1, 'rgba(0,10,20,0)');
      g.fillStyle = grd; g.fillRect(0, 0, 256, 128);
      const sh = new THREE.Mesh(new THREE.PlaneGeometry(1.75, 0.95), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false, opacity: this.mode === 'ar' ? 0.55 : 0.8 }));
      sh.rotation.x = -Math.PI / 2; sh.position.y = 0.002; sh.renderOrder = -1;
      this.tank.add(sh);
      if (this.mode === 'ocean') this.tank.visible = false;
    },

    // ------------------------------------------------------------ ground
    buildGround() {
      const segX = 60, segZ = 26;
      const geo = new THREE.PlaneGeometry(T.w, T.d, segX, segZ);
      geo.rotateX(-Math.PI / 2);
      const pos = geo.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i), z = pos.getZ(i);
        pos.setY(i, U.groundY(x, z));
      }
      geo.computeVertexNormals();
      // extend front edge down to the glass floor (visible sand layer through front glass)
      const skirt = new THREE.PlaneGeometry(T.w, 1, segX, 1);
      const sp = skirt.attributes.position;
      for (let i = 0; i < sp.count; i++) {
        const x = sp.getX(i), top = sp.getY(i) > 0;
        sp.setXYZ(i, x, top ? U.groundY(x, T.halfD) : 0.0, T.halfD - 0.001);
      }
      skirt.computeVertexNormals();
      const mat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.95, metalness: 0 });
      Aqua.patchMaterial(mat, { caustics: true });
      this.groundMat = mat;
      this.ground = new THREE.Mesh(geo, mat); this.ground.name = 'Ground';
      this.groundSkirt = new THREE.Mesh(skirt, new THREE.MeshStandardMaterial({ color: '#cdbfa6', roughness: 1 }));
      this.interior.add(this.ground, this.groundSkirt);
      // instanced sand detail (tiny pebbles + shell bits)
      const bitGeo = new THREE.IcosahedronGeometry(0.0055, 0);
      bitGeo.scale(1, 0.55, 0.8);
      const bitMat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.85 });
      Aqua.patchMaterial(bitMat, { caustics: true });
      this.sandBits = new THREE.InstancedMesh(bitGeo, bitMat, 140);
      this.sandBits.name = 'SandBits';
      const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3(), c = new THREE.Color();
      const palette = ['#f3eee4', '#cfc5b6', '#9b938a', '#e9d9c8', '#6f6a64', '#f6e1d9'];
      for (let i = 0; i < 140; i++) {
        const x = U.rand(-0.56, 0.56), z = U.rand(-0.2, 0.22);
        p.set(x, U.groundY(x, z) + 0.001, z);
        q.setFromEuler(new THREE.Euler(U.rand(0, 0.4), U.rand(0, 6.28), U.rand(0, 0.4)));
        const k = U.rand(0.5, 1.7); s.set(k, k, k);
        m.compose(p, q, s); this.sandBits.setMatrixAt(i, m);
        this.sandBits.setColorAt(i, c.set(U.pick(palette)));
      }
      this.sandBits.instanceMatrix.needsUpdate = true;
      if (this.sandBits.instanceColor) this.sandBits.instanceColor.needsUpdate = true;
      this.interior.add(this.sandBits);
    },

    setGround(id) {
      const g = GROUND_TYPES[id] || GROUND_TYPES.white_sand;
      const tex = U.loadTexture(g.tex, { srgb: true, repeat: true });
      tex.repeat.set(g.rep || 3.2, (g.rep || 3.2) * 0.41);
      this.groundMat.map = tex;
      this.groundMat.bumpMap = tex; this.groundMat.bumpScale = 0.002;
      this.groundMat.roughness = g.rough;
      this.groundMat.color.set(g.tint);
      this.groundMat.needsUpdate = true;
      this.groundSkirt.material.map = tex; this.groundSkirt.material.color.set('#a39b8e'); this.groundSkirt.material.needsUpdate = true;
      this.currentGround = id;
    },

    // ------------------------------------------------------------ water: surface, volume tint, back panel
    buildWater() {
      const surfGeo = new THREE.PlaneGeometry(T.w - 0.004, T.d - 0.004, 64, 26);
      surfGeo.rotateX(-Math.PI / 2);
      this.waterUniforms = {
        uTime: Aqua.uniforms.uTime, uColor: { value: new THREE.Color('#5fd0ee') }, uLight: { value: new THREE.Color('#ffffff') },
        uOpacity: { value: 0.32 }
      };
      const surf = new THREE.ShaderMaterial({
        transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: this.waterUniforms,
        vertexShader: `
          uniform float uTime; varying vec3 vN; varying vec3 vW; varying vec2 vUv;
          float h(vec2 p){ return sin(p.x*22.0+uTime*1.6)*0.0016 + sin(p.y*31.0-uTime*1.2+p.x*8.0)*0.0012 + sin((p.x+p.y)*55.0+uTime*2.3)*0.0005; }
          void main(){
            vec3 p = position; vUv = uv;
            float e = 0.004;
            float hc = h(p.xz);
            p.y += hc;
            vec3 n = normalize(vec3(-(h(p.xz+vec2(e,0.0))-hc)/e, 1.0, -(h(p.xz+vec2(0.0,e))-hc)/e));
            vN = normalize(mat3(modelMatrix) * n);
            vec4 w = modelMatrix * vec4(p,1.0); vW = w.xyz;
            gl_Position = projectionMatrix * viewMatrix * w;
          }`,
        fragmentShader: `
          uniform vec3 uColor; uniform vec3 uLight; uniform float uOpacity; varying vec3 vN; varying vec3 vW; varying vec2 vUv;
          void main(){
            vec3 V = normalize(cameraPosition - vW);
            vec3 N = normalize(vN);
            float below = step(dot(V, N), 0.0);
            N = mix(N, -N, below);
            float fres = pow(1.0 - clamp(dot(V, N), 0.0, 1.0), 3.0);
            vec3 L = normalize(vec3(0.3, 1.0, 0.25));
            float spec = pow(max(dot(reflect(-L, N), V), 0.0), 60.0);
            vec3 col = uColor * uLight * (0.55 + 0.45 * fres) + spec * uLight * 0.9;
            float edge = smoothstep(0.0, 0.02, vUv.x) * smoothstep(0.0, 0.02, 1.0 - vUv.x) * smoothstep(0.0, 0.04, vUv.y) * smoothstep(0.0, 0.04, 1.0 - vUv.y);
            float a = uOpacity * (0.45 + 0.55 * fres) + spec * 0.5;
            a = mix(a, min(0.75, a * 1.8 + 0.15), below);
            gl_FragColor = vec4(col, clamp(a, 0.0, 0.85) * (0.6 + 0.4 * edge));
          }`
      });
      this.waterSurface = new THREE.Mesh(surfGeo, surf);
      this.waterSurface.position.y = T.water;
      this.waterSurface.renderOrder = 4;
      this.waterSurface.name = 'WaterSurface';
      // faint volume tint (back faces only so it never hides the fish)
      const volGeo = new THREE.BoxGeometry(T.w - 0.006, T.water - 0.002, T.d - 0.006);
      volGeo.translate(0, T.water / 2, 0);
      this.volumeMat = new THREE.MeshBasicMaterial({ color: '#2aa6d8', transparent: true, opacity: 0.07, side: THREE.BackSide, depthWrite: false });
      this.waterVolume = new THREE.Mesh(volGeo, this.volumeMat);
      this.waterVolume.renderOrder = 1;
      // back panel (like the dark background film of real reef tanks)
      const bpTex = U.loadTexture('assets/textures/back_panel.jpg', { srgb: true });
      this.backMat = new THREE.MeshBasicMaterial({ map: bpTex, color: '#ffffff', transparent: true, opacity: 0.92, depthWrite: true });
      this.backPanel = new THREE.Mesh(new THREE.PlaneGeometry(T.w, T.h - 0.01), this.backMat);
      this.backPanel.position.set(0, (T.h - 0.01) / 2, -T.halfD + 0.002);
      this.backPanel.name = 'BackPanel';
      this.interior.add(this.waterSurface, this.waterVolume, this.backPanel);
      if (this.mode === 'ocean') {
        this.waterVolume.visible = false;
        // wide seabed around the reef for the immersive Ocean View
        const sea = new THREE.Mesh(new THREE.PlaneGeometry(8, 8, 1, 1), this.groundMat);
        sea.rotation.x = -Math.PI / 2; sea.position.y = 0.01;
        this.interior.add(sea);
      }
    },

    setWaterTint(hex) {
      this.waterTarget = new THREE.Color(hex);
    },

    // ------------------------------------------------------------ quality
    applyQuality(level, silent) {
      const q = QUALITY[level] || QUALITY.medium;
      this.quality = level; this.q = q;
      const r = this.el.sceneEl.renderer;
      if (r && this.mode !== 'ar') r.setPixelRatio(Math.min(window.devicePixelRatio || 1, q.pixelRatio));
      if (this.sandBits) this.sandBits.count = q.sandBits;
      this.effects && this.effects.setQuality(q);
      if (!silent) {
        this.decor && this.decor.refreshQuality();
        Aqua.bus.emit('state');
      }
    },

    // ------------------------------------------------------------ helpers for picking (interior-local)
    localRay(clientX, clientY) {
      const cam = this.el.sceneEl.camera; const canvas = this.el.sceneEl.canvas;
      if (!cam || !canvas) return null;
      const rect = canvas.getBoundingClientRect();
      const ndc = new THREE.Vector2(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1);
      const rc = new THREE.Raycaster();
      cam.updateMatrixWorld(true);
      rc.setFromCamera(ndc, cam);
      this.interior.updateMatrixWorld(true);
      const inv = new THREE.Matrix4().copy(this.interior.matrixWorld).invert();
      const ray = rc.ray.clone().applyMatrix4(inv);
      ray.direction.normalize();
      return { ray, raycaster: rc };
    },
    /** Entry point of a ray into the water volume. */
    hitWaterVolume(ray) {
      const box = new THREE.Box3(new THREE.Vector3(-T.halfW, 0, -T.halfD), new THREE.Vector3(T.halfW, T.water, T.halfD));
      const p = new THREE.Vector3();
      return ray.intersectBox(box, p) ? p : null;
    },
    worldScale() {
      const s = new THREE.Vector3(); this.interior.getWorldScale(s); return s.x;
    },

    tick(time, deltaMs) {
      const dt = Math.min((deltaMs || 16) / 1000, 0.05);
      Aqua.uniforms.uTime.value = time / 1000;
      if (!this.ready) return;
      this.interior.updateMatrixWorld();
      Aqua.uniforms.uTankInv.value.copy(this.interior.matrixWorld).invert();
      if (this.waterTarget) this.waterUniforms.uColor.value.lerp(this.waterTarget, 1 - Math.exp(-2.5 * dt));
      this.lighting.update(dt);
      if (this.mode === 'ar' && !this.active) return;
      this.clock += dt;
      this.effects.update(dt, time / 1000);
      this.feeding.update(dt);
      this.fish.update(dt, time / 1000);
      this.decor.update(dt);
      Aqua.app && Aqua.app.tick && Aqua.app.tick(dt);
    }
  });
})();
