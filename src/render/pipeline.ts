import * as THREE from "three";
import { FullScreenQuad } from "three/addons/postprocessing/Pass.js";

const VERT = "varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }";
const quadMaterial = (uniforms: Record<string, THREE.IUniform>, fragmentShader: string, toneMapped = false) =>
  new THREE.ShaderMaterial({ uniforms, vertexShader: VERT, fragmentShader, depthTest: false, depthWrite: false, toneMapped });

const DEPTH = `
uniform sampler2D tDepth; uniform vec2 clip; uniform vec2 proj;
float viewZ(vec2 uv){ float d = texture2D(tDepth, uv).r; return clip.x * clip.y / ((clip.y - clip.x) * d - clip.y); }
vec3 viewPos(vec2 uv){ vec2 full = vec2(textureSize(tDepth, 0)); uv = (floor(uv * full) + .5) / full; float z = viewZ(uv); return vec3((uv * 2. - 1.) * proj * -z, z); }`;

export type Quality = "high" | "medium" | "low";
const QUALITY: Record<Quality, { ratio: number; samples: number; ao: boolean; bloom: boolean }> = {
  high: { ratio: 1.5, samples: 4, ao: true, bloom: true },
  medium: { ratio: 1.2, samples: 2, ao: true, bloom: true },
  low: { ratio: 1, samples: 0, ao: false, bloom: false },
};

/**
 * Scene in HDR, then contact shading from the depth buffer, a soft bloom, and film-style grading.
 * Everything after the scene costs a handful of small full-screen draws.
 */
export class Pipeline {
  private readonly scene: THREE.WebGLRenderTarget;
  private readonly ao: THREE.WebGLRenderTarget[];
  private readonly bloom: THREE.WebGLRenderTarget[];
  private readonly quad = new FullScreenQuad();
  private readonly clip = { value: new THREE.Vector2() };
  private readonly proj = { value: new THREE.Vector2() };
  private readonly depth: { value: THREE.Texture | null };
  private readonly aoM: THREE.ShaderMaterial;
  private readonly aoBlurM: THREE.ShaderMaterial;
  private readonly bloomM: THREE.ShaderMaterial;
  private readonly finalM: THREE.ShaderMaterial;
  quality: Quality = "high";
  readonly size = new THREE.Vector2();
  /** Resolution multiplier: automatic quality lowers it, and tests raise it to imitate a weaker graphics chip. */
  load = 1;

  constructor(private readonly renderer: THREE.WebGLRenderer) {
    const rt = (type: THREE.TextureDataType, extra: THREE.RenderTargetOptions = {}) => new THREE.WebGLRenderTarget(4, 4, { type, depthBuffer: false, generateMipmaps: false, ...extra });
    this.scene = rt(THREE.HalfFloatType, { samples: 4, depthBuffer: true, depthTexture: new THREE.DepthTexture(4, 4, THREE.UnsignedIntType) });
    this.depth = { value: this.scene.depthTexture };
    this.ao = [rt(THREE.UnsignedByteType), rt(THREE.UnsignedByteType)];
    this.bloom = Array.from({ length: 6 }, () => rt(THREE.HalfFloatType));
    const shared = { tDepth: this.depth, clip: this.clip, proj: this.proj };
    this.aoM = quadMaterial({ ...shared, texel: { value: new THREE.Vector2() } }, `varying vec2 vUv; uniform vec2 texel; ${DEPTH}
      void main(){
        vec3 p = viewPos(vUv);
        if (-p.z > 12.) { gl_FragColor = vec4(1.); return; }
        vec3 r = viewPos(vUv + vec2(texel.x, 0.)) - p, l = p - viewPos(vUv - vec2(texel.x, 0.));
        vec3 t = viewPos(vUv + vec2(0., texel.y)) - p, b = p - viewPos(vUv - vec2(0., texel.y));
        vec3 n = normalize(cross(abs(r.z) < abs(l.z) ? r : l, abs(t.z) < abs(b.z) ? t : b));
        float spin = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715)))) * 6.2832;
        float sum = 0.;
        for (int i = 0; i < 12; i++) {
          float k = (float(i) + .5) / 12.;
          // Two scales: tight contact lines under shards, and broad room corners.
          float radius = mix(.018, .3, k * k);
          float a = spin + float(i) * 2.39996;
          vec2 o = vec2(cos(a), sin(a)) * radius / (proj * -p.z) * .5;
          vec3 v = viewPos(vUv + o) - p;
          float d2 = dot(v, v), dn = dot(v, n);
          sum += max(0., dn - .004 * -p.z) / (sqrt(d2) + .0008) * smoothstep(radius * radius * 5., radius * radius * .5, d2);
        }
        gl_FragColor = vec4(clamp(1. - sum / 12. * 1.75, 0., 1.));
      }`);
    this.aoBlurM = quadMaterial({ ...shared, tAo: { value: null }, dir: { value: new THREE.Vector2() } }, `varying vec2 vUv; uniform sampler2D tAo; uniform vec2 dir; ${DEPTH}
      void main(){ float z = viewZ(vUv), s = 0., w = 0.;
        for (int i = -3; i <= 3; i++) { vec2 u = vUv + dir * float(i); float k = exp(-abs(viewZ(u) - z) * 45. / max(.3, -z)) * (4. - abs(float(i))); s += texture2D(tAo, u).r * k; w += k; }
        gl_FragColor = vec4(s / w); }`);
    this.bloomM = quadMaterial({ tSrc: { value: null }, dir: { value: new THREE.Vector2() }, cut: { value: 0 } }, `varying vec2 vUv; uniform sampler2D tSrc; uniform vec2 dir; uniform float cut;
      void main(){ vec3 s = vec3(0.); float w = 0.;
        for (int i = -4; i <= 4; i++) { float k = exp(-float(i * i) / 7.); vec3 c = min(texture2D(tSrc, vUv + dir * float(i)).rgb, vec3(24.));
          if (cut > 0.) c *= smoothstep(cut, cut * 2.4, max(c.r, max(c.g, c.b))); s += c * k; w += k; }
        gl_FragColor = vec4(s / w, 1.); }`);
    this.finalM = quadMaterial({ tScene: { value: this.scene.texture }, tAo: { value: null }, b0: { value: this.bloom[1].texture }, b1: { value: this.bloom[3].texture }, b2: { value: this.bloom[5].texture }, useAo: { value: 1 }, useBloom: { value: 1 }, time: { value: 0 }, flash: { value: 0 } },
      `varying vec2 vUv; uniform sampler2D tScene, tAo, b0, b1, b2; uniform float useAo, useBloom, time, flash;
      void main(){
        vec3 c = texture2D(tScene, vUv).rgb;
        float ao = mix(1., texture2D(tAo, vUv).r, useAo);
        float bright = smoothstep(1.2, 5., max(c.r, c.g));
        c *= mix(mix(vec3(.12, .09, .07), vec3(1.), ao), vec3(1.), bright);
        if (useBloom > 0.) c += (texture2D(b0, vUv).rgb * .3 + texture2D(b1, vUv).rgb * .3 + texture2D(b2, vUv).rgb * .4) * .16;
        vec2 q = vUv - .5; c *= 1. - dot(q, q) * .55;
        gl_FragColor = vec4(c, 1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        float g = fract(sin(dot(gl_FragCoord.xy + fract(time) * 91.7, vec2(12.9898, 78.233))) * 43758.5453) - .5;
        gl_FragColor.rgb += g * .018;
      }`, true);
    this.setQuality("high");
  }

