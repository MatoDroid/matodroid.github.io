// Vopred vypočítané tieňovanie z tiles/<t>/ao.png (praca/97_tienovanie.py): kúty, dvory, úzke uličky a päty stien dostanú menej svetla oblohy.
// Žiadne kreslenie navyše, len jedno čítanie textúry. Porovnanie starého a nového: SV.zapni(0) / SV.zapni(1), alebo ?svetlo=stare
window.SV = (() => {
  const T = THREE, MA = {}, uSv = { value: /[?&]svetlo=stare/.test(location.search) ? 0 : 1 }, TL = new T.TextureLoader();
  const PRAZDNA = new T.DataTexture(new Uint8Array([255, 0, 0, 255]), 1, 1); PRAZDNA.needsUpdate = true;
  function dlazdica(t, x0, z0, ver) {
    if (!(t.name in MA)) return null;
    if (!t.aoU) { t.aoU = { aoT: { value: PRAZDNA }, aoB: { value: new T.Vector3(x0, z0, 0) } }; TL.load(`tiles/${t.name}/ao.png?v=${ver}${MA[t.name]}`, x => { x.anisotropy = 4; x.wrapS = x.wrapT = T.ClampToEdgeWrapping; t.aoU.aoT.value = x; t.aoU.aoB.value.z = 1e-3; }); }
    return t.aoU;
  }
  const FN = `varying vec3 vAoP;
varying vec3 vAoN;
uniform sampler2D aoT;
uniform vec3 aoB;
uniform float uSv;
float tienOblohy() {
  if (aoB.z == 0.0 || uSv == 0.0) return 1.0;
  float s = length(vAoN.xz), stena = smoothstep(0.8, 0.95, s);
  vec2 q = (vAoP.xz + vAoN.xz / max(s, 0.01) * 1.4 * step(0.8, s) - aoB.xy) * aoB.z;
  vec4 a = texture2D(aoT, vec2(q.x, 1.0 - q.y)); float h = max(vAoP.y - (a.g * 65280.0 + a.b * 255.0) * 0.1, 0.0);
  float st = mix(a.r, 1.0, clamp(h / 14.0, 0.0, 1.0)) * (1.0 - 0.38 * exp(-h / 1.1)), pl = mix(a.r, 1.0, smoothstep(0.8, 2.0, h));
  return pow(mix(pl, st, stena), 1.45);
}
`;
  function pridaj(m, u, sila) {
    if (!u || !m || m.userData.ao || !(m.isMeshLambertMaterial || m.isMeshStandardMaterial)) return; m.userData.ao = 1;
    const p = m.onBeforeCompile, k = m.customProgramCacheKey.call(m), S = (sila || 0.92).toFixed(2);
    m.onBeforeCompile = function (s, r) {
      if (p) p.call(this, s, r); s.uniforms.aoT = u.aoT; s.uniforms.aoB = u.aoB; s.uniforms.uSv = uSv;
      s.vertexShader = 'varying vec3 vAoP;\nvarying vec3 vAoN;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvAoP = (modelMatrix * vec4(transformed, 1.0)).xyz; vAoN = normalize(mat3(modelMatrix) * normal);');
      s.fragmentShader = FN + s.fragmentShader.replace('uniform float uSv;\n', '').replace('#include <aomap_fragment>', `#include <aomap_fragment>
float aoS = mix(1.0, tienOblohy(), ${S}); reflectedLight.indirectDiffuse *= aoS; reflectedLight.directDiffuse *= mix(1.0, aoS, 0.35);`);
    };
    m.customProgramCacheKey = () => k + '|ao' + S; m.needsUpdate = true;
  }
  const strom = (o, u) => { if (u) o.traverse(c => { if (c.isMesh) (Array.isArray(c.material) ? c.material : [c.material]).forEach(m => pridaj(m, u)); }); };
  return { hotove: o => Object.assign(MA, o), uSv, dlazdica, pridaj, strom, zapni: v => { uSv.value = v; } };
})();
