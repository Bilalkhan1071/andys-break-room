import * as THREE from "three";
import { LAYER_IDS, LOOK_IDS, LOOKS, type Look } from "../data/looks";

/** Game time in seconds, for things that cool down. */
export const NOW = { value: 0 };
const N = LOOK_IDS.length;
const GRAIN = { clay: 0, wood: 1, melon: 2 };

/** One material for everything solid (and one for glass). Each vertex says which look it uses. */
export function surfaceMaterial(layers: THREE.DataArrayTexture, glass: boolean): THREE.MeshStandardMaterial {
  const table = new Float32Array(N * 16);
  LOOK_IDS.forEach((id, n) => {
    const l: Look = LOOKS[id], c = new THREE.Color(l.tint), [p, q] = (l.inner ?? [l.tint, l.tint]).map((x) => new THREE.Color(x));
    table.set([c.r, c.g, c.b, LAYER_IDS.indexOf(l.layer), l.rough, l.metal ?? 0, l.scale ?? 1, l.bump ?? 0, p.r, p.g, p.b, GRAIN[l.grain ?? "clay"], q.r, q.g, q.b, l.glow ?? 0], n * 16);
  });
  const looks = new THREE.DataTexture(table, 4, N, THREE.RGBAFormat, THREE.FloatType); looks.needsUpdate = true;
  const m = new THREE.MeshStandardMaterial(glass ? { transparent: true, depthWrite: false, side: THREE.DoubleSide } : {});
  m.defines = { ...m.defines, ...(glass && { GLASS: 1 }) };
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, { layers: { value: layers }, looks: { value: looks }, now: NOW });
    s.vertexShader = s.vertexShader
      .replace("#include <common>", "#include <common>\nattribute vec3 surf; attribute vec2 tuv;\nvarying vec2 vSurf; varying vec2 vTuv; varying vec3 vLocal; uniform highp sampler2D looks; flat varying vec4 LT, LA, L0, L1;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvSurf = surf.xy; int look = int(surf.z + .5); LT = texelFetch(looks, ivec2(0, look), 0); LA = texelFetch(looks, ivec2(1, look), 0); L0 = texelFetch(looks, ivec2(2, look), 0); L1 = texelFetch(looks, ivec2(3, look), 0); vLocal = position; vTuv = tuv;");
    s.fragmentShader = s.fragmentShader
      .replace("#include <common>", `#include <common>
precision highp sampler2DArray;
uniform sampler2DArray layers; uniform float now; flat varying vec4 LT, LA, L0, L1;
varying vec2 vSurf; varying vec2 vTuv; varying vec3 vLocal;
float h31(vec3 p){ p = fract(p * .1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
float vn(vec3 p){ vec3 i = floor(p), f = fract(p); f = f*f*(3.-2.*f);
  return mix(mix(mix(h31(i),h31(i+vec3(1,0,0)),f.x),mix(h31(i+vec3(0,1,0)),h31(i+vec3(1,1,0)),f.x),f.y),
             mix(mix(h31(i+vec3(0,0,1)),h31(i+vec3(1,0,1)),f.x),mix(h31(i+vec3(0,1,1)),h31(i+vec3(1,1,1)),f.x),f.y),f.z); }`)
      .replace("#include <map_fragment>", `
float broken = step(.5, vSurf.x), printed = (1. - broken) * step(1.5, vSurf.y), inside = (1. - broken) * step(.5, vSurf.y) * (1. - printed);
vec2 tuv = printed > .5 ? vTuv : vTuv * LA.z;
vec3 pic = texture(layers, vec3(tuv, LT.w)).rgb;
diffuseColor.rgb = pic * LT.rgb;
float relief = dot(pic, vec3(.33)) * LA.w * .0016, skin = 0.;
if (broken > .5) {
  float grain = vn(vLocal * 900. + 40.) * .6 + vn(vLocal * 2600. + 40.) * .4;
  if (L0.w > .5 && L0.w < 1.5) { float fib = vn(vec3(vTuv.x * 60., vTuv.y * 900., 3.)) * .55 + vn(vec3(vTuv.x * 900., vTuv.y * 60., 7.)) * .45; grain = mix(grain, fib, .75); relief = fib * .0016; }
  else relief = grain * .0008;
  vec3 c = mix(L0.rgb, L1.rgb, grain);
  if (L0.w > 1.5) { // watermelon: rind, white, then red with seeds
    float d = vSurf.y; c = mix(vec3(.11,.3,.09), vec3(.78,.86,.62), smoothstep(.015, .05, d)); c = mix(c, mix(L0.rgb, L1.rgb, grain), smoothstep(.07, .16, d));
    vec3 q = vLocal * 62.; float seed = smoothstep(.75, .8, vn(q)) * smoothstep(.25, .35, d) * smoothstep(.85, .7, d); c = mix(c, vec3(.03,.015,.012), seed);
  } else if (abs(vSurf.y - .5) > .001) { skin = max(smoothstep(.1, .03, vSurf.y), smoothstep(.9, .97, vSurf.y)); c = mix(c, c * .42, skin * .75); }
  if (vSurf.x > 5.) { c = mix(c, vec3(.035, .028, .024), (.82 - .25 * grain) * (L0.w > 1.5 ? .4 : 1.)); skin = 0.; } // charred by a blade
  diffuseColor.rgb = c;
}
#ifndef GLASS
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(dot(diffuseColor.rgb, vec3(.33))) * .38 + LT.rgb * .1, inside * .8);
#endif`)
      .replace("#include <roughnessmap_fragment>", "float roughnessFactor = mix(LA.x + inside * .2, L0.w > 1.5 ? .34 : .92, broken * (1. - skin));\nroughnessFactor = clamp(roughnessFactor + (dot(pic, vec3(.33)) - .5) * -.12 * step(.2, LA.x), .03, 1.);")
      .replace("#include <metalnessmap_fragment>", "float metalnessFactor = LA.y * (1. - broken);")
      .replace("#include <normal_fragment_maps>", `#include <normal_fragment_maps>
{ vec3 dpx = dFdx(vViewPosition), dpy = dFdy(vViewPosition); vec3 r1 = cross(dpy, normal), r2 = cross(normal, dpx); float det = dot(dpx, r1);
  vec3 grad = sign(det) * (dFdx(relief) * r1 + dFdy(relief) * r2) * faceDirection;
  float fade = 1. - smoothstep(1.5, 6., vViewPosition.z); normal = normalize(abs(det) * normal - grad * fade); }`)
      .replace("#include <emissivemap_fragment>", "#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * L1.w * (1. - broken) * (printed > .5 || LA.w < .01 ? 1. : .0 + step(L1.w, .2));")
      .replace("#include <lights_fragment_begin>", `if (vSurf.x > 5.) { // white, then orange, then a dull red that lingers
  float age = max(0., now - (vSurf.x - 10.)), heat = exp(-age * .7) * (.75 + .5 * vn(vLocal * 130. + 9.));
  totalEmissiveRadiance += vec3(3.6, .95, .13) * heat + vec3(5., 4., 2.6) * exp(-age * 4.) + vec3(.5, .03, .0) * exp(-age * .16);
}
#include <lights_fragment_begin>`)
      .replace("#include <opaque_fragment>", `
#ifdef GLASS
{ // Thin glass: nearly clear face on, bright and tinted at the edges and where it is broken.
  float f = pow(1. - abs(dot(normalize(vViewPosition), normal)), 2.); vec3 t = LT.rgb;
  float dark = 1. - dot(t, vec3(.33)); vec3 spec = outgoingLight - totalDiffuse;
  float edge = max(broken, f); diffuseColor.a = clamp(mix(.06 + dark * .62, mix(.5, .72, broken), edge) + min(.5, dot(spec, vec3(.33)) * .55), 0., .96);
  outgoingLight = (mix(t * totalDiffuse * .55, vec3(.62,.86,.78) * (totalDiffuse + .06), broken * .7) + spec / max(diffuseColor.a, .12) * .8); }
#endif
#include <opaque_fragment>`);
  };
  m.customProgramCacheKey = () => (glass ? "surface-glass" : "surface");
  return m;
}
