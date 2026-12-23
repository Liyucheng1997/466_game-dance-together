// 舞台总导演：渲染管线、场馆切换、灯光、舞者队形、镜头语言、特效
import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { U, TAU, spectrum, Bursts, TextPlate, shader, MATS } from './kit.js';
import { MotionLib } from './motion.js';
import { Dancer } from './dancer.js';
import { DanceState, buildChoreo } from './choreo.js';
import { arena } from './venues/arena.js';
import { rooftop } from './venues/rooftop.js';
import { beach } from './venues/beach.js';
import { moon } from './venues/moon.js';

const VENUES = { arena, rooftop, beach, moon };
export const QUALITY = {
  high: { pr: 1.6, samples: 4, reflect: 0.5, shadow: 2048, dancers: 5, low: false },
  medium: { pr: 1.15, samples: 2, reflect: 0.34, shadow: 1024, dancers: 3, low: false },
  low: { pr: 0.85, samples: 0, reflect: 0, shadow: 512, dancers: 3, low: true },
};

const FINAL = {
  uniforms: {
    tDiffuse: { value: null }, uLift: { value: new THREE.Vector3() }, uGain: { value: new THREE.Vector3(1, 1, 1) }, uSat: { value: 1 }, uVig: { value: 0.4 }, uTime: U.uTime,
    uCA: { value: 0 }, uFlash: { value: new THREE.Color(0, 0, 0) }, uFade: { value: 0 }, uLines: { value: 0 }, uAsp: { value: 1.7 }, uC1: U.uC1, uC2: U.uC2, uFev: { value: 0 },
  },
  vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
  fragmentShader: /* glsl */ `uniform sampler2D tDiffuse; uniform vec3 uLift,uGain,uFlash,uC1,uC2; uniform float uSat,uVig,uTime,uCA,uFade,uLines,uAsp,uFev; varying vec2 vUv;
    float h(vec2 p){ return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453); }
    vec3 tm(vec3 c){ // 亮部柔和滚降，保留 0.78 以下的原始色彩
      float s=.78; float p=max(c.r,max(c.g,c.b)); if(p<s) return c; float d=1.-s; float np=1.-d*d/(p+d-s); c*=np/p; float g=1.-1./(.18*(p-np)+1.); return mix(c,vec3(np),g); }
    void main(){ vec2 c=vUv-.5; float r2=dot(c,c); vec3 col;
      if(uCA>.0005){ vec2 o=c*r2*uCA; col=vec3(texture2D(tDiffuse,vUv+o).r,texture2D(tDiffuse,vUv).g,texture2D(tDiffuse,vUv-o).b); } else col=texture2D(tDiffuse,vUv).rgb;
      col=max(col*uGain+uLift*(1.-col),0.); float l=dot(col,vec3(.2126,.7152,.0722)); col=max(mix(vec3(l),col,uSat),0.);
      vec2 q=c*vec2(uAsp,1.); float rr=length(q); col*=1.-uVig*smoothstep(.35,1.15,rr);
      float ang=atan(q.y,q.x); if(uLines>.01){ float n=h(vec2(floor(ang*60.),floor(uTime*18.))); col+=vec3(1.)*step(.80,n)*smoothstep(.42,1.05,rr)*uLines*.75; }
      col+=mix(uC1,uC2,vUv.x)*uFev*smoothstep(.45,1.15,rr)*.24;
      col+=uFlash*(1.-.4*rr); col=tm(col); col=mix(col,vec3(0.),uFade);
      col=mix(12.92*col,1.055*pow(max(col,vec3(1e-5)),vec3(1./2.4))-.055,step(.0031308,col));
      col+=(h(vUv*917.+fract(uTime))-.5)*.016; gl_FragColor=vec4(col,1.); }`,
};

// 队形：主舞在前，数字为相对位置
const FORM = {
  v: [[0, 0.55], [-1.55, -0.55], [1.55, -0.55], [-3.0, -1.55], [3.0, -1.55]],
  line: [[0, 0], [-1.6, -0.12], [1.6, -0.12], [-3.2, -0.3], [3.2, -0.3]],
  dia: [[0, 0.9], [-1.75, -0.4], [1.75, -0.4], [-0.95, -1.9], [0.95, -1.9]],
  w: [[0, 0.2], [-1.5, 0.75], [1.5, 0.75], [-2.7, -0.95], [2.7, -0.95]],
  tri: [[0, 1.0], [-1.3, -0.35], [1.3, -0.35], [-2.5, -1.6], [2.5, -1.6]],
};

