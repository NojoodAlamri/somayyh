/* Somayyh v3: the 3D mannequin, its hairstyles, and the styling game.
   Needs js/three.min.js, js/gltf-loader.js, js/meshopt-decoder.js and js/doll.js loaded first.
   The doll and each hairstyle were made with Meshy and prepared in Blender (somayyh/3d-doll/_tools). */
(function () {
  'use strict';
  var THREE = window.THREE, canvas = document.getElementById('gl');
  if (!THREE || !canvas) return;
  var root = document.documentElement;
  var reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var small = window.matchMedia('(max-width: 899px)').matches;
  function en() { return root.lang === 'en'; }
  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function sstep(a, b, x) { var t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); }
  function rng(seed) { return function () { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; }; }
  function ease(t) { return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; }
  var V3 = THREE.Vector3;

  /* ---------- renderer and scene ---------- */
  var renderer;
  try { renderer = new THREE.WebGLRenderer({ canvas: canvas, antialias: true, alpha: true, preserveDrawingBuffer: false }); } catch (e) { root.classList.add('no-3d'); return; }
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.outputEncoding = THREE.sRGBEncoding;
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.0;
  var scene = new THREE.Scene();
  var camera = new THREE.PerspectiveCamera(28, 1, 0.1, 60);
  var rig = new THREE.Group(), model = new THREE.Group(); model.visible = false; rig.add(model); scene.add(rig);
  function lin(hex) { return new THREE.Color(hex).convertSRGBToLinear(); }

  // a small painted sky so gold, pearls and the hair have something to reflect
  (function () {
    var c = document.createElement('canvas'); c.width = 256; c.height = 128; var g = c.getContext('2d');
    var gr = g.createLinearGradient(0, 0, 0, 128); gr.addColorStop(0, '#fff0da'); gr.addColorStop(0.42, '#d6a07a'); gr.addColorStop(0.7, '#6a2a3c'); gr.addColorStop(1, '#1a0810');
    g.fillStyle = gr; g.fillRect(0, 0, 256, 128);
    [[60, 30, 26, '#fff6e6'], [190, 22, 20, '#ffd9a0'], [128, 54, 14, '#ffc4c0']].forEach(function (b) {
      var r = g.createRadialGradient(b[0], b[1], 0, b[0], b[1], b[2]); r.addColorStop(0, b[3]); r.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = r; g.fillRect(0, 0, 256, 128);
    });
    var tex = new THREE.CanvasTexture(c); tex.mapping = THREE.EquirectangularReflectionMapping; tex.encoding = THREE.sRGBEncoding;
    var pm = new THREE.PMREMGenerator(renderer); scene.environment = pm.fromEquirectangular(tex).texture; tex.dispose(); pm.dispose();
  })();
  // then real studio lighting, once its picture has loaded (js/studio.js)
  if (window.SALON_ENV) (function () {
    var im = new Image(); im.onload = function () {
      var W = 512, H = 256, c = document.createElement('canvas'); c.width = W; c.height = H; var g = c.getContext('2d'); g.drawImage(im, 0, 0, W, H);
      var px = g.getImageData(0, 0, W, H).data, out = new Uint16Array(W * H * 4), hf = THREE.DataUtils.toHalfFloat, TINT = [1.0, 0.9, 0.82];
      for (var k = 0; k < W * H; k++) {
        var lum = (px[k * 4] * 0.3 + px[k * 4 + 1] * 0.6 + px[k * 4 + 2] * 0.1) / 255, boost = 1 + 6 * sstep(0.88, 0.99, lum);   // the lamps are far brighter than a photo can hold
        for (var ch = 0; ch < 3; ch++) out[k * 4 + ch] = hf(Math.pow(px[k * 4 + ch] / 255, 2.2) * boost * TINT[ch]);
        out[k * 4 + 3] = hf(1);
      }
      var tex = new THREE.DataTexture(out, W, H, THREE.RGBAFormat, THREE.HalfFloatType); tex.mapping = THREE.EquirectangularReflectionMapping; tex.minFilter = tex.magFilter = THREE.LinearFilter; tex.flipY = true; tex.needsUpdate = true;
      var pm = new THREE.PMREMGenerator(renderer), old = scene.environment; scene.environment = pm.fromEquirectangular(tex).texture; if (old) old.dispose(); tex.dispose(); pm.dispose();
    }; im.src = window.SALON_ENV;
  })();
  scene.add(new THREE.HemisphereLight(0xfff0e0, 0x3a1425, 0.4));
  var key = new THREE.DirectionalLight(0xfff1dc, 1.25); key.position.set(3, 5, 6); scene.add(key); scene.add(key.target);
  key.castShadow = true; key.shadow.mapSize.set(small ? 1024 : 2048, small ? 1024 : 2048); key.shadow.bias = -0.0008; key.shadow.normalBias = 0.035; key.shadow.radius = 5;
  (function (c) { c.left = -3.2; c.right = 3.2; c.top = 3.2; c.bottom = -5.4; c.near = 1; c.far = 24; })(key.shadow.camera);
  var rim = new THREE.DirectionalLight(0xe9a8a0, 1.1); rim.position.set(-5, 2, -4); scene.add(rim);
  var fill = new THREE.DirectionalLight(0xffe9e2, 0.45); fill.position.set(-4, 1.5, 6); scene.add(fill);

  /* ---------- loading: the doll and the hairstyles are base64 GLB files (works from file:// too) ---------- */
  var D = window.SALON_DOLL;
  if (!D || !window.SalonGLTFLoader) { root.classList.add('no-3d'); return; }
  var loader = new window.SalonGLTFLoader();
  if (window.MeshoptDecoder) loader.setMeshoptDecoder(window.MeshoptDecoder);
  function parse(b64, done) {
    var bin = atob(b64), buf = new Uint8Array(bin.length);
    for (var k = 0; k < bin.length; k++) buf[k] = bin.charCodeAt(k);
    loader.parse(buf.buffer, '', done, function (e) { console.warn('salon model', e); });
  }
  var HEAD_R = D.headR || 0.93, STYLES = D.styles || [];
  var va = new V3(), vb = new V3(), vc = new V3(), UP = new V3(0, 1, 0), i;
  var gold = new THREE.MeshStandardMaterial({ color: lin('#f3c477'), metalness: 1, roughness: 0.28, envMapIntensity: 1.7 });
  var pearl = new THREE.MeshPhysicalMaterial({ color: lin('#eadccd'), roughness: 0.22, clearcoat: 1, clearcoatRoughness: 0.12, sheen: 1, sheenColor: lin('#ffd9e0'), envMapIntensity: 0.9 });
  var dollMats = [], dollReady = false;

  // the doll: Meshy's own colours, a soft porcelain finish from this page
  parse(D.glb, function (gltf) {
    gltf.scene.traverse(function (o) {
      if (!o.isMesh) return;
      var s = o.material, m = new THREE.MeshPhysicalMaterial({
        map: s.map, normalMap: s.normalMap, normalScale: s.normalScale, roughnessMap: s.roughnessMap, roughness: s.roughnessMap ? 1 : 0.6, metalness: 0,
        sheen: 0.12, sheenRoughness: 0.6, sheenColor: lin('#ffc8b4'), clearcoat: 0.06, clearcoatRoughness: 0.45, envMapIntensity: 0.3
      });
      if (m.map) m.map.anisotropy = 8;
      o.material = m; dollMats.push(m); o.castShadow = o.receiveShadow = true; o.renderOrder = -1;   // drawn first, so it can hide the inside of the hair even when its colour is off (thumbnails)
    });
    gltf.scene.updateMatrixWorld(true); dollCyl = new Float32Array(CNY * CNP);
    var q = new V3(); gltf.scene.traverse(function (o) { if (!o.isMesh) return; var pos = o.geometry.attributes.position; for (var k = 0; k < pos.count; k += 2) cylAdd(dollCyl, q.fromBufferAttribute(pos, k).applyMatrix4(o.matrixWorld)); });
    model.add(gltf.scene); dollReady = true; placeAcc(shown); kick();
    setTimeout(preloadStyles, 1500);
  });

  /* ---------- hairstyles: one Meshy model each, loaded the first time it is asked for ---------- */
  // The page tints the grey hair picture. A style change is a sweep from the crown down: above a soft line the new hair
  // is already on, below it the old one is still there; the line breaks into strand-like streaks and the new hair puffs
  // out a little and settles as the line passes, with a faint champagne glint.
  var GL = 48, GA = 24;   // the hair's outer surface as radii by direction, for placing accessories
  function phiOf(d) { return Math.atan2(d.x, -d.z); }   // 0 is the back of the head
  function dirOf(phi, el, out) { var c = Math.cos(el); return (out || new V3()).set(Math.sin(phi) * c, Math.sin(el), -Math.cos(phi) * c); }
  function cellOf(d) {
    var l = d.length() || 1;
    return [clamp(Math.floor((phiOf(d) + Math.PI) / (2 * Math.PI) * GL), 0, GL - 1), clamp(Math.floor((Math.asin(clamp(d.y / l, -1, 1)) + Math.PI / 2) / Math.PI * GA), 0, GA - 1)];
  }
  // the outer silhouette of the hair and of the doll, as horizontal radii by height and angle: the veil drapes over it
  var CY0 = -4.5, CY1 = 1.8, CNY = 126, CNP = 72, dollCyl = null;
  function cylAdd(g, p) { var j = Math.floor((p.y - CY0) / (CY1 - CY0) * CNY); if (j < 0 || j >= CNY) return; var a = Math.floor((phiOf(p) + Math.PI) / (2 * Math.PI) * CNP) % CNP, r = Math.sqrt(p.x * p.x + p.z * p.z); if (r > g[j * CNP + a]) g[j * CNP + a] = r; }
  function cylR(g, y, phi) { if (!g) return 0; var j = clamp(Math.floor((y - CY0) / (CY1 - CY0) * CNY), 0, CNY - 1), a = Math.floor((((phi + Math.PI) / (2 * Math.PI)) % 1 + 1) % 1 * CNP) % CNP, m = 0; for (var d = -1; d <= 1; d++) { var v = g[j * CNP + (a + d + CNP) % CNP]; if (v > m) m = v; } return m; }
  var hairRange = { value: new THREE.Vector2(1.5, -4) }, SW = 0.32, LAG = 0.3;   // top and bottom of all the hair, the streak band, how far the old hair trails behind
  var styles = {}, colNow = lin('#5a341f'), colTarget = lin('#5a341f');
  var HAIR_COMMON = [
    'uniform float uGrow; uniform float uDir; uniform vec2 uRange;',
    'float sweepFront() { float p = uDir > 0.0 ? uGrow : 1.0 - uGrow; return uRange.x + ' + SW.toFixed(2) + ' - p * (uRange.x - uRange.y + ' + (2 * SW + 0.05).toFixed(2) + '); }'].join('\n');
  var HAIR_V = [
    'uniform float uSwing; uniform float uHeadR; uniform float uRmax; varying vec3 vObj;', HAIR_COMMON,
    '#include <common>'].join('\n');
  var HAIR_F = [
    'uniform vec3 uCol; uniform float uHeadR; uniform float uRmax; varying vec3 vObj;', HAIR_COMMON,
    'float hh(vec3 p) { return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }',
    'float vn(vec3 p) { vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);',
    '  return mix(mix(mix(hh(i), hh(i + vec3(1,0,0)), f.x), mix(hh(i + vec3(0,1,0)), hh(i + vec3(1,1,0)), f.x), f.y),',
    '             mix(mix(hh(i + vec3(0,0,1)), hh(i + vec3(1,0,1)), f.x), mix(hh(i + vec3(0,1,1)), hh(i + vec3(1,1,1)), f.x), f.y), f.z); }',
    '#include <common>'].join('\n');
  // the parts of the hair shader shared with its shadow: the sweep line, the puff, the swing
  function hairShader(sh, st) {
    sh.uniforms.uGrow = st.grow; sh.uniforms.uDir = st.dir; sh.uniforms.uRange = hairRange; sh.uniforms.uSwing = swingU; sh.uniforms.uHeadR = { value: HEAD_R }; sh.uniforms.uRmax = { value: st.rmax };
    sh.vertexShader = sh.vertexShader.replace('#include <common>', HAIR_V).replace('#include <begin_vertex>', [
      '#include <begin_vertex>',
      'vObj = position;',
      '{ float f = sweepFront(), d = position.y - f;',   // freshly arrived hair puffs out and settles behind the line
      '  float k = uDir > 0.0 && uGrow < 0.999 ? smoothstep(-0.3, 0.05, d) * (1.0 - smoothstep(0.05, 0.9, d)) : 0.0;',
      '  transformed += normal * 0.07 * k + vec3(0.0, 0.05 * k, 0.0); }',
      '{ float t = max(length(position) - uHeadR, 0.0) / uRmax, a = uSwing * t * t * 0.35, c = cos(a), s = sin(a);',   // the ends trail a little when she turns
      '  transformed.xz = mat2(c, -s, s, c) * transformed.xz; }'].join('\n'));
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', HAIR_F).replace('#include <clipping_planes_fragment>', [
      '#include <clipping_planes_fragment>',
      'float fr = sweepFront(), dy = vObj.y - fr;',
      'float nz = vn(vec3(vObj.x * 16.0, vObj.y * 1.6, vObj.z * 16.0)) * 0.75 + vn(vObj * 9.0) * 0.25;',   // streaks along the strands
      'float bandW = ' + SW.toFixed(2) + ';',
      'if (uDir > 0.0) { if (dy < (nz - 0.5) * 2.0 * bandW) discard; }',
      'else if (' + LAG.toFixed(2) + ' - dy < (nz - 0.5) * 2.0 * bandW) discard;',
      'float edge = uDir > 0.0 && uGrow < 0.999 ? exp(-pow((dy - (nz - 0.5) * 2.0 * bandW) / 0.07, 2.0)) : 0.0;',
      'float glint = edge * step(0.9, hh(floor(vObj * 55.0)));'].join('\n'));
  }
  // the hair's shadow is cut by the same line, so it can stay on through a change (it used to switch off and back on)
  function hairDepth(st) {
    var m = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, side: THREE.DoubleSide });
    m.onBeforeCompile = function (sh) { hairShader(sh, st); };
    return m;
  }
  function hairMaterial(src, st) {
    var map = src.map; if (map) { map.encoding = THREE.LinearEncoding; map.anisotropy = 8; map.needsUpdate = true; }
    var m = new THREE.MeshPhysicalMaterial({
      map: map, normalMap: src.normalMap, normalScale: src.normalScale, roughness: 0.46, metalness: 0, side: THREE.DoubleSide,
      sheen: 1, sheenRoughness: 0.32, sheenColor: lin('#b98a6a'), clearcoat: 0.25, clearcoatRoughness: 0.35, envMapIntensity: 0.75
    });
    m.onBeforeCompile = function (sh) {
      sh.uniforms.uCol = { value: colNow };
      hairShader(sh, st);
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <map_fragment>', [
          '#include <map_fragment>',
          'diffuseColor.rgb = uCol * pow(diffuseColor.r * 2.0, 1.3);'].join('\n'))
        .replace('#include <emissivemap_fragment>', [
          '#include <emissivemap_fragment>',
          'totalEmissiveRadiance += vec3(1.0, 0.8, 0.55) * (edge * 0.35 + glint * 1.6);'].join('\n'));
    };
    return m;
  }
  // every hairstyle is fetched quietly one after another once the doll is in, and handed to the GPU straight away,
  // so a tap in the game changes the hair at once instead of waiting for the download (user: «يتأخر بعد ما اضغط»)
  function warm(st) {
    if (st.warm) return; st.warm = true;
    st.mesh.traverse(function (o) { if (o.isMesh) ['map', 'normalMap'].forEach(function (k) { if (o.material[k]) renderer.initTexture(o.material[k]); }); });
    var vis = st.mesh.visible; st.mesh.visible = true; try { renderer.compile(scene, camera); } catch (e) {} st.mesh.visible = vis;
  }
  function preloadStyles() {
    var list = STYLES.slice(), k = 0;
    (function next() { if (k >= list.length) return; loadStyle(list[k++], function (st) { warm(st); setTimeout(next, 250); }); })();
  }
  function loadStyle(name, done) {
    var st = styles[name];
    if (st) { if (st.ready) done(st); else st.wait.push(done); return; }
    st = styles[name] = { name: name, ready: false, wait: [done], grow: { value: 0 }, dir: { value: 1 }, rmax: 1, grid: null, mesh: null };
    function go() {
      parse(window.SALON_HAIR[name], function (gltf) {
        gltf.scene.updateMatrixWorld(true);
        var grp = new THREE.Group(), grid = new Float32Array(GL * GA), p = new V3(), rmax = 0.01, yT = -9, yB = 9, cyl = new Float32Array(CNY * CNP);
        gltf.scene.traverse(function (o) {
          if (!o.isMesh) return;
          var pos = o.geometry.attributes.position;
          for (var k = 0; k < pos.count; k++) {
            p.fromBufferAttribute(pos, k).applyMatrix4(o.matrixWorld);
            var r = p.length(), c = cellOf(p), q = c[1] * GL + c[0];
            if (r > grid[q]) grid[q] = r;
            if (r - HEAD_R > rmax) rmax = r - HEAD_R;
            if (p.y > yT) yT = p.y; if (p.y < yB) yB = p.y;
            cylAdd(cyl, p);
          }
        });
        st.rmax = rmax; st.cyl = cyl;
        hairRange.value.set(Math.max(hairRange.value.x, yT), Math.min(hairRange.value.y, yB));   // one shared line for all styles, so old and new meet
        gltf.scene.traverse(function (o) { if (o.isMesh) { o.material = hairMaterial(o.material, st); o.customDepthMaterial = hairDepth(st); o.castShadow = o.receiveShadow = true; o.frustumCulled = false; } });
        // empty directions (the face, under the chin) fall back to the bare head
        for (var q = 0; q < grid.length; q++) if (grid[q] < HEAD_R) grid[q] = HEAD_R;
        st.grid = grid;
        grp.add(gltf.scene); grp.visible = false; model.add(grp); st.mesh = grp;
        st.ready = true; st.wait.forEach(function (f) { f(st); }); st.wait = [];
      });
    }
    if (window.SALON_HAIR && window.SALON_HAIR[name]) go();
    else {
      var s = document.createElement('script'); s.src = 'js/hair-' + name + '.js'; s.async = true;
      s.onload = function () { if (window.SALON_HAIR && window.SALON_HAIR[name]) go(); };
      s.onerror = function () { console.warn('hairstyle missing', name); };
      document.head.appendChild(s);
    }
  }
  // the outer surface of the hair (or the bare head) in a direction
  function surf(st, d, out) {
    out = out || new V3();
    var l = d.length() || 1, r = HEAD_R;
    if (st && st.grid) { var c = cellOf(d); r = st.grid[c[1] * GL + c[0]]; }
    return out.copy(d).multiplyScalar(r / l);
  }

  /* ---------- accessories: rebuilt on the surface of each hairstyle ---------- */
  var acc = {};
  function grp(name) { var g = new THREE.Group(), inner = new THREE.Group(); g.add(inner); g.scale.setScalar(0.001); g.visible = false; g.userData = { k: 0, on: 0, inner: inner }; model.add(g); acc[name] = g; return inner; }
  function clear(g) { while (g.children.length) g.remove(g.children[0]); }
  var tiaraIn = grp('tiara'), pearlsIn = grp('pearls'), flowersIn = grp('flowers'), veilIn = grp('veil'), bowIn = grp('bow');
  var sph = new THREE.SphereGeometry(1, 14, 10);
  var petalMat = new THREE.MeshPhysicalMaterial({ color: lin('#fff3ee'), roughness: 0.5, sheen: 1, sheenColor: lin('#ffc9d2') });
  var veilMat = new THREE.MeshPhysicalMaterial({ color: lin('#efe4d2'), roughness: 0.75, transparent: true, opacity: 0.9, side: THREE.DoubleSide, depthWrite: false, sheen: 0.5, sheenRoughness: 0.5, sheenColor: lin('#ffffff'), envMapIntensity: 0.6 });
  (function () { // the veil's picture (alpha only): sheer tulle with soft gathers, and a lace border of leaves and little flowers along the hem
    var c = document.createElement('canvas'), S = 1024; c.width = c.height = S; var g = c.getContext('2d'), r = rng(5), k, x, y;
    g.fillStyle = 'rgb(62,62,62)'; g.fillRect(0, 0, S, S);
    for (k = 0; k < 240; k++) { x = r() * S; g.strokeStyle = 'rgba(255,255,255,' + (0.02 + r() * 0.045) + ')'; g.lineWidth = 2 + r() * 12; g.beginPath(); g.moveTo(x, 0); g.lineTo(x + (r() - 0.5) * 24, S); g.stroke(); }   // light caught in the folds
    var base = S - 120;   // the lace is drawn big and solid so it reads at a distance
    function vine(x) { return base - 36 * Math.sin(x / S * Math.PI * 10); }
    function leaf(x, y, a, s) { g.save(); g.translate(x, y); g.rotate(a); g.beginPath(); g.moveTo(0, 0); g.quadraticCurveTo(s * 0.55, -s * 0.6, 0, -s * 1.6); g.quadraticCurveTo(-s * 0.55, -s * 0.6, 0, 0); g.fill(); g.restore(); }
    function flower(x, y, s) { for (var p = 0; p < 5; p++) { var a = p * 1.2566 - 1.57; g.beginPath(); g.ellipse(x + Math.cos(a) * s * 0.72, y + Math.sin(a) * s * 0.72, s * 0.6, s * 0.42, a, 0, 6.283); g.fill(); } g.fillStyle = 'rgb(150,150,150)'; g.beginPath(); g.arc(x, y, s * 0.28, 0, 6.283); g.fill(); g.fillStyle = '#fff'; }
    g.fillStyle = '#fff'; g.strokeStyle = '#fff'; g.lineWidth = 5; g.beginPath();
    for (x = 0; x <= S; x += 4) { y = vine(x); if (x) g.lineTo(x, y); else g.moveTo(x, y); }
    g.stroke();
    for (x = 10, k = 0; x < S; x += 26, k++) leaf(x, vine(x), (k % 2 ? 1 : -1) * (0.7 + r() * 0.5), 15 + r() * 7);   // small leaves along the vine
    for (k = 0; k < 5; k++) {   // sprays: a flower in a fan of leaves, larger towards the middle of each repeat
      var cx = (k + 0.5) / 5 * S, cy = vine(cx) - 12, big = k % 2 ? 1.45 : 1.85;
      for (var q = 0; q < 9; q++) { var a = (q / 8 - 0.5) * 2.8; leaf(cx + Math.sin(a) * 14 * big, cy - Math.cos(a) * 10 * big, a, (13 + r() * 7) * big); }
      flower(cx, cy, 15 * big); flower(cx - 44 * big, cy + 14, 8 * big); flower(cx + 44 * big, cy + 14, 8 * big);
      for (q = 0; q < 10; q++) { g.beginPath(); g.arc(cx + (r() - 0.5) * 190, cy - 50 - r() * 60, 3.5 + r() * 2.5, 0, 6.283); g.fill(); }   // seed pearls of the lace
    }
    g.fillRect(0, S - 10, S, 10);   // the bound hem
    var t = new THREE.CanvasTexture(c); t.anisotropy = 8; veilMat.alphaMap = t;
  })();
  // the veil's shape is rebuilt for each hairstyle: gathered at the back of the crown, it lies over the hair and falls to mid back
  var VW = 56, VH = 44, veilGeo = new THREE.PlaneGeometry(1, 1, VW, VH), veilMesh = new THREE.Mesh(veilGeo, veilMat), combIn = new THREE.Group();
  veilMesh.renderOrder = 3; veilMesh.frustumCulled = false; veilIn.add(veilMesh); veilIn.add(combIn);
  function buildVeil(st) {
    var p = veilGeo.attributes.position, top = surf(st, dirOf(0, 0.8)), yTop = top.y + 0.02, yHem = -3.25, hc = st && st.cyl;
    var prev = new Float32Array(VW + 1), need = new Float32Array(VW + 1), tmp = new Float32Array(VW + 1), r0 = Math.hypot(top.x, top.z) + 0.03;
    for (var row = 0; row <= VH; row++) {
      var t = row / VH, y = yTop + (yHem - yTop) * Math.pow(t, 0.8), A = 0.3 + 0.92 * Math.pow(t, 0.65), c;
      for (c = 0; c <= VW; c++) { var ph = (c / VW - 0.5) * 2 * A; need[c] = Math.max(cylR(hc, y, ph), cylR(dollCyl, y, ph)) + 0.04; }
      for (var pass = 0; pass < 3; pass++) {   // smooth across, so a ponytail makes a soft tent, not a spike
        for (c = 0; c <= VW; c++) tmp[c] = 0.25 * need[Math.max(0, c - 1)] + 0.5 * need[c] + 0.25 * need[Math.min(VW, c + 1)];
        need.set(tmp);
      }
      for (c = 0; c <= VW; c++) {
        var u = c / VW - 0.5, phi = u * 2 * A, R = row === 0 ? Math.max(need[c], r0) : Math.max(need[c], prev[c]);   // tulle hangs: once out, it does not tuck back in
        prev[c] = R;
        var fold = (0.006 + 0.045 * sstep(0.05, 0.6, t)) * Math.sin(u * Math.PI * 2 * 9 + t * 1.5), Rf = R + 0.2 * t * t + fold;
        p.setXYZ(row * (VW + 1) + c, Math.sin(phi) * Rf, y, -Math.cos(phi) * Rf);
      }
    }
    p.needsUpdate = true; veilGeo.computeVertexNormals(); veilGeo.computeBoundingSphere();
    clear(combIn);   // a little comb of pearls where the tulle is gathered
    for (var k = 0; k <= 8; k++) { var d = dirOf((k / 8 - 0.5) * 0.62, 0.8), m = new THREE.Mesh(sph, pearl); m.scale.setScalar(k % 2 ? 0.026 : 0.034); surf(st, d, m.position).addScaledVector(d, 0.03); combIn.add(m); }
  }
  (function () { // bow
    var satin = new THREE.MeshPhysicalMaterial({ color: lin('#e9a8a0'), roughness: 0.4, sheen: 1, sheenColor: lin('#fff0ea'), clearcoat: 0.3 }), tor = new THREE.TorusGeometry(0.15, 0.06, 10, 20);
    [-1, 1].forEach(function (s) {
      var l = new THREE.Mesh(tor, satin); l.scale.set(1, 0.62, 0.55); l.position.x = s * 0.19; l.rotation.z = s * 0.25; bowIn.add(l);
      var t = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.5, 0.025), satin); t.position.set(s * 0.1, -0.3, 0); t.rotation.z = s * 0.3; bowIn.add(t);
    });
    var k = new THREE.Mesh(new THREE.SphereGeometry(0.075, 14, 10), satin); k.scale.z = 0.7; bowIn.add(k);
  })();
  /* the tiara: a Meshy model (3d-doll/tiara), loaded when first needed and bent along a band over each hairstyle */
  var accSrc = {}, accWait = {};
  function loadAcc(name, done) {
    if (accSrc[name]) return done && done(accSrc[name]);
    if (done) (accWait[name] = accWait[name] || []).push(done);
    if (accWait[name] && accWait[name].started) return;
    (accWait[name] = accWait[name] || []).started = true;
    function go() {
      parse(window.SALON_ACC[name], function (gltf) {
        var mesh = null; gltf.scene.traverse(function (o) { if (o.isMesh && !mesh) mesh = o; });
        if (!mesh) return;
        accSrc[name] = mesh; (accWait[name] || []).forEach(function (f) { f(mesh); }); accWait[name] = [];
      });
    }
    if (window.SALON_ACC && window.SALON_ACC[name]) go();
    else { var sc = document.createElement('script'); sc.src = 'js/acc-' + name + '.js'; sc.async = true; sc.onload = function () { if (window.SALON_ACC && window.SALON_ACC[name]) go(); }; document.head.appendChild(sc); }
  }
  // Each vertex of the tiara is described by where it is along the band (0..1), its height above the band and how far
  // out from the band it sits; on a hairstyle the band follows the hair surface and the rest is rebuilt around it.
  var TIA = null, TPATH = 160, TLIFT = 0.025;
  function prepTiara(mesh) {
    var pos = mesh.geometry.attributes.position, n = pos.count, NB = 120, k, b, x, y, z;
    var th = new Float32Array(n), rh = new Float32Array(n), yMin = new Float32Array(NB).fill(1e9), thMax = 0;
    for (k = 0; k < n; k++) { x = pos.getX(k); y = pos.getY(k); z = pos.getZ(k); th[k] = Math.atan2(x, z); rh[k] = Math.hypot(x, z); if (Math.abs(th[k]) > thMax) thMax = Math.abs(th[k]); }
    function bk(t) { return clamp(Math.floor((t / thMax + 1) / 2 * NB), 0, NB - 1); }
    for (k = 0; k < n; k++) { b = bk(th[k]); if (pos.getY(k) < yMin[b]) yMin[b] = pos.getY(k); }
    var Rs = new Float32Array(NB), Rn = new Float32Array(NB);
    for (k = 0; k < n; k++) { b = bk(th[k]); if (pos.getY(k) < yMin[b] + 0.05) { Rs[b] += rh[k]; Rn[b]++; } }
    var R = new Float32Array(NB), Y = new Float32Array(NB);
    for (b = 0; b < NB; b++) { var j = b, d = 0; while (Rn[j] === 0 && d < NB) { d++; j = clamp(b + (d % 2 ? -1 : 1) * Math.ceil(d / 2), 0, NB - 1); } R[b] = Rs[j] / Math.max(1, Rn[j]); Y[b] = yMin[j] < 1e8 ? yMin[j] : 0; }
    for (var it = 0; it < 4; it++) for (b = 1; b < NB - 1; b++) { R[b] = (R[b - 1] + 2 * R[b] + R[b + 1]) / 4; Y[b] = (Y[b - 1] + 2 * Y[b] + Y[b + 1]) / 4; }
    var cum = new Float32Array(NB + 1), dth = 2 * thMax / NB; for (b = 0; b < NB; b++) cum[b + 1] = cum[b] + R[b] * dth;
    var L = cum[NB], P = new Float32Array(n * 3);
    for (k = 0; k < n; k++) {
      var f = (th[k] / thMax + 1) / 2 * NB - 0.5, b0 = clamp(Math.floor(f), 0, NB - 1), b1 = Math.min(NB - 1, b0 + 1), w = clamp(f - b0, 0, 1);
      var fu = clamp((th[k] / thMax + 1) / 2 * NB, 0, NB), u0 = Math.floor(Math.min(fu, NB - 1e-4));
      P[k * 3] = (cum[u0] + (fu - u0) * R[u0] * dth) / L;   // along the band
      P[k * 3 + 1] = pos.getY(k) - (Y[b0] * (1 - w) + Y[b1] * w);   // height above it
      P[k * 3 + 2] = rh[k] - (R[b0] * (1 - w) + R[b1] * w);   // out from it
    }
    var m = mesh.material, mat = new THREE.MeshPhysicalMaterial({
      map: m.map, normalMap: m.normalMap, roughnessMap: m.roughnessMap, metalnessMap: m.metalnessMap, metalness: m.metalnessMap ? 1 : 0.9, roughness: m.roughnessMap ? 1 : 0.2,
      flatShading: true, envMapIntensity: 1.7, clearcoat: 1, clearcoatRoughness: 0.05, iridescence: 0.35, iridescenceIOR: 1.6, side: THREE.DoubleSide
    });
    var geo = mesh.geometry.clone(); geo.deleteAttribute('normal');
    var out = new THREE.Mesh(geo, mat); out.frustumCulled = false; out.castShadow = true;
    TIA = { P: P, L: L, mesh: out, n: n };
  }
  // the band's path: over the head from temple to temple, a little behind the hairline
  var TAMAX = 1.45;
  function tiaraPath(st) {
    var pts = [], dirs = [], cum = [0], d, p;
    for (var i = 0; i < TPATH; i++) {
      var a = (i / (TPATH - 1) - 0.5) * 2 * TAMAX; d = new V3(Math.sin(a) * 0.93, Math.cos(a) * 0.72 + 0.1, 0.5).normalize();
      p = surf(st, d).addScaledVector(d, TLIFT); pts.push(p); dirs.push(d);
      if (i) cum.push(cum[i - 1] + p.distanceTo(pts[i - 1]));
    }
    return { pts: pts, dirs: dirs, cum: cum };
  }
  var tiaraScale = 0;
  function placeTiara(st) {
    clear(tiaraIn); if (!TIA) return;
    if (!tiaraScale) { var bp = tiaraPath(null); tiaraScale = bp.cum[TPATH - 1] / TIA.L; }   // sized so its ends reach the temples of the bare head
    var path = tiaraPath(st), Lp = path.cum[TPATH - 1], len = TIA.L * tiaraScale, s = tiaraScale;
    // a frame at each path point: along the band, the crystals' upward direction, and outwards
    var H = [], O = [], t = new V3(), nn = new V3();
    for (var i = 0; i < TPATH; i++) {
      var d = path.dirs[i]; t.subVectors(path.pts[Math.min(TPATH - 1, i + 1)], path.pts[Math.max(0, i - 1)]).normalize();
      nn.crossVectors(d, t).normalize();
      var h = d.clone().multiplyScalar(0.55).addScaledVector(nn, 0.8).normalize(); H.push(h);
      O.push(d.clone().addScaledVector(h, -d.dot(h)).normalize());
    }
    var pos = TIA.mesh.geometry.attributes.position, P = TIA.P, q = new V3(), j = 0;
    for (var k = 0; k < TIA.n; k++) {
      var sp = (Lp - len) / 2 + P[k * 3] * len;   // centred on the band, its own length kept
      while (j > 0 && path.cum[j] > sp) j--; while (j < TPATH - 2 && path.cum[j + 1] < sp) j++;
      var w = clamp((sp - path.cum[j]) / Math.max(1e-6, path.cum[j + 1] - path.cum[j]), 0, 1);
      q.copy(path.pts[j]).lerp(path.pts[j + 1], w);
      var hx = H[j].x + (H[j + 1].x - H[j].x) * w, hy = H[j].y + (H[j + 1].y - H[j].y) * w, hz = H[j].z + (H[j + 1].z - H[j].z) * w;
      var ox = O[j].x + (O[j + 1].x - O[j].x) * w, oy = O[j].y + (O[j + 1].y - O[j].y) * w, oz = O[j].z + (O[j + 1].z - O[j].z) * w;
      var hh = P[k * 3 + 1] * s * 1.3, rr = P[k * 3 + 2] * s * 1.3;   // crystals a little taller than the model, so they read from the game's distance
      pos.setXYZ(k, q.x + hx * hh + ox * rr, q.y + hy * hh + oy * rr, q.z + hz * hh + oz * rr);
    }
    pos.needsUpdate = true; TIA.mesh.geometry.computeBoundingSphere(); tiaraIn.add(TIA.mesh);
  }
  var mFace = new THREE.Matrix4(), ORIGIN = new V3();
  function face(o, d) { mFace.lookAt(d, ORIGIN, UP); o.quaternion.setFromRotationMatrix(mFace); }   // turns a part to face outwards along d, upright (in the doll's own space)
  function placeAcc(st) {
    var r = rng(9), k, d, p;
    placeTiara(st);
    clear(pearlsIn); clear(flowersIn);   // pearls and flowers scattered over the back of the hair
    for (k = 0; k < 16; k++) {
      d = dirOf((r() - 0.5) * 2.2, -0.15 + r() * 0.75); p = surf(st, d);
      var m = new THREE.Mesh(sph, pearl); m.scale.setScalar(0.045 + 0.03 * r()); m.position.copy(p).addScaledVector(d, 0.03); pearlsIn.add(m);
      if (k % 2 === 0) {
        var fl = new THREE.Group(), sc = 0.8 + 0.5 * r();
        for (var q = 0; q < 5; q++) { var pt = new THREE.Mesh(sph, petalMat); pt.scale.set(0.07, 0.05, 0.022); pt.position.set(Math.cos(q * 1.2566) * 0.065, Math.sin(q * 1.2566) * 0.065, 0); pt.rotation.z = q * 1.2566; fl.add(pt); }
        var ce = new THREE.Mesh(sph, gold); ce.scale.setScalar(0.026); ce.position.z = 0.015; fl.add(ce);
        fl.scale.setScalar(sc); fl.position.copy(p).addScaledVector(d, 0.025); face(fl, d); flowersIn.add(fl);
      }
    }
    d = dirOf(0, 0.32, va); surf(st, d, bowIn.position).addScaledVector(d, 0.06); face(bowIn, d);
    buildVeil(st);
  }
  placeAcc(null);

  /* ---------- look: style, colour, accessories ---------- */
  var COLORS = { black: '#1c1413', dark: '#2f1b13', brown: '#5a341f', caramel: '#9a6533', blonde: '#c9a063', copper: '#8f3d1f', rose: '#c9788a' };
  var look = { style: 'bald', color: 'brown', acc: [] }, shown = null, want = 'bald', frozen = false;
  var swingU = { value: 0 };
  function needTiara() { loadAcc('tiara', function (m) { if (!TIA) { prepTiara(m); placeAcc(shown); kick(); } }); }
  function setLook(l) {
    look = { style: STYLES.indexOf(l.style) > -1 ? l.style : 'bald', color: l.color, acc: (l.acc || []).slice() };
    colTarget.copy(lin(COLORS[l.color] || COLORS.brown));
    if (want !== look.style) { want = look.style; if (want !== 'bald') loadStyle(want, function () { kick(); }); }
    if (look.acc.indexOf('tiara') > -1) needTiara();
    kick();
  }
  // The new style sweeps on from the crown down while the old one goes in the same sweep, a little behind,
  // so the two overlap at the line and the scalp never shows.
  var IN = 0.9, leaving = [], firstHair = true;
  function stepHair(dt) {
    if (frozen) return;
    var target = want !== 'bald' && styles[want] && styles[want].ready ? styles[want] : null;
    if (want === 'bald' && shown) { shown.dir.value = -1; leaving.push(shown); shown = null; }
    if (target && shown !== target) {   // swap only once the new style has loaded, so the old one stays on meanwhile
      if (shown) { shown.dir.value = -1; leaving.push(shown); }
      var back = leaving.indexOf(target); if (back > -1) leaving.splice(back, 1);
      shown = target; shown.dir.value = 1; shown.mesh.visible = true; placeAcc(shown);
      if (firstHair || reduce) { shown.t = 1; firstHair = false; } else if (back < 0) shown.t = 0;
    }
    if (shown && shown.t < 1) shown.t = reduce ? 1 : Math.min(1, shown.t + dt / IN);
    if (shown) shown.grow.value = ease(shown.t);
    leaving = leaving.filter(function (st) {
      st.t = reduce || !shown ? Math.max(0, st.t - dt / (reduce ? 1e-3 : IN * 0.55)) : Math.min(st.t, 1 - shown.t);
      st.grow.value = ease(st.t);
      if (st.t <= 0) { st.mesh.visible = false; return false; }
      return true;
    });
    // the doll first appears with her hair already on (or after a few seconds if the hair is slow to arrive)
    if (!model.visible && dollReady && (want === 'bald' || shown || time > 6)) model.visible = true;
  }
  function accOn(name) { return shown && shown.name === want && shown.t > 0.75 && look.acc.indexOf(name) > -1 ? 1 : 0; }

  /* ---------- dust ---------- */
  var DN = small ? 90 : 160, dGeo = new THREE.BufferGeometry(), dPos = new Float32Array(DN * 3), dr = rng(3);
  for (i = 0; i < DN; i++) { dPos[i * 3] = (dr() - 0.5) * 9; dPos[i * 3 + 1] = (dr() - 0.5) * 9 - 1; dPos[i * 3 + 2] = (dr() - 0.5) * 5 - 1; }
  dGeo.setAttribute('position', new THREE.BufferAttribute(dPos, 3));
  var dust = new THREE.Points(dGeo, new THREE.PointsMaterial({ color: 0xf6e3bf, size: 0.035, transparent: true, opacity: 0.7, depthWrite: false, blending: THREE.AdditiveBlending }));
  scene.add(dust);

  /* ---------- camera views and dragging ---------- */
  var view = { yaw: 0.5, pitch: 0.05, dist: 11, x: 0, y: 0.6 }, vt = { yaw: 0.5, pitch: 0.05, dist: 11, x: 0, y: 0.6 };
  var drag = { yaw: 0, vel: 0, on: false, x: 0 }, sway = 0.5, swing = 0, lastYaw = 0;
  var TURN = -2 * Math.PI * Math.log(0.93);   // a flick of this speed glides exactly one full turn and stops facing front again
  function setView(v, swayAmt) { vt = v; sway = swayAmt == null ? 0.5 : swayAmt; }
  function resize() {
    var w = canvas.clientWidth, h = canvas.clientHeight; if (!w || !h) return;
    renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix();
  }
  window.addEventListener('resize', resize); resize();
  Array.prototype.forEach.call(document.querySelectorAll('[data-spin]'), function (el) {
    el.addEventListener('pointerdown', function (e) { if (e.target.closest('a, button, input, .panel')) return; drag.on = true; drag.x = e.clientX; drag.vel = 0; });
    el.addEventListener('pointermove', function (e) { if (!drag.on) return; var dx = e.clientX - drag.x; drag.x = e.clientX; drag.yaw += dx * 0.011; drag.vel = dx * 0.011; });
  });
  ['pointerup', 'pointercancel'].forEach(function (n) { window.addEventListener(n, function () { drag.on = false; }); });

  // if the device cannot keep up, drop the shadows and render fewer pixels
  var HQ = /[?&]hq=1/.test(location.search), perf = { n: 0, t: 0, done: HQ };
  function lowQ() {
    renderer.shadowMap.enabled = false; key.castShadow = false; dollMats.forEach(function (m) { m.needsUpdate = true; });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.25)); resize();
  }

  /* ---------- frame ---------- */
  var visible = true, last = 0, time = 0, running = false, onFrame = null;
  function frame(now) {
    running = false;
    var raw = (now - last) / 1000 || 0.016, dt = Math.min(0.05, raw); last = now; time += dt;
    if (!perf.done && dollReady && time > 1.2) { perf.n++; perf.t += raw; if (perf.n === 30) { perf.done = true; if (perf.t / 30 > 0.034) lowQ(); } }
    stepHair(dt);
    var kk = 1 - Math.exp(-dt * 5); colNow.lerp(colTarget, kk);
    for (var k in acc) { var g = acc[k], u = g.userData; u.on = accOn(k); u.k += (u.on - u.k) * Math.min(1, kk * 1.4); g.visible = u.k > 0.01; g.scale.setScalar(Math.max(0.001, u.k < 0.5 ? u.k * 2.2 : 1.1 - (u.k - 0.5) * 0.2)); }
    veilMat.opacity = 0.9 * acc.veil.userData.k;
    if (!drag.on) { drag.yaw += drag.vel * dt * 60; drag.vel *= Math.pow(0.93, dt * 60); }
    var e = 1 - Math.exp(-dt * 3.6); view.yaw += (vt.yaw - view.yaw) * e; view.pitch += (vt.pitch - view.pitch) * e; view.dist += (vt.dist - view.dist) * e; view.x += (vt.x - view.x) * e; view.y += (vt.y - view.y) * e;
    var yaw = view.yaw + drag.yaw + (reduce ? 0 : Math.sin(time * 0.45) * sway);
    model.rotation.set(view.pitch, yaw, 0); rig.position.set(view.x, view.y, 0); key.position.set(view.x + 3, view.y + 5, 6); key.target.position.set(view.x, view.y - 1.2, 0);
    camera.position.set(0, -0.6, view.dist); camera.lookAt(0, -0.6, 0);
    var w = clamp((yaw - lastYaw) / dt, -4, 4); lastYaw = yaw; swing += (clamp(-w * 0.16, -0.55, 0.55) - swing) * Math.min(1, dt * 6);
    swingU.value = swing; acc.veil.rotation.y = swing * 0.5;
    dust.rotation.y = time * 0.03; dust.position.y = Math.sin(time * 0.2) * 0.2;
    renderer.render(scene, camera);
    if (onFrame) onFrame();
    if (visible && !document.hidden) kick();
  }
  function kick() { if (!running) { running = true; requestAnimationFrame(frame); } }
  document.addEventListener('visibilitychange', kick);

  /* ---------- the page drives the model: each marked section has a look and a camera view ---------- */
  // the page shows her with the wavy style (user request); the game starts from it too
  var PAGE_STYLE = STYLES.indexOf('waves') > -1 ? 'waves' : (STYLES[0] || 'bald');
  var game = { style: PAGE_STYLE, color: 'brown', acc: 'none' }, gameTurn = 0;   // gameTurn: set by the turn arrows
  function gameLook() { return { style: game.style, color: game.color, acc: game.acc === 'none' ? [] : [game.acc] }; }
  function page() { return { style: PAGE_STYLE, color: 'brown', acc: [] }; }
  var LOOKS = {
    hero: page,
    bride: page,
    party: page,
    course: page,
    game: gameLook,
    end: page
  };
  function viewFor(name) {
    var f = en() ? -1 : 1, side = -f * 2.35, m = small;
    if (name === 'hero') return m ? fitHero(f) : [{ yaw: 0.5 * f, pitch: 0.04, dist: 13.5, x: side, y: 0.95 }, 0.42];
    if (name === 'bride') return [{ yaw: 0.6 * f, pitch: 0.05, dist: m ? 16 : 13.5, x: m ? 0 : side, y: m ? 1.6 : 0.95 }, 0.4];
    if (name === 'party') return [{ yaw: 0.45 * f, pitch: 0.04, dist: m ? 16 : 13.5, x: m ? 0 : side, y: m ? 1.75 : 0.95 }, 0.45];
    if (name === 'course') return fitCourse(f);
    if (name === 'game') return m ? fitAbovePanel(f) : [{ yaw: 0.3 * f + gameTurn, pitch: 0.05, dist: 13.5, x: side, y: 0.95 }, 0.12];
    return [{ yaw: -0.7 * f, pitch: 0.03, dist: m ? 19 : 22, x: m ? 0 : -side * 2.45, y: m ? 2.9 : -1.9 }, 0.5];
  }
  // phones, hero: hair and face fully in view between the top bar and the name, the text starts at her shoulders (user, 2026-12-12)
  function offIn(el, anc) { var y = 0; while (el && el !== anc) { y += el.offsetTop; el = el.offsetParent; } return y; }
  function fitHero(f) {
    var vh = canvas.clientHeight || window.innerHeight, vw = canvas.clientWidth || window.innerWidth, hero = document.querySelector('.hero'), h1 = document.querySelector('.hero h1');
    var top = 58, bottom = h1 && hero ? offIn(h1, hero) + 14 : vh * 0.62, tanH = Math.tan(camera.fov * Math.PI / 360);
    var TOP = 1.6, CHEST = -2.5, HW = 4.2;   // hair top, where the long hair ends, hair width
    var sc = Math.min(Math.max(140, bottom - top) / (TOP - CHEST), (vw - 16) / HW), dist = vh / (2 * sc * tanH);
    if (hero && h1) hero.style.setProperty('--fade', Math.round(clamp(top + (TOP + 2.9) * sc - (bottom - 14), -220, -60)) + 'px');   // the shading starts under her dress, so the stand fades out
    return [{ yaw: 0.5 * f, pitch: 0.04, dist: dist, x: 0, y: (vh / 2 - top) / sc - TOP - 0.6 }, 0.42];
  }
  // courses: the whole doll facing the screen, in the space above the card
  function fitCourse(f) {
    var vh = canvas.clientHeight || window.innerHeight, vw = canvas.clientWidth || window.innerWidth, sec = document.getElementById('courses'), card = sec && sec.querySelector('.course-card');
    var top = 34, bottom = card ? offIn(card, sec) - 12 : vh * 0.5, F = Math.max(140, bottom - top), tanH = Math.tan(camera.fov * Math.PI / 360);
    var TOP = 1.6, BOT = (D.floor || -4.22) - 0.06, sc = Math.min(F / (TOP - BOT), (vw - 16) / 4.2), extra = (F - (TOP - BOT) * sc) / 2;
    return [{ yaw: 0.2 * f, pitch: 0.04, dist: vh / (2 * sc * tanH), x: 0, y: (vh / 2 - top - extra) / sc - TOP - 0.6 }, 0.3];
  }
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(function () { if (active === 'hero') apply('hero', true); });
  // the courses card changes height when its picture loads or is missing, so fit the doll again then
  if (window.ResizeObserver) { var cc = document.querySelector('.course-card'); if (cc) new ResizeObserver(function () { if (active === 'course') apply('course', true); }).observe(cc); }
  // phones: the whole doll (hair to stand) fits between the title row and the sheet (in the challenge, its round, timer and wants)
  function fitAbovePanel(f) {
    var vh = canvas.clientHeight || window.innerHeight, gt = document.querySelector('.g-top'), ms = document.getElementById('g-mission'), pn = document.getElementById('g-panel');
    var top = gt ? gt.offsetTop + gt.offsetHeight + 4 : 18, bottom = ms && !ms.hidden ? ms.offsetTop - 6 : pn ? pn.offsetTop - 8 : vh * 0.55, F = Math.max(150, bottom - top);
    var TOP = 1.6, BOT = (D.floor || -4.22) - 0.06, tanH = Math.tan(camera.fov * Math.PI / 360), dist = (TOP - BOT) * vh / (F * 2 * tanH) * 1.02;   // TOP: tallest hairstyle (ponytail), BOT: under the stand
    var Hw = 2 * dist * tanH, off = (vh / 2 - (top + F / 2)) * Hw / vh;
    return [{ yaw: 0.3 * f + gameTurn, pitch: 0.02, dist: dist, x: 0, y: -0.6 + off - (TOP + BOT) / 2 }, 0.12];
  }
  var marks = Array.prototype.slice.call(document.querySelectorAll('[data-look]')), active = '';
  function apply(name, force) {
    if (name === active && !force) return; active = name; if (name === 'game') needTiara();
    setLook(LOOKS[name]()); var v = viewFor(name); setView(v[0], v[1]);
    if (name !== 'game') { view.yaw += drag.yaw * 0.8; drag.yaw *= 0.2; }
  }
  function onScroll() {
    var mid = window.innerHeight * 0.5, best = null, bd = 1e9, any = false;
    marks.forEach(function (el) {
      var r = el.getBoundingClientRect(); if (r.bottom > 0 && r.top < window.innerHeight) any = true;
      var d = r.top <= mid && r.bottom >= mid ? 0 : Math.min(Math.abs(r.top - mid), Math.abs(r.bottom - mid));
      if (d < bd) { bd = d; best = el; }
    });
    if (any !== visible) { visible = any; if (any) kick(); }
    if (best && any) apply(best.getAttribute('data-look'));
    // between doll sections (work, booking, steps) she is hidden, so put her in place for the next one now: no flying in when it arrives
    if (best && !any && best.getAttribute('data-look') !== active) { apply(best.getAttribute('data-look')); if (dbg) dbg.settle(); }
    // game controls (turn arrows, no booking bar) only while the salon itself fills the middle of the screen, not in the sections after it
    root.classList.toggle('at-game', !!(any && best && bd < 40 && best.getAttribute('data-look') === 'game'));
  }
  window.addEventListener('scroll', onScroll, { passive: true }); window.addEventListener('resize', function () { small = window.matchMedia('(max-width: 899px)').matches; apply(active, true); });
  apply('hero'); view = JSON.parse(JSON.stringify(vt)); onScroll(); kick();
  root.classList.add('has-3d');
  var dbg = window.SalonDebug = {
    settle: function () { frozen = false; view = JSON.parse(JSON.stringify(vt)); colNow.copy(colTarget); for (var n = 0; n < 200; n++) stepHair(0.05); if (shown && shown.name === want) { shown.t = 1; shown.grow.value = 1; } leaving.forEach(function (st) { st.t = 0; st.grow.value = 0; st.mesh.visible = false; }); leaving = []; for (var k in acc) { acc[k].userData.on = accOn(k); acc[k].userData.k = acc[k].userData.on; } },
    ready: function () { return dollReady && (want === 'bald' || (shown && shown.name === want)); },
    game: game, apply: apply, cam: function (v) { vt = v; view = JSON.parse(JSON.stringify(v)); sway = 0; drag.yaw = drag.vel = 0; },
    snap: function (w, h, v) {
      var pr = renderer.getPixelRatio(); renderer.setPixelRatio(1); renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix();
      model.rotation.set(v.pitch, v.yaw, 0); rig.position.set(v.x, v.y, 0); camera.position.set(0, -0.6, v.dist); camera.lookAt(0, -0.6, 0);
      // part 'hair': only the hair, in neutral grey, the doll hides what is behind her but draws nothing; part 'doll': only the doll
      var part = v.part, keep = colNow.clone();
      if (part === 'hair') { dollMats.forEach(function (m) { m.colorWrite = false; }); colNow.copy(lin('#ffffff')); }
      if (part === 'doll' && shown) shown.mesh.visible = false;
      dust.visible = false; renderer.render(scene, camera); var url = canvas.toDataURL(v.type || 'image/png', 0.9); dust.visible = true;
      dollMats.forEach(function (m) { m.colorWrite = true; }); colNow.copy(keep); if (shown) shown.mesh.visible = true;
      renderer.setPixelRatio(pr); resize(); return url;
    },
    stepTo: function (v) { frozen = false; for (var n = 0; n < 500 && shown && shown.t < v; n++) stepHair(0.01); frozen = true; },
    grow: function (v) { if (shown) { frozen = true; shown.grow.value = v; } },
    state: function () { return { active: active, look: look, shown: shown && shown.name, want: want, grow: shown ? shown.grow.value : 0 }; },
    range: function () { return [hairRange.value.x, hairRange.value.y, D.floor]; },
    view: function () { return { vt: vt, view: view, small: small }; }
  };

  /* ---------- the game ---------- */
  var el = function (id) { return document.getElementById(id); };
  var panel = el('g-panel'); if (!panel) return;
  var ALL_STYLES = [['waves', 'ويفي هوليوود', 'Hollywood waves'], ['straight', 'سشوار ناعم', 'Sleek blow-dry'], ['curly', 'كيرلي', 'Curls'], ['bunHigh', 'شنيون عالي', 'High chignon'], ['bunLow', 'شنيون منخفض', 'Low chignon'], ['pony', 'ذيل حصان', 'Ponytail'], ['halfup', 'نص رفعة', 'Half-up']];
  var SETS = {
    style: ALL_STYLES.filter(function (s) { return STYLES.indexOf(s[0]) > -1; }),   // only the styles that have a model so far
    color: [['black', 'أسود', 'Black'], ['dark', 'بني غامق', 'Dark brown'], ['brown', 'بني', 'Brown'], ['caramel', 'عسلي', 'Caramel'], ['blonde', 'أشقر', 'Blonde'], ['copper', 'نحاسي', 'Copper'], ['rose', 'وردي', 'Rose']],
    acc: [['none', 'بدون', 'None'], ['tiara', 'تاج', 'Tiara'], ['pearls', 'لولو', 'Pearls'], ['flowers', 'ورد', 'Flowers'], ['veil', 'طرحة', 'Veil'], ['bow', 'فيونكة', 'Bow']]
  };
  // line drawings for the accessories
  var SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">';
  var ICONS = {
    none: '<circle cx="12" cy="12" r="7.5"/><path d="M6.8 17.2L17.2 6.8"/>',
    tiara: '<path d="M4 17.5h16M5 17.5L4 9l4.4 3.6L12 6l3.6 6.6L20 9l-1 8.5"/><circle cx="12" cy="4.6" r="1.1"/><circle cx="4" cy="7.8" r="1"/><circle cx="20" cy="7.8" r="1"/>',
    pearls: '<path d="M4 7c2 7 14 7 16 0" opacity=".45"/><circle cx="5.2" cy="10" r="1.7"/><circle cx="8.6" cy="13" r="1.9"/><circle cx="12" cy="14" r="2.1"/><circle cx="15.4" cy="13" r="1.9"/><circle cx="18.8" cy="10" r="1.7"/>',
    flowers: '<circle cx="12" cy="12" r="2"/><path d="M12 10c-1.6-2.6-1.6-5 0-6 1.6 1 1.6 3.4 0 6zM14 12c2.6-1.6 5-1.6 6 0-1 1.6-3.4 1.6-6 0zM12 14c1.6 2.6 1.6 5 0 6-1.6-1-1.6-3.4 0-6zM10 12c-2.6 1.6-5 1.6-6 0 1-1.6 3.4-1.6 6 0z"/>',
    veil: '<path d="M10 4.5h4M12 4.5c-2.6 3.4-5.6 8.6-7 15h14c-1.4-6.4-4.4-11.6-7-15z"/><path d="M9.6 9.5L8 19.5M14.4 9.5l1.6 10M12 8v11.5" opacity=".5"/><path d="M5.6 17.2c1.2.9 2.2.9 3.2 0 1 .9 2.2.9 3.2 0 1 .9 2.2.9 3.2 0 1 .9 2.2.9 3.2 0"/>',
    bow: '<path d="M12 12c-2.4-3.4-6.8-5-7.8-3.2S5.4 15 12 12zM12 12c2.4-3.4 6.8-5 7.8-3.2S18.6 15 12 12zM12 12l-3.2 7.4M12 12l3.2 7.4"/><circle cx="12" cy="12" r="1.3"/>'
  };
  var FIRST = SETS.style.length ? SETS.style[0][0] : 'bald';
  function nameOf(set, id) { var r = SETS[set].filter(function (x) { return x[0] === id; })[0]; return r ? (en() ? r[2] : r[1]) : ''; }
  var tab = 'style', opts = el('g-opts'), mission = el('g-mission'), ask = el('g-ask'), bar = el('g-time'), scoreEl = el('g-pts-n'), clock = el('g-left'), result = el('g-result'), wants = el('g-wants');
  function picOf(set, id) {
    // the doll with her face (no hair), the grey hair picture over it, and the chosen colour laid over the hair only
    if (set === 'style') {
      var T = window.SALON_THUMBS || {}, src = T[id]; if (!src) return '';
      var u = 'url(' + src + ')';
      return (T.doll ? '<img class="th-doll" src="' + T.doll + '" alt="">' : '') + '<img class="th-hair" src="' + src + '" alt=""><i class="th-tint" style="-webkit-mask-image:' + u + ';mask-image:' + u + '"></i>';
    }
    if (set === 'acc') return SVG + ICONS[id] + '</svg>';
    return '';
  }
  var cur = el('g-cur'), undoBtn = el('g-undo'), history = [], salonEl = el('salon');
  function curName() { return tab === 'acc' && game.acc === 'none' ? (en() ? 'No extras' : 'بدون إكسسوار') : nameOf(tab, game[tab]); }
  function draw() {
    opts.innerHTML = ''; opts.style.setProperty('--hc', COLORS[game.color] || COLORS.brown);
    opts.classList.toggle('sws', tab === 'color');
    SETS[tab].forEach(function (o) {
      var b = document.createElement('button'), label = en() ? o[2] : o[1]; b.type = 'button';
      b.className = 'g-opt' + (tab === 'color' ? ' sw' : tab === 'style' ? ' pic' : ''); b.setAttribute('aria-pressed', String(game[tab] === o[0])); b.setAttribute('aria-label', label); b.title = label;
      if (tab === 'color') b.style.setProperty('--sw', COLORS[o[0]]);
      b.innerHTML = '<span class="ic">' + picOf(tab, o[0]) + '</span><span class="g-lb">' + label + '</span>';
      b.addEventListener('click', function () {
        if (game[tab] === o[0]) return;
        history.push({ style: game.style, color: game.color, acc: game.acc }); if (history.length > 30) history.shift();
        game[tab] = o[0]; if (game.style === 'bald') game.style = FIRST; changed();
        if (tab === 'style' && !(styles[o[0]] && styles[o[0]].ready)) { var w = opts.querySelector('[aria-pressed="true"]'); if (w) w.classList.add('wait'); loadStyle(o[0], function () { draw(); }); }
      });
      opts.appendChild(b);
    });
    cur.textContent = curName(); undoBtn.disabled = !history.length;
    Array.prototype.forEach.call(panel.querySelectorAll('.g-tab'), function (t) { t.setAttribute('aria-selected', String(t.getAttribute('data-tab') === tab)); });
  }
  function changed() { apply('game', true); draw(); check(); renderWants(); }
  undoBtn.addEventListener('click', function () { var h = history.pop(); if (!h) return; game.style = h.style; game.color = h.color; game.acc = h.acc; changed(); });
  Array.prototype.forEach.call(panel.querySelectorAll('.g-tab'), function (t) { t.addEventListener('click', function () { tab = t.getAttribute('data-tab'); draw(); opts.scrollLeft = 0; }); });
  // the turn arrows: a quarter turn each, and they sit on both sides of the doll wherever the camera has her
  function turnTo(a) { gameTurn = a; drag.yaw = 0; drag.vel = 0; apply('game', true); }
  var arR = el('g-turn-r'), arL = el('g-turn-l'), arKey = '';
  arR.addEventListener('click', function () { turnTo(gameTurn + Math.PI / 2); });
  arL.addEventListener('click', function () { turnTo(gameTurn - Math.PI / 2); });
  onFrame = function () {
    if (active !== 'game') return;
    var vw = canvas.clientWidth, vh = canvas.clientHeight, s = vh / (2 * view.dist * Math.tan(camera.fov * Math.PI / 360));   // pixels per unit at the doll
    var cx = vw / 2 + view.x * s, cy = vh / 2 - (view.y - 1.3 + 0.6) * s, half = 1.85 * s + 26;   // her middle, and half her width with the hair
    var y = Math.round(cy - 26), xl = Math.round(clamp(cx - half, 30, vw - 30) - 26), xr = Math.round(clamp(cx + half, 30, vw - 30) - 26), k = xl + ',' + xr + ',' + y;
    if (k === arKey) return; arKey = k;
    arL.style.transform = 'translate(' + xl + 'px,' + y + 'px)'; arR.style.transform = 'translate(' + xr + 'px,' + y + 'px)';
  };

  // the challenge: a bride asks for a look, match it before the time runs out
  var ch = { on: false, round: 0, score: 0, want: null, left: 0, total: 0, timer: 0 }, ROUNDS = 5;
  function pick(set, not) { var a = SETS[set].filter(function (x) { return x[0] !== not; }); if (!a.length) a = SETS[set]; return a[Math.floor(Math.random() * a.length)][0]; }
  function renderWants() {
    var w = ch.want; wants.innerHTML = '';
    if (!w) return;
    [['style', ''], ['color', '<i class="dot" style="--sw:' + COLORS[w.color] + '"></i>'], ['acc', '']].forEach(function (s) {
      var li = document.createElement('li'), id = w[s[0]], label = s[0] === 'acc' && id === 'none' ? (en() ? 'No extras' : 'بدون إكسسوار') : nameOf(s[0], id);
      li.className = game[s[0]] === id ? 'ok' : '';
      li.innerHTML = '<i class="mk"></i>' + s[1] + '<span>' + label + '</span>'; wants.appendChild(li);
    });
  }
  function sayAsk() {
    scoreEl.textContent = ch.score;
    if (!ch.want) return;
    ask.textContent = en() ? 'Round ' + ch.round + ' of ' + ROUNDS : 'الجولة ' + ch.round + ' من ' + ROUNDS;
    renderWants();
  }
  function nextRound() {
    ch.round++; if (ch.round > ROUNDS) return finish();
    ch.want = { style: pick('style', game.style), color: pick('color', game.color), acc: pick('acc', game.acc) };
    ch.total = ch.left = 26 - ch.round * 2.5; showClock(); sayAsk();
  }
  function matches() { var w = ch.want; return (game.style === w.style) + (game.color === w.color) + (game.acc === w.acc); }
  function check() {
    if (!ch.on || !ch.want || matches() < 3) return;
    ch.score += 100 + Math.round(ch.left * 10); ch.want = null; flash(en() ? 'Perfect!' : 'مضبوط!'); drag.vel = TURN;
    setTimeout(nextRound, 1100);
  }
  function flash(t) { ask.textContent = t; wants.querySelectorAll('li').forEach(function (li) { li.className = 'ok'; }); mission.classList.remove('pop'); void mission.offsetWidth; mission.classList.add('pop'); sayAsk(); }
  function showClock() { var t = Math.max(0, Math.ceil(ch.left)), m = Math.floor(t / 60), x = t % 60, v = (m < 10 ? '0' : '') + m + ':' + (x < 10 ? '0' : '') + x; if (clock.textContent !== v) clock.textContent = v; }
  function tick() {
    if (!ch.on) return;
    if (ch.want) {
      ch.left -= 0.1; bar.style.transform = 'scaleX(' + clamp(ch.left / ch.total, 0, 1) + ')'; showClock();
      if (ch.left <= 0) { ch.score += matches() * 30; ch.want = null; flash(en() ? 'Time is up' : 'خلص الوقت'); setTimeout(nextRound, 1100); }
    }
  }
  function playLabel() {
    el('g-play-t').textContent = ch.on ? (en() ? 'Stop' : 'إيقاف') : (en() ? 'Bride challenge' : 'تحدي العروسة');
    el('g-title-t').textContent = ch.on ? (en() ? 'Bride challenge' : 'تحدي العروسة') : (en() ? "Somayyh's salon" : 'صالون سمية');
  }
  function start() {
    ch = { on: true, round: 0, score: 0, want: null, left: 0, total: 1, timer: setInterval(tick, 100) };
    result.hidden = true; mission.hidden = false; salonEl.classList.add('playing'); playLabel(); nextRound(); refit();
  }
  function stop() { clearInterval(ch.timer); ch.on = false; ch.want = null; mission.hidden = true; salonEl.classList.remove('playing'); playLabel(); refit(); }
  function finish() {
    var sc = ch.score, best = 0; stop();
    try { best = +localStorage.getItem('somayyh-best') || 0; if (sc > best) { best = sc; localStorage.setItem('somayyh-best', String(sc)); } } catch (e) {}
    var lvl = sc >= 1150 ? 2 : sc >= 700 ? 1 : 0, stars = '✦'.repeat(lvl + 1);
    var title = [['تحتاجين دورة عند سمية', 'You need a course with Somayyh'], ['شغلك مرتب', 'Tidy work'], ['يدك يد مصففة عرايس', 'A bridal stylist in the making']][lvl];
    el('g-stars').textContent = stars; el('g-title').textContent = en() ? title[1] : title[0];
    el('g-points').textContent = (en() ? 'Score ' : 'نقاطك ') + sc + (en() ? ' · best ' : ' · أعلى نتيجة ') + best;
    var go = el('g-go');
    if (lvl === 0) { go.textContent = en() ? 'Ask about courses' : 'اسألي عن الدورات'; go.setAttribute('href', '#courses'); }
    else { go.textContent = en() ? 'Book the real thing' : 'احجزي التسريحة الحقيقية'; go.setAttribute('href', '#book'); }
    result.hidden = false; drag.vel = TURN;
  }
  el('g-play').addEventListener('click', function () { if (ch.on) stop(); else start(); });
  el('g-again').addEventListener('click', start);
  el('g-close').addEventListener('click', function () { result.hidden = true; });
  // carry the designed look into the booking form
  el('g-book').addEventListener('click', function () {
    var note = el('note'), a = game.acc === 'none' ? '' : (en() ? ', with ' + nameOf('acc', game.acc).toLowerCase() : '، مع ' + nameOf('acc', game.acc));
    var text = (en() ? 'The look I designed: ' : 'التسريحة اللي صممتها: ') + nameOf('style', game.style) + (en() ? ', ' + nameOf('color', game.color).toLowerCase() : '، لون ' + nameOf('color', game.color)) + a;
    if (note && game.style !== 'bald') { note.value = text; note.dispatchEvent(new Event('input', { bubbles: true })); }
    var book = el('book'); if (book) book.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth' });
  });
  // on phones the doll is framed in the space above the panel, so keep that right when the panel changes size
  function refit() { if (active === 'game' && small) { var v = viewFor('game'); setView(v[0], v[1]); } }
  if (window.ResizeObserver) new ResizeObserver(refit).observe(panel);
  // the game's own words follow the page language
  function words() {
    Array.prototype.forEach.call(document.querySelectorAll('[data-en]'), function (n) {
      if (n._ar == null) n._ar = n.textContent; n.textContent = en() ? n.getAttribute('data-en') : n._ar;
    });
    Array.prototype.forEach.call(document.querySelectorAll('[data-en-label]'), function (n) {
      if (n._arl == null) n._arl = n.getAttribute('aria-label'); n.setAttribute('aria-label', en() ? n.getAttribute('data-en-label') : n._arl);
    });
    playLabel();
    if (!ch.on) { ask.textContent = ''; scoreEl.textContent = '0'; }
    result.hidden = true; draw(); sayAsk(); apply(active, true);
  }
  new MutationObserver(words).observe(root, { attributes: true, attributeFilter: ['lang'] });
  words();
  dbg.start = start; dbg.state = function () { return { active: active, look: look, shown: shown && shown.name, want: want, grow: shown ? shown.grow.value : 0, ch: ch }; };
})();
