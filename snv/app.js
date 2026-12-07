(function () {
  const $ = id => document.getElementById(id);
  const canvas = $('c');
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
  renderer.outputEncoding = THREE.sRGBEncoding;
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x9fbad0);
  scene.fog = new THREE.Fog(0x9fbad0, 1500, 9000);
  const camera = new THREE.PerspectiveCamera(55, 1, 0.5, 30000);
  scene.add(new THREE.HemisphereLight(0xdfeaff, 0x6b6b55, 0.9));
  const sun = new THREE.DirectionalLight(0xfff1dd, 0.95);
  sun.position.set(-3000, 5000, 2000);
  scene.add(sun);
  const controls = new THREE.OrbitControls(camera, canvas);
  controls.enableDamping = true; controls.maxPolarAngle = Math.PI * 0.495; controls.maxDistance = 16000; controls.minDistance = 3;
  function resize() { renderer.setSize(innerWidth, innerHeight, false); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); }
  addEventListener('resize', resize); resize();

  let IDX, HX, HY, ZR, T = 1000;
  const tiles = new Map();           // name -> stav dlaždice
  const LODD = [450, 1800, 5000, 1e9];
  let detail = 1, walk = false, yaw = 0, pitch = 0, keys = {}, drag = null;
  const EYE = 1.7;
  const TOUCH = matchMedia('(pointer: coarse)').matches || navigator.maxTouchPoints > 0;
  const GLB_VER = '20261207c';
  let showObj = true, showTree = true, showLamp = true, showStop = true; const STOP = new Set(); fetch('zastavky.json?v=' + Date.now()).then(r => r.json()).then(a => a.forEach(n => STOP.add(n))).catch(() => {}); const LAMP = new Set(); fetch('lampy.json?v=' + Date.now()).then(r => r.json()).then(a => a.forEach(n => LAMP.add(n))).catch(() => {});
  const loaderPNG = (url) => new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error(url)); i.src = url; });
  const texCache = new Map();
  const TL = new THREE.TextureLoader();
  const maxA = 8;
  function tex(url, srgb) {
    return new Promise((res, rej) => TL.load(url, t => { t.encoding = srgb ? THREE.sRGBEncoding : THREE.LinearEncoding; t.anisotropy = maxA; t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; res(t); }, undefined, () => rej(new Error(url))));
  }
  function pixels(img) { const c = document.createElement('canvas'); c.width = img.width; c.height = img.height; const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(img, 0, 0); return x.getImageData(0, 0, img.width, img.height).data; }

  // ------------------------------------------------------------- terén
  async function loadHeights(t, k) {
    if (t.heights[k]) return t.heights[k];
    const img = await loaderPNG(`tiles/${t.name}/h${k}.png?v=${GLB_VER}`);
    const p = pixels(img), n = img.width * img.height, H = new Float32Array(n), sc = ZR / 65535;
    for (let i = 0; i < n; i++) H[i] = p[i * 4 + 2] > 128 ? ((p[i * 4] << 8) | p[i * 4 + 1]) * sc : NaN;
    t.heights[k] = { H, w: img.width, h: img.height };
    return t.heights[k];
  }
  function buildTerrain(t, k, hd, texture) {
    const s = t.lods[k].stride, w = hd.w, h = hd.h, H = hd.H;
    const x0 = t.c0 - HX, z0 = t.r0 - HY;
    const nv = w * h;
    // okrajové "sukne" proti trhlinám medzi detailmi
    const skirt = k === 0 ? 3 : 14;
    const skv = 2 * (w + h);
    const pos = new Float32Array((nv + skv) * 3), uv = new Float32Array((nv + skv) * 2), nor = new Float32Array((nv + skv) * 3);
    for (let i = 0; i < h; i++) for (let j = 0; j < w; j++) {
      const q = i * w + j, y = H[q];
      pos[q * 3] = x0 + j * s; pos[q * 3 + 1] = y === y ? y : 0; pos[q * 3 + 2] = z0 + i * s;
      uv[q * 2] = (j * s + 0.5) / 1001; uv[q * 2 + 1] = 1 - (i * s + 0.5) / 1001;
      const hc = y === y ? y : 0, hl = j > 0 && H[q - 1] === H[q - 1] ? H[q - 1] : hc, hr = j < w - 1 && H[q + 1] === H[q + 1] ? H[q + 1] : hc,
        hu = i > 0 && H[q - w] === H[q - w] ? H[q - w] : hc, hd2 = i < h - 1 && H[q + w] === H[q + w] ? H[q + w] : hc;
      const nx = (hl - hr) / (2 * s), nz = (hu - hd2) / (2 * s), l = Math.hypot(nx, 1, nz);
      nor[q * 3] = nx / l; nor[q * 3 + 1] = 1 / l; nor[q * 3 + 2] = nz / l;
    }
    const idx = [];
    for (let i = 0; i < h - 1; i++) for (let j = 0; j < w - 1; j++) {
      const a = i * w + j, b = a + 1, c = a + w, d = c + 1;
      if (H[a] === H[a] && H[b] === H[b] && H[c] === H[c] && H[d] === H[d]) idx.push(a, c, b, b, c, d);
    }
    // sukne: 4 okraje
    let sv = nv;
    const edge = (list) => { // list = indexy vrcholov po okraji v poradí
      const base = sv;
      for (let m = 0; m < list.length; m++) {
        const q = list[m]; pos[sv * 3] = pos[q * 3]; pos[sv * 3 + 1] = pos[q * 3 + 1] - skirt; pos[sv * 3 + 2] = pos[q * 3 + 2];
        uv[sv * 2] = uv[q * 2]; uv[sv * 2 + 1] = uv[q * 2 + 1]; nor[sv * 3] = nor[q * 3]; nor[sv * 3 + 1] = nor[q * 3 + 1]; nor[sv * 3 + 2] = nor[q * 3 + 2]; sv++;
      }
      for (let m = 0; m < list.length - 1; m++) {
        const a = list[m], b = list[m + 1];
        if (H[a] === H[a] && H[b] === H[b]) idx.push(a, base + m, b, b, base + m, base + m + 1);
      }
    };
    const top = [], bot = [], lef = [], rig = [];
    for (let j = 0; j < w; j++) { top.push(j); bot.push((h - 1) * w + j); }
    for (let i = 0; i < h; i++) { lef.push(i * w); rig.push(i * w + w - 1); }
    edge(top); edge(bot.slice().reverse()); edge(lef.slice().reverse()); edge(rig);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    g.setIndex(new THREE.BufferAttribute(new Uint32Array(idx), 1)); g.computeBoundingSphere();
    const m = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ map: texture }));
    return m;
  }
  function disposeMesh(m) { if (!m) return; scene.remove(m); m.geometry.dispose(); if (m.material.map) m.material.map.dispose(); m.material.dispose(); }

  async function setLOD(t, k) {
    if (t.busy || t.lod === k) return;
    t.busy = true;
    try {
      const hd = await loadHeights(t, k);
      const texture = await tex(`tiles/${t.name}/${k === 0 ? 'tex.jpg' : 'tex_lo.jpg'}`, true);
      const m = buildTerrain(t, k, hd, texture);
      scene.add(m);
      disposeMesh(t.mesh); t.mesh = m; t.lod = k;
      if (t.roofU) t.roofU.ortho.value = texture;   // strechy z ortofota sledujú aktuálnu textúru terénu
      // uvoľni pamäť výšok vyšších detailov, ktoré už nepotrebujeme
      for (let q = 0; q < t.heights.length; q++) if (q !== k && q !== 3 && t.heights[q] && Math.abs(q - k) > 1) t.heights[q] = null;
    } catch (e) { console.warn('terén', t.name, e.message); }
    t.busy = false;
  }

  // ------------------------------------------------------------- objekty (GLB)
  const dl = new THREE.DRACOLoader(); dl.setDecoderPath('lib/draco/'); dl.setDecoderConfig({ type: 'wasm' });
  const gl = new THREE.GLTFLoader(); gl.setDRACOLoader(dl);
  const DEFS = { Budova_Strecha: ['RoofNeutral', true, [1, 1, 1]], Budova_Stena: ['PaintedPlaster017', true, [1, 1, 1]], Budova_Panel: ['Panel', true, [1, 1, 1]], Budova_Hala: ['Hala', true, [1, 1, 1]], Cesta_Asfalt: ['Asphalt031', true, [.5, .5, .52]], Cesta_Makadam: ['Ground081', false, [1, 1, 1]], Chodnik: ['Zamkova', true, [1, 1, 1]], Beton: ['Concrete034', false, [1, 1, 1]], Trat: ['Trat', false, [.9, .9, .9]] };
  const SPR = { Okno: 'okno.png', Dvere: 'dvere.png' };
  const mtex = new Map();
  function mt(f, srgb) { if (!mtex.has(f)) { const t = TL.load('tex/' + f); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = maxA; if (srgb) t.encoding = THREE.sRGBEncoding; mtex.set(f, t); } return mtex.get(f); }
  // strechy farbené z ortofota terénu: len dlaždice s mestským ortofotom (omask.json), v rámci dlaždice podľa masky pokrytia
  let ORTHO_ROOF = new Set();
  const NOMASK = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1);
  function orthoRoof(m, t) {
    if (!t.roofU) {
      t.roofU = { ortho: { value: t.mesh ? t.mesh.material.map : NOMASK }, omask: { value: NOMASK }, oBox: { value: new THREE.Vector2(t.c0 - HX - 0.5, t.r0 - HY - 0.5) } };
      TL.load(`tiles/${t.name}/omask.png?v=${GLB_VER}`, tx => { t.roofU.omask.value = tx; });
    }
    const u = t.roofU;
    if (m.normalMap) m.normalScale.set(.35, .35);
    m.onBeforeCompile = s => {
      s.uniforms.ortho = u.ortho; s.uniforms.omask = u.omask; s.uniforms.oBox = u.oBox;
      s.vertexShader = 'varying vec2 vOXZ;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvOXZ = (modelMatrix * vec4(transformed, 1.0)).xz;');
      s.fragmentShader = 'varying vec2 vOXZ;\nuniform sampler2D ortho;\nuniform sampler2D omask;\nuniform vec2 oBox;\n' + s.fragmentShader
        .replace('#include <color_fragment>', `#include <color_fragment>
vec2 ouv = clamp((vOXZ - oBox) / 1001.0, 0.001, 0.999);
vec2 ouvf = vec2(ouv.x, 1.0 - ouv.y);
float om = texture2D(omask, ouvf).r;
vec3 oc = sRGBToLinear(texture2D(ortho, ouvf)).rgb;
float ol = dot(oc, vec3(0.2126, 0.7152, 0.0722)); oc = mix(vec3(ol), oc, 0.85);
diffuseColor.rgb = mix(diffuseColor.rgb, oc * 0.75, om);`)
        .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += oc * 0.35 * om;');
    };
    m.customProgramCacheKey = () => 'orthoRoof';
    m.needsUpdate = true;
  }
  function styleMaterials(root, t) {
    root.traverse(o => {
      if (!o.isMesh) return; const ms = Array.isArray(o.material) ? o.material : [o.material];
      ms.forEach(m => {
        if (/Kolajnice/i.test(m.name)) m.side = THREE.DoubleSide;
        if (/^Znacenie/i.test(m.name)) { m.polygonOffset = true; m.polygonOffsetFactor = -3; m.polygonOffsetUnits = -3; m.side = THREE.DoubleSide; }
        m.metalness = 0; m.roughness = Math.max(m.roughness ?? 1, .7); if (/Voda/i.test(m.name)) m.roughness = .15;
        const sk = Object.keys(SPR).find(k => m.name.startsWith(k));
        if (sk && !m.userData.s) { m.userData.s = 1; m.map = mt(SPR[sk], true); m.alphaTest = .5; m.color.setRGB(1, 1, 1); m.polygonOffset = true; m.polygonOffsetFactor = -2; m.polygonOffsetUnits = -2; m.needsUpdate = true; }
        const k = Object.keys(DEFS).find(k => m.name.startsWith(k));
        if (k && !m.userData.s) { m.userData.s = 1; const [id, nrm, c] = DEFS[k]; m.map = mt(id + '_Color.jpg', true); if (nrm) { m.normalMap = mt(id + '_NormalGL.jpg', false); m.normalScale.set(.8, .8); } m.color.setRGB(c[0], c[1], c[2]); m.needsUpdate = true; }
        if (k === 'Budova_Strecha' && t && ORTHO_ROOF.has(t.name) && !m.userData.o) { m.userData.o = 1; orthoRoof(m, t); }
      });
    });
  }
  function fixColors(root) {   // Blender exportuje farby do COLOR_1 (COLOR_0 je biele) -> pouzi COLOR_1
    root.traverse(o => { if (o.isMesh && o.geometry.attributes.color_1) { o.geometry.setAttribute('color', o.geometry.attributes.color_1); o.geometry.deleteAttribute('color_1'); } });
  }
  async function loadGLB(url) {
    const r = await fetch(url + '?v=' + GLB_VER); if (!r.ok) return null; const buf = await r.arrayBuffer();
    return new Promise((res, rej) => gl.parse(buf, '', g => { fixColors(g.scene); res(g.scene); }, rej));
  }

  // ------------------------------------------------------------- editor zarovnania importovanych modelov
  const MINFO = {}, MOBJ = {}, ADJ = {};   // info z modely_info.json, uzly modelov, korekcie {ang (° proti smeru hod. ručičiek), dx (m východ), dy (m sever), dz (m hore)}
  let ADJ_SAVED = {};
  try { ADJ_SAVED = JSON.parse(localStorage.getItem('modelAdj') || 'null') || {}; } catch (e) { }
  function applyAdj(n) {
    const o = MOBJ[n], a = ADJ[n] || { ang: 0, dx: 0, dy: 0, dz: 0, s: 1 }, i = MINFO[n]; if (!o || !i) return;
    const k = a.s || 1;
    o.pos.position.set(i.c0[0] + a.dx, a.dz + (1 - k) * (i.zbase || 0), -i.c0[1] - a.dy); o.pos.rotation.y = a.ang * Math.PI / 180; o.pos.scale.setScalar(k);   // mierka okolo stredu pôdorysu a úrovne zeme
  }
  function wrapModels(root) {
    for (const ch of [...root.children]) {
      if (!/^M_/.test(ch.name || '')) continue; const n = ch.name.replace(/^M_/, ''); const i = MINFO[n]; if (!i) continue;
      const g = new THREE.Group(); g.name = 'W_' + n; root.add(g); g.add(ch); ch.position.set(-i.c0[0], 0, i.c0[1]);
      MOBJ[n] = { pos: g, node: ch }; applyAdj(n);
    }
  }
  const zeroAdj = () => ({ ang: 0, dx: 0, dy: 0, dz: 0, s: 1 });
  let BASEADJ = {};   // trvalé korekcie z modely_korekcie.json = východiskový stav modelov
  const adjSet = (n, k, v) => { (ADJ[n] = ADJ[n] || zeroAdj())[k] = v; applyAdj(n); try { localStorage.setItem('modelAdj', JSON.stringify(ADJ)); } catch (e) { } };
  let outLine = null;
  function showOutline(n) {
    if (outLine) { scene.remove(outLine); outLine.geometry.dispose(); outLine = null; }
    const i = MINFO[n]; if (!i || !i.outline.length || !$('edit').style.display.includes('block') || !$('edOut').checked) return;
    const g = new THREE.BufferGeometry().setFromPoints(i.outline.map(p => new THREE.Vector3(p[0], (i.zbase || 0) + 0.5, -p[1])));
    outLine = new THREE.Line(g, new THREE.LineBasicMaterial({ color: 0xff2020, depthTest: false })); outLine.renderOrder = 999; scene.add(outLine);
  }
  function edRefresh() {
    const n = $('edSel').value, a = ADJ[n] || zeroAdj(), i = MINFO[n]; if (!i) return;
    $('edVal').textContent = `natočenie ${((((i.ang || 0) + a.ang) % 360 + 360) % 360).toFixed(2)}° (korekcia ${a.ang >= 0 ? '+' : ''}${a.ang.toFixed(2)}°) · posun východ ${a.dx.toFixed(2)} m, sever ${a.dy.toFixed(2)} m, výška ${a.dz.toFixed(2)} m · mierka ${(a.s * 100).toFixed(1)} %`;
    $('edScale').value = (a.s * 100).toFixed(1);
    showOutline(n);
  }
  function edStep(k, sgn) {
    const n = $('edSel').value, st = parseFloat($('edStep').value), a = ADJ[n] || zeroAdj();
    if (k === 's') adjSet(n, 's', Math.max(0.2, a.s * (1 + sgn * st / 100)));
    else if (k === 'ang') adjSet(n, 'ang', a.ang + sgn * st);
    else if (k === 'z') adjSet(n, 'dz', a.dz + sgn * st);
    else {   // posun voci smeru pohladu kamery: f = dopredu, r = doprava
      const d = new THREE.Vector3().subVectors(controls.target, camera.position); d.y = 0; if (d.lengthSq() < 1e-6) d.set(0, 0, -1); d.normalize();
      const v = k === 'f' ? [d.x, -d.z] : [-d.z, -d.x];   // (východ, sever)
      adjSet(n, 'dx', a.dx + sgn * st * v[0]); adjSet(n, 'dy', ADJ[n].dy + sgn * st * v[1]);
    }
    edRefresh();
  }
  async function edInit() {
    try { const r = await fetch('modely_info.json?v=' + GLB_VER); Object.assign(MINFO, await r.json()); } catch (e) { return; }
    let base = {}; try { const r = await fetch('modely_korekcie.json?v=' + GLB_VER); if (r.ok) base = await r.json(); } catch (e) { }
    BASEADJ = base;
    for (const n in MINFO) { ADJ[n] = Object.assign(zeroAdj(), base[n] || {}, ADJ_SAVED[n] || {}); applyAdj(n); }
    const sel = $('edSel'); sel.innerHTML = Object.keys(MINFO).map(n => `<option>${n}</option>`).join('');
    sel.onchange = edRefresh; $('edOut').onchange = edRefresh;
    $('edGo').onclick = () => {
      const i = MINFO[sel.value], y = (typeof heightAt === 'function' ? heightAt(i.c0[0], -i.c0[1]) : 0) || i.zbase || 0;
      controls.target.set(i.c0[0], y, -i.c0[1]); camera.position.set(i.c0[0] - 30, y + 70, -i.c0[1] + 70); controls.update(); edRefresh();
    };
    document.querySelectorAll('#edit [data-k]').forEach(b => {   // pri držaní tlačidla sa opakuje
      let tm = null; const fire = () => edStep(b.dataset.k, +b.dataset.s);
      const stop = () => { clearInterval(tm); tm = null; };
      b.addEventListener('pointerdown', e => { e.preventDefault(); fire(); tm = setInterval(fire, 120); });
      ['pointerup', 'pointerleave', 'pointercancel'].forEach(ev => b.addEventListener(ev, stop));
    });
    $('edScale').onchange = () => { const v = parseFloat($('edScale').value); if (v >= 20 && v <= 500) { adjSet(sel.value, 's', v / 100); edRefresh(); } };
    $('edReset').onclick = () => { const n = sel.value; const b = Object.assign(zeroAdj(), BASEADJ[n] || {}); ADJ[n] = b; adjSet(n, 'ang', b.ang); edRefresh(); };
    $('edCopy').onclick = async () => {
      const o = {}; for (const n in ADJ) { const a = ADJ[n]; if (a.ang || a.dx || a.dy || a.dz || a.s !== 1) o[n] = { ang: +a.ang.toFixed(3), dx: +a.dx.toFixed(3), dy: +a.dy.toFixed(3), dz: +a.dz.toFixed(3), s: +a.s.toFixed(4) }; }
      const txt = JSON.stringify(o); $('edTxt').value = txt; $('edTxt').style.display = 'block'; $('edTxt').select();
      try { await navigator.clipboard.writeText(txt); $('edCopy').textContent = 'Skopírované ✓'; setTimeout(() => $('edCopy').textContent = 'Kopírovať hodnoty', 2000); } catch (e) { }
    };
    $('btnEdit').onclick = () => { const e = $('edit'); e.style.display = e.style.display === 'block' ? 'none' : 'block'; edRefresh(); };
    $('btnEdit').style.display = 'block';
  }
  edInit();
  async function setObjects(t, want) {
    if (t.objBusy) return; t.objBusy = true;
    try {
      if (want && t.obj === null) { const s = await loadGLB(`tiles/${t.name}/objekty.glb`); if (s) { styleMaterials(s, t); s.visible = showObj; t.bridge = []; s.traverse(c => { if (c.isMesh && /^Mosty/i.test(c.name || (c.parent && c.parent.name) || '')) t.bridge.push(c); }); t.obj = s; scene.add(s); } else t.obj = false; }
      else if (!want && t.obj) { disposeTree(t.obj); t.obj = null; }
    } catch (e) { console.warn('objekty', t.name, e.message); t.obj = false; }
    t.objBusy = false;
  }
  // importované 3D modely: každý samostatne (modely/<nazov>.glb), načítava sa podľa vzdialenosti kamery
  const MLOAD = {};   // nazov -> null | 'busy' | Object3D | false
  async function setModel(n, want) {
    const st = MLOAD[n];
    if (want && st === undefined) {
      MLOAD[n] = 'busy';
      try { const m = await loadGLB(`modely/${n}.glb`); if (m) { styleMaterials(m); wrapModels(m); m.visible = showObj; scene.add(m); MLOAD[n] = m; } else MLOAD[n] = false; }
      catch (e) { console.warn('model', n, e.message); MLOAD[n] = false; }
    } else if (!want && st && st !== 'busy') { disposeTree(st); delete MOBJ[n]; delete MLOAD[n]; }
  }
  function updateModels(cx, cz) {
    for (const n in MINFO) { const c = MINFO[n].c0, d = Math.hypot(c[0] - cx, -c[1] - cz); setModel(n, d < 900 * detail || (MLOAD[n] && d < 1300 * detail)); }
  }
  async function setStops(t, want) {
    if (t.stBusy) return; t.stBusy = true;
    try {
      if (want && t.st === null) { const s = await loadGLB(`tiles/${t.name}/zastavky.glb`); if (s) { s.traverse(o => { if (o.isMesh) { const ms = Array.isArray(o.material) ? o.material : [o.material]; ms.forEach(m => { if (/Sklo/i.test(m.name)) { m.transparent = true; m.depthWrite = false; m.side = THREE.DoubleSide; } }); } }); s.visible = showStop; t.st = s; scene.add(s); } else t.st = false; }
      else if (!want && t.st) { disposeTree(t.st); t.st = null; }
    } catch (e) { t.st = false; }
    t.stBusy = false;
  }
  async function setLamps(t, want) {
    if (t.lmBusy) return; t.lmBusy = true;
    try {
      if (want && t.lm === null) { const s = await loadGLB(`tiles/${t.name}/lampy.glb`); if (s) { s.visible = showLamp; t.lm = s; scene.add(s); } else t.lm = false; }
      else if (!want && t.lm) { disposeTree(t.lm); t.lm = null; }
    } catch (e) { t.lm = false; }
    t.lmBusy = false;
  }
  async function setTrees(t, want) {
    if (t.trBusy) return; t.trBusy = true;
    try {
      if (want && t.tr === null) { const s = await loadGLB(`tiles/${t.name}/stromy.glb`); if (s) { s.visible = showTree; t.tr = s; scene.add(s); } else t.tr = false; }
      else if (!want && t.tr) { disposeTree(t.tr); t.tr = null; }
    } catch (e) { t.tr = false; }
    t.trBusy = false;
  }
  function disposeTree(o) { scene.remove(o); o.traverse(c => { if (c.isMesh) { c.geometry.dispose(); } }); }

  // ------------------------------------------------------------- výška terénu (pre chôdzu)
  function tileAt(x, z) { const col = Math.floor(x + HX), row = Math.floor(z + HY); return tiles.get(String(Math.floor(row / T)).padStart(2, '0') + '_' + String(Math.floor(col / T)).padStart(2, '0')); }
  function heightAt(x, z) {
    const t = tileAt(x, z); if (!t) return NaN;
    for (let k = 0; k < 4; k++) {
      const hd = t.heights[k]; if (!hd) continue;
      const s = t.lods[k].stride, fx = (x - (t.c0 - HX)) / s, fz = (z - (t.r0 - HY)) / s;
      if (fx < 0 || fz < 0 || fx >= hd.w - 1 || fz >= hd.h - 1) continue;
      const j = fx | 0, i = fz | 0, a = fx - j, b = fz - i, q = i * hd.w + j, H = hd.H;
      const v = [H[q], H[q + 1], H[q + hd.w], H[q + hd.w + 1]]; if (v.some(e => e !== e)) return NaN;
      return v[0] * (1 - a) * (1 - b) + v[1] * a * (1 - b) + v[2] * (1 - a) * b + v[3] * a * b;
    }
    return NaN;
  }
  // výška dosky mosta pod bodom (lúč zhora); berie len dosku do `up` m nad nohami, aby sa pod mostom nechodilo po moste
  const _brRay = new THREE.Raycaster(), _down = new THREE.Vector3(0, -1, 0), _brO = new THREE.Vector3();
  function bridgeAt(x, z, feetY, up) {
    const t = tileAt(x, z); if (!t || !t.bridge || !t.bridge.length) return NaN;
    _brO.set(x, feetY + up, z); _brRay.set(_brO, _down); _brRay.far = up + 3;
    const hit = _brRay.intersectObjects(t.bridge, false);
    for (const h of hit) { if (h.face && h.face.normal.y > 0.5 || h.face && h.object.matrixWorld && h.face.normal.clone().transformDirection(h.object.matrixWorld).y > 0.5) return h.point.y; }
    return NaN;
  }
  function groundAt(x, z, feetY) {
    const g = heightAt(x, z); if (g !== g) return g;
    const b = bridgeAt(x, z, feetY === undefined ? g : feetY, 0.7);
    return b === b && b > g - 0.05 ? b : g;
  }
  function pick(ev) {
    const r = canvas.getBoundingClientRect(), ndc = new THREE.Vector2(((ev.clientX - r.left) / r.width) * 2 - 1, -((ev.clientY - r.top) / r.height) * 2 + 1);
    const rc = new THREE.Raycaster(); rc.setFromCamera(ndc, camera); const o = rc.ray.origin, d = rc.ray.direction; let t = 0, prev = 0;
    let bd = Infinity, bp = null; tiles.forEach(tt => { if (tt.bridge && tt.bridge.length && tt.obj && tt.obj.visible) { const hh = rc.intersectObjects(tt.bridge, false); if (hh.length && hh[0].distance < bd && hh[0].face && hh[0].face.normal.clone().transformDirection(hh[0].object.matrixWorld).y > 0.5) { bd = hh[0].distance; bp = hh[0].point; } } });
    for (let i = 0; i < 6000; i++) {
      const x = o.x + d.x * t, y = o.y + d.y * t, z = o.z + d.z * t, h = heightAt(x, z);
      if (bp && t >= bd) return { x: bp.x, z: bp.z, y: bp.y };
      if (h === h && y < h) { let a = prev, b = t; for (let k = 0; k < 20; k++) { const m = (a + b) / 2, hh = heightAt(o.x + d.x * m, o.z + d.z * m); if (hh === hh && o.y + d.y * m < hh) b = m; else a = m; } return { x: o.x + d.x * b, z: o.z + d.z * b }; }
      prev = t; t += Math.max(1.5, t * 0.004); if (t > 20000) break;
    }
    return null;
  }

  // ------------------------------------------------------------- režimy
  function enterWalk(x, z, yw, yy) {
    const y = yy !== undefined ? yy : heightAt(x, z); if (y !== y) return false;
    walk = true; controls.enabled = false; camera.position.set(x, y + EYE, z); yaw = yw === undefined ? yaw : yw; pitch = -0.05; applyLook();
    $('badge').style.display = 'block'; $('rb').style.display = 'none'; if (TOUCH) $('joy').style.display = 'block'; $('btnWalk').textContent = 'Naspäť do mapy'; scene.fog.near = 400; scene.fog.far = 3000; return true;
  }
  function exitWalk() {
    if (!walk) return; walk = false; controls.enabled = true; const p = camera.position.clone();
    camera.position.set(p.x - 150, p.y + 120, p.z + 200); controls.target.set(p.x, p.y - EYE, p.z); controls.update(); $('badge').style.display = 'none'; $('joy').style.display = 'none'; $('rb').style.display = 'flex'; $('btnWalk').textContent = 'Prejsť pešo'; scene.fog.near = 1500; scene.fog.far = 9000;
  }
  function applyLook() { camera.rotation.order = 'YXZ'; camera.rotation.set(pitch, yaw, 0); }
  function flyTo(x, z, dist) {
    if (walk) exitWalk();
    const y = heightAt(x, z); const gy = y === y ? y : 400;
    controls.target.set(x, gy, z); camera.position.set(x - dist * 0.6, gy + dist * 0.8, z + dist * 0.9); controls.update();
  }
  canvas.addEventListener('dblclick', ev => { if (walk) return; const p = pick(ev); if (p) enterWalk(p.x, p.z, undefined, p.y); });
  // ---------- dotykové ovládanie mapy (podľa relief.sk): bod pod prstom drží, 2 prsty = štipnutie + otočenie + posun naraz, 2 prsty hore/dole = náklon
  const MIN_D = 3, MAX_D = 16000, MAX_POL = Math.PI * 0.495, MIN_POL = 0.02;
  const _rc = new THREE.Raycaster(), _v2 = new THREE.Vector2();
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const wrapA = a => Math.atan2(Math.sin(a), Math.cos(a));
  function camState() { const o = camera.position.clone().sub(controls.target), d = o.length(); return { d, pol: Math.acos(clamp(o.y / d, -1, 1)), az: Math.atan2(o.x, o.z) }; }
  function setCam(s) { const sp = Math.sin(s.pol), t = controls.target; camera.position.set(t.x + s.d * sp * Math.sin(s.az), t.y + s.d * Math.cos(s.pol), t.z + s.d * sp * Math.cos(s.az)); camera.lookAt(t); camera.updateMatrixWorld(); }
  function rayAt(x, y) { const r = canvas.getBoundingClientRect(); _v2.set(((x - r.left) / r.width) * 2 - 1, -((y - r.top) / r.height) * 2 + 1); _rc.setFromCamera(_v2, camera); return _rc.ray; }
  function onPlane(x, y, py) { const ry = rayAt(x, y); if (Math.abs(ry.direction.y) < 1e-4) return null; const t = (py - ry.origin.y) / ry.direction.y; return t < 0 ? null : ry.origin.clone().addScaledVector(ry.direction, t); }
  function groundPoint(x, y) { const p = pick({ clientX: x, clientY: y }); if (p) { const h = p.y !== undefined ? p.y : heightAt(p.x, p.z); return new THREE.Vector3(p.x, h === h ? h : controls.target.y, p.z); } return onPlane(x, y, controls.target.y) || controls.target.clone(); }
  function anchorTo(A, x, y) { camera.updateMatrixWorld(); const P = onPlane(x, y, A.y); if (!P) return; const dx = A.x - P.x, dz = A.z - P.z; controls.target.x += dx; controls.target.z += dz; camera.position.x += dx; camera.position.z += dz; camera.updateMatrixWorld(); }
  function keepAboveGround() { const h = heightAt(camera.position.x, camera.position.z); if (h === h && camera.position.y < h + 2) { const dy = h + 2 - camera.position.y; camera.position.y += dy; controls.target.y += dy; camera.updateMatrixWorld(); } }
  const fingers = new Map(); let G = null, lastTapT = null, press = null, inertia = null, anim = null, samples = [];
  const stopMotion = () => { inertia = null; anim = null; };
  function zoomAt(x, y, f) {   // plynulé priblíženie/oddialenie k bodu pod prstom (f < 1 = bližšie)
    const q = groundPoint(x, y), s = camState(), d1 = clamp(s.d * f, MIN_D, MAX_D), ff = d1 / s.d, t = controls.target;
    anim = { t0: performance.now(), dur: 260, s, d1, az1: s.az, pol1: s.pol, from: t.clone(), to: new THREE.Vector3(q.x + (t.x - q.x) * ff, q.y + (t.y - q.y) * ff, q.z + (t.z - q.z) * ff) };
  }
  function stepAnim(now) {
    if (!anim) return; const k = clamp((now - anim.t0) / anim.dur, 0, 1), e = 1 - Math.pow(1 - k, 3);
    controls.target.lerpVectors(anim.from, anim.to, e); setCam({ d: anim.s.d + (anim.d1 - anim.s.d) * e, pol: anim.s.pol + (anim.pol1 - anim.s.pol) * e, az: anim.s.az + wrapA(anim.az1 - anim.s.az) * e }); keepAboveGround(); if (k >= 1) anim = null;
  }
  function rotateTo(az1, pol1) { const s = camState(), t = controls.target; anim = { t0: performance.now(), dur: 450, s, d1: s.d, az1, pol1: clamp(pol1, MIN_POL, MAX_POL), from: t.clone(), to: t.clone() }; }
  function stepInertia(dt) {
    if (!inertia) return; const k = Math.exp(-dt * 4), dx = inertia.vx * dt, dz = inertia.vz * dt;
    controls.target.x += dx; controls.target.z += dz; camera.position.x += dx; camera.position.z += dz; camera.updateMatrixWorld(); keepAboveGround();
    inertia.vx *= k; inertia.vz *= k; if (Math.hypot(inertia.vx, inertia.vz) < 2) inertia = null;
  }
  // ovládacie prvky vpravo: kompas (sever hore), 2D/3D, posuvník náklonu, priblíž/oddiaľ
  let prevPol = 0.9, hudT = 0;
  $('bComp').addEventListener('click', () => rotateTo(0, camState().pol));
  $('b2d').addEventListener('click', () => { const s = camState(); if (s.pol > 0.12) { prevPol = s.pol; rotateTo(0, MIN_POL); } else rotateTo(s.az, prevPol); });
  $('bZin').addEventListener('click', () => zoomAt(innerWidth / 2, innerHeight / 2, 0.5));
  $('bZout').addEventListener('click', () => zoomAt(innerWidth / 2, innerHeight / 2, 2));
  $('tilt').addEventListener('input', e => { stopMotion(); const s = camState(); setCam({ d: s.d, az: s.az, pol: clamp(+e.target.value / 100 * MAX_POL, MIN_POL, MAX_POL) }); keepAboveGround(); });
  function updateHud(now) {
    if (now - hudT < 100) return; hudT = now; const s = camState(), t = controls.target;
    const a = t.clone().project(camera), b = t.clone().add(new THREE.Vector3(0, 0, -50)).project(camera);
    $('needle').style.transform = `rotate(${Math.atan2((b.x - a.x) * innerWidth, (b.y - a.y) * innerHeight) * 180 / Math.PI}deg)`;
    if (document.activeElement !== $('tilt')) $('tilt').value = Math.round(s.pol / MAX_POL * 100); $('b2d').textContent = s.pol > 0.12 ? '2D' : '3D';
  }
  function startPan(f) { G = { mode: 'pan', id: f.id, A: null, started: false }; samples = []; }
  function startTwo() {
    const [a, b] = [...fingers.values()], mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
    G = { mode: 'two', sub: null, ids: [a.id, b.id], d0: Math.hypot(b.x - a.x, b.y - a.y), uh0: Math.atan2(b.y - a.y, b.x - a.x), uhRef: null, my0: my, mx0: mx,
      a0: { x: a.x, y: a.y }, b0: { x: b.x, y: b.y }, A: null, s0: camState(), t0: performance.now(), tapOK: a.maxR <= 10 && b.maxR <= 10 };
    G.A = groundPoint(mx, my);
  }
  window.addEventListener('pointerdown', ev => {
    if (ev.target !== canvas) return;
    if (walk) { if (!drag) { drag = { id: ev.pointerId, x: ev.clientX, y: ev.clientY }; try { canvas.setPointerCapture(ev.pointerId); } catch (e) { } } return; }
    if (ev.pointerType !== 'touch') return;
    stopMotion(); fingers.set(ev.pointerId, { id: ev.pointerId, x: ev.clientX, y: ev.clientY, x0: ev.clientX, y0: ev.clientY, t0: performance.now(), maxR: 0 });
    try { canvas.setPointerCapture(ev.pointerId); } catch (e) { }
    if (fingers.size === 1) {
      startPan(fingers.get(ev.pointerId));
      press = setTimeout(() => { const f = fingers.get(ev.pointerId); if (f && f.maxR < 8 && fingers.size === 1 && G && G.mode === 'pan') { const p = pick({ clientX: f.x, clientY: f.y }); if (p) { navigator.vibrate && navigator.vibrate(30); fingers.clear(); G = null; enterWalk(p.x, p.z, undefined, p.y); } } }, 650);
    } else if (fingers.size === 2) { clearTimeout(press); startTwo(); } else { clearTimeout(press); }
  }, true);
  window.addEventListener('pointermove', ev => {
    if (walk) { if (drag && drag.id === ev.pointerId) { const k = ev.pointerType === 'touch' ? 0.005 : 0.004; yaw -= (ev.clientX - drag.x) * k; pitch = clamp(pitch - (ev.clientY - drag.y) * k, -1.3, 1.3); drag.x = ev.clientX; drag.y = ev.clientY; applyLook(); } return; }
    const f = fingers.get(ev.pointerId); if (!f || !G) return;
    f.x = ev.clientX; f.y = ev.clientY; f.maxR = Math.max(f.maxR, Math.hypot(f.x - f.x0, f.y - f.y0));
    if (G.mode === 'pan') {
      if (f.id !== G.id || f.maxR <= 10 && !G.started) return;
      if (!G.started) { G.started = true; clearTimeout(press); G.A = groundPoint(f.x0, f.y0); }
      anchorTo(G.A, f.x, f.y); keepAboveGround();
      const now = performance.now(); samples.push({ t: now, x: controls.target.x, z: controls.target.z }); while (samples.length > 2 && now - samples[0].t > 120) samples.shift();
    } else if (G.mode === 'two') {
      const a = fingers.get(G.ids[0]), b = fingers.get(G.ids[1]); if (!a || !b) return;
      const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2, d = Math.hypot(a.x - b.x, a.y - b.y);
      if (!G.sub) {
        const dax = a.x - G.a0.x, day = a.y - G.a0.y, dbx = b.x - G.b0.x, dby = b.y - G.b0.y, ra = Math.hypot(dax, day), rb = Math.hypot(dbx, dby);
        if (ra <= 10 && rb <= 10) return; if (Math.min(ra, rb) < 6 && Math.max(ra, rb) < 20) return;
        const tilt = day * dby > 0 && Math.abs(day) > 6 && Math.abs(dby) > 6 && Math.abs(day) > Math.abs(dax) && Math.abs(dby) > Math.abs(dbx) && Math.abs(d - G.d0) < Math.max(20, 0.2 * G.d0) && Math.abs(Math.sin(G.uh0)) < 0.9;
        G.sub = tilt ? 'tilt' : 'pinch'; G.tapOK = false;
      }
      if (G.sub === 'tilt') { setCam({ d: G.s0.d, az: G.s0.az, pol: clamp(G.s0.pol - ((my - G.my0) / innerHeight) * 2.1, MIN_POL, MAX_POL) }); keepAboveGround(); }
      else {
        const uh = Math.atan2(b.y - a.y, b.x - a.x), da = wrapA(uh - G.uh0) * 180 / Math.PI;
        if (G.uhRef === null && Math.abs(da) >= 12) G.uhRef = uh;       // do 12° sa mapa neotáča (bez skoku)
        const az = G.uhRef === null ? G.s0.az : G.s0.az + wrapA(uh - G.uhRef) * TWIST;
        setCam({ d: clamp(G.s0.d * G.d0 / Math.max(1, d), MIN_D, MAX_D), pol: G.s0.pol, az }); anchorTo(G.A, mx, my); keepAboveGround();
      }
    }
  }, true);
  const TWIST = 1;   // smer otáčania: mapa sa točí spolu s prstami
  function endTouch(ev, cancel) {
    if (drag && drag.id === ev.pointerId) drag = null;
    const f = fingers.get(ev.pointerId); if (!f) return;
    clearTimeout(press); const now = performance.now(); fingers.delete(ev.pointerId);
    if (G && G.mode === 'two') {
      const wasTap = !cancel && G.tapOK && f.maxR <= 10 && now - G.t0 < 300;
      if (wasTap) { const a = G.a0, b = G.b0; zoomAt((a.x + b.x) / 2, (a.y + b.y) / 2, 2); lastTapT = null; G = null; fingers.clear(); return; }
      if (fingers.size === 1) { const r = [...fingers.values()][0]; r.x0 = r.x; r.y0 = r.y; r.maxR = 20; G = { mode: 'pan', id: r.id, A: null, started: false }; G.started = false; r.maxR = 0; G.rest = true; samples = []; return; }
      if (fingers.size === 0) { G = null; return; }
      return;
    }
    if (G && G.mode === 'pan' && fingers.size === 0) {
      const wasTap = !cancel && !G.started && f.maxR <= 10 && now - f.t0 < 500;
      if (wasTap) {
        if (lastTapT && now - lastTapT.t < 300 && Math.hypot(f.x0 - lastTapT.x, f.y0 - lastTapT.y) < 30) { lastTapT = null; zoomAt(f.x0, f.y0, 0.5); }
        else lastTapT = { x: f.x0, y: f.y0, t: now };
      } else if (G.started && !cancel && samples.length > 1) {   // zotrvačnosť po potiahnutí
        const s0 = samples[0], s1 = samples[samples.length - 1], dt = (s1.t - s0.t) / 1000;
        if (dt > 0.01 && now - s1.t < 80) { const vx = (s1.x - s0.x) / dt, vz = (s1.z - s0.z) / dt; if (Math.hypot(vx, vz) > 5) inertia = { vx, vz }; }
      }
      G = null;
    }
  }
  window.addEventListener('pointerup', ev => endTouch(ev, false), true); window.addEventListener('pointercancel', ev => endTouch(ev, true), true);
  // OrbitControls nesmie dostať dotyky (mapu ovláda vlastná obsluha vyššie)
  ['touchstart', 'touchmove', 'touchend', 'touchcancel'].forEach(t => window.addEventListener(t, ev => { if (ev.target === canvas && !walk) ev.stopImmediatePropagation(); }, { capture: true, passive: false }));
  // joystick pre chôdzu na dotykových zariadeniach
  const joy = $('joy'), knob = $('knob'); let jv = { x: 0, y: 0 }, jid = null;
  function joyMove(ev) { const r = joy.getBoundingClientRect(), R = r.width / 2; let dx = ev.clientX - r.left - R, dy = ev.clientY - r.top - R; const m = Math.hypot(dx, dy); if (m > R) { dx *= R / m; dy *= R / m; } jv = { x: dx / R, y: dy / R }; knob.style.transform = `translate(${dx}px,${dy}px)`; }
  function joyEnd(ev) { if (ev.pointerId !== jid) return; jid = null; jv = { x: 0, y: 0 }; knob.style.transform = ''; }
  joy.addEventListener('pointerdown', ev => { ev.preventDefault(); jid = ev.pointerId; try { joy.setPointerCapture(jid); } catch (e) { } joyMove(ev); });
  joy.addEventListener('pointermove', ev => { if (ev.pointerId === jid) joyMove(ev); });
  ['pointerup', 'pointercancel'].forEach(e => joy.addEventListener(e, joyEnd));
  $('badge').addEventListener('click', exitWalk);
  if (TOUCH) { $('badge').textContent = 'PEŠO · ✕ späť do mapy'; if (innerWidth < 700) { $('panel').classList.add('min'); $('btnMin').textContent = '☰'; } }
  addEventListener('keydown', e => { keys[e.code] = true; if (e.code === 'Escape') exitWalk(); });
  addEventListener('keyup', e => { keys[e.code] = false; });
  $('btnWalk').addEventListener('click', () => {
    if (walk) { exitWalk(); return; }
    const p = pick({ clientX: innerWidth / 2, clientY: innerHeight / 2 }) || { x: controls.target.x, z: controls.target.z };
    const dir = new THREE.Vector3().subVectors(controls.target, camera.position); const yw = Math.atan2(-dir.x, -dir.z);
    enterWalk(p.x, p.z, yw);
  });
  $('btnHome').addEventListener('click', () => { if (walk) exitWalk(); camera.position.set(-1500, 6500, 8500); controls.target.set(600, 500, -1200); controls.update(); });
  $('btnMin').addEventListener('click', () => { const p = $('panel'); p.classList.toggle('min'); $('btnMin').textContent = p.classList.contains('min') ? '☰' : '–'; });
  $('lObj').addEventListener('change', e => { showObj = e.target.checked; tiles.forEach(t => { if (t.obj) t.obj.visible = showObj; }); for (const n in MLOAD) if (MLOAD[n] && MLOAD[n].isObject3D) MLOAD[n].visible = showObj; });
  $('lStop').addEventListener('change', e => { showStop = e.target.checked; tiles.forEach(t => { if (t.st) t.st.visible = showStop; }); });
  $('lLamp').addEventListener('change', e => { showLamp = e.target.checked; tiles.forEach(t => { if (t.lm) t.lm.visible = showLamp; }); });
  $('lTree').addEventListener('change', e => { showTree = e.target.checked; tiles.forEach(t => { if (t.tr) t.tr.visible = showTree; }); });
  $('rng').addEventListener('input', e => { detail = parseFloat(e.target.value); $('rngv').textContent = detail.toFixed(1) + '×'; });
  const ov = $('ov');
  ov.addEventListener('click', ev => {
    const r = ov.getBoundingClientRect(), fx = (ev.clientX - r.left) / r.width, fy = (ev.clientY - r.top) / r.height;
    const col = fx * ov.naturalWidth * 6, row = fy * ov.naturalHeight * 6; flyTo(col - HX, row - HY, 700);
  });

  // ------------------------------------------------------------- aktualizácia dlaždíc
  function rectDist(t, cx, cz) {
    const x0 = t.c0 - HX, z0 = t.r0 - HY, x1 = x0 + T, z1 = z0 + T;
    return Math.hypot(Math.max(x0 - cx, 0, cx - x1), Math.max(z0 - cz, 0, cz - z1));
  }
  let lastUpd = 0;
  function update(now) {
    if (now - lastUpd < 400) return; lastUpd = now;
    const cx = camera.position.x, cz = camera.position.z, gy = camera.position.y; let nT = 0, nO = 0, nTr = 0, nL0 = 0;
    const gh = heightAt(cx, cz), vert = Math.max(0, gy - (Number.isFinite(gh) ? gh : 0));   // výška kamery nad terénom
    tiles.forEach(t => {
      const d = rectDist(t, cx, cz);
      const D = LODD.map(v => v * detail);
      const d3 = Math.hypot(d, vert);   // pri lete vysoko netreba detail 1 m (šetrí pamäť grafiky)
      const k = d3 < D[0] ? 0 : d3 < D[1] ? 1 : d3 < D[2] ? 2 : 3;
      setLOD(t, k);
      setObjects(t, d < 900 * detail || (t.obj && d < 1300 * detail));
      setTrees(t, d < 480 * detail || (t.tr && d < 700 * detail));
      setStops(t, STOP.has(t.name) && (d < 300 * detail || (t.st && d < 450 * detail)));
      setLamps(t, LAMP.has(t.name) && (d < 350 * detail || (t.lm && d < 520 * detail)));
      if (t.mesh) nT++; if (t.obj) nO++; if (t.tr) nTr++; if (t.lod === 0) nL0++;
    });
    updateModels(cx, cz);
    $('stat').textContent = `dlaždice: ${nT}/${tiles.size} (detail 1 m: ${nL0}) · budovy: ${nO} · stromy: ${nTr}\nkamera: ${(camera.position.x).toFixed(0)}, ${(camera.position.y).toFixed(0)}, ${(camera.position.z).toFixed(0)}`;
    const dot = $('dot'), r = ov.getBoundingClientRect(); dot.style.left = ((camera.position.x + HX) / 6 / ov.naturalWidth * 100) + '%'; dot.style.top = ((camera.position.z + HY) / 6 / ov.naturalHeight * 100) + '%';
  }
  // ------------------------------------------------------------- autobusy MHD podľa cestovného poriadku (mhd.json z PDF eurobus + trasy OSM)
  const BUS = { data: null, on: true, act: new Map(), free: {}, routes: {}, speed: 1, t0: Date.now(), p0: performance.now() };
  const LCOL = { 1: 0xd62828, 2: 0x1f6fd1, 3: 0x2a9d3a, 4: 0xe08a00, 5: 0x7b3fb0, 7: 0x0097a7, 8: 0xc2185b, 9: 0x5d4037, 10: 0x455a64, 11: 0x9e9d24, 12: 0x3949ab, 14: 0xf4511e, 15: 0x00897b };
  fetch('mhd.json?v=' + GLB_VER).then(r => r.ok ? r.json() : null).then(d => {
    if (!d) return; BUS.data = d;
    for (const id in d.routes) {   // trasa: body (x, z) + kumulatívna dĺžka
      const c = d.routes[id], n = c.length / 2, P = new Float32Array(n * 2), S = new Float32Array(n);
      for (let i = 0; i < n; i++) { P[2 * i] = c[2 * i]; P[2 * i + 1] = -c[2 * i + 1]; if (i) S[i] = S[i - 1] + Math.hypot(P[2 * i] - P[2 * i - 2], P[2 * i + 1] - P[2 * i - 1]); }
      BUS.routes[id] = { P, S };
    }
  }).catch(() => { });
  function busClock() { return new Date(BUS.t0 + (performance.now() - BUS.p0) * BUS.speed); }
  // model SOR NB 12 (12 m, nízkopodlažný, 3 dvere) vo farbách eurobus CITY; textúry kreslené na plátne, zdieľané podľa linky
  const BUSL = 12, BUSW = 2.55, BUSH = 2.95, BUSZ = 0.32, FAX = 2.75, RAX = 8.65;   // dĺžka, šírka, výška karosérie, svetlá výška, nápravy od čela
  const BUSTEX = {};
  function cvs(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d')]; }
  function ledText(x, txt, cx, cy, w, h) {   // čierny displej s oranžovým textom
    x.fillStyle = '#111'; x.fillRect(cx, cy, w, h);
    x.fillStyle = '#ffb01e'; x.font = `bold ${Math.round(h * 0.8)}px sans-serif`; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(txt, cx + w / 2, cy + h / 2 + 1);
  }
  function logo(x, cx, cy, s, city) {   // eurobus (CITY)
    x.save(); x.textBaseline = 'alphabetic'; x.textAlign = 'left';
    x.strokeStyle = '#2b3a8f'; x.lineWidth = s * 0.07; x.beginPath(); x.arc(cx + s * 0.32, cy - s * 0.3, s * 0.3, 0, 7); x.stroke();
    x.fillStyle = '#d0234d'; x.font = `bold ${s * 0.36}px sans-serif`; x.fillText('E3', cx + s * 0.1, cy - s * 0.17);
    x.font = `bold ${s * 0.72}px sans-serif`; x.fillStyle = '#2b3a8f'; x.fillText('euro', cx + s * 0.72, cy); const w = x.measureText('euro').width;
    x.fillStyle = '#d0234d'; x.fillText('bus', cx + s * 0.72 + w, cy);
    if (city) { x.font = `bold ${s * 0.36}px sans-serif`; x.fillStyle = '#d0234d'; x.fillText('CITY', cx + s * 0.72 + w * 1.05, cy + s * 0.42); }
    x.restore();
  }
  function busSide(line, right) {   // bok 12 m × 3,27 m (od zeme po strechu), čelo vpravo
    const [c, x] = cvs(1536, 420), k = 1536 / BUSL, Y = m => 420 - m * 420 / (BUSZ + BUSH);   // m = výška nad zemou
    x.fillStyle = '#f4f4f2'; x.fillRect(0, 0, 1536, 420);
    const fx = m => (BUSL - m) * k;   // m = vzdialenosť od čela
    // vlna ružová a modrá (od zadu dole dopredu)
    const wave = (col, o, th) => { x.fillStyle = col; x.beginPath(); x.moveTo(0, Y(1.55 + o)); x.bezierCurveTo(fx(8.5), Y(1.55 + o), fx(5.5), Y(0.55 + o), fx(0.4), Y(0.75 + o)); x.lineTo(fx(0.4), Y(0.75 + o - th)); x.bezierCurveTo(fx(5.5), Y(0.55 + o - th), fx(8.5), Y(1.55 + o - th), 0, Y(1.55 + o - th)); x.fill(); };
    wave('#c8336e', 0.0, 0.16); wave('#2b3a8f', -0.24, 0.13);
    // pás okien
    x.fillStyle = '#1b2228'; x.fillRect(fx(11.75), Y(2.78), fx(0.15) - fx(11.75), Y(1.12) - Y(2.78));
    x.fillStyle = '#3a4650'; for (let m = 1.3; m < 11.6; m += 1.45) x.fillRect(fx(m) - 3, Y(2.78), 6, Y(1.12) - Y(2.78));   // stĺpiky
    ledText(x, line, fx(2.2), Y(2.72), (fx(0.8) - fx(2.2)), Y(2.45) - Y(2.72));
    // dvere (pravá strana): predné, stredné, zadné
    const doors = right ? [[0.35, 1.6], [5.0, 6.25], [9.6, 10.85]] : [];
    for (const [a, b] of doors) {
      x.fillStyle = '#9aa3a8'; x.fillRect(fx(b), Y(2.8), fx(a) - fx(b), Y(BUSZ) - Y(2.8));
      x.fillStyle = '#26313a'; x.fillRect(fx(b) + 5, Y(2.75), fx(a) - fx(b) - 10, Y(BUSZ + 0.05) - Y(2.75));
      x.fillStyle = '#9aa3a8'; x.fillRect((fx(a) + fx(b)) / 2 - 2, Y(2.8), 4, Y(BUSZ) - Y(2.8));
    }
    // podbehy kolies
    x.fillStyle = '#2b2b2b'; x.fillRect(0, Y(0.3), 1536, Y(0) - Y(0.3));   // podvozok
    x.fillStyle = '#1c1c1c'; for (const ax of [FAX, RAX]) { x.beginPath(); x.arc(fx(ax), Y(0.5), 0.6 * k, Math.PI, 0); x.lineTo(fx(ax) + 0.6 * k, 420); x.lineTo(fx(ax) - 0.6 * k, 420); x.fill(); }
    logo(x, fx(right ? 9.2 : 9.0), Y(0.62), 0.55 * k, true);
    x.fillStyle = '#d9d9d6'; x.fillRect(0, 0, 1536, 6);
    return c;
  }
  function busEnd(line, front) {   // čelo / zadok 2,55 × 3,27 m
    const [c, x] = cvs(256, 328), k = 256 / BUSW, Y = m => 328 - m * 328 / (BUSZ + BUSH);
    x.fillStyle = '#f4f4f2'; x.fillRect(0, 0, 256, 328);
    x.fillStyle = '#2b2b2b'; x.fillRect(0, Y(0.3), 256, Y(0) - Y(0.3));
    if (front) {
      x.fillStyle = '#1b2228'; x.fillRect(10, Y(2.9), 236, Y(1.0) - Y(2.9));
      ledText(x, line, 30, Y(3.15), 196, Y(2.92) - Y(3.15));
      x.fillStyle = '#e8edf0'; x.fillRect(18, Y(0.78), 46, 16); x.fillRect(192, Y(0.78), 46, 16);   // svetlá
      x.fillStyle = '#222'; x.fillRect(40, Y(0.42), 176, 14);
      logo(x, 44, Y(0.88), 30, false);
    } else {
      x.fillStyle = '#1b2228'; x.fillRect(24, Y(2.85), 208, Y(2.0) - Y(2.85));
      ledText(x, line, 78, Y(3.12), 100, Y(2.9) - Y(3.12));
      x.fillStyle = '#c62828'; x.fillRect(12, Y(1.0), 26, 30); x.fillRect(218, Y(1.0), 26, 30);
      x.fillStyle = '#bfc3c4'; for (let i = 0; i < 6; i++) x.fillRect(60, Y(1.75) + i * 12, 136, 5);   // mriežka motora
      logo(x, 62, Y(0.6), 26, false);
    }
    return c;
  }
  function busMats(line) {
    if (BUSTEX[line]) return BUSTEX[line];
    const t = c => { const tx = new THREE.CanvasTexture(c); tx.encoding = THREE.sRGBEncoding; tx.anisotropy = maxA; return tx; };
    const M = c => new THREE.MeshLambertMaterial({ map: t(c) });
    const roof = new THREE.MeshLambertMaterial({ color: 0xe6e6e3 });
    // poradie stien BoxGeometry: +x (čelo), -x (zadok), +y, -y, +z (pravý bok), -z (ľavý bok)
    const sideR = busSide(line, true), sideL = busSide(line, false);
    const mL = M(sideL); mL.map.wrapS = THREE.RepeatWrapping; mL.map.repeat.x = -1; mL.map.offset.x = 1;   // ľavý bok: čelo vľavo
    BUSTEX[line] = [M(busEnd(line, true)), M(busEnd(line, false)), roof, roof, M(sideR), mL];
    return BUSTEX[line];
  }
  let BUSGEO = null;
  function makeBus(line) {
    if (!BUSGEO) {
      BUSGEO = {
        body: new THREE.BoxGeometry(BUSL, BUSZ + BUSH, BUSW),
        ac: new THREE.BoxGeometry(3.2, 0.32, 1.7), pod: new THREE.BoxGeometry(2.2, 0.28, 1.4),
        wheel: new THREE.CylinderGeometry(0.5, 0.5, 0.32, 16), hub: new THREE.CylinderGeometry(0.28, 0.28, 0.34, 10),
        acM: new THREE.MeshLambertMaterial({ color: 0xdcdcd8 }), tyre: new THREE.MeshLambertMaterial({ color: 0x1a1a1a }), hubM: new THREE.MeshLambertMaterial({ color: 0x6d7275 }),
        mirror: new THREE.BoxGeometry(0.12, 0.35, 0.08)
      };
    }
    const G = BUSGEO, g = new THREE.Group();
    const body = new THREE.Mesh(G.body, busMats(line)); body.position.set(BUSL / 2 - BUSL / 2, (BUSZ + BUSH) / 2, 0); g.add(body);
    // spodok karosérie je od zeme BUSZ, ale textúra ide od zeme -> telo začína pri zemi a podbehy kolies sú v textúre
    const ac = new THREE.Mesh(G.ac, G.acM); ac.position.set(0.8, BUSZ + BUSH + 0.16, 0); g.add(ac);
    const pod = new THREE.Mesh(G.pod, G.acM); pod.position.set(-4.4, BUSZ + BUSH + 0.14, 0); g.add(pod);
    for (const ax of [FAX, RAX]) for (const s of [1, -1]) {
      const w = new THREE.Mesh(G.wheel, G.tyre); w.rotation.x = Math.PI / 2; w.position.set(BUSL / 2 - ax, 0.5, s * (BUSW / 2 - 0.15)); g.add(w);
      const h = new THREE.Mesh(G.hub, G.hubM); h.rotation.x = Math.PI / 2; h.position.copy(w.position); g.add(h);
    }
    for (const s of [1, -1]) { const m = new THREE.Mesh(G.mirror, G.tyre); m.position.set(BUSL / 2 + 0.25, 2.5, s * (BUSW / 2 + 0.05)); g.add(m); }
    // číslo linky nad autobusom (len pri pohľade zďaleka)
    const [cv, cx] = cvs(128, 64), col = LCOL[line] || 0x1f6fd1;
    cx.fillStyle = '#' + col.toString(16).padStart(6, '0'); cx.fillRect(0, 0, 128, 64); cx.fillStyle = '#fff'; cx.font = 'bold 48px sans-serif'; cx.textAlign = 'center'; cx.textBaseline = 'middle'; cx.fillText(line, 64, 34);
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(cv) })); sp.scale.set(8, 4, 1); sp.position.y = 7; g.add(sp);
    g.userData.line = line; g.userData.sp = sp; return g;
  }
  function routeAt(r, s) {   // bod a smer na trase vo vzdialenosti s
    const S = r.S, P = r.P; let lo = 0, hi = S.length - 1; s = Math.max(0, Math.min(S[hi], s));
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (S[m] <= s) lo = m; else hi = m; }
    const f = (s - S[lo]) / Math.max(1e-6, S[hi] - S[lo]);
    return [P[2 * lo] + (P[2 * hi] - P[2 * lo]) * f, P[2 * lo + 1] + (P[2 * hi + 1] - P[2 * lo + 1]) * f];
  }
  function tripPos(tr, m) {   // vzdialenosť po trase v čase m (min); státie na zastávke ~20 s
    const T = tr.t, S = tr.s; if (m < T[0] - 0.33 || m > T[T.length - 1]) return null;
    if (m <= T[0]) return S[0];
    for (let i = 0; i < T.length - 1; i++) {
      if (m < T[i + 1]) {
        const dep = T[i], arr = T[i + 1] - Math.min(0.33, (T[i + 1] - T[i]) * 0.3);
        if (m >= arr) return S[i + 1];
        const f = (m - dep) / Math.max(1e-3, arr - dep), e = f * f * (3 - 2 * f);
        return S[i] + (S[i + 1] - S[i]) * (0.15 * f + 0.85 * e);
      }
    }
    return S[S.length - 1];
  }
  let busN = 0;
  function updateBuses() {
    const d = BUS.data; let used = 0; const seen = new Set();
    if (d && BUS.on && (showObj || walk)) {
      const now = busClock(), dow = now.getDay(), code = dow === 0 ? 'N' : dow === 6 ? 'S' : 'P';
      const m = now.getHours() * 60 + now.getMinutes() + now.getSeconds() / 60 + now.getMilliseconds() / 60000;
      const cx = camera.position.x, cz = camera.position.z, lim = 1800 * detail;
      for (let k = 0; k < d.trips.length; k++) {
        const tr = d.trips[k];
        if (tr.d && !tr.d.includes(code)) continue;
        let s = tripPos(tr, m); if (s === null) { s = tripPos(tr, m + 1440); if (s === null) continue; }
        const r = BUS.routes[tr.r]; if (!r) continue;
        const a = routeAt(r, s - 5), b = routeAt(r, s + 5), p = routeAt(r, s);
        let dx = b[0] - a[0], dz = b[1] - a[1]; const L = Math.hypot(dx, dz) || 1; dx /= L; dz /= L;
        const x = p[0] - dz * 1.8, z = p[1] + dx * 1.8;   // jazda vpravo od osi cesty
        if (Math.hypot(x - cx, z - cz) > lim) continue;
        let g = BUS.act.get(k);
        if (!g) { const fl = BUS.free[tr.l]; g = fl && fl.length ? fl.pop() : makeBus(tr.l); BUS.act.set(k, g); scene.add(g); }
        seen.add(k);
        const h0 = heightAt(x - dx * 4, z - dz * 4), h1 = heightAt(x + dx * 4, z + dz * 4), hm = heightAt(x, z);
        const y = Number.isFinite(hm) ? hm : (Number.isFinite(h0) ? h0 : 0);
        g.position.set(x, y + 0.05, z); g.rotation.set(0, 0, 0); g.rotation.y = Math.atan2(-dz, dx);
        if (Number.isFinite(h0) && Number.isFinite(h1)) g.rotation.z = Math.atan2(h1 - h0, 8);
        g.userData.sp.visible = Math.hypot(x - cx, z - cz, camera.position.y - y) > 120;
        g.visible = true; used++;
      }
    }
    for (const [k, g] of BUS.act) if (!seen.has(k)) { scene.remove(g); BUS.act.delete(k); (BUS.free[g.userData.line] = BUS.free[g.userData.line] || []).push(g); }
    busN = used;
    if (d && performance.now() - (BUS.lastTxt || 0) > 1000) { BUS.lastTxt = performance.now(); const c = busClock(); $('busInfo').textContent = `${String(c.getHours()).padStart(2, '0')}:${String(c.getMinutes()).padStart(2, '0')} · v okolí ${used === 1 ? 'jazdí 1 autobus' : used >= 2 && used <= 4 ? `jazdia ${used} autobusy` : `jazdí ${used} autobusov`}`; }
  }
  $('lBus').addEventListener('change', e => { BUS.on = e.target.checked; });
  $('busSpeed').addEventListener('change', e => { const c = busClock().getTime(); BUS.t0 = c; BUS.p0 = performance.now(); BUS.speed = +e.target.value; });
  let last = performance.now();
  function loop(now) {
    requestAnimationFrame(loop); const dt = Math.min(0.05, (now - last) / 1000); last = now;
    if (walk) {
      let sp = (keys.ShiftLeft || keys.ShiftRight ? 12 : 3.5) * dt; let f = 0, s = 0;
      if (keys.KeyW || keys.ArrowUp) f += 1; if (keys.KeyS || keys.ArrowDown) f -= 1; if (keys.KeyD || keys.ArrowRight) s += 1; if (keys.KeyA || keys.ArrowLeft) s -= 1;
      if (jid !== null) { const m = Math.hypot(jv.x, jv.y); if (m > 0.15) { f = -jv.y; s = jv.x; sp = (3.5 + 8.5 * Math.max(0, (m - 0.75) / 0.25)) * dt; } }   // joystick: okraj = beh
      if (f || s) { const nx = camera.position.x + (-Math.sin(yaw) * f + Math.cos(yaw) * s) * sp, nz = camera.position.z + (-Math.cos(yaw) * f - Math.sin(yaw) * s) * sp, h = heightAt(nx, nz); if (h === h) { camera.position.x = nx; camera.position.z = nz; } }
      const gy = groundAt(camera.position.x, camera.position.z, camera.position.y - EYE); if (gy === gy) camera.position.y += ((gy + EYE) - camera.position.y) * Math.min(1, dt * 12);
    } else { stepAnim(now); stepInertia(dt); controls.update(); updateHud(now); }
    update(now); updateBuses(); renderer.render(scene, camera);
  }
  (async function init() {
    try {
      IDX = await (await fetch('index.json')).json(); try { ORTHO_ROOF = new Set(await (await fetch('omask.json?v=' + GLB_VER)).json()); } catch (e) { } HX = (IDX.C - 1) / 2; HY = (IDX.R - 1) / 2; ZR = IDX.ZMAX - IDX.ZMIN; T = IDX.T;
      IDX.tiles.forEach(i => tiles.set(i.name, Object.assign({}, i, { lod: -1, heights: [null, null, null, null], mesh: null, obj: null, tr: null, lm: null, st: null })));
      $('lmsg').textContent = 'Načítavam hrubý terén celého mesta…';
      const all = [...tiles.values()]; await Promise.all(all.map(t => setLOD(t, 3)));
      // štart: centrum mesta (dlaždica 3_6)
      flyTo(821, -1709, 1400); window.__app = { tiles, scene, camera, controls, heightAt, BUS };
      $('loader').style.display = 'none'; requestAnimationFrame(loop);
    } catch (e) { $('lmsg').textContent = 'Chyba: ' + e.message; console.error(e); }
  })();
})();