class Ribbon {
  constructor(n = 26) {
    this.n = n;
    this.pts = Array.from({ length: n }, () => new THREE.Vector3());
    const g = new THREE.BufferGeometry();
    this.pos = new THREE.BufferAttribute(new Float32Array(n * 6), 3);
    this.pos.setUsage(THREE.DynamicDrawUsage);
    const uv = new Float32Array(n * 4);
    const idx = [];
    for (let i = 0; i < n; i++) {
      uv.set([i / (n - 1), 0, i / (n - 1), 1], i * 4);
      if (i < n - 1) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 2, i * 2 + 1, i * 2 + 3);
    }
    g.setAttribute('position', this.pos);
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    g.setIndex(idx);
    this.mat = shader({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { uA: { value: 0 }, uK: { value: 0 } }, vertexShader: 'varying vec2 vU; void main(){ vU=uv; gl_Position=projectionMatrix*viewMatrix*vec4(position,1.); }', fragmentShader: 'uniform vec3 uC1,uC2; uniform float uA,uK; varying vec2 vU; void main(){ float e=1.-abs(vU.y*2.-1.); float a=pow(clamp(1.-vU.x,0.,1.),1.5)*e; gl_FragColor=vec4((mix(uC1,uC2,clamp(vU.x+uK,0.,1.))+pow(max(e,0.),5.)*.8)*a*uA,1.); }' });
    this.mesh = new THREE.Mesh(g, this.mat);
    this.mesh.frustumCulled = false;
    this.mesh.layers.set(1);
    this.mesh.renderOrder = 7;
    this.acc = 0;
  }

  update(dt, p, amt, cam) {
    this.mat.uniforms.uA.value = amt;
    this.mesh.visible = amt > 0.01;
    if (p.distanceToSquared(this.pts[0]) > 4) for (const q of this.pts) q.copy(p);
    this.acc += dt;
    if (this.acc > 1 / 70) {
      this.acc = 0;
      for (let i = this.n - 1; i > 0; i--) this.pts[i].copy(this.pts[i - 1]);
    }
    this.pts[0].copy(p);
    if (!this.mesh.visible) return;
    const A = this.pos.array;
    const d = new THREE.Vector3();
    const v = new THREE.Vector3();
    for (let i = 0; i < this.n; i++) {
      const a = this.pts[Math.max(0, i - 1)];
      const b = this.pts[Math.min(this.n - 1, i + 1)];
      d.copy(b).sub(a);
      v.copy(cam.position).sub(this.pts[i]);
      d.cross(v).normalize().multiplyScalar(0.055 * (1 - (i / this.n) * 0.7));
      const q = this.pts[i];
      A.set([q.x + d.x, q.y + d.y, q.z + d.z, q.x - d.x, q.y - d.y, q.z - d.z], i * 6);
    }
    this.pos.needsUpdate = true;
  }
}

