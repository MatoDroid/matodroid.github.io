// Vodná hladina: vlnky, odraz oblohy podľa uhla pohľadu a priehľadnosť (cez plytkú vodu vidno dno z ortofota). ?voda=stara vráti jednofarebnú.
window.VODA = (() => {
  const T = THREE, STARA = /[?&]voda=stara/.test(location.search), u = { vCas: { value: 0 }, vObl: { value: new T.Color(0.6, 0.7, 0.8) } };
  const FN = `varying vec3 vVP;
uniform float vCas;
uniform vec3 vObl;
float vh(vec2 p) { p = fract(p * vec2(0.1031, 0.1030)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x); }
vec3 vsum(vec2 p) {   // šum s deriváciou: x = hodnota, yz = sklon
  vec2 i = floor(p), f = fract(p), w = f * f * (3.0 - 2.0 * f), d = 6.0 * f * (1.0 - f);
  float a = vh(i), b = vh(i + vec2(1.0, 0.0)), c = vh(i + vec2(0.0, 1.0)), e = vh(i + vec2(1.0, 1.0));
  return vec3(mix(mix(a, b, w.x), mix(c, e, w.x), w.y), d.x * mix(b - a, e - c, w.y), d.y * mix(c - a, e - b, w.x));
}
`;
  function pridaj(m) {
    m.roughness = .15; if (STARA || m.userData.voda || !m.isMeshStandardMaterial) return; m.userData.voda = 1;
    m.color.setRGB(0.045, 0.062, 0.045); m.vertexColors = false; m.roughness = .22; m.transparent = true; m.depthWrite = false; m.envMapIntensity = 0;
    m.onBeforeCompile = s => {
      s.uniforms.vCas = u.vCas; s.uniforms.vObl = u.vObl;
      s.vertexShader = 'varying vec3 vVP;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvVP = (modelMatrix * vec4(transformed, 1.0)).xyz;');
      s.fragmentShader = FN + s.fragmentShader
        .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
float vd = length(vViewPosition), vb = 1.0 - smoothstep(25.0, 220.0, vd);
vec3 v1 = vsum(vVP.xz * 0.55 + vec2(vCas * 0.35, vCas * 0.22)), v2 = vsum(vVP.zx * 1.7 - vec2(vCas * 0.6, -vCas * 0.45)), v3 = vsum(vVP.xz * 5.1 + vec2(-vCas * 1.1, vCas * 0.9));
vec2 vs = (v1.yz * 0.085 + v2.zy * 0.085 * mix(0.35, 1.0, vb) + v3.yz * 0.06 * vb);
vec3 vN = normalize(vec3(-vs.x, 1.0, -vs.y)); normal = normalize((viewMatrix * vec4(vN, 0.0)).xyz);`)
        .replace('gl_FragColor = vec4( outgoingLight, diffuseColor.a );', `
vec3 vV = normalize(cameraPosition - vVP); float vc = clamp(dot(vV, vN), 0.0, 1.0), vF = 0.03 + 0.97 * pow(1.0 - vc, 5.0);
vec3 vR = reflect(-vV, vN); vec3 vO = vObl * mix(vec3(1.0), vec3(0.72, 0.85, 1.05), clamp(vR.y, 0.0, 1.0)) * mix(0.42, 1.0, smoothstep(0.08, 0.45, vR.y));   // nízko nad hladinou sa odráža tmavší breh
float vG = clamp(vF * 1.15 + 0.06, 0.0, 0.92), vA = clamp(0.62 + 0.10 * (v1.x - 0.5) + vG * 0.5, 0.0, 0.97);
gl_FragColor = vec4( mix(outgoingLight, vO, vG), vA );`);
    };
    m.customProgramCacheKey = () => 'voda'; m.needsUpdate = true;
  }
  function krok(now, scene, renderer) {
    u.vCas.value = (now / 1000) % 3600; if (!scene.fog) return; u.vObl.value.copy(scene.fog.color); if (renderer.outputEncoding === T.sRGBEncoding) u.vObl.value.convertSRGBToLinear();
  }
  return { pridaj, krok };
})();
