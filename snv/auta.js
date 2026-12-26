// Zaparkované autá v 3D: polohy, natočenie, rozmery a farba z ortofota (praca/102_auta.py -> tiles/<t>/auta.json).
// Šesť tvarov, každý podrobný (do 40 m) a zjednodušený (ďalej) s tou istou textúrou. ?auta=0 vypne.
(function () {
  if (/auta=0/.test(location.search)) return;
  const PODIEL = .5, KON = [];      // PODIEL: koľká časť nájdených áut sa kreslí
  // rozmery v metroch, predok = +x. kap = päta čelného skla, cs = jeho vrch, sz = koniec strechy, zs = päta zadného skla, zad = výška zadku
  const TVAR = [
    { n: 'male', L: 3.75, W: 1.68, H: 1.49, kap: .98, cs: .28, sz: -1.42, zs: -1.76, zad: .97, pas: .93, kol: [-1.22, 1.20, .30], dv: [.62, -.32, -1.12] },
    { n: 'hatch', L: 4.28, W: 1.80, H: 1.46, kap: 1.02, cs: .22, sz: -1.52, zs: -1.98, zad: .98, pas: .94, kol: [-1.32, 1.32, .32], dv: [.66, -.32, -1.18] },
    { n: 'kombi', L: 4.68, W: 1.82, H: 1.48, kap: 1.12, cs: .30, sz: -1.92, zs: -2.24, zad: .98, pas: .95, kol: [-1.36, 1.40, .32], dv: [.76, -.24, -1.12] },
    { n: 'sedan', L: 4.70, W: 1.82, H: 1.45, kap: 1.10, cs: .28, sz: -1.02, zs: -1.66, zad: 1.05, pas: .95, kol: [-1.38, 1.42, .32], dv: [.74, -.26, -1.08] },
    { n: 'suv', L: 4.46, W: 1.86, H: 1.66, kap: 1.12, cs: .40, sz: -1.62, zs: -2.04, zad: 1.10, pas: 1.07, kol: [-1.32, 1.36, .36], dv: [.74, -.26, -1.14], plast: 1 },
    { n: 'dodavka', L: 5.20, W: 1.95, H: 1.98, kap: 1.72, cs: .98, sz: -2.46, zs: -2.54, zad: 1.12, pas: 1.10, kol: [-1.55, 1.62, .34], dv: [1.30, .22, -1.05], plech: 1 },
  ];
  // hladká krivka cez body (monotónna, bez prekmitov)
  function kriv(b) { b = [...b].sort((p, q) => p[0] - q[0]); const n = b.length, d = [], m = []; for (let i = 0; i < n - 1; i++) d[i] = (b[i + 1][1] - b[i][1]) / (b[i + 1][0] - b[i][0]);
    m[0] = d[0]; m[n - 1] = d[n - 2]; for (let i = 1; i < n - 1; i++) m[i] = d[i - 1] * d[i] <= 0 ? 0 : 2 * d[i - 1] * d[i] / (d[i - 1] + d[i]);
    return x => { if (x <= b[0][0]) return b[0][1]; if (x >= b[n - 1][0]) return b[n - 1][1]; let i = 0; while (x > b[i + 1][0]) i++; const h = b[i + 1][0] - b[i][0], t = (x - b[i][0]) / h, u = 1 - t; return (1 + 2 * t) * u * u * b[i][1] + t * u * u * h * m[i] + t * t * (3 - 2 * t) * b[i + 1][1] + t * t * (t - 1) * h * m[i + 1]; }; }
  function tvar(T) {
    const f = T.L / 2, H = T.H, w = T.W / 2, z = T.zad, k = T.pas;
    const vrch = kriv([[f, .60], [f - .05, .68], [f - .22, k - .16], [(f + T.kap) / 2, k - .03], [T.kap, k + .05], [T.cs, H - .07], [T.cs - .35, H - .01], [(T.cs + T.sz) / 2, H], [T.sz + .35, H - .015], [T.sz, H - .07], ...(T.zs - T.sz < -.1 ? [[T.zs, z + .02]] : [[T.zs, z + .25]]), ...(T.zs > -f + .3 ? [[-f + .12, z - .02]] : []), [-f + .02, z - .12], [-f, z - .2]]);
    const pas0 = kriv([[f, .56], [f - .22, k - .22], [T.kap, k - .04], [0, k], [T.zs + .2, k + .035], [-f + .12, z - .08], [-f, z - .26]]), pas = x => Math.min(pas0(x), vrch(x) - .025);
    const sir = kriv([[f, w * .66], [f - .04, w * .78], [f - .14, w * .88], [f - .4, w * .965], [f - .9, w], [-f + .9, w], [-f + .4, w * .975], [-f + .1, w * .91], [-f + .03, w * .84], [-f, w * .74]]);
    const spod = kriv([[f, .36], [f - .08, .24], [f - .5, .18], [-f + .5, .19], [-f + .1, .27], [-f, .38]]);
    // prierez: [polšírka, výška]
    const rez = x => { const W = sir(x), v = vrch(x), p = pas(x), d = spod(x), h = v - p, A = W * .955 - Math.min(.30, h * (T.plech ? .16 : .40)) - (h < .12 ? .06 : 0);
      return [[W * .6, d], [W * .90, d + .01], [W * .975, d + .09], [W, d + (p - d) * .42], [W * .998, d + (p - d) * .72], [W * .985, p - .05], [W * .955, p], [(W * .955 + A) / 2 + .008, p + h * .45], [A, p + h * .86], [A * .93, p + h * .945], [A * .74, p + h * .985], [A * .4, v - .002], [0, v]]; };
    return { vrch, pas, sir, spod, rez, f, w };
  }
  // ---------- textúra: bok, pôdorys, predok, zadok, koleso; druhé plátno: R = lak, G = odraz
  const TX = 1024, OB = { bok: [0, 0, 1024, 340], hore: [0, 340, 1024, 340], pred: [0, 680, 344, 344], zad: [344, 680, 344, 344], kolo: [690, 682, 330, 330] }, VY = 2.2, SI = 1.08;
  const uvBok = (T, x, y) => [(x / (T.L + .06) + .5) * 1024, 340 - y / VY * 340], uvHore = (T, x, z) => [(x / (T.L + .06) + .5) * 1024, 340 + (z / SI / 2 + .5) * 340], uvCelo = (o, z, y) => [OB[o][0] + (z / SI / 2 + .5) * 344, 1024 - y / VY * 344];
  function textura(T, S) {
    const c = document.createElement('canvas'), m = document.createElement('canvas'); c.width = c.height = m.width = m.height = TX; const x = c.getContext('2d'), y = m.getContext('2d');
    const LAK = 'rgb(255,120,0)', SKLO = 'rgb(0,255,0)', PLAST = 'rgb(0,25,0)', CHR = 'rgb(0,190,0)'; x.fillStyle = '#fff'; x.fillRect(0, 0, TX, TX); y.fillStyle = LAK; y.fillRect(0, 0, TX, TX);
    const tvarP = (P, f, g, st) => { for (const [q, s] of [[x, f], [y, g]]) { if (!s) continue; q.beginPath(); P.forEach((p, i) => i ? q.lineTo(p[0], p[1]) : q.moveTo(p[0], p[1])); if (st) { q.lineWidth = st; q.strokeStyle = s; q.lineJoin = 'round'; q.stroke(); } else { q.closePath(); q.fillStyle = s; q.fill(); } } };
    const kruh = (p, rx, ry, f, g) => { for (const [q, s] of [[x, f], [y, g]]) { if (!s) continue; q.beginPath(); q.ellipse(p[0], p[1], rx, ry, 0, 0, 7); q.fillStyle = s; q.fill(); } };
    const B = (a, b) => uvBok(T, a, b), U = (a, b) => uvHore(T, a, b), f = T.L / 2, mx = 1024 / (T.L + .06), my = 340 / VY, rad = (a, b, n) => Array.from({ length: n + 1 }, (_, i) => a + (b - a) * i / n);
    const sklo = (() => { const g = x.createLinearGradient(0, 340 - T.H * my, 0, 340 - T.pas * my); g.addColorStop(0, '#0b0f13'); g.addColorStop(.6, '#161d23'); g.addColorStop(1, '#27313a'); return g; })();
    // ---- bok: jemné tieňovanie plechu, prelis, prah
    { const g = x.createLinearGradient(0, 340 - T.pas * my, 0, 340 - .18 * my); g.addColorStop(0, '#ffffff'); g.addColorStop(.32, '#f1f1f1'); g.addColorStop(.36, '#d9d9d9'); g.addColorStop(.6, '#e6e6e6'); g.addColorStop(1, '#8d8d8d'); x.fillStyle = g; x.fillRect(0, 340 - T.pas * my, 1024, T.pas * my); }
    tvarP([B(-f, 0), B(f, 0), B(f, .27), B(-f, .27)], '#17181a', PLAST);
    if (T.plast) tvarP([B(-f, 0), B(f, 0), B(f, .40), B(-f, .40)], '#1c1d1f', PLAST);
    const okno = (a, b, lem) => { const X = rad(a, b, 14), H_ = x_ => { const r = S.rez(x_); return r[8][1] - .035; }, D = x_ => S.pas(x_) + .03, P = X.filter(q => H_(q) > D(q) + .02); if (P.length < 2) return; const pl = [...P.map(q => B(q, D(q))), ...P.reverse().map(q => B(q, H_(q)))]; tvarP(pl, '#08090a', PLAST, 7); tvarP(pl, sklo, SKLO); };
    const [d0, d1, d2] = T.dv, bs = .035;      // predné dvere, stĺpik, zadné dvere
    okno(T.kap - .1, d1 + bs, 1); if (!T.plech) { okno(d1 - bs, d2 + bs, 1); if (T.sz < d2 - .15) okno(d2 - bs, T.zs + (T.n === 'sedan' ? .5 : .2), 1); }
    const sk = '#2b2c2e', cara = (P, s = 2.2) => { tvarP(P, 'rgba(255,255,255,.55)', 0, s + 2); tvarP(P, sk, PLAST, s); };
    const spod = T.plast ? .42 : .30; cara([B(d0 + .22, T.pas - .02), B(d0 + .24, .62), B(d0 + .16, spod), B(d1, spod), B(d1, T.pas)]);
    if (!T.plech) { const ar = T.kol[0] + T.kol[2] + .1; cara([B(d1, spod), B(ar + .12, spod), B(ar + .02, .5), B(d2, .74), B(d2, T.pas)]); } else cara([B(d1, spod), B(d2, spod), B(d2, T.H - .22), B(d1, T.H - .22)]);
    [d1 + .1, ...(T.plech ? [d1 - .12] : [d2 + .12])].forEach(a => { tvarP([B(a, T.pas - .14), B(a + .17, T.pas - .135), B(a + .17, T.pas - .11), B(a, T.pas - .115)], '#9a9a9a'); tvarP([B(a, T.pas - .145), B(a + .17, T.pas - .14)], '#3a3a3a', 0, 2); });
    cara([B(f - .52, T.pas - .16), B(f - .42, .52), B(f - .5, .30)], 1.6); cara([B(-f + .42, T.zad - .1), B(-f + .38, .55), B(-f + .5, .30)], 1.6);
    T.kol.slice(0, 2).forEach(a => { const p = B(a, T.kol[2]); if (T.plast) kruh(p, (T.kol[2] + .13) * mx, (T.kol[2] + .13) * my, '#1c1d1f', PLAST); kruh(p, (T.kol[2] + .07) * mx, (T.kol[2] + .07) * my, '#050505', 'rgb(0,0,0)'); });
    const svP = T.pas - .20, svZ = T.zad - .12; tvarP([B(f + .03, svP - .10), B(f - .16, svP - .085), B(f - .52, svP + .055), B(f - .2, svP + .07), B(f + .03, svP + .03)], '#c9d2d8', SKLO); tvarP([B(f + .03, svP - .10), B(f - .16, svP - .085), B(f - .52, svP + .055)], '#23282c', SKLO, 3);
    tvarP([B(-f - .03, svZ - .16), B(-f + .22, svZ - .13), B(-f + .34, svZ + .02), B(-f - .03, svZ + .05)], '#8e0d10', SKLO); tvarP([B(-f + .03, svZ - .06), B(-f + .28, svZ - .04)], '#e04a40', 0, 5);
    // ---- pôdorys: čelné a zadné sklo, kapota, strecha
    const sirS = q => S.rez(q)[9][0] * .97, pas2 = (a, b) => { const X = rad(a, b, 10), P = [...X.map(q => U(q, sirS(q))), ...X.reverse().map(q => U(q, -sirS(q)))]; tvarP(P, '#08090a', PLAST, 6); tvarP(P, '#10161b', SKLO); };
    pas2(T.kap - .03, T.cs + .06); if (T.sz - T.zs > .15 && !T.plech) pas2(T.sz - .05, T.zs + .05);
    tvarP([U(T.kap + .06, -T.W * .42), U(T.kap - .02, -T.W * .44), U(T.kap - .02, T.W * .44), U(T.kap + .06, T.W * .42)], '#141516', PLAST); [-.36, .1].forEach(a => tvarP([U(T.kap - .02, a), U(T.kap - .1, a + .5)], '#050505', PLAST, 4));
    [1, -1].forEach(s => { cara([U(T.kap + .05, s * T.W * .43), U((T.kap + f) / 2, s * T.W * .41), U(f - .2, s * T.W * .33)], 1.8); tvarP([U(T.kap + .1, s * T.W * .22), U(f - .25, s * T.W * .15)], 'rgba(0,0,0,.10)', 0, 9); });
    if (T.n === 'kombi' || T.n === 'suv') [1, -1].forEach(s => tvarP([U(T.cs - .15, s * T.W * .335), U(T.sz + .1, s * T.W * .335)], '#8f9498', CHR, 6));
    if (T.n === 'sedan') cara([U(T.zs - .04, T.W * .4), U(-f + .1, T.W * .38), U(-f + .1, -T.W * .38), U(T.zs - .04, -T.W * .4)], 1.8);
    // ---- predok
    const P1 = (a, b) => uvCelo('pred', a, b), Z1 = (a, b) => uvCelo('zad', a, b), sym = (F, L, a, b, st) => { tvarP(L.map(p => F(p[0], p[1])), a, b, st); tvarP(L.map(p => F(-p[0], p[1])), a, b, st); }, hv = T.W / 2;
    { const Q = rad(T.kap - .03, T.cs + .06, 8), P = [...Q.map(q => P1(sirS(q), S.vrch(q))), ...Q.reverse().map(q => P1(-sirS(q), S.vrch(q)))]; tvarP(P, '#08090a', PLAST, 6); tvarP(P, '#10161b', SKLO); }      // strmé čelné sklo
    tvarP([P1(-1.05, 0), P1(1.05, 0), P1(1.05, .27), P1(-1.05, .27)], '#17181a', PLAST); tvarP([P1(-hv * .60, .28), P1(hv * .60, .28), P1(hv * .52, .44), P1(-hv * .52, .44)], '#0c0d0e', PLAST);
    tvarP([P1(-hv * .40, svP - .12), P1(hv * .40, svP - .12), P1(hv * .50, svP + .05), P1(-hv * .50, svP + .05)], '#0c0d0e', PLAST); for (let i = 0; i < 4; i++) tvarP([P1(-hv * .43, svP - .095 + i * .04), P1(hv * .43, svP - .095 + i * .04)], '#4a4e52', CHR, 1.6); tvarP([P1(-hv * .50, svP + .055), P1(hv * .50, svP + .055)], '#c4c8cc', CHR, 3);
    kruh(P1(0, svP - .02), 8, 8, '#cfd3d6', CHR); kruh(P1(0, svP - .02), 5.5, 5.5, '#3b3f43', CHR);
    sym(P1, [[hv * .50, svP - .09], [hv * 1.05, svP - .10], [hv * 1.05, svP + .055], [hv * .53, svP + .045]], '#39424a', SKLO); sym(P1, [[hv * .54, svP + .028], [hv * .98, svP + .035]], '#ffffff', SKLO, 5); kruh(P1(hv * .70, svP - .035), 8, 7, '#e9eef2', SKLO); kruh(P1(-hv * .70, svP - .035), 8, 7, '#e9eef2', SKLO);
    sym(P1, [[hv * .66, .33], [hv * .82, .33], [hv * .82, .41], [hv * .68, .41]], '#101112', PLAST); tvarP([P1(-.26, .45), P1(.26, .45), P1(.26, .56), P1(-.26, .56)], '#eceded', PLAST); tvarP([P1(-.26, .45), P1(-.22, .45), P1(-.22, .56), P1(-.26, .56)], '#1d3f94', PLAST);
    // ---- zadok
    tvarP([Z1(-1.05, 0), Z1(1.05, 0), Z1(1.05, .34), Z1(-1.05, .34)], '#17181a', PLAST); cara([Z1(-hv * .95, .50), Z1(hv * .95, .50)], 2);
    if (!(T.n === 'sedan')) { const a = T.zad + .06, b = T.H - .12, w1 = hv * (T.plech ? .80 : .76), w2 = hv * (T.plech ? .74 : .60); const P = [Z1(-w1, a), Z1(w1, a), Z1(w2, b), Z1(-w2, b)]; tvarP(P, '#08090a', PLAST, 7); tvarP(P, '#12181d', SKLO); if (T.plech) cara([Z1(0, .45), Z1(0, T.H - .06)], 2.5); }
    sym(Z1, [[hv * .56, svZ - .13], [hv * 1.05, svZ - .16], [hv * 1.05, svZ + .05], [hv * .60, svZ + .03]], '#8e0d10', SKLO); sym(Z1, [[hv * .60, svZ - .01], [hv * .98, svZ - .005]], '#ff5a4c', SKLO, 5); sym(Z1, [[hv * .60, svZ - .09], [hv * .74, svZ - .095]], '#e8e2da', SKLO, 5);
    tvarP([Z1(-.26, .60), Z1(.26, .60), Z1(.26, .71), Z1(-.26, .71)], '#eceded', PLAST); tvarP([Z1(-.26, .60), Z1(-.22, .60), Z1(-.22, .71), Z1(-.26, .71)], '#1d3f94', PLAST); kruh(Z1(0, svZ), 6, 6, '#c4c8cc', CHR); sym(Z1, [[hv * .60, .38], [hv * .80, .38]], '#8e0d10', PLAST, 5);
    // ---- koleso: pneumatika, disk, päť dvojlúčov
    { const [a, b, s] = OB.kolo, X = a + s / 2, Y = b + s / 2, R = s / 2; x.fillStyle = '#0d0d0e'; x.fillRect(a, b, s, s); y.fillStyle = 'rgb(0,8,0)'; y.fillRect(a, b, s, s); kruh([X, Y], R * .96, R * .96, '#151516'); kruh([X, Y], R * .93, R * .93, '#0f0f10'); kruh([X, Y], R * .70, R * .70, '#aeb3b8', CHR); kruh([X, Y], R * .645, R * .645, '#111214', PLAST); kruh([X, Y], R * .40, R * .40, '#4b4e52', PLAST); kruh([X, Y], R * .22, R * .22, '#26282a', PLAST);
      for (let i = 0; i < 5; i++) { const g = i / 5 * 6.2832 - 1.57; for (const o of [-.17, .17]) { const p = [X + Math.cos(g + o * 1.1) * R * .13, Y + Math.sin(g + o * 1.1) * R * .13], q = [X + Math.cos(g + o) * R * .665, Y + Math.sin(g + o) * R * .665]; tvarP([p, q], '#5e6368', CHR, 21); tvarP([p, q], '#b9bec3', CHR, 15); } } kruh([X, Y], R * .15, R * .15, '#b9bec3', CHR); kruh([X, Y], R * .08, R * .08, '#53575b', CHR); }
    const t = (q, s) => { const o = new THREE.CanvasTexture(q); if (s) o.encoding = THREE.sRGBEncoding; o.anisotropy = 4; return o; }; return [t(c, 1), t(m, 0)];
  }
  function geo(T, S, jemne) {
    const f = S.f, X = [], n = jemne ? 46 : 13; if (jemne) { [0, .012, .035, .07, .13, .22].forEach(d => X.push(f - d, -f + d)); for (let i = 1; i < n; i++) X.push(f - .22 - (T.L - .44) * i / n); X.push(T.kap, T.cs, T.sz, T.zs); } else X.push(f, f - .05, f - .22, (f + T.kap) / 2, T.kap, T.cs, T.cs - .3, 0 - .4, T.sz + .3, T.sz, T.zs, -f + .15, -f + .03, -f);
    X.sort((a, b) => a - b); for (let i = X.length - 1; i > 0; i--) if (X[i] - X[i - 1] < .008) X.splice(i, 1);
    const vyb = jemne ? [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12] : [1, 4, 6, 8, 12], R = X.map(x => { const r = S.rez(x), h = vyb.map(k => r[k]), o = h.map(p => new THREE.Vector3(x, p[1], p[0])); for (let k = h.length - 2; k >= 0; k--) o.push(new THREE.Vector3(x, h[k][1], -h[k][0])); return o; }), N = R.map(r => r.map(() => new THREE.Vector3())), m = R[0].length, e1 = new THREE.Vector3(), e2 = new THREE.Vector3();
    const P = [], NO = [], UV = [], FA = [], horeOd = vyb.indexOf(8); const pl = (a, b, c) => new THREE.Vector3().crossVectors(e1.subVectors(b, a), e2.subVectors(c, a));
    for (let i = 0; i < R.length - 1; i++) for (let j = 0; j < m - 1; j++) for (const t of [[[i, j], [i + 1, j], [i + 1, j + 1]], [[i, j], [i + 1, j + 1], [i, j + 1]]]) { const q = pl(...t.map(([a, b]) => R[a][b])); if (q.lengthSq() < 1e-14) continue; t.forEach(([a, b]) => N[a][b].add(q)); FA.push([t, q.clone().normalize(), j]); }
    N.forEach(r => r.forEach(q => q.normalize())); const uv = ([a, b]) => [a / TX, 1 - b / TX], vloz = (p, nn, u) => { P.push(p.x, p.y, p.z); NO.push(nn.x, nn.y, nn.z); UV.push(...uv(u)); };
    for (const [t, q, j] of FA) { const s = Math.min(j, m - 2 - j), o = q.x > .62 ? 1 : q.x < -.62 ? 2 : s >= horeOd ? 3 : 0; t.forEach(([a, b]) => { const p = R[a][b]; vloz(p, N[a][b], o === 1 ? uvCelo('pred', -p.z, p.y) : o === 2 ? uvCelo('zad', p.z, p.y) : o === 3 ? uvHore(T, p.x, p.z) : uvBok(T, p.x, p.y)); }); }
    [[0, -1], [R.length - 1, 1]].forEach(([i, s]) => { const r = R[i], nn = new THREE.Vector3(s, 0, 0), u = p => s > 0 ? uvCelo('pred', -p.z, p.y) : uvCelo('zad', p.z, p.y); for (let j = 0; j < m / 2 - 1; j++) { const a = r[j], b = r[j + 1], c = r[m - 2 - j], d = r[m - 1 - j]; for (const t of s > 0 ? [[a, d, c], [a, c, b]] : [[a, c, d], [a, b, c]]) t.forEach(p => vloz(p, nn, u(p))); } });
    // kolesá: čelo s diskom + behúň; KO = pre každý vrchol stred kolesa (x, y, z) a či je predné, aby sa jazdiacim autám točili
    const od = P.length / 3, KO = [];
    const [k1, k2, kr] = T.kol, ns = jemne ? 22 : 8, [oa, ob, os] = OB.kolo, tm = [oa + os * .03, ob + os * .5]; [k1, k2].forEach(x => [1, -1].forEach(sg => { const z = sg * (S.w + .004), bz = sg * (S.w + .012), sr = jemne ? .035 : .02;
      for (let i = 0; i < ns; i++) { const a = i / ns * 6.2832, b = (i + 1) / ns * 6.2832, V = (g, r, q) => new THREE.Vector3(x + Math.cos(g) * r, kr + Math.sin(g) * r, q), W = (g, r) => [oa + os / 2 + Math.cos(g) * os / 2 * r * sg, ob + os / 2 - Math.sin(g) * os / 2 * r], nn = new THREE.Vector3(0, 0, sg), na = new THREE.Vector3(Math.cos(a), Math.sin(a), 0), nb = new THREE.Vector3(Math.cos(b), Math.sin(b), 0);
        const c = V(0, 0, z - sg * .02), t1 = [[c, nn, W(0, 0)], [V(a, kr * .72, z), nn, W(a, .72)], [V(b, kr * .72, z), nn, W(b, .72)]], t2 = [[V(a, kr * .72, bz), nn, W(a, .72)], [V(a, kr - sr, bz), nn, W(a, .95)], [V(b, kr - sr, bz), nn, W(b, .95)], [V(b, kr * .72, bz), nn, W(b, .72)]], t3 = [[V(a, kr - sr, bz), nn, tm], [V(a, kr, z - sg * .03), na, tm], [V(b, kr, z - sg * .03), nb, tm], [V(b, kr - sr, bz), nn, tm]], t4 = [[V(a, kr, z - sg * .03), na, tm], [V(a, kr, z - sg * .2), na, tm], [V(b, kr, z - sg * .2), nb, tm], [V(b, kr, z - sg * .03), nb, tm]];
        const T3 = (q, r, s) => (sg > 0 ? [q, r, s] : [q, s, r]).forEach(v => vloz(...v)); T3(...t1); for (const t of jemne ? [t2, t3, t4] : [t2]) { T3(t[0], t[1], t[2]); T3(t[0], t[2], t[3]); } } }));
    for (let i = 0; i < P.length / 3; i++) { if (i < od) { KO.push(0, 0, 0, 0); continue; } const x = P[i * 3], pr = Math.abs(x - k2) < Math.abs(x - k1); KO.push(pr ? k2 : k1, kr, Math.sign(P[i * 3 + 2]) * (S.w - .1), pr ? 2 : 1); }
    // spätné zrkadlá
    if (jemne) [1, -1].forEach(sg => { const g = new THREE.SphereGeometry(1, 10, 7).toNonIndexed(), p = g.attributes.position, nn = g.attributes.normal, x = T.kap - .28, yy = S.pas(x) + .10, zz = S.w + .06, lak = uvBok(T, T.dv[1] + .5, T.pas - .3), sk = [oa + os * .04, ob + os * .5]; for (let i = 0; i < p.count; i += 3) { const zadna = nn.getX(i) + nn.getX(i + 1) + nn.getX(i + 2) < -2.1; for (let k = i; k < i + 3; k++) vloz(new THREE.Vector3(x + Math.max(-.045, p.getX(k) * .085), yy + p.getY(k) * .072, sg * (zz + p.getZ(k) * .105)), new THREE.Vector3(nn.getX(k), nn.getY(k), nn.getZ(k)), zadna ? sk : lak); } });
    while (KO.length < P.length / 3 * 4) KO.push(0, 0, 0, 0);
    const g = new THREE.BufferGeometry(); g.setAttribute('kol', new THREE.Float32BufferAttribute(KO, 4)); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(NO, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(UV, 2)); return g;
  }
  // odraz: jednoduchá obloha a tmavší obzor so zástavbou
  function odraz() { const S = 64, st = (kr) => { const c = document.createElement('canvas'); c.width = c.height = S; kr(c.getContext('2d')); return c; }, bok = st(x => { const g = x.createLinearGradient(0, 0, 0, S); g.addColorStop(0, '#9fb6cc'); g.addColorStop(.40, '#dfe6ea'); g.addColorStop(.47, '#8d8a84'); g.addColorStop(.56, '#4c4a47'); g.addColorStop(1, '#2c2c2d'); x.fillStyle = g; x.fillRect(0, 0, S, S); }), h = st(x => { x.fillStyle = '#93adc8'; x.fillRect(0, 0, S, S); }), d = st(x => { x.fillStyle = '#2c2c2d'; x.fillRect(0, 0, S, S); }); const t = new THREE.CubeTexture([bok, bok, h, d, bok, bok]); t.encoding = THREE.sRGBEncoding; t.needsUpdate = true; return t; }
  const DEN = { value: 1 };
  function material(tx, env, uKol) {      // uKol = {value: Vector2(otočenie kolies, natočenie predných)} pre jazdiace auto
    const m = new THREE.MeshPhongMaterial({ map: tx[0], envMap: env, combine: THREE.MixOperation, reflectivity: 1, shininess: 120, specular: 0x222222, side: THREE.DoubleSide, transparent: true, blending: THREE.NoBlending });      // nepriehľadné, ale kreslené až po svetle lámp na zemi (to je 30 cm nad ňou a presvitalo cez kolesá)
    m.onBeforeCompile = s => { s.uniforms.uMaska = { value: tx[1] }; s.uniforms.uDen = DEN; s.vertexShader = s.vertexShader.replace('#include <color_vertex>', '#ifdef USE_INSTANCING_COLOR\nvLak = instanceColor.xyz;\n#else\nvLak = vec3(1.0);\n#endif').replace('#include <common>', '#include <common>\nvarying vec3 vLak;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vLak; uniform sampler2D uMaska; uniform float uDen; vec4 mk;').replace('#include <color_fragment>', 'mk = texture2D(uMaska, vUv); diffuseColor.rgb *= mix(vec3(1.0), vLak, mk.r);')
        .replace('#include <specularmap_fragment>', 'float specularStrength = mk.g * 1.4;').replace('#include <envmap_fragment>', 'specularStrength = mk.g * uDen * (mk.r > 0.5 ? 0.13 : 0.10) + uDen * mk.g * ((mk.r > 0.5 ? 0.55 : 0.34) * pow(1.0 - clamp(abs(dot(normalize(normal), normalize(vViewPosition))), 0.0, 1.0), 3.0));\n#include <envmap_fragment>'); };
    if (uKol) { const zak = m.onBeforeCompile; m.onBeforeCompile = s => { zak(s); s.uniforms.uKol = uKol; s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>
attribute vec4 kol; uniform vec2 uKol;
vec3 otoc(vec3 p){ float c = cos(uKol.x), d = sin(uKol.x); p = vec3(c * p.x + d * p.y, c * p.y - d * p.x, p.z); if (kol.w > 1.5) { c = cos(uKol.y); d = sin(uKol.y); p = vec3(c * p.x + d * p.z, p.y, c * p.z - d * p.x); } return p; }`)
      .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\nif (kol.w > 0.5) objectNormal = otoc(objectNormal);').replace('#include <begin_vertex>', '#include <begin_vertex>\nif (kol.w > 0.5) transformed = kol.xyz + otoc(transformed - kol.xyz);'); }; }
    m.customProgramCacheKey = () => uKol ? 'auto2k' : 'auto2'; return m;
  }
  const lin = c => Math.pow(c / 255, 2.2);
  function farba(c, i) {      // lak z fotky: vyčistiť šum, prefotená biela a čierna na skutočné laky
    let [r, g, b] = c.map(lin); const mx = Math.max(r, g, b), mn = Math.min(r, g, b), L = .2126 * r + .7152 * g + .0722 * b;
    if (mx - mn < (b >= mx ? .55 : .25) * mx + .01) { const s = L > .5 ? .78 : L > .2 ? .42 : L > .07 ? .16 : .025; return [s, s, s * 1.02]; }
    const k = 1.35; return [r, g, b].map(v => Math.min(.8, Math.max(.01, L + (v - L) * k)));
  }
  async function start() {
    while (!(window.__app && __app.heightAt && __app.scene)) await new Promise(r => setTimeout(r, 300));
    const A = __app, env = odraz(), ZA = TVAR.map(T => { const S = tvar(T); const tx = textura(T, S); return { T, blizko: geo(T, S, true), daleko: geo(T, S, false), mat: material(tx, env), jazda: u => material(tx, env, u) }; });
    const druh = (d, i) => { const l = d[3] - .25, h = (i * 2654435761 >>> 0) / 4294967296; return d[6] || l > 5.15 ? 5 : l < 3.95 ? 0 : l < 4.4 ? (h < .62 ? 1 : 4) : l < 4.95 ? (h < .38 ? 2 : h < .62 ? 3 : h < .88 ? 4 : 1) : (h < .5 ? 2 : 3); };
    while (!window.DETAILY) await new Promise(r => setTimeout(r, 300));
    const DL = Object.keys(DETAILY.auta).map(n => ({ n, q: null, uroven: 9, D: null }));
    const mk = (g, m, n, tien) => { const o = new THREE.InstancedMesh(g, m, n); o.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(n * 3).fill(1), 3);      // hneď na začiatku, inak ju grafika nepripojí (čierne autá)
      o.count = 0; o.visible = false; o.frustumCulled = false; o.castShadow = tien; o.receiveShadow = true; o.name = 'auta'; o.renderOrder = 3; o.userData.rlOwn = true; A.scene.add(o); return o; };
    const NB = 200, ND = 1500, I = ZA.map(z => [mk(z.blizko, z.mat, NB, true), mk(z.daleko, z.mat, ND, false)]);      // spoločné siete pre všetky dlaždice; tieň len blízkym, vzdialeným stačí tieň z fotky
    KON.push(...I.flat()); Object.assign(window.AUTA, { ZA, mk });      // tvary pre jazdiace autá (premavka.js)
    const X = new THREE.Vector3(), Y = new THREE.Vector3(), Z = new THREE.Vector3(), DV = new THREE.Vector3(), col = new THREE.Color(); let posl = null, smer = null;
    const poloz = t => { const Q = [];
      t.D.forEach((d, i) => { if ((Math.imul(i + 1, 1597334677) >>> 8) % 1000 >= PODIEL * 1000) return; const k = druh(d, i), T = TVAR[k], sm = (i * 2654435761 >>> 0) % 2 ? Math.PI : 0, a = d[2] + sm, cx = d[0], cz = -d[1], ux = Math.cos(a), uz = -Math.sin(a), h = (p, r) => A.heightAt(cx + ux * p - uz * r, cz + uz * p + ux * r), hf = h(1.4, 0), hb = h(-1.4, 0), hl = h(0, .8), hr = h(0, -.8), hs = (hf + hb + hl + hr) / 4;
        if (!isFinite(hs)) return;
        const kl = v => Math.max(-.2, Math.min(.2, v)); X.set(ux, kl((hf - hb) / 2.8), uz).normalize(); Z.set(-uz, kl((hl - hr) / 1.6), ux).normalize(); Y.crossVectors(Z, X).normalize(); Z.crossVectors(X, Y);
        const sl = Math.max(.95, Math.min(k === 5 && d[6] ? 1.3 : 1.05, (d[3] - .25) / T.L)), M = new THREE.Matrix4().makeBasis(X.clone().multiplyScalar(sl), Y, Z); M.setPosition(cx, hs + .015, cz); Q.push([cx, hs, cz, k, M, farba(d[5], i)]); });
      return Q; };
    const rozdel = p => { const n = I.map(() => [0, 0]);
      for (const t of DL) if (t.q && t.vid) for (const [x, y, z, k, M, c] of t.q) { const vx = x - p.x, vy = y - p.y, vz = z - p.z, R = Math.hypot(vx, vy, vz); if (R > 600 || (R > 45 && (vx * smer.x + vy * smer.y + vz * smer.z) < R * .5)) continue;      // ďaleko alebo mimo pohľadu (s rezervou na otáčanie)
        const r = R < 40 && n[k][0] < NB ? 0 : 1, o = I[k][r]; if (n[k][r] >= ND) continue; o.setMatrixAt(n[k][r], M); o.setColorAt(n[k][r]++, col.setRGB(...c)); }
      I.forEach((g, k) => g.forEach((o, r) => { o.count = n[k][r]; o.instanceMatrix.needsUpdate = true; o.instanceColor.needsUpdate = true; })); };
    setInterval(() => { const p = A.camera.position; let zmena = false;
      for (const t of DL) { const tl = t.tl || (t.tl = [...A.tiles.values()].find(q => q.name === t.n)); if (!tl) continue;
        const sx = tl.c0 - A.HX + 500, sz = tl.r0 - A.HY + 500, v = Math.max(Math.abs(p.x - sx), Math.abs(p.z - sz)) < 1150 && p.y < 1200; if (v !== t.vid) { t.vid = v; zmena = true; } if (!v) continue;
        if (!t.D) { if (!t.nac) { t.nac = 1; fetch(`tiles/${t.n}/auta.json?v=${DETAILY.auta[t.n]}`).then(r => r.json()).then(d => { t.D = d; }).catch(() => { }); } continue; }
        const u = [0, 1, 2, 3].find(k => tl.heights[k]); if (u !== undefined && u < t.uroven) { t.q = poloz(t); t.uroven = u; zmena = true; } }      // po načítaní jemnejšieho terénu znova usadiť
      A.camera.getWorldDirection(DV); if (zmena || !posl || posl.distanceTo(p) > 6 || DV.dot(smer) < .985) { posl = p.clone(); smer = DV.clone(); rozdel(p); }
      DEN.value = Math.max(0, Math.min(1, (A.hemi.intensity + (A.sun.visible === false ? 0 : A.sun.intensity)) / 2.2)); I.flat().forEach(m => { m.visible = window.AUTA.on && m.count > 0; }); }, 200);
  }
  window.AUTA = { on: true, mesh: KON }; start().catch(e => console.warn('auta', e));
})();