export class Stage {
  constructor(canvas, quality = 'high') {
    this.qname = QUALITY[quality] ? quality : 'high';
    this.q = { ...QUALITY[this.qname], text: new TextPlate() };
    const r = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', stencil: false });
    r.toneMapping = THREE.NoToneMapping;
    r.shadowMap.enabled = true;
    r.shadowMap.type = THREE.PCFSoftShadowMap;
    r.shadowMap.autoUpdate = false;
    r.info.autoReset = false;
    this.renderer = r;
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(34, 1.7, 0.1, 400);
    this.camera.layers.enable(1);
    this.scale = 1;
    this.time = 0;
    this.beat = 0;
    this.energy = 0.45;
    this.fever = 0;
    this.feverTo = 0;
    this.flash = 0;
    this.flashC = new THREE.Color(1, 1, 1);
    this.fade = 1;
    this.fadeTo = 0;
    this.lines = 0;
    this.punch = 0;
    this.mode = 'title';
    this.tc = [new THREE.Color('#7fd4ff'), new THREE.Color('#ff5fb0'), new THREE.Color('#ffe08a')];
    this.dancers = [];
    this.pool = new Map();
    this.venues = new Map();
    this.rnd = Math.random;
    this.shot = null;
    this.cam = { p: new THREE.Vector3(0, 1.6, 6), l: new THREE.Vector3(0, 1.1, 0), f: 34, ox: 0, oy: 0 };
    this.buildLights();
    this.bursts = new Bursts();
    this.scene.add(this.bursts.mesh);
    this.rings = this.buildRings();
    this.ribbons = [new Ribbon(), new Ribbon()];
    for (const b of this.ribbons) this.scene.add(b.mesh);
    this.marker = new THREE.Mesh(new THREE.RingGeometry(0.42, 0.62, 48).rotateX(-Math.PI / 2), shader({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, vertexShader: 'varying vec3 vP; void main(){ vP=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }', fragmentShader: 'uniform vec3 uC1,uC3; uniform float uTime,uPulse,uFever; varying vec3 vP; void main(){ float r=length(vP.xz); float a=atan(vP.z,vP.x); float k=smoothstep(.02,.0,abs(r-.47))+smoothstep(.05,.0,abs(r-.56))*step(.5,fract(a*1.91+uTime*.4)); gl_FragColor=vec4(mix(uC1,uC3,uFever)*k*(.7+.9*uPulse),1.); }' }));
    this.marker.position.y = 0.012;
    this.marker.layers.set(1);
    this.scene.add(this.marker);
    this.buildPost();
    this.resize();
    addEventListener('resize', () => this.resize());
  }

  async init(onProgress) {
    this.lib = await new MotionLib().load(import.meta.env.BASE_URL + 'motion/');
    onProgress && onProgress(1);
  }

  buildLights() {
    const s = this.scene;
    this.hemi = new THREE.HemisphereLight('#fff', '#446', 1);
    this.key = new THREE.DirectionalLight('#fff', 2);
    this.key.castShadow = true;
    this.key.shadow.mapSize.setScalar(this.q.shadow);
    Object.assign(this.key.shadow.camera, { left: -5, right: 5, top: 4.5, bottom: -4, near: 0.5, far: 18 });
    this.key.shadow.bias = -0.0006;
    this.key.shadow.normalBias = 0.03;
    this.key.shadow.radius = 5;
    this.rimL = new THREE.DirectionalLight('#fff', 1);
    this.rimL.position.set(-4, 3.2, -5);
    this.rimR = new THREE.DirectionalLight('#fff', 1);
    this.rimR.position.set(4, 3.2, -5);
    s.add(this.hemi, this.key, this.key.target, this.rimL, this.rimR);
  }

