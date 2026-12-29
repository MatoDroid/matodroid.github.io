// Križovatky prečítané z ortofota (praca/128_krizovatka.py -> krizovatky_znacenie.json): asfaltová plocha a čisté tvary značiek položené na terén.
// Na mape sa ukážu len schválené: mená v OK (zverejnené) alebo schválené v tomto prehliadači (localStorage krizovatky_moje). Ostatné vidno iba v režime „Čiary na ceste“.
window.__krizInit = function (X) {
  const T = THREE, { scene, heightAt } = X; let D = null, ide = false; const hotove = [], OK = {'zapad': [289, -700], 'levocska': [887, -1739], 'k787_1580': [755, -1559], 'k655_1418': [640, -1415], 'k1022_1936': [998, -1908], 'k1305_2392': [1257, -2382]};   // zverejnené (schválené v hlásení 9): meno -> x, z
  let moje = {}; try { moje = JSON.parse(localStorage.getItem('krizovatky_moje') || '{}'); } catch (e) { }   // meno -> {ok: 0/1, p: poznámka}
  for (const m in moje) if (moje[m].ok && OK[m]) delete moje[m];   // už zverejnené netreba znova posielať
  const rezim = () => !!(window.__ciary && window.__ciary.ON), schvalena = m => moje[m] ? !!moje[m].ok : !!OK[m], ukaz = m => rezim() || schvalena(m);
  const treba = () => rezim() || Object.values(OK).some(p => Math.hypot(X.target.x - p[0], X.target.z - p[1]) < 700) || Object.entries(moje).some(([m, v]) => v.ok && !OK[m]);   // súbor sa sťahuje až v blízkosti
  const najdi = m => { let r = null; scene.traverse(o => { if (!r && o.isMesh) for (const q of Array.isArray(o.material) ? o.material : [o.material]) if (q.name === m) r = q; }); return r; };
  const o = new T.Vector3();
  function siet(d, dy, mat, vyska) {
    const n = d.v.length / 2, p = new Float32Array(n * 3), uv = new Float32Array(n * 2); for (let i = 0; i < n; i++) { const x = d.v[2 * i], y = d.v[2 * i + 1], h = vyska(x, -y); if (h !== h) return null; p.set([x, h + dy, -y], 3 * i); uv.set([x / 4, y / 4], 2 * i); }
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(p, 3)); g.setAttribute('uv', new T.BufferAttribute(uv, 2)); g.setIndex(d.i); const nn = new Float32Array(n * 3); for (let i = 0; i < n; i++) { const x = d.v[2 * i], z = -d.v[2 * i + 1], sx = heightAt(x + 3, z) - heightAt(x - 3, z), sz = heightAt(x, z + 3) - heightAt(x, z - 3), l = Math.hypot(sx, 6, sz); nn.set([-sx / l, 6 / l, -sz / l], 3 * i); } g.setAttribute('normal', new T.BufferAttribute(nn, 3)); const m = new T.Mesh(g, mat); m.receiveShadow = true; m.matrixAutoUpdate = false; return m;
  }
  const vnutri = (o, x, y) => { let c = false; for (let i = 0, j = o.length - 1; i < o.length; j = i++) if ((o[i][1] > y) !== (o[j][1] > y) && x < (o[j][0] - o[i][0]) * (y - o[i][1]) / (o[j][1] - o[i][1]) + o[i][0]) c = !c; return c; };
  const spracovane = new WeakMap(), skryte = new Map();   // zoznam trojuholníkov -> plochy, ktoré už sú v ňom vyprázdnené; plocha -> čo vrátiť pri skrytí križovatky
  function skryStare(o) {   // pôvodné značenie a chodník vnútri plochy sa vyprázdni; dĺžka zoznamu ostáva, lebo ho zdieľa viac častí (drawRange)
    const xs = o.map(p => p[0]), ys = o.map(p => p[1]), x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys), v = new T.Vector3();
    scene.traverse(q => {
      if (!q.isMesh) return; const zn = /^Znacenie_/.test(q.name), ch = /^Cesty_/.test(q.name) && q.material.name === 'Chodnik'; if (!zn && !ch) return;
      const A = q.geometry.index, P = q.geometry.attributes.position, D = P && (P.isInterleavedBufferAttribute ? P.data.array : P.array); if (!A || !A.array || !D) return; let h = spracovane.get(A); if (!h) spracovane.set(A, h = new Set()); if (h.has(o)) return; h.add(o);
      q.updateWorldMatrix(true, false); const I = A.array, In = new Uint8Array(P.count), Z = []; let n = 0;
      for (let i = 0; i < P.count; i++) { v.fromBufferAttribute(P, i).applyMatrix4(q.matrixWorld); if (v.x > x0 && v.x < x1 && -v.z > y0 && -v.z < y1 && vnutri(o, v.x, -v.z)) In[i] = 1; }
      for (let i = 0; i + 2 < I.length; i += 3) if (In[I[i]] + In[I[i + 1]] + In[I[i + 2]] >= (zn ? 2 : 3)) { if (I[i + 1] !== I[i] || I[i + 2] !== I[i]) Z.push(i, I[i + 1], I[i + 2]); I[i + 1] = I[i + 2] = I[i]; n++; } if (n) { A.needsUpdate = true; if (!skryte.has(o)) skryte.set(o, []); skryte.get(o).push([A, Z]); }
    });
  }
  function zrus(i) {   // križovatka preč a pôvodné značenie späť
    for (const q of hotove[i]) { scene.remove(q); if (q !== hotove[i][2]) q.geometry.dispose(); q.material.dispose(); } hotove[i] = null; const o = D[i].obrys;
    for (const [A, Z] of skryte.get(o) || []) { for (let j = 0; j < Z.length; j += 3) { A.array[Z[j] + 1] = Z[j + 1]; A.array[Z[j] + 2] = Z[j + 2]; } A.needsUpdate = true; const h = spracovane.get(A); if (h) h.delete(o); } skryte.delete(o);
  }
  const nacitaj = async () => { if (!D) { const r = await fetch('krizovatky_znacenie.json?v=' + Date.now()); if (!r.ok) throw new Error('križovatky sa nenačítali'); D = await r.json(); } return D; };
  const obrys = () => { for (const h of hotove) if (h) h[2].visible = rezim() && !!window.__ortoOba && !window.__navrhSkry; };   // na leteckej fotke sa kreslia ružovo navrch
  async function krok() {
    if (ide || !treba() && !hotove.some(Boolean)) return; ide = true; const t0 = performance.now(); try {
      await nacitaj();
      for (let i = 0; i < D.length; i++) {
        const k = D[i], x = k.asf.v[0], z = -k.asf.v[1]; if (!ukaz(k.m)) { if (hotove[i]) zrus(i); continue; } if (Math.hypot(X.target.x - x, X.target.z - z) > 700) continue; 
        const C = []; let sig = ''; scene.traverse(q => { if (!q.isMesh || !/^Cesty_/.test(q.name) || q.material.name === 'Chodnik') return; if (!q.geometry.boundingSphere) q.geometry.computeBoundingSphere(); o.copy(q.geometry.boundingSphere.center).applyMatrix4(q.matrixWorld); if (Math.hypot(o.x - x, o.z - z) < q.geometry.boundingSphere.radius + 200) { C.push(q); sig += q.uuid; } });
        if (hotove[i]) { skryStare(k.obrys); if (hotove[i].sig === sig) continue; zrus(i); }   // vozovka sa načítala alebo zmenila podrobnosť: výšky nanovo
        const ma = najdi('Cesta_Asfalt'), mz = najdi('Znacenie'); if (!ma || !mz) continue;
        // výška = vyššia z terénu a existujúcej vozovky; trojuholníky ciest v okolí sa raz roztriedia do mriežky po 2 m
        const bx = k.obrys.map(p => p[0]), by = k.obrys.map(p => -p[1]), X0 = Math.min(...bx) - 2, X1 = Math.max(...bx) + 2, Z0 = Math.min(...by) - 2, Z1 = Math.max(...by) + 2, G = new Map();
        for (const q of C) {
          q.updateWorldMatrix(true, false); const P = q.geometry.attributes.position, I = q.geometry.index, n = P.count, W = new Float32Array(n * 3), e = q.matrixWorld.elements;
          for (let t = 0; t < n; t++) { const a = P.getX(t), b = P.getY(t), c = P.getZ(t); W[3 * t] = e[0] * a + e[4] * b + e[8] * c + e[12]; W[3 * t + 1] = e[1] * a + e[5] * b + e[9] * c + e[13]; W[3 * t + 2] = e[2] * a + e[6] * b + e[10] * c + e[14]; }
          for (let t = 0, m = I ? I.count : n; t < m; t += 3) {
            const a = 3 * (I ? I.getX(t) : t), b = 3 * (I ? I.getX(t + 1) : t + 1), c = 3 * (I ? I.getX(t + 2) : t + 2), x0 = Math.min(W[a], W[b], W[c]), x1 = Math.max(W[a], W[b], W[c]), z0 = Math.min(W[a + 2], W[b + 2], W[c + 2]), z1 = Math.max(W[a + 2], W[b + 2], W[c + 2]); if (x1 < X0 || x0 > X1 || z1 < Z0 || z0 > Z1) continue;
            const r = [W[a], W[a + 1], W[a + 2], W[b], W[b + 1], W[b + 2], W[c], W[c + 1], W[c + 2]]; for (let u = Math.floor(Math.max(x0, X0) / 2); u <= Math.floor(Math.min(x1, X1) / 2); u++) for (let v = Math.floor(Math.max(z0, Z0) / 2); v <= Math.floor(Math.min(z1, Z1) / 2); v++) { const g = u * 100003 + v; let l = G.get(g); if (!l) G.set(g, l = []); l.push(r); }
          }
        }
        const vyska = (a, b) => { const h = heightAt(a, b); let m = h; for (const r of G.get(Math.floor(a / 2) * 100003 + Math.floor(b / 2)) || []) { const d = (r[5] - r[8]) * (r[0] - r[6]) + (r[6] - r[3]) * (r[2] - r[8]); if (Math.abs(d) < 1e-9) continue; const u = ((r[5] - r[8]) * (a - r[6]) + (r[6] - r[3]) * (b - r[8])) / d, v = ((r[8] - r[2]) * (a - r[6]) + (r[0] - r[6]) * (b - r[8])) / d; if (u < -1e-3 || v < -1e-3 || u + v > 1.001) continue; const y = u * r[1] + v * r[4] + (1 - u - v) * r[7]; if (y > m && y < h + 1.5) m = y; } return m; };
        const m1 = ma.clone(), m2 = mz.clone(); m1.vertexColors = m2.vertexColors = false; m1.aoMap = m1.lightMap = m2.aoMap = null; m1.polygonOffset = m2.polygonOffset = true; m1.polygonOffsetFactor = m1.polygonOffsetUnits = -5; m2.polygonOffsetFactor = m2.polygonOffsetUnits = -8; 
        const a = siet(k.asf, .04, m1, vyska), b = siet(k.zn, .055, m2, vyska); if (!a || !b) continue; a.name = 'Krizovatka_asfalt'; b.name = 'Krizovatka_znacenie'; const c = new T.Mesh(b.geometry, new T.MeshBasicMaterial({ color: 0xff4fc3, transparent: true, opacity: .85, depthTest: false, depthWrite: false, side: T.DoubleSide, fog: false })); c.material.toneMapped = false; c.renderOrder = 58; c.matrixAutoUpdate = false; c.name = 'Krizovatka_nahlad'; c.visible = false; scene.add(a, b, c); hotove[i] = [a, b, c]; hotove[i].sig = sig; hotove[i].ms = Math.round(performance.now() - t0); hotove[i].kolko = window.__krizN = (window.__krizN || 0) + 1; skryStare(k.obrys);
      }
    } catch (e) { console.warn('križovatky:', e.message); } finally { ide = false; obrys(); }
  }
  setInterval(krok, 1500);
  return window.__kriz = {
    hotove, krok, obrys, nacitaj, moje: () => moje, verdikt: m => moje[m] || (OK[m] ? { ok: 1 } : null),
    zoznam: () => (D || []).map(k => { const X = k.obrys.map(p => p[0]), Y = k.obrys.map(p => p[1]), a = Math.min(...X), b = Math.max(...X), c = Math.min(...Y), d = Math.max(...Y); return { m: k.m, x: (a + b) / 2, y: (c + d) / 2, r: Math.max(b - a, d - c) / 2 }; }),
    nastav(m, v) { if (v && !(v.ok && OK[m])) moje[m] = v; else delete moje[m]; try { localStorage.setItem('krizovatky_moje', JSON.stringify(moje)); } catch (e) { } }
  };
};