  setQuality(q: Quality): void { this.quality = q; this.scene.samples = QUALITY[q].samples; this.scene.dispose(); this.resize(); }

  resize(): void {
    const q = QUALITY[this.quality];
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, q.ratio));
    this.renderer.setSize(innerWidth, innerHeight);
    this.setLoad(this.load);
  }
  /** Changes how sharply the scene is drawn without touching the canvas, which would stall the browser. */
  setLoad(load: number): void {
    this.load = load;
    const s = this.renderer.getDrawingBufferSize(new THREE.Vector2()).multiplyScalar(load).floor(); this.size.copy(s);
    this.scene.setSize(s.x, s.y);
    for (const t of this.ao) t.setSize(s.x >> 1, s.y >> 1);
    this.bloom.forEach((t, i) => { const k = 2 + (i >> 1); t.setSize(Math.max(1, s.x >> k), Math.max(1, s.y >> k)); });
  }

  private pass(m: THREE.ShaderMaterial, target: THREE.WebGLRenderTarget | null): void {
    this.quad.material = m; this.renderer.setRenderTarget(target); this.quad.render(this.renderer);
  }

  render(scene: THREE.Scene, camera: THREE.PerspectiveCamera, time: number): void {
    const q = QUALITY[this.quality], u = this.finalM.uniforms;
    this.renderer.setRenderTarget(this.scene);
    this.renderer.render(scene, camera);
    u.useAo.value = q.ao ? 1 : 0; u.useBloom.value = q.bloom ? 1 : 0; u.time.value = time;
    if (q.ao) {
      this.clip.value.set(camera.near, camera.far);
      const t = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)); this.proj.value.set(t * camera.aspect, t);
      const [a, b] = this.ao, tx = 1 / a.width, ty = 1 / a.height;
      this.aoM.uniforms.texel.value.set(tx, ty);
      this.pass(this.aoM, a);
      this.aoBlurM.uniforms.tAo.value = a.texture; this.aoBlurM.uniforms.dir.value.set(tx, 0); this.pass(this.aoBlurM, b);
      this.aoBlurM.uniforms.tAo.value = b.texture; this.aoBlurM.uniforms.dir.value.set(0, ty); this.pass(this.aoBlurM, a);
      u.tAo.value = a.texture;
    }
    if (q.bloom) for (let i = 0; i < 3; i++) {
      const [h, v] = [this.bloom[i * 2], this.bloom[i * 2 + 1]], bu = this.bloomM.uniforms;
      bu.tSrc.value = i ? this.bloom[i * 2 - 1].texture : this.scene.texture; bu.cut.value = i ? 0 : 1.6; bu.dir.value.set(1 / h.width, 0); this.pass(this.bloomM, h);
      bu.tSrc.value = h.texture; bu.cut.value = 0; bu.dir.value.set(0, 1 / v.height); this.pass(this.bloomM, v);
    }
    this.pass(this.finalM, null);
  }
}
