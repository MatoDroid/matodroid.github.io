// Cestný podjazd pod železničnou stanicou (OSM way 12127906, 96 m, 4 pruhy). V dátach dlaždíc je na jeho mieste plný násyp,
// preto sa tu: 1) vystrihne svah terénu pri ústiach, 2) postaví vozovka, steny, strop a portály, 3) dajú výšky pre auto, autobusy a chodca.
// Dĺžka a poloha sú z OSM, výšky ústí z terénu; vnútorný vzhľad (svetlá výška, svietidlá, pruhy) je odhad.
window.PODJAZD = (function () {
  const A = [1139, -2175], B = [1182, -2261], L = Math.hypot(B[0] - A[0], B[1] - A[1]), DX = (B[0] - A[0]) / L, DZ = (B[1] - A[1]) / L, HW = 6.9;
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), ss = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
  const loc = (x, z) => [(x - A[0]) * DX + (z - A[1]) * DZ, -(x - A[0]) * DZ + (z - A[1]) * DX];   // s = pozdĺž, l = vpravo
  const floor = (s, l) => { const k = ss(74, 95, s); return 32.72 + 0.005 * clamp(s, 0, 80) + k * (1.14 + 0.035 * clamp(l, -5, 5)); };
  const ceil = s => 37.4 + 0.45 * ss(70, 95, s);
  const deck = s => s < 48 ? 38.0 : 38.3;
  const P = { A, B, L, DX, DZ, HW, loc, floor, ceil,
    // výška vozovky v podjazde pre niekoho vo výške y; NaN = nie je v podjazde
    at(x, z, y) { const [s, l] = loc(x, z); return s > 0 && s < 95.4 && Math.abs(l) < HW + 0.7 && y < ceil(s) - 0.4 ? floor(s, l) : NaN; },
    // doska nad ústiami (terén je tam vystrihnutý); NaN = mimo
    top(x, z, y) { const [s, l] = loc(x, z); return (s > 2.4 && s < 17 || s > 79 && s < 93.6) && Math.abs(l) < HW + 1.4 && y > ceil(s) - 0.4 ? deck(s) : NaN; },
    along: (dx, dz) => Math.abs(dx * DX + dz * DZ) > 0.85,
    near(x, z, r) { return Math.hypot(x - (A[0] + B[0]) / 2, z - (A[1] + B[1]) / 2) < r + 60; },
    // bočné steny ako úsečky pre nárazy a kameru
    walls(x, z, r, Y, f, seg) { const [s, l] = loc(x, z); if (s < -1 - r || s > 96 + r || Math.abs(l) < HW - r - 0.1 || Math.abs(l) > HW + 1 || Y > ceil(clamp(s, 0, L))) return; const e = l > 0 ? HW : -HW, p = q => [A[0] + DX * q - DZ * e, A[1] + DZ * q + DX * e], a = p(0.5), b = p(95.2); seg(x, z, r, a[0], a[1], b[0], b[1], f); },
    // fragment terénu: svah vnútri podjazdu sa nekreslí
    glsl: `{ vec2 pq = vDXZ - vec2(${A[0].toFixed(1)}, ${A[1].toFixed(1)}); float ps = dot(pq, vec2(${DX.toFixed(6)}, ${DZ.toFixed(6)})), pl = dot(pq, vec2(${(-DZ).toFixed(6)}, ${DX.toFixed(6)})); if (ps > 0.6 && ps < 95.0 && abs(pl) < ${(HW + 0.35).toFixed(2)} && vDY < (ps < 48.0 ? 37.95 : 38.25)) discard; }\n`,
    build(style) {
      const T = THREE, G = new T.Group(); G.name = 'Podjazd'; const mats = {}, bufs = {};
      const mat = (n, o) => mats[n] || (bufs[n] = { p: [], u: [], c: [], i: [] }, mats[n] = Object.assign(new T.MeshStandardMaterial(Object.assign({ vertexColors: true, roughness: 0.95, metalness: 0, side: T.DoubleSide }, o || {})), { name: n }));
      const X = (s, l, y) => [A[0] + DX * s - DZ * l, y, A[1] + DZ * s + DX * l];
      const lampS = []; for (let s = 6; s < 92; s += 8) lampS.push(s);
      const lum = s => { const out = Math.max(1 - ss(0, 20, s), ss(76, 95, s)); let g = 0; for (const q of lampS) g += Math.exp(-((s - q) ** 2) / 14); return clamp(0.3 + 0.34 * Math.min(1, g) + 0.62 * out, 0, 1); };
      function quad(n, P4, uv, k) { const b = bufs[n], o = b.p.length / 3; P4.forEach((q, i) => { b.p.push(...q); b.u.push(...uv[i]); b.c.push(k[i], k[i], k[i]); }); b.i.push(o, o + 1, o + 2, o, o + 2, o + 3); }
      mat('Cesta_Asfalt'); mat('Beton'); mat('PodjBiela', { color: 0xf2f2ee, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }); mat('PodjSvetlo', { color: 0xffffff, emissive: 0xfff1d6, emissiveIntensity: 1.6 }); mat('PodjPas', { color: 0xc9ccc8 });
      const N = 48, S = i => i * 95.2 / N, W = 6.6;
      for (let i = 0; i < N; i++) {
        const a = S(i), b = S(i + 1), ka = lum(a), kb = lum(b), LL = [-W, -5, 0, 5, W];
        for (let j = 0; j < 4; j++) { const l = LL[j], m = LL[j + 1]; quad('Cesta_Asfalt', [X(a, l, floor(a, l)), X(a, m, floor(a, m)), X(b, m, floor(b, m)), X(b, l, floor(b, l))], [[l / 4, a / 4], [m / 4, a / 4], [m / 4, b / 4], [l / 4, b / 4]], [ka, ka, kb, kb]); }
        for (const e of [-1, 1]) {
          const h = 0.16, w = e * W, v = e * HW, fa = floor(a, w), fb = floor(b, w), ca = ceil(a), cb = ceil(b);
          quad('Beton', [X(a, w, fa), X(b, w, fb), X(b, w, fb + h), X(a, w, fa + h)], [[a / 3, 0], [b / 3, 0], [b / 3, .05], [a / 3, .05]], [ka, kb, kb, ka]);
          quad('Beton', [X(a, w, fa + h), X(b, w, fb + h), X(b, v, fb + h), X(a, v, fa + h)], [[a / 3, 0], [b / 3, 0], [b / 3, .1], [a / 3, .1]], [ka, kb, kb, ka]);
          quad('Beton', [X(a, v, fa + h), X(b, v, fb + h), X(b, v, cb), X(a, v, ca)], [[a / 3, 0], [b / 3, 0], [b / 3, 1.5], [a / 3, 1.5]], [ka * .8, kb * .8, kb, ka]);
          quad('PodjPas', [X(a, v - e * .02, fa + 1.0), X(b, v - e * .02, fb + 1.0), X(b, v - e * .02, fb + 1.35), X(a, v - e * .02, fa + 1.35)], [[0, 0], [0, 0], [0, 0], [0, 0]], [ka, kb, kb, ka]);
        }
        quad('Beton', [X(a, -HW, ceil(a)), X(a, HW, ceil(a)), X(b, HW, ceil(b)), X(b, -HW, ceil(b))], [[-2.3, a / 3], [2.3, a / 3], [2.3, b / 3], [-2.3, b / 3]], [ka * .75, ka * .75, kb * .75, kb * .75]);
      }
      const strip = (a, b, l, w) => { const n = Math.max(1, Math.round((b - a) / 2)); for (let i = 0; i < n; i++) { const p = a + (b - a) * i / n, q = a + (b - a) * (i + 1) / n, y = 0.02; quad('PodjBiela', [X(p, l - w, floor(p, l) + y), X(p, l + w, floor(p, l) + y), X(q, l + w, floor(q, l) + y), X(q, l - w, floor(q, l) + y)], [[0, 0], [0, 0], [0, 0], [0, 0]], [lum(p), lum(p), lum(q), lum(q)]); } };
      strip(0.3, 95, -0.14, 0.06); strip(0.3, 95, 0.14, 0.06); for (const e of [-1, 1]) { strip(0.3, 95, e * 6.35, 0.08); for (let s = 2; s < 92; s += 9) strip(s, s + 3, e * 3.2, 0.06); }
      for (const s of lampS) for (const l of [-3.2, 3.2]) { const y = ceil(s) - 0.06; quad('PodjSvetlo', [X(s - 1.1, l - .14, y), X(s - 1.1, l + .14, y), X(s + 1.1, l + .14, y), X(s + 1.1, l - .14, y)], [[0, 0], [0, 0], [0, 0], [0, 0]], [1, 1, 1, 1]); }
      const box = (s0, s1, l0, l1, y0, y1) => { const c = [X(s0, l0, 0), X(s0, l1, 0), X(s1, l1, 0), X(s1, l0, 0)], at = (q, y) => [q[0], y, q[2]], D = [Math.abs(l1 - l0), Math.abs(s1 - s0)]; for (let i = 0; i < 4; i++) { const p = c[i], q = c[(i + 1) % 4], d = D[i % 2] / 3, h = (y1 - y0) / 3; quad('Beton', [at(p, y0), at(q, y0), at(q, y1), at(p, y1)], [[0, 0], [d, 0], [d, h], [0, h]], [1, 1, 1, 1]); } for (const y of [y0, y1]) quad('Beton', c.map(q => at(q, y)), [[0, 0], [D[0] / 3, 0], [D[0] / 3, D[1] / 3], [0, D[1] / 3]], y === y1 ? [1, 1, 1, 1] : [.7, .7, .7, .7]); };
      // portály: preklad, krídla po stranách, doska pod ulicou nad ústím
      for (const [s0, s1, y] of [[2.0, 2.6, 38.0], [93.6, 94.2, 38.3]]) {
        box(s0, s1, -HW - 1.6, HW + 1.6, ceil(s0), y + 0.05); for (const e of [-1, 1]) { const a = Math.min(e * HW, e * (HW + 1.6)), b = Math.max(e * HW, e * (HW + 1.6)); box(s0, s1, a, b, 31.5, ceil(s0)); }
      }
      box(2.6, 17, -HW - 1.4, HW + 1.4, 37.5, 38.0); box(79, 93.6, -HW - 1.4, HW + 1.4, 37.9, 38.3);
      for (const n in mats) { const b = bufs[n], g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(b.p, 3)); g.setAttribute('uv', new T.Float32BufferAttribute(b.u, 2)); g.setAttribute('color', new T.Float32BufferAttribute(b.c, 3)); g.setIndex(b.i); g.computeVertexNormals(); const m = new T.Mesh(g, mats[n]); m.name = 'Podjazd_' + n; m.castShadow = n === 'Beton'; m.receiveShadow = n !== 'PodjSvetlo'; G.add(m); }
      if (style) style(G); return G;
    } };
  return P;
})();
