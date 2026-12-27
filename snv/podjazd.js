// Cestný podjazd pod železničnou stanicou (OSM way 12127906, 96 m, 4 pruhy). V dátach dlaždíc je na jeho mieste plný násyp,
// preto sa tu: 1) vystrihne svah terénu pri ústiach, 2) postaví vozovka, steny, strop a portály, 3) dajú výšky pre auto, autobusy a chodca.
// Dĺžka, poloha a svetlá výška 4,6 m sú z OSM, výšky ústí z terénu; vzhľad vnútra (svietidlá, pruhy, chodníky) je odhad.
window.PODJAZD = (function () {
  const A = [1139, -2175], B = [1182, -2261], L = Math.hypot(B[0] - A[0], B[1] - A[1]), DX = (B[0] - A[0]) / L, DZ = (B[1] - A[1]) / L, HW = 6.9;
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), ss = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
  const loc = (x, z) => [(x - A[0]) * DX + (z - A[1]) * DZ, -(x - A[0]) * DZ + (z - A[1]) * DX];   // s = pozdĺž, l = vpravo
  const floor = s => s === undefined ? 32.65 : 32.65 - 0.13 * ss(60, 95, s);   // vozovka je rovná a plynule nadväzuje na cestu od Levoče; stúpať začína až za južným ústím smerom do centra
  const ceil = () => 37.25;               // svetlá výška 4,6 m (OSM maxheight)
  const deck = s => s < 48 ? 38.0 : 38.3;
  // chodníky po oboch stranách, asi 2 m nad cestou (OSM tunely 158438630 vpravo a 593470379 vľavo); na koncoch nadväzujú na terén
  const out = (e, s) => { const t = clamp(s / 95, 0, 1); return e > 0 ? 9.6 + 0.7 * t : 12.3 - 1.6 * t; };   // vonkajšia hrana (e: +1 vpravo, -1 vľavo)
  const walk = (e, s) => { return 33.7 + (floor(s) + 2 - 33.7) * ss(0, 12, s); };
  // dostavba chodníkov pred ústiami: OSM chodník sa začína až 0-4 m za koncom tunela, medzeru vypĺňal svah
  // e = strana, s0 -> s1 pozdĺž, i = vnútorná a o = vonkajšia hrana, y = výška, h = horný okraj oporného múru proti svahu
  const PLO = [
    { e: 1, s0: 95.2, s1: 99.8, i: [6.9, 8.3], o: [10.3, 10.15], y: [34.56, 34.57], h: [37.65, 35.3] },
    { e: -1, s0: 95.2, s1: 98.6, i: [6.9, 8.95], o: [10.7, 10.95], y: [34.56, 34.6], h: [0, 0] },
    { e: 1, s0: 0.05, s1: -2.6, i: [6.9, 7.7], o: [9.6, 9.55], y: [33.74, 33.87], h: [0, 0] },
    { e: -1, s0: 0.05, s1: -4.8, i: [6.9, 10.4], o: [12.3, 12.3], y: [33.74, 33.91], h: [36.2, 34.3] }];
  // chodníky z mapy na hrane svahu pri ceste [s, l, výška]: chodec ide po dlažbe, nie po svahu pod ňou
  const PAS = [
    [[-36.5, 8.97, 37.29], [-32.2, 8.94, 37.19], [-28.2, 8.92, 36.94], [-24.2, 8.91, 36.56], [-20.2, 8.88, 36], [-16.3, 8.84, 35.42], [-12.3, 8.79, 34.98], [-8.3, 8.72, 34.45], [-6.3, 8.67, 34.22], [-4.3, 8.63, 34.02], [-2.3, 8.59, 33.89], [0.1, 8.55, 33.82]],
    [[98.9, 9.23, 34.55], [102.8, 9.38, 34.51], [104.8, 9.78, 34.49], [106.7, 10.27, 34.48], [108.7, 10.76, 34.53], [110.6, 11.25, 34.67], [112.5, 11.74, 34.85]]];
  const pas = (s, l) => { for (const c of PAS) for (let k = 1; k < c.length; k++) { const p = c[k - 1], q = c[k]; if (s < p[0] || s > q[0]) continue; const t = (s - p[0]) / (q[0] - p[0]); if (Math.abs(l - p[1] - (q[1] - p[1]) * t) < 1) return p[2] + (q[2] - p[2]) * t + 0.03; } return NaN; };
  const plo = (s, l) => { for (const q of PLO) { const t = (s - q.s0) / (q.s1 - q.s0), a = l * q.e; if (t >= 0 && t <= 1 && a > q.i[0] + (q.i[1] - q.i[0]) * t && a < q.o[0] + (q.o[1] - q.o[0]) * t) return q.y[0] + (q.y[1] - q.y[0]) * t; } return NaN; };
  const P = { A, B, L, DX, DZ, HW, loc, floor, ceil,
    out, walk,
    // výška vozovky alebo chodníka v podjazde pre niekoho vo výške y; NaN = nie je v podjazde
    at(x, z, y) {
      const [s, l] = loc(x, z), a = Math.abs(l), e = l > 0 ? 1 : -1, p0 = plo(s, l), pl = p0 === p0 ? p0 : pas(s, l); if (pl === pl && y > pl - 0.9 && y < pl + 2.3) return pl; if (!(s > 0 && s < 95.4) || y >= ceil(s) - 0.4) return NaN;
      if (a > HW && a < out(e, s) + 0.3 && y > walk(e, s) - 0.9) return walk(e, s);
      return a < HW + 0.7 ? floor(s, l) : NaN;
    },
    // smie chodec z (x, z) vo výške y urobiť krok do (nx, nz)? z chodníka sa nedá spadnúť a z cesty vyliezť
    step(x, z, y, nx, nz) {
      if (P.at(x, z, y) !== P.at(x, z, y)) return true; const [, l] = loc(x, z), [ns, nl] = loc(nx, nz); if (ns <= 0.3 || ns >= 95) return true;
      const e = l > 0 ? 1 : -1; if (P.at(nx, nz, y) === plo(ns, nl)) return true; return Math.abs(l) > HW && y > walk(e, ns) - 0.9 ? nl * e > HW + 0.3 && nl * e < out(e, ns) - 0.25 : Math.abs(nl) < HW - 0.3;
    },
    // doska nad ústiami (terén je tam vystrihnutý); NaN = mimo
    top(x, z, y) { const [s, l] = loc(x, z); return (s > 2.4 && s < 17 || s > 79 && s < 93.6) && l < out(1, s) + 1.2 && l > -out(-1, s) - 1.2 && y > ceil(s) - 0.4 ? deck(s) : NaN; },
    along: (dx, dz) => Math.abs(dx * DX + dz * DZ) > 0.85,
    near(x, z, r) { return Math.hypot(x - (A[0] + B[0]) / 2, z - (A[1] + B[1]) / 2) < r + 60; },
    // bočné steny ako úsečky pre nárazy a kameru: dole oporný múr pri ceste, hore zábradlie a vonkajšia stena chodníka
    walls(x, z, r, Y, f, seg) {
      const [s, l] = loc(x, z), e = l > 0 ? 1 : -1, a = Math.abs(l); if (s < -1 - r || s > 96 + r || a < HW - r - 0.1 || a > out(e, s) + 1.2 || Y > ceil(clamp(s, 0, L))) return;
      const p = (q, d) => [A[0] + DX * q - DZ * d * e, A[1] + DZ * q + DX * d * e], line = (s0, s1, d0, d1) => { const u = p(s0, d0), v = p(s1, d1); seg(x, z, r, u[0], u[1], v[0], v[1], f); };
      if (Y < walk(e, clamp(s, 0, 95)) - 0.1) line(0.5, 95.2, HW, HW); else { line(0.5, 95.2, out(e, 0.5), out(e, 95.2)); if (a > HW) line(0.5, 95.2, HW + 0.15, HW + 0.15); }
    },
    // fragment terénu: svah vnútri podjazdu sa nekreslí
    glsl: `{ vec2 pq = vDXZ - vec2(${A[0].toFixed(1)}, ${A[1].toFixed(1)}); float ps = dot(pq, vec2(${DX.toFixed(6)}, ${DZ.toFixed(6)})), pl = dot(pq, vec2(${(-DZ).toFixed(6)}, ${DX.toFixed(6)})); if (ps > 0.6 && ps < 95.0 && pl < 9.7 + 0.0074 * ps && pl > -12.4 + 0.0168 * ps && vDY < 37.45) discard;
` + PLO.map(q => { const f = v => v.toFixed(4), t = `((ps - ${f(q.s0)}) / ${f(q.s1 - q.s0)})`; return `if (${t} > -0.1 && ${t} < 0.97 && ${q.e > 0 ? 'pl' : '-pl'} > mix(${f(q.i[0])}, ${f(q.i[1])}, ${t}) && ${q.e > 0 ? 'pl' : '-pl'} < mix(${f(q.o[0])}, ${f(q.o[1])}, ${t}) + 0.15 && vDY < 37.45) discard;`; }).join('\n') + ` }\n`,
    build(style) {
      const T = THREE, G = new T.Group(); G.name = 'Podjazd'; const mats = {}, bufs = {};
      const mat = (n, o) => mats[n] || (bufs[n] = { p: [], u: [], c: [], i: [] }, mats[n] = Object.assign(new T.MeshStandardMaterial(Object.assign({ vertexColors: true, roughness: 0.95, metalness: 0, side: T.DoubleSide }, o || {})), { name: n }));
      const X = (s, l, y) => [A[0] + DX * s - DZ * l, y, A[1] + DZ * s + DX * l];
      const lampS = []; for (let s = 6; s < 92; s += 8) lampS.push(s);
      const lum = s => { const out = Math.max(1 - ss(0, 20, s), ss(76, 95, s)); let g = 0; for (const q of lampS) g += Math.exp(-((s - q) ** 2) / 14); return clamp(0.3 + 0.34 * Math.min(1, g) + 0.62 * out, 0, 1); };
      function quad(n, P4, uv, k) { const b = bufs[n], o = b.p.length / 3; P4.forEach((q, i) => { b.p.push(...q); b.u.push(...uv[i]); b.c.push(k[i], k[i], k[i]); }); b.i.push(o, o + 1, o + 2, o, o + 2, o + 3); }
      mat('Cesta_Asfalt'); mat('Beton'); mat('Chodnik'); mat('PodjBiela', { color: 0xf2f2ee, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }); mat('PodjSvetlo', { color: 0xffffff, emissive: 0xfff1d6, emissiveIntensity: 1.6 }); mat('PodjPas', { color: 0xc9ccc8 }); mat('PodjZabradlie', { color: 0x4d5a55, roughness: 0.6 });
      const N = 48, S = i => i * 95.2 / N, W = 6.6;
      for (let i = 0; i < N; i++) {
        const a = S(i), b = S(i + 1), ka = lum(a), kb = lum(b), LL = [-W, -5, 0, 5, W];
        for (let j = 0; j < 4; j++) { const l = LL[j], m = LL[j + 1]; quad('Cesta_Asfalt', [X(a, l, floor(a, l)), X(a, m, floor(a, m)), X(b, m, floor(b, m)), X(b, l, floor(b, l))], [[l / 4, a / 4], [m / 4, a / 4], [m / 4, b / 4], [l / 4, b / 4]], [ka, ka, kb, kb]); }
        for (const e of [-1, 1]) {
          const h = 0.16, w = e * W, v = e * HW, fa = floor(a, w), fb = floor(b, w), ca = ceil(a), cb = ceil(b), wa = walk(e, a), wb = walk(e, b), oa = e * out(e, a), ob = e * out(e, b);
          quad('Beton', [X(a, w, fa), X(b, w, fb), X(b, w, fb + h), X(a, w, fa + h)], [[a / 3, 0], [b / 3, 0], [b / 3, .05], [a / 3, .05]], [ka, kb, kb, ka]);
          quad('Beton', [X(a, w, fa + h), X(b, w, fb + h), X(b, v, fb + h), X(a, v, fa + h)], [[a / 3, 0], [b / 3, 0], [b / 3, .1], [a / 3, .1]], [ka, kb, kb, ka]);
          quad('Beton', [X(a, v, fa + h), X(b, v, fb + h), X(b, v, wb), X(a, v, wa)], [[a / 3, 0], [b / 3, 0], [b / 3, .7], [a / 3, .7]], [ka * .8, kb * .8, kb, ka]);   // oporný múr
          quad('PodjPas', [X(a, v - e * .02, fa + 1.0), X(b, v - e * .02, fb + 1.0), X(b, v - e * .02, fb + 1.35), X(a, v - e * .02, fa + 1.35)], [[0, 0], [0, 0], [0, 0], [0, 0]], [ka, kb, kb, ka]);
          quad('PodjPas', [X(a, v - e * .1, wa - .12), X(b, v - e * .1, wb - .12), X(b, v - e * .1, wb + .04), X(a, v - e * .1, wa + .04)], [[0, 0], [0, 0], [0, 0], [0, 0]], [ka, kb, kb, ka]);   // rímsa
          quad('Chodnik', [X(a, v - e * .1, wa + .04), X(b, v - e * .1, wb + .04), X(b, ob, wb + .04), X(a, oa, wa + .04)], [[a / 2, 0], [b / 2, 0], [b / 2, 1.5], [a / 2, 1.5]], [ka, kb, kb, ka]);   // chodník
          quad('Beton', [X(a, oa, wa), X(b, ob, wb), X(b, ob, cb), X(a, oa, ca)], [[a / 3, 0], [b / 3, 0], [b / 3, 1], [a / 3, 1]], [ka * .8, kb * .8, kb, ka]);   // vonkajšia stena
          const rl = v + e * .1;
          for (const [y0, y1] of [[1.0, 1.08], [0.52, 0.58]]) quad('PodjZabradlie', [X(a, rl, wa + y0), X(b, rl, wb + y0), X(b, rl, wb + y1), X(a, rl, wa + y1)], [[0, 0], [0, 0], [0, 0], [0, 0]], [ka, kb, kb, ka]);
          quad('PodjZabradlie', [X(a, rl, wa), X(a + .07, rl, wa), X(a + .07, rl, wa + 1.08), X(a, rl, wa + 1.08)], [[0, 0], [0, 0], [0, 0], [0, 0]], [ka, ka, ka, ka]);   // stĺpik
        }
        quad('Beton', [X(a, -out(-1, a), ceil(a)), X(a, out(1, a), ceil(a)), X(b, out(1, b), ceil(b)), X(b, -out(-1, b), ceil(b))], [[-2.3, a / 3], [2.3, a / 3], [2.3, b / 3], [-2.3, b / 3]], [ka * .75, ka * .75, kb * .75, kb * .75]);
      }
      // čelá chodníkov na oboch koncoch, aby pod doskou nebolo vidieť dieru
      for (const q of [0.05, 95.2]) for (const e of [-1, 1]) { const v = e * HW, o = e * (out(e, q) + 1.2), y = walk(e, q) + 0.04, y0 = floor(q, v) - 0.3; quad('Beton', [X(q, v, y0), X(q, o, y0), X(q, o, y), X(q, v, y)], [[0, 0], [1.5, 0], [1.5, .7], [0, .7]], [lum(q), lum(q), lum(q), lum(q)]); }
      for (const q of PLO) {
        const n = 6, m = (a, t) => a[0] + (a[1] - a[0]) * t, e = q.e;
        for (let k = 0; k < n; k++) {
          const t = k / n, u = (k + 1) / n, a = q.s0 + (q.s1 - q.s0) * t, b = q.s0 + (q.s1 - q.s0) * u, ia = m(q.i, t), ib = m(q.i, u), oa = m(q.o, t), ob = m(q.o, u), ya = m(q.y, t), yb = m(q.y, u), one = [1, 1, 1, 1], nul = [[0, 0], [0, 0], [0, 0], [0, 0]];
          quad('Chodnik', [X(a, e * (ia - .1), ya), X(b, e * (ib - .1), yb), X(b, e * ob, yb), X(a, e * oa, ya)], [[a / 2, ia / 2], [b / 2, ib / 2], [b / 2, ob / 2], [a / 2, oa / 2]], one);
          quad('Beton', [X(a, e * ia, 31.9), X(b, e * ib, 31.9), X(b, e * ib, yb), X(a, e * ia, ya)], [[a / 3, 0], [b / 3, 0], [b / 3, .8], [a / 3, .8]], [.85, .85, 1, 1]);   // oporný múr k ceste
          if (k === n - 1) quad('Beton', [X(b, e * ib, 31.9), X(b, e * ob, 31.9), X(b, e * ob, yb), X(b, e * ib, yb)], [[0, 0], [.6, 0], [.6, .8], [0, .8]], one);   // čelo
          quad('PodjPas', [X(a, e * (ia - .1), ya - .16), X(b, e * (ib - .1), yb - .16), X(b, e * (ib - .1), yb), X(a, e * (ia - .1), ya)], nul, one);
          for (const [y0, y1] of [[1.0, 1.08], [0.52, 0.58]]) quad('PodjZabradlie', [X(a, e * (ia + .1), ya + y0), X(b, e * (ib + .1), yb + y0), X(b, e * (ib + .1), yb + y1), X(a, e * (ia + .1), ya + y1)], nul, one);
          if (k % 2 === 1 || k === n - 1) quad('PodjZabradlie', [X(b, e * (ib + .1), yb), X(b - .07, e * (ib + .1), yb), X(b - .07, e * (ib + .1), yb + 1.08), X(b, e * (ib + .1), yb + 1.08)], nul, one);
          if (q.h[0]) { const ha = m(q.h, t), hb = m(q.h, u);   // oporný múr proti svahu
            quad('Beton', [X(a, e * oa, ya - .4), X(b, e * ob, yb - .4), X(b, e * ob, hb), X(a, e * oa, ha)], [[a / 3, 0], [b / 3, 0], [b / 3, hb / 3 - 11], [a / 3, ha / 3 - 11]], one);
            quad('Beton', [X(a, e * oa, ha), X(b, e * ob, hb), X(b, e * (ob + .3), hb), X(a, e * (oa + .3), ha)], [[a / 3, 0], [b / 3, 0], [b / 3, .1], [a / 3, .1]], one);
            quad('Beton', [X(a, e * (oa + .3), ya - .4), X(b, e * (ob + .3), yb - .4), X(b, e * (ob + .3), hb), X(a, e * (oa + .3), ha)], [[a / 3, 0], [b / 3, 0], [b / 3, hb / 3 - 11], [a / 3, ha / 3 - 11]], one);
            if (k === n - 1) quad('Beton', [X(b, e * ob, yb - .4), X(b, e * (ob + .3), yb - .4), X(b, e * (ob + .3), hb), X(b, e * ob, hb)], [[0, 0], [.1, 0], [.1, .4], [0, .4]], one); }
        }
      }
      const strip = (a, b, l, w) => { const n = Math.max(1, Math.round((b - a) / 2)); for (let i = 0; i < n; i++) { const p = a + (b - a) * i / n, q = a + (b - a) * (i + 1) / n, y = 0.02; quad('PodjBiela', [X(p, l - w, floor(p, l) + y), X(p, l + w, floor(p, l) + y), X(q, l + w, floor(q, l) + y), X(q, l - w, floor(q, l) + y)], [[0, 0], [0, 0], [0, 0], [0, 0]], [lum(p), lum(p), lum(q), lum(q)]); } };
      strip(0.3, 95, -0.14, 0.06); strip(0.3, 95, 0.14, 0.06); for (const e of [-1, 1]) { strip(0.3, 95, e * 6.35, 0.08); for (let s = 2; s < 92; s += 9) strip(s, s + 3, e * 3.2, 0.06); }
      for (const s of lampS) for (const l of [-3.2, 3.2]) { const y = ceil(s) - 0.06; quad('PodjSvetlo', [X(s - 1.1, l - .14, y), X(s - 1.1, l + .14, y), X(s + 1.1, l + .14, y), X(s + 1.1, l - .14, y)], [[0, 0], [0, 0], [0, 0], [0, 0]], [1, 1, 1, 1]); }
      const box = (s0, s1, l0, l1, y0, y1) => { const c = [X(s0, l0, 0), X(s0, l1, 0), X(s1, l1, 0), X(s1, l0, 0)], at = (q, y) => [q[0], y, q[2]], D = [Math.abs(l1 - l0), Math.abs(s1 - s0)]; for (let i = 0; i < 4; i++) { const p = c[i], q = c[(i + 1) % 4], d = D[i % 2] / 3, h = (y1 - y0) / 3; quad('Beton', [at(p, y0), at(q, y0), at(q, y1), at(p, y1)], [[0, 0], [d, 0], [d, h], [0, h]], [1, 1, 1, 1]); } for (const y of [y0, y1]) quad('Beton', c.map(q => at(q, y)), [[0, 0], [D[0] / 3, 0], [D[0] / 3, D[1] / 3], [0, D[1] / 3]], y === y1 ? [1, 1, 1, 1] : [.7, .7, .7, .7]); };
      // portály: preklad, krídla po stranách, doska pod ulicou nad ústím
      for (const [s0, s1, y] of [[2.0, 2.6, 37.65], [93.6, 94.2, 37.65]]) {
        const ol = out(-1, s0), or = out(1, s0);
        box(s0, s1, -ol - 1.2, or + 1.2, ceil(s0), y + 0.05); box(s0, s1, -ol - 1.2, -ol, 31.5, ceil(s0)); box(s0, s1, or, or + 1.2, 31.5, ceil(s0));
      }
      box(2.6, 17, -out(-1, 2.6) - 1.2, out(1, 17) + 1.2, ceil(), 37.5); box(79, 93.6, -out(-1, 79) - 1.2, out(1, 93.6) + 1.2, ceil(), 37.5);
      for (const n in mats) { const b = bufs[n], g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(b.p, 3)); g.setAttribute('uv', new T.Float32BufferAttribute(b.u, 2)); g.setAttribute('color', new T.Float32BufferAttribute(b.c, 3)); g.setIndex(b.i); g.computeVertexNormals(); const m = new T.Mesh(g, mats[n]); m.name = 'Podjazd_' + n; m.castShadow = n === 'Beton'; m.receiveShadow = n !== 'PodjSvetlo'; G.add(m); }
      if (style) style(G); return G;
    } };
  return P;
})();
