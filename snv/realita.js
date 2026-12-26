// Režim ?realita: čo najrealistickejší pohľad na centrum SNV so skutočným počasím (Open-Meteo, bez kľúča).
// Fyzikálna obloha (Preetham), poloha slnka podľa času, mraky, hviezdy, tiene, dážď, sneh, hmla, búrka s bleskami,
// filmové spracovanie obrazu (HDR, bloom, lúče slnka, farebné ladenie, vinetácia, zrno, kvapky na objektíve), zvuk počasia.
(function () {
  const LAT = 48.944, LON = 20.566, CENTER = [821, -1709];
  const $ = id => document.getElementById(id);
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), lerp = (a, b, t) => a + (b - a) * t;
  const sstep = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

  // ---------- poloha slnka (NOAA, zjednodušene): výška a azimut v stupňoch
  function sunPos(ms) {
    const r = Math.PI / 180, d = ms / 86400000 + 2440587.5 - 2451545.0;
    const g = ((357.529 + 0.98560028 * d) % 360) * r, q = (280.459 + 0.98564736 * d) % 360;
    const l = (q + 1.915 * Math.sin(g) + 0.020 * Math.sin(2 * g)) * r, e = (23.439 - 0.00000036 * d) * r;
    const ra = Math.atan2(Math.cos(e) * Math.sin(l), Math.cos(l)), dec = Math.asin(Math.sin(e) * Math.sin(l));
    const ha = (((18.697374558 + 24.06570982441908 * d) % 24) * 15 + LON) * r - ra, la = LAT * r;
    const el = Math.asin(Math.sin(la) * Math.sin(dec) + Math.cos(la) * Math.cos(dec) * Math.cos(ha));
    const az = Math.atan2(Math.sin(ha), Math.cos(ha) * Math.sin(la) - Math.tan(dec) * Math.cos(la)) + Math.PI;   // od severu v smere hodín
    return { el: el / r, az };
  }

  // ---------- počasie: kódy WMO -> stav
  const DESC = { 0: 'jasno', 1: 'prevažne jasno', 2: 'polojasno', 3: 'zamračené', 45: 'hmla', 48: 'hmla s námrazou', 51: 'slabé mrholenie', 53: 'mrholenie', 55: 'silné mrholenie', 56: 'mrznúce mrholenie', 57: 'mrznúce mrholenie', 61: 'slabý dážď', 63: 'dážď', 65: 'silný dážď', 66: 'mrznúci dážď', 67: 'mrznúci dážď', 71: 'slabé sneženie', 73: 'sneženie', 75: 'husté sneženie', 77: 'snehové zrná', 80: 'prehánky', 81: 'prehánky', 82: 'silné prehánky', 85: 'snehové prehánky', 86: 'snehové prehánky', 95: 'búrka', 96: 'búrka s krupobitím', 99: 'búrka s krupobitím' };
  const PRESET = {
    jasno: { cloud: 0.05, rain: 0, snow: 0, fog: 0, storm: 0, wind: 2 },
    polojasno: { cloud: 0.45, rain: 0, snow: 0, fog: 0, storm: 0, wind: 4 },
    zamracene: { cloud: 0.95, rain: 0, snow: 0, fog: 0.1, storm: 0, wind: 5 },
    dazd: { cloud: 1, rain: 0.45, snow: 0, fog: 0.2, storm: 0, wind: 5 },
    lejak: { cloud: 1, rain: 1, snow: 0, fog: 0.35, storm: 0, wind: 9 },
    burka: { cloud: 1, rain: 0.9, snow: 0, fog: 0.25, storm: 1, wind: 12 },
    sneh: { cloud: 1, rain: 0, snow: 0.7, fog: 0.3, storm: 0, wind: 3 },
    hmla: { cloud: 0.8, rain: 0, snow: 0, fog: 1, storm: 0, wind: 1 },
  };
  function fromApi(c) {
    const w = c.weather_code, p = c.precipitation || 0;
    const s = { cloud: (c.cloud_cover ?? 50) / 100, rain: 0, snow: 0, fog: 0, storm: 0, wind: (c.wind_speed_10m || 0) / 3.6 };
    if (w === 45 || w === 48) s.fog = 1;
    if ((w >= 51 && w <= 67) || (w >= 80 && w <= 82)) s.rain = clamp(Math.max(p / 6, w % 10 === 1 ? 0.25 : w % 10 === 3 ? 0.5 : 0.85), 0.15, 1);
    if ((w >= 71 && w <= 77) || w === 85 || w === 86) s.snow = clamp(Math.max(p / 3, 0.35), 0.2, 1);
    if (w >= 95) { s.storm = 1; s.rain = Math.max(s.rain, 0.8); }
    if (c.visibility != null && c.visibility < 4000) s.fog = Math.max(s.fog, 1 - c.visibility / 4000);
    if (s.rain || s.snow) s.fog = Math.max(s.fog, 0.15 + 0.2 * (s.rain + s.snow));
    return s;
  }

  const ST = { live: null, liveRaw: null, pick: 'real', hour: null, W: { cloud: 0.3, rain: 0, snow: 0, fog: 0, storm: 0, wind: 3 }, windDir: 270, wet: 0, flash: 0, nextBolt: 5, sound: null };
  async function loadWeather() {
    try {
      const u = `https://api.open-meteo.com/v1/forecast?latitude=${LAT}&longitude=${LON}&current=temperature_2m,relative_humidity_2m,precipitation,weather_code,cloud_cover,wind_speed_10m,wind_direction_10m,visibility&timezone=Europe%2FBratislava`;
      const j = await (await fetch(u)).json(); ST.liveRaw = j.current; ST.live = fromApi(j.current); ST.windDir = j.current.wind_direction_10m ?? 270; showNow();
    } catch (e) { ST.liveRaw = null; ST.live = PRESET.polojasno; showNow(); }
  }
  const target = () => ST.pick === 'real' ? (ST.live || PRESET.polojasno) : PRESET[ST.pick];

  // ---------- UI
  const css = document.createElement('style');
  css.textContent = `#rl{display:flex;flex-wrap:wrap;gap:6px;align-items:center;margin-top:6px;font:13px system-ui,sans-serif;color:inherit}
  #rl select,#rl button{font:inherit;padding:3px 7px}#rl input[type=range]{flex:1 1 100%}#rlNow{font-weight:600;width:100%}`;
  document.head.appendChild(css);
  const ui = document.createElement('div'); ui.id = 'rl';
  ui.innerHTML = `<span id="rlNow">Načítavam počasie…</span>
  <select id="rlW"><option value="real">skutočné počasie</option><option value="jasno">jasno</option><option value="polojasno">polojasno</option><option value="zamracene">zamračené</option><option value="dazd">dážď</option><option value="lejak">lejak</option><option value="burka">búrka</option><option value="sneh">sneženie</option><option value="hmla">hmla</option></select>
  <input type="range" id="rlT" min="0" max="24" step="0.25"><span id="rlTl">teraz</span><button id="rlTn">Teraz</button><button id="rlS">🔇 Zvuk</button>`;
  const pb = $('pbody') || document.body;
  const hPog = document.createElement('h2'); hPog.textContent = 'Počasie';
  const hDos = [...pb.querySelectorAll('h2')].find(h => h.textContent.startsWith('Dosah detailu'));
  if (hDos) { pb.insertBefore(hPog, hDos); pb.insertBefore(ui, hDos); } else pb.append(hPog, ui);
  function showNow() {
    const c = ST.liveRaw;
    $('rlNow').textContent = c ? `SNV teraz: ${Math.round(c.temperature_2m)} °C · ${DESC[c.weather_code] || '—'} · vietor ${Math.round(c.wind_speed_10m)} km/h` : 'Počasie nedostupné';
  }
  $('rlW').onchange = e => { ST.pick = e.target.value; };
  const nowHour = () => { const d = new Date(); return d.getHours() + d.getMinutes() / 60; };
  $('rlT').value = nowHour();
  $('rlT').oninput = e => { ST.hour = +e.target.value; const h = Math.floor(ST.hour % 24), m = Math.round((ST.hour % 1) * 60); $('rlTl').textContent = `${h}:${String(m).padStart(2, '0')}`; };
  $('rlTn').onclick = () => { ST.hour = null; $('rlT').value = nowHour(); $('rlTl').textContent = 'teraz'; };
  $('rlS').onclick = () => { if (ST.sound) { ST.sound.ctx.close(); ST.sound = null; $('rlS').textContent = '🔇 Zvuk'; } else { ST.sound = makeSound(); $('rlS').textContent = '🔊 Zvuk'; } };
  function timeMs() {
    if (ST.hour == null) return Date.now();
    const d = new Date(); d.setHours(0, 0, 0, 0); return d.getTime() + ST.hour * 3600000;
  }

  // ---------- zvuk: dážď, vietor, hrom (syntetizovaný šum, bez súborov)
  function makeSound() {
    const ctx = new (window.AudioContext || window.webkitAudioContext)(), len = ctx.sampleRate * 2, buf = ctx.createBuffer(1, len, ctx.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    const noise = (type, f, q) => { const s = ctx.createBufferSource(); s.buffer = buf; s.loop = true; const fl = ctx.createBiquadFilter(); fl.type = type; fl.frequency.value = f; fl.Q.value = q; const g = ctx.createGain(); g.gain.value = 0; s.connect(fl).connect(g).connect(ctx.destination); s.start(); return g; };
    const rain = noise('bandpass', 2500, 0.4), rainLo = noise('lowpass', 700, 0.5), wind = noise('lowpass', 350, 1.2);
    return { ctx, rain, rainLo, wind, thunder(delay, power) {
      const s = ctx.createBufferSource(); s.buffer = buf; const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 160; const g = ctx.createGain(), t = ctx.currentTime + delay;
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.9 * power, t + 0.08); g.gain.exponentialRampToValueAtTime(0.25 * power, t + 0.9); g.gain.exponentialRampToValueAtTime(0.001, t + 4.5);
      s.connect(f).connect(g).connect(ctx.destination); s.start(t); s.stop(t + 5);
    } };
  }

  // ---------- čaká na mapu
  const wait = setInterval(() => { if (window.__app && window.__app.renderer) { clearInterval(wait); start(window.__app); } }, 200);

  function start(A) {
    const { renderer, scene, camera, controls, hemi, sun } = A;
    camera.far = 40000; camera.updateProjectionMatrix();
    // pohľad na centrum (Radničné námestie) šikmo, ako z dronu
    const CEN = A.center || CENTER, CAM = A.startCam || [-210, 85, 190];
    const h0 = A.heightAt(CEN[0], CEN[1]), gy = h0 === h0 ? h0 : 450;
    if (!window.__pohladDany) controls.target.set(CEN[0], gy, CEN[1]), camera.position.set(CEN[0] + CAM[0], gy + CAM[1], CEN[1] + CAM[2]);
    controls.update();

    // tiene
    renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    sun.castShadow = true; const SM = Math.min(A.low ? 2048 : 4096, renderer.capabilities.maxTextureSize);
    sun.shadow.mapSize.set(SM, SM); const sc = sun.shadow.camera, SR = A.shadowR || 320; sc.left = sc.bottom = -SR; sc.right = sc.top = SR; sc.near = 10; sc.far = 4000; sc.updateProjectionMatrix();
    sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.6; scene.add(sun.target);
    const done = new WeakSet(), OWN = new Set();
    function shadowFlags() {
      scene.traverse(o => {
        if (!o.isMesh || OWN.has(o) || o.userData.rlOwn || done.has(o)) return; done.add(o);
        const ms = Array.isArray(o.material) ? o.material : [o.material];
        if (ms.some(m => !m || m.isShaderMaterial || m.transparent || m.blending === THREE.AdditiveBlending)) return;
        o.receiveShadow = true; o.castShadow = !o.isInstancedMesh || o.count < 5000;
        ms.forEach(m => { m.needsUpdate = true; });
      });
    }
    setInterval(shadowFlags, 2500); shadowFlags();
    let TREES = null; try { TREES = window.RL_TREES ? window.RL_TREES(A) : null; } catch (e) { console.error('stromy', e); }

    // ---------- obloha (Preetham, podľa three.js Sky) + šedý závoj pri oblačnosti
    const skyMat = new THREE.ShaderMaterial({
      uniforms: { sunPosition: { value: new THREE.Vector3() }, turbidity: { value: 6 }, rayleigh: { value: 1.6 }, mieCoefficient: { value: 0.005 }, mieDirectionalG: { value: 0.8 }, up: { value: new THREE.Vector3(0, 1, 0) },
        uExp: { value: 0.3 }, uCloud: { value: 0 }, uGray: { value: new THREE.Color() }, uNight: { value: 0 }, uFlash: { value: 0 } },
      vertexShader: `uniform vec3 sunPosition; uniform float rayleigh, turbidity, mieCoefficient; uniform vec3 up;
        varying vec3 vWorldPosition, vSunDirection, vBetaR, vBetaM; varying float vSunfade, vSunE;
        const float e = 2.718281828459045; const vec3 totalRayleigh = vec3(5.804542996261093E-6, 1.3562911419845635E-5, 3.0265902468824876E-5);
        const vec3 MieConst = vec3(1.8399918514433978E14, 2.7798023919660528E14, 4.0790479543861094E14);
        const float cutoffAngle = 1.6110731556870734; const float steepness = 1.5; const float EE = 1000.0;
        float sunIntensity(float c) { c = clamp(c, -1.0, 1.0); return EE * max(0.0, 1.0 - pow(e, -((cutoffAngle - acos(c)) / steepness))); }
        vec3 totalMie(float T) { float c = (0.2 * T) * 10E-18; return 0.434 * c * MieConst; }
        void main() { vec4 wp = modelMatrix * vec4(position, 1.0); vWorldPosition = wp.xyz;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); gl_Position.z = gl_Position.w;
          vSunDirection = normalize(sunPosition); vSunE = sunIntensity(dot(vSunDirection, up));
          vSunfade = 1.0 - clamp(1.0 - exp(sunPosition.y / 450000.0), 0.0, 1.0);
          vBetaR = totalRayleigh * (rayleigh - (1.0 - vSunfade)); vBetaM = totalMie(turbidity) * mieCoefficient; }`,
      fragmentShader: `varying vec3 vWorldPosition, vSunDirection, vBetaR, vBetaM; varying float vSunfade, vSunE;
        uniform float mieDirectionalG, uExp, uCloud, uNight, uFlash; uniform vec3 up, uGray;
        const float pi = 3.141592653589793; const float rayleighZenithLength = 8.4E3; const float mieZenithLength = 1.25E3;
        const float sunAngularDiameterCos = 0.99995; const float T3 = 0.05968310365946075; const float T4 = 0.07957747154594767;
        float rayleighPhase(float c) { return T3 * (1.0 + c * c); }
        float hgPhase(float c, float g) { float g2 = g * g; return T4 * ((1.0 - g2) / pow(1.0 - 2.0 * g * c + g2, 1.5)); }
        void main() {
          vec3 direction = normalize(vWorldPosition - cameraPosition);
          float zenithAngle = acos(max(0.0, dot(up, direction)));
          float inv = 1.0 / (cos(zenithAngle) + 0.15 * pow(93.885 - ((zenithAngle * 180.0) / pi), -1.253));
          vec3 Fex = exp(-(vBetaR * rayleighZenithLength * inv + vBetaM * mieZenithLength * inv));
          float cosTheta = dot(direction, vSunDirection);
          vec3 bT = vBetaR * rayleighPhase(cosTheta * 0.5 + 0.5) + vBetaM * hgPhase(cosTheta, mieDirectionalG);
          vec3 Lin = pow(vSunE * (bT / (vBetaR + vBetaM)) * (1.0 - Fex), vec3(1.5));
          Lin *= mix(vec3(1.0), pow(vSunE * (bT / (vBetaR + vBetaM)) * Fex, vec3(0.5)), clamp(pow(1.0 - dot(up, vSunDirection), 5.0), 0.0, 1.0));
          vec3 L0 = vec3(0.1) * Fex; float sundisk = smoothstep(sunAngularDiameterCos, sunAngularDiameterCos + 0.00002, cosTheta);
          L0 += (vSunE * 19000.0 * Fex) * sundisk * (1.0 - uCloud);
          vec3 tex = (Lin + L0) * 0.04 + vec3(0.0, 0.0003, 0.00075);
          vec3 col = pow(tex, vec3(1.0 / (1.2 + (1.2 * vSunfade)))) * uExp;
          float h = clamp(direction.y, 0.0, 1.0);
          vec3 night = mix(vec3(0.012, 0.02, 0.045), vec3(0.002, 0.005, 0.015), h);
          col = mix(col, night, uNight);
          vec3 gray = uGray * mix(1.0, 0.8, h);
          col = mix(col, gray, uCloud * 0.92);
          col += vec3(0.75, 0.8, 1.0) * uFlash;
          gl_FragColor = vec4(col, 1.0); }`,
      side: THREE.BackSide, depthWrite: false, fog: false,
    });
    const sky = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), skyMat); sky.scale.setScalar(30000); sky.renderOrder = -10; sky.frustumCulled = false; scene.add(sky); OWN.add(sky);

    // ---------- hviezdy
    const SN = 2500, sp = new Float32Array(SN * 3);
    for (let i = 0; i < SN; i++) { const u = Math.random(), v = Math.random() * 0.95, th = 2 * Math.PI * u, ph = Math.acos(1 - v); sp.set([Math.sin(ph) * Math.cos(th) * 14000, Math.cos(ph) * 14000, Math.sin(ph) * Math.sin(th) * 14000], i * 3); }
    const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.BufferAttribute(sp, 3));
    const starM = new THREE.PointsMaterial({ color: 0xffffff, size: 1.6, sizeAttenuation: false, transparent: true, opacity: 0, depthWrite: false, fog: false });
    const stars = new THREE.Points(sg, starM); stars.frustumCulled = false; stars.renderOrder = -9; scene.add(stars);

    // ---------- mraky: vrstva s procedurálnym šumom (fbm), osvetlená slnkom, unášaná vetrom
    const NOISE = `float hash(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
      float noise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
      float fbm(vec2 p){ float v = 0.0, a = 0.5; for (int i = 0; i < 6; i++) { v += a * noise(p); p = p * 2.03 + vec2(17.1, 9.3); a *= 0.5; } return v; }`;
    const cloudMat = new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 }, uCover: { value: 0.3 }, uDark: { value: 0 }, uWind: { value: new THREE.Vector2() }, uSunDir: { value: new THREE.Vector3() }, uSunCol: { value: new THREE.Color() }, uShade: { value: new THREE.Color() }, uHor: { value: new THREE.Color() }, uFlash: { value: 0 } },
      vertexShader: `varying vec3 vW; void main(){ vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
      fragmentShader: `varying vec3 vW; uniform float uTime, uCover, uDark, uFlash; uniform vec2 uWind; uniform vec3 uSunDir, uSunCol, uShade, uHor; ${NOISE}
        void main(){
          vec2 p = (vW.xz + uWind * uTime) * 0.00042;
          float n = fbm(p), th = 0.82 - uCover * 0.86;
          float d = smoothstep(th, th + 0.22, n);
          if (d < 0.01) discard;
          float n2 = fbm(p + uSunDir.xz * 0.06);
          float lit = clamp(0.55 + (n - n2) * 4.0 + 0.25 * (1.0 - d), 0.0, 1.0);
          vec3 col = mix(uShade, uSunCol, lit) * (1.0 - 0.55 * uDark) + vec3(0.8, 0.85, 1.0) * uFlash * 1.6;
          float dist = length(vW.xz - cameraPosition.xz);
          col = mix(col, uHor, smoothstep(2500.0, 17000.0, dist));
          gl_FragColor = vec4(col, d * (1.0 - smoothstep(12000.0, 19000.0, dist)) * 0.96); }`,
      transparent: true, depthWrite: false, fog: false, side: THREE.DoubleSide,
    });
    const clouds = new THREE.Mesh(new THREE.PlaneGeometry(40000, 40000).rotateX(-Math.PI / 2), cloudMat); clouds.renderOrder = -8; clouds.frustumCulled = false; scene.add(clouds); OWN.add(clouds);

    // ---------- dážď (čiary) a sneh (body): poloha počítaná v shaderi okolo kamery
    const BOX = 140, HH = 90;
    function particles(n, rain) {
      const g = new THREE.BufferGeometry(), per = rain ? 2 : 1, seed = new Float32Array(n * per * 4), end = new Float32Array(n * per), pos = new Float32Array(n * per * 3);
      for (let i = 0; i < n; i++) { const s = [Math.random(), Math.random(), Math.random(), Math.random()]; for (let k = 0; k < per; k++) { seed.set(s, (i * per + k) * 4); end[i * per + k] = k; } }
      g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('aSeed', new THREE.BufferAttribute(seed, 4)); g.setAttribute('aEnd', new THREE.BufferAttribute(end, 1));
      const m = new THREE.ShaderMaterial({
        uniforms: { uTime: { value: 0 }, uAmt: { value: 0 }, uWind: { value: new THREE.Vector2() }, uCol: { value: new THREE.Color(1, 1, 1) } },
        vertexShader: `attribute vec4 aSeed; attribute float aEnd; uniform float uTime, uAmt; uniform vec2 uWind; varying float vA;
          void main(){
            float sp = ${rain ? '24.0' : '1.3'} * (0.75 + 0.5 * aSeed.w);
            vec2 drift = uWind * uTime ${rain ? '' : '* 0.6 + vec2(sin(uTime * 0.9 + aSeed.x * 40.0), cos(uTime * 0.7 + aSeed.z * 40.0)) * 0.8'};
            vec3 p; p.xz = cameraPosition.xz + mod(aSeed.xz * ${BOX.toFixed(1)} + drift - cameraPosition.xz, ${BOX.toFixed(1)}) - ${(BOX / 2).toFixed(1)};
            p.y = cameraPosition.y - ${(HH / 2).toFixed(1)} + mod(aSeed.y * ${HH.toFixed(1)} - uTime * sp, ${HH.toFixed(1)});
            ${rain ? 'p += normalize(vec3(-uWind.x, sp, -uWind.y)) * aEnd * (0.9 + 0.6 * aSeed.w);' : ''}
            vA = step(aSeed.w, uAmt) * (1.0 - smoothstep(${(BOX * 0.3).toFixed(1)}, ${(BOX * 0.5).toFixed(1)}, length(p.xz - cameraPosition.xz)))${rain ? ' * (0.35 + 0.65 * aEnd)' : ''};
            vec4 mv = viewMatrix * vec4(p, 1.0); gl_Position = projectionMatrix * mv;
            ${rain ? '' : 'gl_PointSize = clamp(260.0 / -mv.z, 1.0, 9.0);'}
            if (vA <= 0.0) gl_Position = vec4(2.0, 2.0, 2.0, 1.0); }`,
        fragmentShader: `varying float vA; uniform vec3 uCol; void main(){ ${rain ? 'float a = 0.33;' : 'vec2 c = gl_PointCoord - 0.5; float a = smoothstep(0.5, 0.15, length(c)) * 0.9;'} gl_FragColor = vec4(uCol, a * vA); }`,
        transparent: true, depthWrite: false, fog: false,
      });
      const o = rain ? new THREE.LineSegments(g, m) : new THREE.Points(g, m); o.frustumCulled = false; o.renderOrder = 5; scene.add(o); OWN.add(o); return m;
    }
    const rainM = particles(16000, true), snowM = particles(14000, false);

    // ---------- filmové spracovanie obrazu (len WebGL2: HDR textúra s vyhladzovaním)
    const GL2 = renderer.capabilities.isWebGL2;
    let post = null;
    if (GL2) {
      const opt = { type: THREE.HalfFloatType, format: THREE.RGBAFormat, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter };
      // so stencilom = 24-bitová hĺbka; bez neho len 16 bitov a na mobile terén prekrýval cesty
      const rtS = new THREE.WebGLMultisampleRenderTarget(4, 4, Object.assign({ stencilBuffer: true }, opt)); rtS.samples = A.low ? 2 : 4;
      const rtA = new THREE.WebGLRenderTarget(4, 4, opt), rtB = new THREE.WebGLRenderTarget(4, 4, opt);
      const qc = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), qs = new THREE.Scene(), quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)); qs.add(quad);
      const VS = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
      const bright = new THREE.ShaderMaterial({ uniforms: { tD: { value: null } }, vertexShader: VS, depthTest: false, depthWrite: false,
        fragmentShader: 'uniform sampler2D tD; varying vec2 vUv; void main(){ vec3 c = texture2D(tD, vUv).rgb; float l = dot(c, vec3(0.2126, 0.7152, 0.0722)); gl_FragColor = vec4(c * smoothstep(0.95, 2.2, l), 1.0); }' });
      const blur = new THREE.ShaderMaterial({ uniforms: { tD: { value: null }, uDir: { value: new THREE.Vector2() } }, vertexShader: VS, depthTest: false, depthWrite: false,
        fragmentShader: `uniform sampler2D tD; uniform vec2 uDir; varying vec2 vUv;
          void main(){ vec3 c = texture2D(tD, vUv).rgb * 0.227;
            c += (texture2D(tD, vUv + uDir * 1.385).rgb + texture2D(tD, vUv - uDir * 1.385).rgb) * 0.316;
            c += (texture2D(tD, vUv + uDir * 3.231).rgb + texture2D(tD, vUv - uDir * 3.231).rgb) * 0.070; gl_FragColor = vec4(c, 1.0); }` });
      const comp = new THREE.ShaderMaterial({
        uniforms: { tD: { value: null }, tB: { value: null }, uSun: { value: new THREE.Vector2() }, uRays: { value: 0 }, uExpo: { value: 1 }, uTint: { value: new THREE.Vector3(1, 1, 1) }, uSat: { value: 1.08 }, uSv: window.SV ? SV.uSv : { value: 0 },
          uTime: { value: 0 }, uRain: { value: 0 }, uFlash: { value: 0 }, uAsp: { value: 1 }, uFx: { value: new THREE.Vector2() } },
        vertexShader: VS, depthTest: false, depthWrite: false,
        fragmentShader: `uniform sampler2D tD, tB; uniform vec2 uSun; uniform float uSv; uniform float uRays, uExpo, uSat, uTime, uRain, uFlash, uAsp; uniform vec2 uFx; uniform vec3 uTint; varying vec2 vUv;
          float h21(vec2 p){ p = fract(p * vec2(233.34, 851.73)); p += dot(p, p + 23.45); return fract(p.x * p.y); }
          // svetlé fasády sa neprepália: jas sa stláča spolu, takže farba ostane, tiene majú kontrast
          vec3 jemne(vec3 x){ x *= 2.75; float l = max(dot(x, vec3(0.2126, 0.7152, 0.0722)), 1e-4), t = l * (1.0 + l / 80.0) / (1.0 + l); t = pow(t, 1.4); vec3 y = x * (t / l); return clamp(mix(vec3(t), y, 1.14 - 0.35 * smoothstep(0.55, 1.0, t)), 0.0, 1.0); }
          vec3 aces(vec3 x){ return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0); }
          float lum(vec3 c){ float l = dot(c, vec3(0.299, 0.587, 0.114)); return sqrt(l / (1.0 + l)); }
          // počas jazdy: vyhladenie hrán z hotového obrázka (FXAA) namiesto 4 vzoriek na pixel; uFx = veľkosť pixelu, 0 = vypnuté
          vec3 fxaa(vec2 p){
            vec3 m = texture2D(tD, p).rgb; float M = lum(m), a = lum(texture2D(tD, p + vec2(-uFx.x, -uFx.y)).rgb), b = lum(texture2D(tD, p + vec2(uFx.x, -uFx.y)).rgb), c = lum(texture2D(tD, p + vec2(-uFx.x, uFx.y)).rgb), d = lum(texture2D(tD, p + uFx).rgb);
            float lo = min(M, min(min(a, b), min(c, d))), hi = max(M, max(max(a, b), max(c, d))); if (hi - lo < max(0.03, hi * 0.11)) return m;
            vec2 q = vec2(-((a + b) - (c + d)), (a + c) - (b + d)); float k = 1.0 / (min(abs(q.x), abs(q.y)) + max((a + b + c + d) * 0.03125, 0.0078)); q = clamp(q * k, -8.0, 8.0) * uFx;
            vec3 A = 0.5 * (texture2D(tD, p - q / 6.0).rgb + texture2D(tD, p + q / 6.0).rgb), B = 0.5 * A + 0.25 * (texture2D(tD, p - q * 0.5).rgb + texture2D(tD, p + q * 0.5).rgb); float l = lum(B); return l < lo || l > hi ? A : B; }
          void main(){
            vec2 uv = vUv;
            // kvapky na objektíve pri daždi
            if (uRain > 0.01) {
              vec2 g = vec2(uv.x * uAsp, uv.y) * 9.0; vec2 id = floor(g), f = fract(g) - 0.5;
              float r = h21(id), life = fract(uTime * (0.05 + 0.1 * r) + r);
              vec2 o = (vec2(h21(id + 3.1), h21(id + 7.7)) - 0.5) * 0.6; float d = length(f - o), sz = 0.12 + 0.18 * h21(id + 1.7);
              float m = smoothstep(sz, sz * 0.6, d) * step(r, uRain * 0.7) * (1.0 - life);
              uv += (f - o) * m * 0.08;
            }
            vec2 cd = (uv - 0.5); float ca = dot(cd, cd) * 0.006;
            vec3 col = uFx.x > 0.0 ? fxaa(uv) : vec3(texture2D(tD, uv + cd * ca).r, texture2D(tD, uv).g, texture2D(tD, uv - cd * ca).b);
            col += texture2D(tB, uv).rgb * 0.35;
            if (uRays > 0.001) {   // lúče slnka (radiálne rozmazanie jasných miest smerom od slnka)
              vec2 dl = (uv - uSun) / 40.0; vec2 tc = uv; float dec = 1.0; vec3 r = vec3(0.0);
              for (int i = 0; i < 40; i++) { tc -= dl; r += texture2D(tB, tc).rgb * dec; dec *= 0.955; }
              col += r * 0.03 * uRays * vec3(1.0, 0.9, 0.75);
            }
            col = mix(aces(col * uExpo), jemne(col * uExpo), uSv) * uTint;
            float l = dot(col, vec3(0.2126, 0.7152, 0.0722)); col = mix(vec3(l), col, uSat);
            col = mix(col, col * col * (3.0 - 2.0 * col), 0.18);                 // jemný S-kontrast
            col *= 1.0 - 0.38 * smoothstep(0.35, 0.95, length((vUv - 0.5) * vec2(uAsp, 1.0)) / max(uAsp, 1.0) * 1.4);   // vinetácia
            col += (h21(vUv * 1000.0 + fract(uTime * 7.0)) - 0.5) * 0.004;     // len proti pásikovaniu farieb
            col += uFlash * 0.35;
            gl_FragColor = vec4(pow(max(col, 0.0), vec3(1.0 / 2.2)), 1.0); }` });
      post = { rtS, rtA, rtB, qc, qs, quad, bright, blur, comp, w: 0, h: 0 };
    }
    const size = new THREE.Vector2();
    window.__beforeRender = (dt, now) => update(dt, now);
    window.__afterRender = () => {
      if (!post || !post.on) return;
      const P = post;
      P.quad.material = P.bright; P.bright.uniforms.tD.value = P.rtS.texture; renderer.setRenderTarget(P.rtA); renderer.render(P.qs, P.qc);
      for (let i = 0; i < 2; i++) {
        P.quad.material = P.blur; P.blur.uniforms.tD.value = P.rtA.texture; P.blur.uniforms.uDir.value.set(1 / P.rtA.width, 0); renderer.setRenderTarget(P.rtB); renderer.render(P.qs, P.qc);
        P.blur.uniforms.tD.value = P.rtB.texture; P.blur.uniforms.uDir.value.set(0, 1 / P.rtA.height); renderer.setRenderTarget(P.rtA); renderer.render(P.qs, P.qc);
      }
      P.quad.material = P.comp; P.comp.uniforms.tD.value = P.rtS.texture; P.comp.uniforms.tB.value = P.rtA.texture;
      renderer.setRenderTarget(null); renderer.render(P.qs, P.qc);
    };

    // ---------- hlavná aktualizácia každý snímok (pred vykreslením scény)
    const cHor = new THREE.Color(), cTmp = new THREE.Color(), sunV = new THREE.Vector3(), sv = new THREE.Vector3();
    const C = (r, g, b) => new THREE.Color(r, g, b);
    const HOR_DAY = C(0.70, 0.79, 0.88), HOR_GOLD = C(0.93, 0.66, 0.45), HOR_NIGHT = C(0.025, 0.035, 0.07), GRAY = C(0.60, 0.63, 0.66), FOGC = C(0.74, 0.76, 0.78);
    let T = 0;
    function update(dt, now) {
      T += dt;
      // plynulý prechod počasia
      const tg = target(), W = ST.W, k = Math.min(1, dt * 0.6);
      for (const key of ['cloud', 'rain', 'snow', 'fog', 'storm', 'wind']) W[key] = lerp(W[key], tg[key], k);
      ST.wet = clamp(ST.wet + dt * (W.rain > 0.1 ? 0.08 : -0.004), 0, 1);
      const wr = (ST.windDir + 180) * Math.PI / 180, wv = new THREE.Vector2(Math.sin(wr), -Math.cos(wr)).multiplyScalar(W.wind);   // vietor fúka z windDir

      // slnko
      const s = sunPos(timeMs()), el = s.el * Math.PI / 180;
      sunV.set(Math.sin(s.az) * Math.cos(el), Math.sin(el), -Math.cos(s.az) * Math.cos(el));
      const day = sstep(-7, 6, s.el), golden = 1 - sstep(2, 16, s.el), night = 1 - day;
      window.__nightOverride = clamp(Math.max((2 - s.el) / 8, W.cloud * (W.rain + W.snow + W.fog) * 0.35 + W.storm * 0.3), 0, 1);

      // farba horizontu a hmly
      cHor.copy(HOR_DAY).lerp(HOR_GOLD, golden * day * (1 - W.cloud * 0.8)).lerp(HOR_NIGHT, night);
      cTmp.copy(GRAY).multiplyScalar(0.08 + 0.92 * day * (1 - 0.35 * W.rain - 0.3 * W.storm)); cHor.lerp(cTmp, W.cloud * 0.85);
      cTmp.copy(FOGC).multiplyScalar(0.06 + 0.94 * day); cHor.lerp(cTmp, W.fog * 0.9);
      scene.fog.color.copy(cHor); scene.background.copy(cHor);
      const vis = lerp(lerp(9000, 4500, W.cloud * 0.4 + W.rain * 0.4 + W.snow * 0.5), 260, W.fog);
      scene.fog.near = vis * 0.08; scene.fog.far = vis;

      // obloha
      const U = skyMat.uniforms; U.sunPosition.value.copy(sunV).multiplyScalar(400000);
      U.turbidity.value = 4 + 6 * W.cloud + 6 * W.fog; U.rayleigh.value = 1.4 + golden; U.uCloud.value = clamp(W.cloud * 0.8 + W.fog * 0.6 + W.rain * 0.2, 0, 1);
      U.uGray.value.copy(cHor); U.uNight.value = sstep(-2, -12, s.el); sky.position.copy(camera.position);
      starM.opacity = sstep(-6, -14, s.el) * (1 - W.cloud) * (1 - W.fog) * (1 - Math.min(1, (W.rain + W.snow) * 3)); stars.position.copy(camera.position);

      // blesky
      ST.flash = Math.max(0, ST.flash - dt * 3.5);
      if (W.storm > 0.5) { ST.nextBolt -= dt; if (ST.nextBolt <= 0) { ST.flash = 1; ST.nextBolt = 4 + Math.random() * 12; if (ST.sound) ST.sound.thunder(0.6 + Math.random() * 3, 0.6 + 0.4 * Math.random()); } }
      const fl = ST.flash > 0 ? ST.flash * (0.6 + 0.4 * Math.sin(T * 60)) : 0;
      U.uFlash.value = fl * 0.6;

      // mraky
      const cu = cloudMat.uniforms; cu.uTime.value = T; cu.uCover.value = W.cloud; cu.uDark.value = clamp(W.rain * 0.8 + W.storm * 0.4 + W.snow * 0.3, 0, 1); cu.uWind.value.copy(wv).multiplyScalar(3);
      cu.uSunDir.value.copy(sunV); cu.uFlash.value = fl;
      cu.uSunCol.value.setRGB(1, lerp(0.97, 0.72, golden), lerp(0.94, 0.55, golden)).multiplyScalar(0.06 + 0.94 * day); cu.uShade.value.copy(cHor).multiplyScalar(0.72); cu.uHor.value.copy(cHor);
      clouds.position.set(camera.position.x, (h0 === h0 ? h0 : 450) + 1700, camera.position.z);

      // svetlá: slnko (s tieňmi), obloha, mesiac v noci
      const sunVis = sstep(-1, 7, s.el) * (1 - 0.88 * W.cloud) * (1 - 0.9 * W.fog);
      sun.intensity = 2.7 * sunVis + 0.06 * night + fl * 2.5;
      sun.color.setRGB(1, lerp(0.97, 0.66, golden), lerp(0.92, 0.42, golden)).lerp(C(0.55, 0.65, 1), night);
      const tg3 = controls.target; if (sunVis > 0.02) sv.copy(sunV); else sv.set(0.3, 0.8, 0.2); sv.normalize();
      if (sv.y < 0.12) { sv.y = 0.12; sv.normalize(); }
      const snap = 640 / sun.shadow.mapSize.x, tx = Math.round(tg3.x / snap) * snap, tz = Math.round(tg3.z / snap) * snap;
      sun.target.position.set(tx, tg3.y, tz); sun.position.set(tx + sv.x * 1500, tg3.y + sv.y * 1500, tz + sv.z * 1500); sun.target.updateMatrixWorld();
      sun.castShadow = sunVis > 0.05;
      hemi.intensity = ((0.14 + 0.3 * day + 0.42 * day * W.cloud) * (1 - 0.18 * ST.wet)) + fl * 3;
      hemi.color.copy(cHor).lerp(C(1, 1, 1), 0.35); hemi.groundColor.setRGB(0.38, 0.36, 0.3).multiplyScalar(0.2 + 0.8 * day);

      if (TREES) TREES.update(dt, T, W.wind);

      // zrážky
      rainM.uniforms.uTime.value = T; rainM.uniforms.uAmt.value = W.rain; rainM.uniforms.uWind.value.copy(wv);
      rainM.uniforms.uCol.value.setRGB(0.75, 0.8, 0.88).multiplyScalar(0.25 + 0.75 * day + fl);
      snowM.uniforms.uTime.value = T; snowM.uniforms.uAmt.value = W.snow; snowM.uniforms.uWind.value.copy(wv);
      snowM.uniforms.uCol.value.setRGB(1, 1, 1).multiplyScalar(0.3 + 0.7 * day);

      // zvuk
      if (ST.sound) { const t = ST.sound.ctx.currentTime; ST.sound.rain.gain.setTargetAtTime(W.rain * 0.35, t, 0.5); ST.sound.rainLo.gain.setTargetAtTime(W.rain * 0.25, t, 0.5); ST.sound.wind.gain.setTargetAtTime(clamp(W.wind / 14, 0, 1) * (0.25 + 0.1 * Math.sin(T * 0.7)), t, 0.8); }

      // spracovanie obrazu
      if (post) {
        renderer.getDrawingBufferSize(size);
        if (size.x !== post.w || size.y !== post.h) { post.w = size.x; post.h = size.y; post.rtS.setSize(size.x, size.y); post.rtA.setSize(size.x >> 2, size.y >> 2); post.rtB.setSize(size.x >> 2, size.y >> 2); }
        const jazda = !!(A.CAR && A.CAR.on), vz = jazda ? 0 : A.low ? 2 : 4; if (post.rtS.samples !== vz) { post.rtS.samples = vz; post.rtS.dispose(); }   // 4 vzorky na pixel stoja na slabej grafike polovicu snímky
        post.comp.uniforms.uFx.value.set(jazda ? 1 / size.x : 0, jazda ? 1 / size.y : 0);
        const c = post.comp.uniforms; c.uTime.value = T; c.uRain.value = W.rain * (camera.position.y - tg3.y < 400 ? 1 : 0.3); c.uFlash.value = fl * 0.5; c.uAsp.value = size.x / size.y;
        const sp3 = sunV.clone().multiplyScalar(5000).add(camera.position).project(camera);
        const onScr = sp3.z < 1 && Math.abs(sp3.x) < 1.4 && Math.abs(sp3.y) < 1.4;
        c.uSun.value.set(sp3.x * 0.5 + 0.5, sp3.y * 0.5 + 0.5); c.uRays.value = onScr && !A.low ? sunVis * (0.6 + 0.8 * golden) : 0;
        c.uExpo.value = lerp(0.78, 0.85, night) * (1 + 0.12 * W.cloud * day);
        c.uTint.value.set(1 + 0.06 * golden * day - 0.04 * night, 1 - 0.01 * night, 1 - 0.07 * golden * day + 0.08 * night + 0.04 * W.cloud);
        c.uSat.value = 1.1 - 0.25 * W.cloud - 0.2 * W.fog - 0.2 * night;
        post.on = true; renderer.setRenderTarget(post.rtS);
      }
    }
    A.rl = { sky, clouds, stars };
    loadWeather(); setInterval(loadWeather, 10 * 60 * 1000);
  }
})();
