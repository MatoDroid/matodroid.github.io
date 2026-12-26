// Jazdiace autá: okruh okolo námestia (praca/110_premavka.py -> premavka.json). Držia odstup, stoja na červenú, za autobusom aj za autom hráča. ?premavka=0 vypne.
(function () {
  if (/premavka=0/.test(location.search)) return;
  const PR = window.PREMAVKA = { on: true, auta: [] }, mod = (a, n) => ((a % n) + n) % n;
  async function start() {
    const cakaj = async f => { while (!f()) await new Promise(r => setTimeout(r, 300)); };
    await cakaj(() => window.__app && __app.heightAt && __app.busGreen && window.AUTA && AUTA.ZA);
    const A = __app, { P, V } = await fetch('premavka.json?v=' + Date.now()).then(r => r.json()), N = V.length, CAR = A.CAR, BUS = A.BUS;
    const cesta = { P: new Float32Array([...P, P[0], P[1]]), S: Float32Array.from({ length: N + 1 }, (_, i) => i) }, X = new THREE.Vector3(), Y = new THREE.Vector3(), Z = new THREE.Vector3(), M = new THREE.Matrix4();
    const bod = s => { s = mod(s, N); const i = Math.floor(s), j = (i + 1) % N, f = s - i; return [P[2 * i] + (P[2 * j] - P[2 * i]) * f, P[2 * i + 1] + (P[2 * j + 1] - P[2 * i + 1]) * f]; };
    const tienT = (() => { const c = document.createElement('canvas'); c.width = 64; c.height = 32; const x = c.getContext('2d'); x.filter = 'blur(4px)'; x.fillStyle = 'rgba(0,0,0,.8)'; x.fillRect(8, 7, 48, 18); return new THREE.CanvasTexture(c); })();
    const tien = T => { const g = new THREE.PlaneGeometry(T.L + 1, T.W + .8); g.rotateX(-Math.PI / 2); const o = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ map: tienT, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -6 })); o.matrixAutoUpdate = false; o.renderOrder = 1; o.visible = false; o.userData.rlOwn = true; o.name = 'premavka'; A.scene.add(o); return o; };
    // svetlá: žiara predných, koncových a brzdových svetiel + kužeľ na ceste (všetko v súradniciach auta, +x dopredu)
    const HALO = { vertexShader: `attribute vec2 roh; attribute vec3 smer; attribute vec4 farba; uniform float uN, uB; varying vec2 vP; varying vec3 vC;
        void main(){ vec4 w = modelMatrix * vec4(position, 1.0); vec3 k = normalize(cameraPosition - w.xyz), d = normalize(mat3(modelMatrix) * smer); vec2 v = farba.w > 0.5 ? vec2(0.36) : vec2(0.30, 0.26);
          w.xyz += k * 0.25 + vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]) * roh.x * v.x + vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]) * roh.y * v.y;
          vP = roh; vC = farba.rgb * (farba.w > 0.5 ? uN : 0.55 * uN + 1.1 * uB) * smoothstep(-0.1, 0.5, dot(k, d)); gl_Position = projectionMatrix * viewMatrix * w; }`,
      fragmentShader: 'varying vec2 vP; varying vec3 vC; void main(){ float r = clamp(1.0 - length(vP), 0.0, 1.0); gl_FragColor = vec4(vC * (r * r * 0.7 + smoothstep(0.62, 0.95, r)), 1.0); }' };
    const KUZEL = { vertexShader: 'varying vec2 vU; void main(){ vU = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }', fragmentShader: 'uniform float uN; varying vec2 vU; void main(){ float p = vU.y * 2.0 - 1.0, s = clamp(1.0 - p * p, 0.0, 1.0), v = vU.x; gl_FragColor = vec4(vec3(0.50, 0.46, 0.37) * s * s * smoothstep(0.0, 0.1, v) * (1.0 - v) * (1.0 - v) * uN, 1.0); }' };
    const pridaj = (g, m, por) => { const o = new THREE.Mesh(g, m); o.matrixAutoUpdate = false; o.frustumCulled = false; o.renderOrder = por; o.visible = false; o.userData.rlOwn = true; o.name = 'premavka'; A.scene.add(o); return o; }, SV = { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide };
    function svetla(T) {
      const f = T.L / 2, hv = T.W / 2, b = [], R = [], D = [], F = [], I = []; [[f + .02, T.pas - .22, .74, 1], [f + .02, T.pas - .22, -.74, 1], [-f - .02, T.zad - .16, .80, -1], [-f - .02, T.zad - .16, -.80, -1]].forEach((q, k) => { for (const [x, y] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { b.push(q[0], q[1], q[2] * hv); R.push(x, y); D.push(q[3], 0, 0); F.push(...(q[3] > 0 ? [1, .93, .78, 1] : [1, .05, .03, 0])); } I.push(k * 4, k * 4 + 1, k * 4 + 2, k * 4, k * 4 + 2, k * 4 + 3); });
      const g = new THREE.BufferGeometry(); for (const [k, a, z] of [['position', b, 3], ['roh', R, 2], ['smer', D, 3], ['farba', F, 4]]) g.setAttribute(k, new THREE.Float32BufferAttribute(a, z)); g.setIndex(I);
      const kg = new THREE.PlaneGeometry(20, 1, 10, 6); kg.rotateX(-Math.PI / 2); { const p = kg.attributes.position; for (let i = 0; i < p.count; i++) { const v = p.getX(i) / 20 + .5; p.setXYZ(i, f + v * 20, .10, p.getZ(i) * 2 * (1 + 3 * v)); } }
      return { ziara: pridaj(g, new THREE.ShaderMaterial(Object.assign({ uniforms: { uN: { value: 0 }, uB: { value: 0 } } }, SV, HALO)), 4), kuzel: pridaj(kg, new THREE.ShaderMaterial(Object.assign({ uniforms: { uN: { value: 0 } }, polygonOffset: true, polygonOffsetFactor: -8, polygonOffsetUnits: -8 }, SV, KUZEL)), 2) };
    }
    const noc = () => typeof window.__nightOverride === 'number' ? window.__nightOverride : Math.max(0, Math.min(1, 1 - (A.sun.intensity - .05) / .9));
    // tri autá v kolóne: [tvar, farba (lineárne), začiatok na okruhu, želaná rýchlosť]; s = predný nárazník
    for (const [k, c, s, v0] of [[1, [.45, .03, .025], 60, 11.5], [4, [.03, .07, .22], 44, 12.5], [2, [.42, .42, .43], 28, 12]]) {
      const z = AUTA.ZA[k], uKol = { value: new THREE.Vector2() }, mt = z.jazda(uKol), m = [z.blizko, z.daleko].map((g, i) => { const o = AUTA.mk(g, mt, 1, i === 0); o.count = 1; o.setColorAt(0, new THREE.Color().setRGB(...c)); o.name = 'premavka'; return o; });
      PR.auta.push({ kol: uKol.value, sv: svetla(z.T), sp: 0, brzdi: 0, tien: tien(z.T), T: z.T, L: z.T.L, W: z.T.W, m, s, v: 0, v0, x: 0, y: 0, z: 0, h: 0, medzera: 99, preco: '' });
    }
    // najbližší bod okruhu v úseku pred autom: [vzdialenosť po trase, odstup do boku]
    const pred = (s, x, z, d) => { let b = 1e9, bi = 0; for (let i = 0; i <= d; i++) { const q = 2 * mod(Math.floor(s) + i, N), e = (P[q] - x) ** 2 + (P[q + 1] - z) ** 2; if (e < b) { b = e; bi = i; } } return bi < d ? [bi, Math.sqrt(b)] : [bi, 99]; };
    function prekazka(a) {      // [voľná medzera v metroch, rýchlosť prekážky]
      let g = 200, vp = 0, kto = ''; const daj = (d, v, k) => { if (d < g) { g = d; vp = v; kto = k; } };
      for (const b of PR.auta) if (b !== a) { const d = mod(b.s - a.s, N); if (d < 100) daj(d - b.L, b.v, 'auto'); }
      const R = 60, vedla = (x, z) => Math.abs(x - a.x) < R + 15 && Math.abs(z - a.z) < R + 15, c = Math.cos(a.h), s = -Math.sin(a.h);
      const teleso = (B, y, h, v, sir, kto) => { if (Math.abs(y - a.y) > 3) return; let m = 1e9; for (const [x, z] of B) { if ((x - a.x) * c + (z - a.z) * s < 0) continue; const [d, b] = pred(a.s, x, z, R); if (b < sir) m = Math.min(m, d); } if (m < 1e9) { const i = 2 * mod(Math.floor(a.s + m), N), j = (i + 2) % (2 * N), l = Math.hypot(P[j] - P[i], P[j + 1] - P[i + 1]) || 1; daj(m, Math.max(0, v * (Math.cos(h) * (P[j] - P[i]) - Math.sin(h) * (P[j + 1] - P[i + 1])) / l), kto); } };
      if (CAR.on && vedla(CAR.x, CAR.z)) { const q = CAR.m.L / 2, C = Math.cos(CAR.h), S = -Math.sin(CAR.h); teleso([-q, 0, q].map(e => [CAR.x + C * e, CAR.z + S * e]), CAR.y, CAR.h, CAR.v, 1.95, 'hráč'); }
      if (BUS.on) for (const b of BUS.act.values()) { const p = b.position; if (!vedla(p.x, p.z)) continue; const h = b.rotation.y, C = Math.cos(h), S = -Math.sin(h), v = b.userData.vPr || 0; teleso([0, 3, 6, 9, 12].map(e => [p.x + C * e, p.z + S * e]), p.y, h, v, 2.1, 'autobus'); }
      for (const o of A.busStopLines(cesta)) { const d = mod(o.s - a.s, N); if (d < 70 && d > .3 && !A.busGreen(o) && (a.v * a.v) / (2 * Math.max(.5, d)) < 4.5) daj(d + 1.7, 0, 'červená'); }      // zastaví tesne pred čiarou; ak už nestihne dobrzdiť, prejde
      return [g, vp, kto];
    }
    function krok(dt) {      // IDM: plynulé dobiehanie a brzdenie podľa medzery a rozdielu rýchlostí
      for (const a of PR.auta) {
        const [g, vp, kto] = prekazka(a), vz = Math.min(a.v0, V[mod(Math.floor(a.s + a.v * .3), N)]), zel = 2 + Math.max(0, a.v * 1.25 + a.v * (a.v - vp) / (2 * Math.sqrt(1.5 * 2.2)));
        let ac = 1.5 * (1 - Math.pow(a.v / Math.max(.5, vz), 4) - (zel / Math.max(.3, g)) ** 2); if (a.v < .15 && g < 2.6) ac = Math.min(ac, 0) - 1; a.v = Math.max(0, a.v + Math.max(-7.5, ac) * dt); a.ac = ac; a.medzera = g; a.preco = kto; const ds = Math.min(a.v * dt, Math.max(0, g - .4)); a.s = mod(a.s + ds, N); a.sp = mod(a.sp + ds / a.T.kol[2], 6.283185); a.brzdi = Math.max(0, a.brzdi - dt); if (ac < -.7 || a.v < .15) a.brzdi = .25;      // brzdové svetlo nebliká
      }
    }
    const usad = a => {      // stred auta je pol dĺžky za nárazníkom; smer podľa náprav
      const f = bod(a.s - a.L / 2 + 1.35), r = bod(a.s - a.L / 2 - 1.35), l = Math.hypot(f[0] - r[0], f[1] - r[1]) || 1, ux = (f[0] - r[0]) / l, uz = (f[1] - r[1]) / l; a.x = (f[0] + r[0]) / 2; a.z = (f[1] + r[1]) / 2; a.h = Math.atan2(-uz, ux);
      const q = bod(a.s - a.L / 2 + 4), w = Math.atan2(-(q[1] - f[1]), q[0] - f[0]) - a.h; a.kol.set(a.sp, Math.max(-.32, Math.min(.32, Math.atan2(Math.sin(w), Math.cos(w)))));      // predné kolesá mieria tam, kam cesta
      const H = (p, q) => A.heightAt(a.x + ux * p - uz * q, a.z + uz * p + ux * q), hf = H(1.35, 0), hb = H(-1.35, 0), hl = H(0, .8), hr = H(0, -.8), y = Math.max((hf + hb) / 2, (hl + hr) / 2); if (!isFinite(y)) return false; a.y = y;
      X.set(ux, (hf - hb) / 2.7, uz).normalize(); Z.set(-uz, (hl - hr) / 1.6, ux).normalize(); Y.crossVectors(Z, X).normalize(); Z.crossVectors(X, Y); M.makeBasis(X, Y, Z).setPosition(a.x, y + PR.dvih, a.z); return true;
    };
    PR.dvih = .045; PR.krok = krok; PR.N = N; PR.cesta = cesta; PR.bod = bod; PR.auta.forEach(usad); let posl = performance.now();
    (function snimka(t) {
      requestAnimationFrame(snimka); const dt = Math.min(.5, Math.max(0, (t - posl) / 1000)) || 0; posl = t || posl; const zap = PR.on && AUTA.on && !(window.HRA && HRA.preteky && HRA.preteky()), p = A.camera.position;
      if (!zap) { PR.auta.forEach(a => [a.tien, a.sv.ziara, a.sv.kuzel, ...a.m].forEach(o => { o.visible = false; })); return; }
      if (BUS.on && dt) for (const b of BUS.act.values()) { const u = b.userData, q = b.position; if (u.xPr !== undefined) { const v = Math.hypot(q.x - u.xPr, q.z - u.zPr) / dt; u.vPr = v < 30 ? (u.vPr || 0) * .8 + v * .2 : 0; } u.xPr = q.x; u.zPr = q.z; }
      const nn = noc(), n = Math.ceil(dt / .05); for (let i = 0; i < n; i++) krok(dt / n);
      for (const a of PR.auta) { const ok = usad(a), d = Math.hypot(a.x - p.x, a.y - p.y, a.z - p.z); a.m.forEach((o, i) => { o.visible = ok && d < 700 && (d < 45) === (i === 0); if (o.visible) { o.setMatrixAt(0, M); o.instanceMatrix.needsUpdate = true; } }); a.m[0].castShadow = !CAR.on;      // počas jazdy sa tieňová mapa šetrí, idúce auto by nechalo zamrznutý tieň
        a.tien.visible = ok && d < 150; if (a.tien.visible) { a.tien.matrix.copy(M); a.tien.matrixWorld.copy(M); }
        const br = a.brzdi > 0 ? 1 : 0, { ziara, kuzel } = a.sv; ziara.visible = ok && d < 700 && (nn > .05 || br > 0); kuzel.visible = ok && d < 400 && nn > .05; for (const o of [ziara, kuzel]) if (o.visible) { o.matrix.copy(M); o.matrixWorld.copy(M); o.material.uniforms.uN.value = nn; } ziara.material.uniforms.uB.value = br * (.55 + .45 * nn); }
    })(posl);
  }
  start().catch(e => console.warn('premavka', e));
})();