  buildRings() {
    const g = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
    return Array.from({ length: 5 }, () => {
      const m = new THREE.Mesh(g, shader({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uT: { value: 1 }, uCol: { value: new THREE.Color() } }, vertexShader: 'varying vec2 vU; void main(){ vU=uv-.5; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }', fragmentShader: 'uniform float uT; uniform vec3 uCol; varying vec2 vU; void main(){ float r=length(vU)*2.; float w=mix(.10,.02,uT); float k=smoothstep(w,0.,abs(r-uT*.94))+.5*smoothstep(w*.5,0.,abs(r-uT*.70)); gl_FragColor=vec4(uCol*k*pow(max(0.,1.-uT),1.8)*1.5,1.); }' }));
      m.position.y = 0.02;
      m.visible = false;
      m.layers.set(1);
      this.scene.add(m);
      return m;
    });
  }

  buildPost() {
    const rt = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: this.q.samples });
    this.composer = new EffectComposer(this.renderer, rt);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.5, 0.6, 0.9);
    this.composer.addPass(this.bloom);
    this.final = new ShaderPass(FINAL);
    this.final.material.toneMapped = false;
    this.composer.addPass(this.final);
    this.fu = this.final.uniforms;
    for (const k of ['uTime', 'uC1', 'uC2']) this.fu[k] = this.final.material.uniforms[k] = U[k];
  }

  // ------------------------------------------------------------ 场馆
  setVenue(name) {
    if (this.vname === name) return;
    const make = VENUES[name] || arena;
    if (this.venue) this.scene.remove(this.venue.group);
    if (!this.venues.has(name)) this.venues.set(name, make({ ...this.q, reflect: this.q.reflect > 0 }));
    this.venue = this.venues.get(name);
    this.vname = name;
    this.scene.add(this.venue.group);
    const e = this.venue.env;
    this.scene.background = new THREE.Color(e.bg);
    this.scene.fog = e.fog[1] ? new THREE.FogExp2(e.fog[0], e.fog[1]) : null;
    this.hemi.color.set(e.hemi[0]);
    this.hemi.groundColor.set(e.hemi[1]);
    this.hemi.intensity = e.hemi[2];
    this.key.color.set(e.key[0]);
    this.keyI = e.key[1];
    this.key.position.set(...e.key[2]);
    this.fu.uLift.value.set(...e.grade.lift);
    this.fu.uGain.value.set(...e.grade.gain);
    this.fu.uSat.value = e.grade.sat;
    this.fu.uVig.value = e.grade.vig;
    this.bloom.strength = this.bloomK = e.bloom[0];
    this.bloom.radius = e.bloom[1];
    this.bloom.threshold = e.bloom[2];
    this.resize();
    this.cutNow = true;
  }

  setColors(a, b, c) {
    this.tc[0].set(a);
    this.tc[1].set(b);
    this.tc[2].set(c || '#ffe08a');
  }

  setText(t, on = true) {
    if (t) this.q.text.set(t, '#ffffff', '#' + this.tc[1].getHexString());
    this.venue?.setText(on && !!t);
  }

  // ------------------------------------------------------------ 舞者
  async getDancer(id) {
    if (!this.pool.has(id)) this.pool.set(id, Dancer.create(id));
    return this.pool.get(id);
  }

  // cast: [{id, look}]，第一个是主舞
  async setCast(cast) {
    const token = (this.castToken = (this.castToken || 0) + 1);
    const list = await Promise.all(cast.slice(0, this.q.dancers).map(async (c) => {
      const d = await this.getDancer(c.id);
      await d.setLook(c.look || 0);
      return d;
    }));
    if (token !== this.castToken) return this.dancers;
    const old = this.dancers;
    for (const d of old) if (!list.includes(d.dancer)) this.scene.remove(d.dancer.group);
    this.dancers = list.map((d, i) => {
      const o = old.find((x) => x.dancer === d) || { dancer: d, state: new DanceState(this.lib, d) };
      o.main = i === 0;
      if (!d.group.parent) {
        this.scene.add(d.group);
        o.state.blendT = 1;
        o.fresh = true;
      }
      return o;
    });
    this.applyForm(this.form || 'v');
    return this.dancers;
  }

  get main() {
    return this.dancers[0];
  }

  applyForm(f) {
    this.form = f;
    const solo = this.mode === 'dress';
    this.dancers.forEach((d, i) => {
      const [x, z] = (FORM[f] || FORM.v)[i];
      d.dancer.group.position.set(solo && i === 0 ? 0 : x, 0, z);
      d.dancer.group.visible = !(solo && i > 0);
      d.dancer.resetPhysics();
    });
  }

  buildChoreo(song, map) {
    const list = buildChoreo(this.lib, song, map.sections, map.beats.length);
    this.song = song;
    this.map = map;
    this.dancers.forEach((d, i) => {
      d.state.setChoreo(list);
      d.state.lag = [0, 0.03, 0.05, 0.02, 0.06][i];
      d.state.sadTo = 0;
      d.dancer.baseMood = song.mood === 'cool' ? 'cool' : 'smile';
    });
  }

  loopAll(ids, blend = 0.7, mainOnly = false) {
    this.dancers.forEach((d, i) => {
      if (mainOnly && i) return;
      d.state.setLoop(Array.isArray(ids) ? ids[i % ids.length] : ids, blend, 1, false);
      d.state.sadTo = 0;
    });
  }

  // ------------------------------------------------------------ 特效
  ring(col, size = 5) {
    const r = this.rings.reduce((a, b) => (a.material.uniforms.uT.value > b.material.uniforms.uT.value ? a : b));
    r.material.uniforms.uT.value = 0;
    r.material.uniforms.uCol.value.copy(col);
    r.userData.size = size;
    r.visible = true;
    if (this.main) r.position.set(...this.chest(0).setY(0.02).toArray());
  }

  chest(i, h) {
    const v = new THREE.Vector3();
    const d = this.dancers[i];
    if (d) d.dancer.raw.chest.getWorldPosition(v);
    if (h !== undefined) v.y = h;
    return v;
  }

  effect(type) {
    const B = this.bursts;
    const o = this.chest(0);
    const cs = [U.uC1.value, U.uC2.value, U.uC3.value, new THREE.Color(1, 1, 1)];
    const sph = (sp) => {
      const a = Math.random() * TAU;
      const e = Math.random() * 1.6 - 0.6;
      const s = sp * (0.4 + Math.random() * 0.8);
      const c = Math.sqrt(Math.max(0, 1 - e * e));
      return [Math.cos(a) * c * s, e * s + 0.8, Math.sin(a) * c * s];
    };
    const pop = (n, sp, size, type2) => B.emit(n, (k) => ({ p: [o.x + (Math.random() - 0.5) * 0.3, o.y + (Math.random() - 0.5) * 0.5, o.z], v: sph(sp), c: cs[k % 4], life: 0.7 + Math.random() * 0.6, size: size * (0.5 + Math.random()), type: type2 }));
    if (type === 'perfect') {
      pop(46, 5.2, 0.24, 1);
      this.ring(U.uC3.value, 5.5);
      this.flash = Math.max(this.flash, 0.10);
      this.punch = 1;
    } else if (type === 'great') {
      pop(24, 4, 0.19, 1);
      this.ring(U.uC1.value, 4);
      this.punch = 0.6;
    } else if (type === 'cool') pop(10, 3, 0.14, 0);
    else if (type === 'tap') pop(5, 2.6, 0.13, 1);
    else if (type === 'finish' || type === 'confetti') {
      B.emit(type === 'finish' ? 620 : 300, () => ({ p: [(Math.random() - 0.5) * 11, 5.2 + Math.random() * 3.5, -3 + Math.random() * 5.5], v: [(Math.random() - 0.5) * 2, Math.random() * 0.6 - 0.2, (Math.random() - 0.5) * 2], c: new THREE.Color().setHSL(Math.random(), 0.85, 0.62), life: 4 + Math.random() * 2.4, size: 0.12 + Math.random() * 0.05, type: 2, delay: Math.random() * 1.1 }));
      if (type === 'finish') {
        pop(160, 8, 0.32, 1);
        this.ring(U.uC2.value, 12);
        this.flash = 0.4;
        this.lines = 1;
      }
    } else if (type === 'fever') {
      pop(170, 7.5, 0.3, 1);
      this.ring(U.uC2.value, 11);
      this.ring(U.uC3.value, 7);
      this.flash = 0.2;
      this.lines = 1;
      this.punch = 1.6;
    } else if (type === 'drop') {
      this.venue.burst(B, 'drop');
      this.flash = Math.max(this.flash, 0.16);
      this.punch = 1.2;
    }
  }

  // ------------------------------------------------------------ 镜头
  setMode(m) {
    this.mode = m;
    this.shot = null;
    this.cutNow = true;
    this.t0 = this.time;
    this.marker.visible = m === 'game';
    if (this.dancers.length) this.applyForm(m === 'title' ? 'v' : m === 'result' ? 'tri' : this.form || 'v');
  }

  // 按段落能量选镜头
  pickShot(sec) {
    const calm = ['wide', 'mid', 'side', 'crane', 'low'];
    const hot = ['mid', 'orbit', 'low', 'wide', 'close', 'push', 'side', 'crane'];
    const L = sec && (sec.type === 'chorus' || sec.type === 'drop') ? hot : sec && sec.type === 'pre' ? ['push', 'mid', 'close', 'low'] : calm;
    let s;
    do s = L[Math.floor(Math.random() * L.length)]; while (s === this.shot?.k && L.length > 1);
    return s;
  }

  shotPose(s, t, len) {
    const u = Math.min(1, t / len);
    const m = this.chest(0);
    const sd = s.side;
    const V = (x, y, z) => new THREE.Vector3(x, y, z);
    const n5 = this.dancers.length > 3 ? 1 : 0.86;
    switch (s.k) {
      case 'wide': return [V(sd * (0.6 - u * 1.2), 1.75 + u * 0.15, 8.2 * n5 - u * 0.8), V(0, 1.18, 0), 36];
      case 'mid': return [V(m.x * 0.5 + sd * (0.5 - u * 0.9), 1.38, 5.0 - u * 0.35), V(m.x * 0.85, 1.02, 0), 35];
      case 'low': return [V(sd * (1.5 - u * 1.1), 0.42, 4.7), V(m.x * 0.85, 1.12, 0), 42];
      case 'side': return [V(sd * (3.0 - u * 1.0), 1.25, 5.0 + u * 0.4), V(m.x * 0.9, 1.0, m.z * 0.5), 34];
      case 'crane': return [V(sd * (1.8 - u), 4.4 - u * 2.4, 7.4 - u * 0.9), V(0, 0.95, 0), 37];
      case 'orbit': { const a = sd * (-0.85 + u * 1.7); return [V(Math.sin(a) * 5.5, 1.3 + 0.25 * Math.sin(u * 3), Math.cos(a) * 5.5 + 0.3), V(m.x * 0.8, 1.05, 0), 36]; }
      case 'push': return [V(sd * 0.25, 1.35, 6.8 - u * 2.6), V(m.x * 0.6, 1.08, 0), 35];
      case 'close': return [V(m.x + sd * (0.75 - u * 0.45), 1.42, m.z + 2.85), V(m.x, 1.2, m.z), 31];
      default: return [V(0, 1.6, 6), V(0, 1, 0), 35];
    }
  }

  updateCamera(dt) {
    const C = this.cam;
    const t = this.time - (this.t0 || 0);
    const T = this.time;
    let p;
    let l;
    let f;
    let ox = 0;
    let oy = 0;
    let k = 3;
    const portrait = this.camera.aspect < 0.85;
    const V = (x, y, z) => new THREE.Vector3(x, y, z);
    if (this.mode === 'debug') {
      [p, l, f] = this.debug;
      this.cutNow = true;
    } else if (this.mode === 'title') {
      const a = Math.sin(T * 0.11) * 0.42;
      p = V(Math.sin(a) * 7.4, 1.15 + Math.sin(T * 0.17) * 0.35, Math.cos(a) * 7.4);
      l = V(0, 1.45, 0);
      f = 34;
      ox = portrait ? 0 : -0.17;
      oy = portrait ? 0.12 : -0.02;
    } else if (this.mode === 'lobby') {
      const a = Math.sin(T * 0.16) * 0.22;
      p = V(Math.sin(a) * 5.6, 1.28, Math.cos(a) * 5.6 + 0.4);
      l = V(0, 1.02, 0);
      f = 33;
      ox = portrait ? 0 : -0.12;
      oy = portrait ? 0.17 : 0;
    } else if (this.mode === 'songs') {
      const a = -0.35 + Math.sin(T * 0.13) * 0.2;
      p = V(Math.sin(a) * 6.8, 1.45, Math.cos(a) * 6.8);
      l = V(0, 1.15, 0);
      f = 35;
      ox = portrait ? 0 : 0.02;
      oy = portrait ? 0.24 : 0;
    } else if (this.mode === 'dress') {
      const a = Math.sin(T * 0.22) * 0.5;
      const z = this.zoom ? 1.75 : 3.95;
      p = V(Math.sin(a) * z, this.zoom ? 1.42 : 1.12, Math.cos(a) * z + 0.2);
      l = V(this.chest(0).x * 0.6, this.zoom ? 1.36 : 0.88, 0.2);
      f = 30;
      ox = portrait ? 0 : -0.13;
      oy = portrait ? 0.2 : 0;
    } else if (this.mode === 'result') {
      const a = Math.sin(T * 0.2) * 0.3 - 0.12;
      const z = 4.5 - Math.min(1, t / 6) * 0.5;
      p = V(Math.sin(a) * z, 1.1, Math.cos(a) * z + 0.8);
      l = V(0, 1.06, 0.4);
      f = 33;
      ox = portrait ? 0 : -0.15;
      oy = portrait ? 0.24 : 0;
    } else {
      // 游戏：按小节切镜
      const bar = Math.floor(Math.max(0, this.beat) / 4);
      const sec = this.section;
      const hot = sec && (sec.type === 'chorus' || sec.type === 'drop');
      if (!this.shot || this.beat >= this.shot.end || this.shot.sec !== sec) {
        const len = hot ? 8 : 16;
        const first = !this.shot;
        this.shot = { k: first ? 'crane' : this.shot.sec !== sec && hot ? 'wide' : this.pickShot(sec), start: this.beat, end: (Math.floor(bar / (len / 4)) + 1) * len, side: Math.random() < 0.5 ? -1 : 1, sec };
        if (this.shot.end - this.beat < 3) this.shot.end += len;
        this.shot.len = this.shot.end - this.beat;
        this.cutNow = true;
        // 趁切镜换队形，避免滑步
        const F = hot ? ['v', 'w', 'tri', 'line'] : ['tri', 'dia', 'v'];
        this.applyForm(F[Math.floor(Math.random() * F.length)]);
      }
      [p, l, f] = this.shotPose(this.shot, this.beat - this.shot.start, this.shot.len);
      k = 6;
      oy = this.uiShift ?? 0.075;
      f -= this.punch * 1.1 + Math.exp(-(((this.beat % 1) + 1) % 1) * 5) * 0.5 * this.energy;
    }
    if (portrait && this.mode !== 'debug') {
      const m = this.mode === 'game' ? 1.55 : 1.35;
      p.sub(l).multiplyScalar(m).add(l);
    }
    if (this.cutNow) {
      C.p.copy(p);
      C.l.copy(l);
      C.f = f;
      C.ox = ox;
      C.oy = oy;
      this.cutNow = false;
      this.jump = true;
    } else {
      const a = 1 - Math.exp(-dt * k);
      C.p.lerp(p, a);
      C.l.lerp(l, a);
      C.f += (f - C.f) * a;
      C.ox += (ox - C.ox) * a;
      C.oy += (oy - C.oy) * a;
    }
    const cam = this.camera;
    cam.position.copy(C.p);
    const h = this.mode === 'game' ? 0.022 : 0.012;
    cam.position.x += h * (Math.sin(T * 1.3) + 0.5 * Math.sin(T * 2.9 + 1));
    cam.position.y += h * (Math.sin(T * 1.1 + 2) + 0.5 * Math.sin(T * 3.3));
    cam.lookAt(C.l);
    cam.fov = C.f;
    const [w, H] = [this.w, this.h];
    cam.setViewOffset(w, H, Math.round(C.ox * w), Math.round(C.oy * H), w, H);
  }

  // ------------------------------------------------------------ 每帧
  update(dt, S) {
    dt = Math.min(dt, 0.05);
    this.time += dt;
    this.beat = S.beat;
    const E = (this.energy += ((S.energy ?? 0.5) - this.energy) * Math.min(1, dt * 3));
    this.section = S.section;
    if (S.spectrum) for (let i = 0; i < 32; i++) spectrum[i * 4] += (S.spectrum[i] - spectrum[i * 4]) * 0.5;
    else for (let i = 0; i < 32; i++) spectrum[i * 4] = 60 + 50 * Math.sin(this.time * 2 + i * 0.6) * Math.exp(-i * 0.05);
    U.uSpec.value.needsUpdate = true;
    const pulse = Math.exp(-(((S.beat % 1) + 1) % 1) * 3.6);
    this.fever += (this.feverTo - this.fever) * Math.min(1, dt * 5);
    U.uTime.value = this.time;
    U.uBeat.value = S.beat;
    U.uPulse.value = pulse;
    U.uEnergy.value = E;
    U.uFever.value = this.fever;
    const ck = Math.min(1, dt * 3);
    U.uC1.value.lerp(this.tc[0], ck);
    U.uC2.value.lerp(this.tc[1], ck);
    U.uC3.value.lerp(this.tc[2], ck);
    this.flash = Math.max(0, this.flash - dt * 1.4);
    this.punch = Math.max(0, this.punch - dt * 5);
    this.lines = Math.max(0, this.lines - dt * 1.3);
    this.fade += (this.fadeTo - this.fade) * (1 - Math.exp(-dt * 5));

    const v = this.venue;
    if (v) {
      if (S.pattern !== undefined) v.setPattern(S.pattern);
      v.update(dt, { beat: S.beat, energy: E, pulse, fever: this.fever });
      const e = v.env;
      const rl = e.rim ? this.rimL.color.set(e.rim[0]) : this.rimL.color.copy(U.uC2.value);
      const rr = e.rim ? this.rimR.color.set(e.rim[1]) : this.rimR.color.copy(U.uC1.value);
      rl.lerp(U.uC2.value, e.rim ? 0.35 : 0);
      rr.lerp(U.uC1.value, e.rim ? 0.35 : 0);
      const k = e.rimK * (1.15 + 0.7 * pulse * E + this.fever * 0.6 + this.flash * 1.6);
      this.rimL.intensity = k;
      this.rimR.intensity = k;
      this.key.intensity = this.keyI * (1 + this.flash * 0.5);
      this.bloom.strength = this.bloomK * (1 + 0.18 * E + this.fever * 0.22 + this.flash * 0.6);
    }
    for (const r of this.rings) {
      if (!r.visible) continue;
      const u = r.material.uniforms.uT;
      u.value += dt * 1.7;
      const s = (r.userData.size || 5) * 1.0;
      r.scale.set(s, 1, s);
      if (u.value >= 1) r.visible = false;
    }
    this.updateCamera(dt);
    const jump = this.jump;
    this.jump = false;
    this.camera.updateMatrixWorld();
    this.dancers.forEach((d) => {
      if (!d.dancer.group.visible) return;
      if (d.fresh) {
        d.state.blendT = 1;
        d.fresh = false;
      }
      const P = d.state.update(dt, S.beat);
      d.dancer.glow = 0.8 + E * 0.5 + this.fever * 0.7;
      if (d.main || this.mode !== 'game') d.dancer.setMouth(this.mode === 'game' ? S.mouth : null);
      else d.dancer.setMouth(S.section?.type === 'chorus' ? S.mouth : null);
      d.dancer.update(dt, P, this.camera, pulse);
      if (jump) d.dancer.resetPhysics();
    });
    if (this.main) {
      const m = this.main.dancer;
      const a = this.mode === 'game' ? this.fever * 0.95 + (E > 0.8 ? 0.14 : 0) : 0;
      m.raw.lh.getWorldPosition(this._v || (this._v = new THREE.Vector3()));
      this.ribbons[0].update(dt, this._v, a, this.camera);
      m.raw.rh.getWorldPosition(this._v);
      this.ribbons[1].update(dt, this._v, a, this.camera);
      m.raw.hips.getWorldPosition(this._v);
      this.marker.position.x = this._v.x;
      this.marker.position.z = this._v.z;
    }
    const F = this.fu;
    F.uFlash.value.setScalar(this.flash).multiply(this.flashC);
    F.uCA.value = 0.002 + this.punch * 0.016 + this.fever * 0.010;
    F.uFade.value = this.fade;
    F.uLines.value = this.lines;
    F.uFev.value = this.fever * (0.5 + 0.5 * pulse);
  }

  render(dt) {
    const r = this.renderer;
    r.info.reset();
    r.shadowMap.needsUpdate = true;
    if (this.venue && this.q.reflect > 0) this.venue.floor.render(r, this.scene, this.camera);
    this.composer.render(dt);
  }

  // 自适应分辨率：持续掉帧才降；若降了帧率也不涨，说明瓶颈不在像素（或屏幕本身就是低刷新率），还原并停止尝试
  adapt(fps) {
    if (this.adaptOff || (this.adaptSkip = (this.adaptSkip || 0) + 1) < 3) return;
    const A = this.adaptTry;
    if (A) {
      this.adaptTry = null;
      if (fps < A.fps * 1.08) {
        this.scale = A.scale;
        this.adaptOff = true;
        this.resize();
        return;
      }
    }
    if (fps < 48 && this.scale > 0.62) {
      this.adaptTry = { fps, scale: this.scale };
      this.scale = Math.max(0.6, this.scale - 0.15);
      this.adaptSkip = 1;
      this.resize();
    }
  }

  resize() {
    const w = (this.w = innerWidth);
    const h = (this.h = innerHeight);
    const pr = Math.min(devicePixelRatio || 1, this.q.pr) * this.scale * (this.q.low ? 0.9 : 1);
    this.renderer.setPixelRatio(pr);
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.composer.setPixelRatio(pr);
    this.composer.setSize(w, h);
    this.bloom.setSize(w * 0.5, h * 0.5);
    this.fu.uAsp.value = w / h;
    U.uPix.value = (pr * h) / (2 * Math.tan((34 * Math.PI) / 360));
    for (const v of this.venues.values()) v.floor.resize(w * pr * this.q.reflect, h * pr * this.q.reflect);
  }
}
