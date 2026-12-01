/* AR Aquarium 2.0 — shared helpers (namespace, event bus, loaders, shader patching).
   Used by AR, 3D Demo, Ocean View and Explorer pages. Compatible with A-Frame 1.3 / 8-Frame 1.3 (three r137). */
(function () {
  'use strict';
  const Aqua = window.Aqua = window.Aqua || {};
  const THREE = window.AFRAME ? AFRAME.THREE : (window.THREE || null);
  Aqua.THREE = THREE;

  // ---------------------------------------------------------------- event bus
  const handlers = {};
  Aqua.bus = {
    on(ev, fn) { (handlers[ev] = handlers[ev] || []).push(fn); return () => this.off(ev, fn); },
    off(ev, fn) { handlers[ev] = (handlers[ev] || []).filter(f => f !== fn); },
    emit(ev, data) { (handlers[ev] || []).slice().forEach(fn => { try { fn(data); } catch (e) { console.error('[Aqua bus]', ev, e); } }); }
  };

  // ---------------------------------------------------------------- math
  const U = Aqua.util = {
    clamp: (v, a, b) => Math.max(a, Math.min(b, v)),
    lerp: (a, b, t) => a + (b - a) * t,
    damp: (a, b, rate, dt) => a + (b - a) * (1 - Math.exp(-rate * dt)),
    rand: (a, b) => a + Math.random() * (b - a),
    pick: arr => arr[Math.floor(Math.random() * arr.length)],
    uid: () => Math.random().toString(36).slice(2, 9),
    isIOS: /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1),
    qs: new URLSearchParams(location.search),
    esc: s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])),
    timeAgo(ts) {
      if (!ts) return '—';
      const s = Math.round((Date.now() - ts) / 1000);
      if (s < 60) return s + ' сек бұрын';
      if (s < 3600) return Math.round(s / 60) + ' мин бұрын';
      return Math.round(s / 3600) + ' сағ бұрын';
    }
  };

  /** Interior ground height (tank-local metres): back is higher, gentle dunes. */
  U.groundY = function (x, z) {
    const back = (0.24 - z) / 0.48; // 0 front .. 1 back
    return 0.022 + 0.032 * back + 0.004 * Math.sin(x * 9.0 + 1.3) * Math.cos(z * 13.0) + 0.0025 * Math.sin(x * 23.0 + z * 17.0);
  };
  /** Interior dimensions (tank-local, origin on glass floor). */
  Aqua.TANK = { w: 1.18, d: 0.48, h: 0.65, water: 0.6, floorOffset: 0.13, halfW: 0.59, halfD: 0.24 };

  // ---------------------------------------------------------------- loaders
  const jsonCache = {};
  U.loadJSON = function (url) {
    if (!jsonCache[url]) {
      jsonCache[url] = fetch(url, { cache: 'no-cache' }).then(r => {
        if (!r.ok) throw new Error('HTTP ' + r.status + ' ' + url);
        return r.json();
      });
    }
    return jsonCache[url];
  };
  const gltfCache = {};
  U.loadGLTF = function (url) {
    if (!THREE) return Promise.reject(new Error('THREE missing'));
    if (!gltfCache[url]) {
      gltfCache[url] = new Promise((resolve, reject) => {
        const loader = new THREE.GLTFLoader();
        loader.load(url, g => resolve(g), undefined, err => { delete gltfCache[url]; reject(err || new Error('GLB load failed: ' + url)); });
      });
    }
    return gltfCache[url];
  };
  const texCache = {};
  U.loadTexture = function (url, opts) {
    opts = opts || {};
    const key = url + (opts.srgb ? '#s' : '') + (opts.repeat ? '#r' : '');
    if (!texCache[key]) {
      const tex = new THREE.TextureLoader().load(url, t => { t.needsUpdate = true; Aqua.bus.emit('texture-loaded', url); },
        undefined, () => Aqua.bus.emit('asset-error', { url }));
      if (opts.srgb) U.srgb(tex);
      if (opts.repeat) { tex.wrapS = tex.wrapT = THREE.RepeatWrapping; }
      texCache[key] = tex;
    }
    return texCache[key];
  };
  U.srgb = function (tex) {
    if (!tex) return tex;
    if ('colorSpace' in tex) tex.colorSpace = 'srgb'; else tex.encoding = THREE.sRGBEncoding;
    return tex;
  };
  U.disposeObject = function (obj, keepShared) {
    obj.traverse(o => {
      if (!o.isMesh && !o.isPoints) return;
      if (!keepShared && o.geometry) o.geometry.dispose();
      if (o.userData.ownMaterial && o.material) {
        (Array.isArray(o.material) ? o.material : [o.material]).forEach(m => m.dispose());
      }
    });
  };

  // ---------------------------------------------------------------- shared uniforms + shader patching
  if (THREE) {
    Aqua.uniforms = {
      uTime: { value: 0 },
      uCaustics: { value: null },
      uCausticColor: { value: new THREE.Color('#ffffff') },
      uCausticStrength: { value: 0.6 },
      uTankInv: { value: new THREE.Matrix4() },
      uNightBoost: { value: 0 },
      uFluorColor: { value: new THREE.Color('#000000') },
      uWaterTint: { value: new THREE.Color('#4fc8e8') },
      uDepthTint: { value: 0.25 }
    };
  }

  const VERT_HEAD = `
    uniform float uTime;
    uniform mat4 uTankInv;
    varying vec3 vAquaPos;
    varying float vAquaUp;
    #ifdef AQUA_SWAY
      uniform float uSwayAmt;
    #endif
    #ifdef AQUA_FISH
      uniform float uFishPhase;
      uniform float uFishAmp;
      uniform float uFishBend;
    #endif
  `;
  const VERT_DEFORM = `
    #ifdef AQUA_SWAY
      {
        float h = max(transformed.y, 0.0);
        vec4 org = modelMatrix * vec4(0.0, 0.0, 0.0, 1.0);
        #ifdef USE_INSTANCING
          org = modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
        #endif
        float k = uSwayAmt * 0.02 * pow(h / 0.25, 2.0);
        transformed.x += sin(uTime * 1.25 + org.x * 11.0 + h * 16.0) * k;
        transformed.z += cos(uTime * 1.05 + org.z * 13.0 + h * 12.0) * k * 0.7;
      }
    #endif
    #ifdef AQUA_FISH
      {
        float bz = clamp((0.32 - transformed.z) / 0.82, 0.0, 1.0);
        float w = bz * bz;
        transformed.x += sin(transformed.z * 7.5 - uFishPhase) * uFishAmp * w + uFishBend * w;
      }
    #endif
  `;
  const VERT_TAIL = `
    {
      vec4 aw = vec4(transformed, 1.0);
      #ifdef USE_INSTANCING
        aw = instanceMatrix * aw;
      #endif
      aw = modelMatrix * aw;
      vAquaPos = (uTankInv * aw).xyz;
      vec3 an = objectNormal;
      #ifdef USE_INSTANCING
        an = mat3(instanceMatrix) * an;
      #endif
      vAquaUp = normalize((uTankInv * modelMatrix * vec4(an, 0.0)).xyz).y;
    }
  `;
  const FRAG_HEAD = `
    uniform float uTime;
    uniform sampler2D uCaustics;
    uniform vec3 uCausticColor;
    uniform float uCausticStrength;
    uniform float uNightBoost;
    uniform vec3 uFluorColor;
    uniform float uFluorAmt;
    uniform float uHighlight;
    uniform vec3 uWaterTint;
    uniform float uDepthTint;
    varying vec3 vAquaPos;
    varying float vAquaUp;
  `;
  const FRAG_ADD = `
    {
      #ifdef AQUA_CAUSTICS
        vec2 cuv = vAquaPos.xz * 3.2;
        float c1 = texture2D(uCaustics, cuv + vec2(uTime * 0.035, uTime * 0.021)).r;
        float c2 = texture2D(uCaustics, cuv * 1.37 + vec2(-uTime * 0.027, uTime * 0.031)).r;
        float caust = min(c1, c2) * 1.9;
        float up = smoothstep(-0.2, 0.8, vAquaUp);
        float depthFade = clamp(1.15 - (0.62 - vAquaPos.y) * 0.9, 0.35, 1.0);
        outgoingLight += diffuseColor.rgb * uCausticColor * caust * uCausticStrength * up * depthFade;
      #endif
      // gentle water depth tint (lower = more tinted)
      float dt = clamp((0.62 - vAquaPos.y) / 0.62, 0.0, 1.0) * uDepthTint;
      outgoingLight = mix(outgoingLight, outgoingLight * 0.55 + uWaterTint * 0.08, dt);
      outgoingLight += diffuseColor.rgb * uFluorColor * uFluorAmt;
      outgoingLight += diffuseColor.rgb * uNightBoost;
      outgoingLight += vec3(0.25, 0.85, 0.8) * uHighlight;
    }
  `;

  /**
   * Inject aquarium effects into a MeshStandardMaterial.
   * opts: { caustics, sway (number), fish (bool), fluor (number), local: {uniform overrides} }
   */
  Aqua.patchMaterial = function (mat, opts) {
    opts = opts || {};
    const local = {
      uSwayAmt: { value: opts.sway || 0 },
      uFishPhase: { value: 0 }, uFishAmp: { value: 0.04 }, uFishBend: { value: 0 },
      uFluorAmt: { value: opts.fluor || 0 },
      uHighlight: { value: 0 }
    };
    mat.userData.aqua = local;
    const defs = [];
    if (opts.caustics !== false) defs.push('AQUA_CAUSTICS');
    if (opts.sway) defs.push('AQUA_SWAY');
    if (opts.fish) defs.push('AQUA_FISH');
    mat.defines = Object.assign({}, mat.defines);
    defs.forEach(d => { mat.defines[d] = ''; });
    const key = 'aqua:' + defs.join(',');
    mat.customProgramCacheKey = () => key;
    mat.onBeforeCompile = function (shader) {
      Object.assign(shader.uniforms, Aqua.uniforms, local);
      shader.vertexShader = VERT_HEAD + shader.vertexShader
        .replace('#include <begin_vertex>', '#include <begin_vertex>\n' + VERT_DEFORM)
        .replace('#include <project_vertex>', '#include <project_vertex>\n' + VERT_TAIL);
      const anchor = shader.fragmentShader.indexOf('#include <output_fragment>') >= 0 ? '#include <output_fragment>' : '#include <opaque_fragment>';
      shader.fragmentShader = FRAG_HEAD + shader.fragmentShader.replace(anchor, FRAG_ADD + '\n' + anchor);
    };
    mat.needsUpdate = true;
    return local;
  };

  // ---------------------------------------------------------------- environment map for soft gloss
  let envTex = null;
  Aqua.getEnvMap = function (renderer) {
    if (envTex || !renderer || !THREE.PMREMGenerator) return envTex;
    try {
      const pm = new THREE.PMREMGenerator(renderer);
      const sc = new THREE.Scene();
      const geo = new THREE.SphereGeometry(5, 24, 12);
      const mat = new THREE.ShaderMaterial({
        side: THREE.BackSide, depthWrite: false,
        vertexShader: 'varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
        fragmentShader: 'varying vec3 vP; void main(){ float h = normalize(vP).y; vec3 top = vec3(1.0,1.0,1.0); vec3 mid = vec3(0.35,0.62,0.8); vec3 bot = vec3(0.04,0.1,0.16); vec3 c = h > 0.0 ? mix(mid, top, pow(h, 0.6)) : mix(mid, bot, pow(-h, 0.5)); gl_FragColor = vec4(c, 1.0); }'
      });
      sc.add(new THREE.Mesh(geo, mat));
      envTex = pm.fromScene(sc, 0.02).texture;
      pm.dispose(); geo.dispose(); mat.dispose();
    } catch (e) { console.warn('env map failed', e); }
    return envTex;
  };

  // ---------------------------------------------------------------- points shader (bubbles / particles / plankton)
  Aqua.makePointsMaterial = function (map, opts) {
    opts = opts || {};
    return new THREE.ShaderMaterial({
      transparent: true, depthWrite: false,
      blending: opts.additive ? THREE.AdditiveBlending : THREE.NormalBlending,
      uniforms: {
        uMap: { value: map }, uColor: { value: new THREE.Color(opts.color || '#ffffff') },
        uScale: { value: 1 }, uViewport: { value: 400 }, uOpacity: { value: opts.opacity == null ? 1 : opts.opacity }
      },
      vertexShader: `
        attribute float aSize; attribute float aAlpha; attribute vec3 aColor;
        uniform float uScale; uniform float uViewport;
        varying float vAlpha; varying vec3 vColor;
        void main(){
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          gl_Position = projectionMatrix * mv;
          gl_PointSize = clamp(aSize * uScale * projectionMatrix[1][1] * uViewport / max(-mv.z, 0.001), 1.0, 64.0);
          vAlpha = aAlpha; vColor = aColor;
        }`,
      fragmentShader: `
        uniform sampler2D uMap; uniform vec3 uColor; uniform float uOpacity;
        varying float vAlpha; varying vec3 vColor;
        void main(){
          vec4 t = texture2D(uMap, gl_PointCoord);
          float a = t.a * vAlpha * uOpacity;
          if (a < 0.01) discard;
          gl_FragColor = vec4(uColor * vColor * t.rgb, a);
        }`
    });
  };
})();
