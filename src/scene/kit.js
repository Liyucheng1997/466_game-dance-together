// 舞台构件库：镜面地板、光束灯、LED 屏、观众、粒子、天空等共用部件
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

export const TAU = Math.PI * 2;
export const NOISE = /* glsl */ `
float h11(float p){ p=fract(p*.1031); p*=p+33.33; p*=p+p; return fract(p); }
float h21(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
vec2 h22(vec2 p){ vec3 q=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973)); q+=dot(q,q.yzx+33.33); return fract((q.xx+q.yz)*q.zy); }
float vn(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y); }
float fbm(vec2 p){ float a=.5,s=0.; for(int i=0;i<5;i++){ s+=a*vn(p); p=p*2.03+vec2(17.1,9.2); a*=.5; } return s; }
`;

export const rand = (seed) => {
  let s = seed >>> 0 || 1;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};

// 所有场馆共享的 uniform：时间、拍子、能量、主色、频谱
export const U = {
  uTime: { value: 0 },
  uBeat: { value: 0 },
  uPulse: { value: 0 },
  uEnergy: { value: 0.5 },
  uFever: { value: 0 },
  uC1: { value: new THREE.Color('#7fd4ff') },
  uC2: { value: new THREE.Color('#ff5fb0') },
  uC3: { value: new THREE.Color('#ffe08a') },
  uSpec: { value: null },
  uPix: { value: 1 },
};
export const spectrum = new Uint8Array(32 * 4);
U.uSpec.value = new THREE.DataTexture(spectrum, 32, 1);
U.uSpec.value.magFilter = THREE.LinearFilter;

export function shader(opts) {
  const { uniforms = {}, ...rest } = opts;
  return new THREE.ShaderMaterial({ uniforms: { ...U, ...uniforms }, ...rest });
}

export function merge(list) {
  return mergeGeometries(list.map((g) => (g.index ? g.toNonIndexed() : g)).map((g) => {
    for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k);
    return g;
  }), false);
}
const M4 = new THREE.Matrix4();
const QT = new THREE.Quaternion();
const EU = new THREE.Euler();
export function place(g, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = sx, sz = sx) {
  return g.applyMatrix4(M4.compose(new THREE.Vector3(x, y, z), QT.setFromEuler(EU.set(rx, ry, rz)), new THREE.Vector3(sx, sy, sz)));
}
export const box = (w, h, d, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) => place(new THREE.BoxGeometry(w, h, d), x, y, z, rx, ry, rz);
export const cyl = (r0, r1, h, seg, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) => place(new THREE.CylinderGeometry(r0, r1, h, seg), x, y, z, rx, ry, rz);

// 两点之间的圆杆
export function rod(a, b, r = 0.03, seg = 6) {
  const A = new THREE.Vector3(...a);
  const B = new THREE.Vector3(...b);
  const d = B.clone().sub(A);
  const g = new THREE.CylinderGeometry(r, r, d.length(), seg);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()));
  g.translate((A.x + B.x) / 2, (A.y + B.y) / 2, (A.z + B.z) / 2);
  return g;
}

// 方桁架
export function truss(a, b, w = 0.34, r = 0.028) {
  const A = new THREE.Vector3(...a);
  const B = new THREE.Vector3(...b);
  const dir = B.clone().sub(A);
  const L = dir.length();
  dir.normalize();
  const up = Math.abs(dir.y) > 0.9 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0);
  const s = new THREE.Vector3().crossVectors(dir, up).normalize();
  const t = new THREE.Vector3().crossVectors(s, dir).normalize();
  const cor = [[1, 1], [1, -1], [-1, -1], [-1, 1]].map(([i, k]) => s.clone().multiplyScalar(i * w / 2).addScaledVector(t, k * w / 2));
  const out = [];
  for (const c of cor) out.push(rod(A.clone().add(c).toArray(), B.clone().add(c).toArray(), r, 6));
  const n = Math.max(1, Math.round(L / (w * 1.25)));
  for (let i = 0; i < n; i++) {
    const p = A.clone().addScaledVector(dir, (L * i) / n);
    const q = A.clone().addScaledVector(dir, (L * (i + 1)) / n);
    for (let k = 0; k < 4; k++) {
      const c0 = cor[k];
      const c1 = cor[(k + 1) % 4];
      out.push(rod(p.clone().add(i % 2 ? c0 : c1).toArray(), q.clone().add(i % 2 ? c1 : c0).toArray(), r * 0.55, 4));
    }
  }
  return merge(out);
}

// ------------------------------------------------------------ 镜面地板
export class MirrorFloor {
  // surface: glsl 片段，写入 base(颜色) emi(自发光) refl(反射强度) rough(0~1) nrm(扰动)
  constructor({ geo, surface, uniforms = {}, y = 0, enabled = true, strength = 1 }) {
    this.y = y;
    this.enabled = enabled;
    this.rt = new THREE.WebGLRenderTarget(512, 512, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
    this.cam = new THREE.PerspectiveCamera();
    this.cam.layers.set(0);
    this.mtx = new THREE.Matrix4();
    this.mat = shader({
      uniforms: { uRefl: { value: this.rt.texture }, uM: { value: this.mtx }, uOn: { value: enabled ? strength : 0 }, uFogC: { value: new THREE.Color('#000') }, uFogD: { value: 0 }, uAmb: { value: new THREE.Color('#fff') }, ...uniforms },
      vertexShader: /* glsl */ `uniform mat4 uM; varying vec3 vW; varying vec4 vR; varying vec2 vUv;
        void main(){ vUv=uv; vec4 w=modelMatrix*vec4(position,1.); vW=w.xyz; vR=uM*w; gl_Position=projectionMatrix*viewMatrix*w; }`,
      fragmentShader: /* glsl */ `uniform sampler2D uRefl,uSpec; uniform float uOn,uTime,uBeat,uPulse,uEnergy,uFever,uFogD; uniform vec3 uC1,uC2,uC3,uFogC,uAmb;
        varying vec3 vW; varying vec4 vR; varying vec2 vUv; ${NOISE}
        ${Object.entries(uniforms).map(([k, v]) => `uniform ${v.value?.isTexture ? 'sampler2D' : v.value?.isColor || v.value?.isVector3 ? 'vec3' : v.value?.isVector2 ? 'vec2' : 'float'} ${k};`).join('\n')}
        float ln(float x,float w){ return smoothstep(w,0.,abs(x)); }
        void main(){
          vec3 base=vec3(.02),emi=vec3(0.); float refl=.5,rough=.3; vec2 nrm=vec2(0.); vec2 p=vW.xz;
          { ${surface} }
          vec3 V=normalize(cameraPosition-vW); float fr=.04+.96*pow(1.-clamp(V.y,0.,1.),4.);
          vec2 uv=vR.xy/vR.w+nrm; float lod=rough*5.5;
          vec2 o=vec2(1.,1.7)*exp2(lod)/900.;
          vec3 r=textureLod(uRefl,uv,lod).rgb*.4+textureLod(uRefl,uv+vec2(o.x,0.),lod).rgb*.15+textureLod(uRefl,uv-vec2(o.x,0.),lod).rgb*.15+textureLod(uRefl,uv+vec2(0.,o.y),lod).rgb*.15+textureLod(uRefl,uv-vec2(0.,o.y),lod).rgb*.15;
          vec3 c=base*uAmb+min(r,vec3(6.))*refl*mix(.35,1.,fr)*uOn+emi;
          float d=length(cameraPosition-vW); c=mix(c,uFogC,1.-exp(-d*d*uFogD*uFogD));
          gl_FragColor=vec4(c,1.);
        }`,
    });
    this.mesh = new THREE.Mesh(geo, this.mat);
    this.mesh.position.y = y;
    this.shadow = new THREE.Mesh(geo, new THREE.ShadowMaterial({ opacity: 0.5, depthWrite: false }));
    this.shadow.position.y = y + 0.004;
    this.shadow.receiveShadow = true;
    this.shadow.layers.set(1);
    this.mesh.layers.set(1);
  }

  addTo(g) {
    g.add(this.mesh, this.shadow);
    return this;
  }

  resize(w, h) {
    this.rt.setSize(Math.max(64, w | 0), Math.max(64, h | 0));
  }

  render(renderer, scene, cam) {
    if (!this.enabled) return;
    const r = this.cam;
    r.near = cam.near;
    r.far = cam.far;
    // 以 y=this.y 平面作镜像
    const S = new THREE.Matrix4().set(1, 0, 0, 0, 0, -1, 0, 2 * this.y, 0, 0, 1, 0, 0, 0, 0, 1);
    const flip = new THREE.Matrix4().makeScale(1, -1, 1);
    r.matrixAutoUpdate = false;
    r.matrixWorldAutoUpdate = false;
    r.matrixWorld.copy(S).multiply(cam.matrixWorld).multiply(flip);
    r.matrixWorldInverse.copy(r.matrixWorld).invert();
    r.projectionMatrix.copy(cam.projectionMatrix);
    // 斜近裁剪面：剔除水面以下
    const n = new THREE.Vector3(0, 1, 0).applyMatrix3(new THREE.Matrix3().getNormalMatrix(r.matrixWorldInverse)).normalize();
    const pt = new THREE.Vector3(0, this.y - 0.01, 0).applyMatrix4(r.matrixWorldInverse);
    const pl = new THREE.Vector4(n.x, n.y, n.z, -pt.dot(n));
    const P = r.projectionMatrix.elements;
    const q = new THREE.Vector4((Math.sign(pl.x) + P[8]) / P[0], (Math.sign(pl.y) + P[9]) / P[5], -1, (1 + P[10]) / P[14]);
    pl.multiplyScalar(2 / pl.dot(q));
    P[2] = pl.x;
    P[6] = pl.y;
    P[10] = pl.z + 1;
    P[14] = pl.w;
    r.projectionMatrixInverse.copy(r.projectionMatrix).invert();
    // 采样矩阵：镜像相机渲染时上下翻转，因此 y 取反
    this.mtx.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(r.projectionMatrix).multiply(r.matrixWorldInverse);
    const old = renderer.getRenderTarget();
    renderer.setRenderTarget(this.rt);
    renderer.clear();
    renderer.render(scene, r);
    renderer.setRenderTarget(old);
  }

  dispose() {
    this.rt.dispose();
    this.mat.dispose();
  }
}

// ------------------------------------------------------------ 光束灯
const beamGeo = (() => {
  const g = new THREE.CylinderGeometry(0.02, 1, 1, 28, 1, true);
  g.translate(0, -0.5, 0);
  return g;
})();
export function beamMat(color) {
  return shader({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    uniforms: { uColor: { value: new THREE.Color(color) }, uInt: { value: 1 } },
    vertexShader: /* glsl */ `varying float vL; varying vec3 vN,vV,vW; void main(){ vL=-position.y; vec4 w=modelMatrix*vec4(position,1.); vW=w.xyz; vN=normalize(mat3(modelMatrix)*vec3(normal.x,0.,normal.z)); vV=normalize(cameraPosition-w.xyz); gl_Position=projectionMatrix*viewMatrix*w; }`,
    fragmentShader: /* glsl */ `uniform vec3 uColor; uniform float uInt,uTime; varying float vL; varying vec3 vN,vV,vW; ${NOISE}
      void main(){ float e=pow(abs(dot(normalize(vN),normalize(vV))),2.2); float vl=clamp(vL,0.,1.); float f=pow(1.-vl,2.1)*(1.-exp(-vl*30.)); float n=.62+.6*vn(vW.xy*1.1+vec2(uTime*.25,-uTime*.12))*vn(vW.zy*.7-uTime*.1)*2.; 
      gl_FragColor=vec4(uColor*e*f*n*uInt*.40,1.); }`,
  });
}
export class MovingHead {
  constructor({ pos, color = '#fff', len = 13, spread = 0.95, down = true, idx = 0 }) {
    this.idx = idx;
    this.root = new THREE.Group();
    this.root.position.set(...pos);
    this.pan = new THREE.Group();
    this.root.add(this.pan);
    this.mat = beamMat(color);
    this.beam = new THREE.Mesh(beamGeo, this.mat);
    this.beam.scale.set(spread, len, spread);
    this.beam.position.y = -0.2;
    this.beam.renderOrder = 5;
    this.pan.add(this.beam);
    const head = new THREE.Mesh(merge([cyl(0.13, 0.17, 0.34, 14, 0, -0.03, 0), box(0.05, 0.36, 0.16, 0.2, 0.05, 0), box(0.05, 0.36, 0.16, -0.2, 0.05, 0)]), MATS.metalDark);
    this.pan.add(head);
    this.lens = new THREE.Mesh(new THREE.CircleGeometry(0.15, 20).rotateX(Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#fff' }));
    this.lens.position.y = -0.205;
    this.pan.add(this.lens);
    this.down = down;
    this.tx = 0;
    this.tz = 0;
    if (!down) this.root.rotation.z = Math.PI;
  }

  set(color, intensity, ax, az) {
    this.mat.uniforms.uColor.value.copy(color);
    this.mat.uniforms.uInt.value = intensity;
    this.beam.visible = intensity > 0.02;
    this.lens.material.color.copy(color).multiplyScalar(0.3 + intensity * 2.6);
    this.pan.rotation.set(ax, 0, az);
  }
}

// ------------------------------------------------------------ 激光扇
export class LaserFan {
  constructor({ pos, n = 9, len = 26 }) {
    this.root = new THREE.Group();
    this.root.position.set(...pos);
    this.mat = shader({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
      uniforms: { uColor: { value: new THREE.Color('#0f8') }, uInt: { value: 0 } },
      vertexShader: 'varying float vL; varying float vX; void main(){ vL=uv.y; vX=uv.x; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
      fragmentShader: 'uniform vec3 uColor; uniform float uInt; varying float vL,vX; void main(){ float a=smoothstep(.5,0.,abs(vX-.5)); gl_FragColor=vec4(uColor*uInt*a*(1.-clamp(vL,0.,1.)*.75),1.); }',
    });
    const gs = [];
    for (let i = 0; i < n; i++) {
      for (const r of [0, Math.PI / 2]) {
        const g = new THREE.PlaneGeometry(0.035, len);
        g.translate(0, len / 2, 0);
        g.rotateY(r);
        g.rotateZ(((i / (n - 1)) - 0.5) * 1.7);
        gs.push(g);
      }
    }
    this.mesh = new THREE.Mesh(merge(gs), this.mat);
    this.mesh.layers.set(1);
    this.root.add(this.mesh);
  }

  set(color, intensity, tilt, spin) {
    this.mesh.visible = intensity > 0.02;
    this.mat.uniforms.uColor.value.copy(color);
    this.mat.uniforms.uInt.value = intensity;
    this.mesh.rotation.set(tilt, spin, 0);
  }
}

// ------------------------------------------------------------ LED 大屏
export const LED_GLSL = /* glsl */ `
  float sdStar(vec2 p,float r){ const vec2 k1=vec2(.80901699,-.58778525); const vec2 k2=vec2(-.80901699,-.58778525); p.x=abs(p.x); p-=2.*max(dot(k1,p),0.)*k1; p-=2.*max(dot(k2,p),0.)*k2; p.x=abs(p.x); p.y-=r; vec2 ba=.47*vec2(.58778525,.80901699)-vec2(0.,1.); float h=clamp(dot(p,ba)/dot(ba,ba),0.,r); return length(p-ba*h)*sign(p.y*ba.x-p.x*ba.y); }
  vec3 ledPattern(int pat, vec2 q, vec2 uv, float asp){
    vec3 A=uC1,B=uC2,C=uC3; float t=uTime,b=uBeat,pu=uPulse,e=uEnergy; vec3 col=vec3(0.); float r=length(q),a=atan(q.y,q.x);
    if(pat==0){ // 频谱墙
      float n=40.; float x=abs(q.x)/asp; float id=floor(x*n); float s=texture2D(uSpec,vec2((id+.5)/n*.85,.5)).r; float y=abs(q.y); float h=.06+s*.95;
      float bar=step(y,h)*step(.16,fract(x*n))*step(.2,fract(y*16.)); col=mix(A,B,clamp(y*1.2,0.,1.))*bar*(1.1); col+=C*step(abs(y-h),.02)*step(.16,fract(x*n)); col+=mix(A,B,.5)*.10*(1.-y);
    } else if(pat==1){ // 太阳放射
      float k=step(.5,fract(a/6.2832*18.+t*.05+floor(b)*.0)); col=mix(A*.85,B*.85,k); float s=sdStar(q*mat2(cos(t*.3),-sin(t*.3),sin(t*.3),cos(t*.3)),.42+.08*pu); col=mix(col,C,smoothstep(.012,0.,s)); col=mix(col,vec3(1.),smoothstep(.012,0.,abs(s-.07)-.012)); col*=.78+.35*pu;
    } else if(pat==2){ // 半调斜切
      float d=dot(q,normalize(vec2(1.,.6))); float w=fract(d*.55-b*.125); vec2 g=fract(q*13.)-.5; float dotr=.62*w; col=mix(A*.9,B*.9,smoothstep(.04,0.,length(g)-dotr)); float ed=step(.93,w); col=mix(col,C,ed*.9);
    } else if(pat==3){ // 光环隧道
      float z=.35/(r+.05); float rr=fract(z*2.2+b*.25); float seg=step(.18,fract(a/6.2832*12.+floor(z*2.2+b*.25)*.37)); col=mix(A,B,fract(floor(z*2.2+b*.25)*.5))*smoothstep(.55,.0,abs(rr-.5))*seg; col*=smoothstep(.02,.5,r)*1.5; col+=C*exp(-r*9.)*(1.+2.*pu);
    } else if(pat==4){ // 合成波地平线
      float hz=-.12; vec3 sky=mix(B*.55,A*.12,clamp((q.y-hz)*1.1,0.,1.)); float su=length(q-vec2(0.,.22)); float cut=step(.45,fract(q.y*17.))+step(.22,q.y); vec3 sun=mix(B,C,clamp((q.y+.15)*1.6,0.,1.)); col=mix(sky,sun*1.15,smoothstep(.43,.42,su)*min(cut,1.));
      if(q.y<hz){ float zz=.18/(hz-q.y); float gx=abs(fract(q.x*zz*2.4)-.5); float gz=abs(fract(zz*2.4+b*.5)-.5); float w=.05+zz*.012; float l=smoothstep(w,0.,gx)+smoothstep(w,0.,gz); col=mix(vec3(.02,.0,.05),A*1.1,clamp(l,0.,1.)*clamp(1.4/zz,0.,1.)); }
    } else if(pat==5){ // 星野穿梭
      for(int i=0;i<4;i++){ float fi=float(i); float z=fract(fi*.25+t*.12*(1.+e)); vec2 g=q*mix(9.,.6,z)+fi*7.3; vec2 id=floor(g); vec2 f=fract(g)-.5-(h22(id)-.5)*.6; float s=smoothstep(.045*z+.012,0.,length(f)); col+=mix(mix(A,B,h21(id)),vec3(1.),.45)*s*z*step(.55,h21(id+3.))*1.8; } col+=mix(A,B,uv.x)*fbm(q*2.2+t*.12)*.38;
    } else if(pat==6){ // 三角万花筒
      float n=6.; float aa=abs(mod(a+t*.12,6.2832/n)-3.1416/n); vec2 k=r*vec2(cos(aa),sin(aa)); k+=vec2(-t*.10-b*.03,0.); vec2 g=k*4.; g.x+=g.y*.577; vec2 id=floor(g); vec2 f=fract(g); float tri=step(f.x,f.y); float hh=h21(id+tri*13.); col=mix(mix(A,B,hh),C,step(.86,hh))*(.25+.9*step(.5,fract(hh*7.+b*.25)))*(.6+.5*pu); col*=step(.06,min(min(f.x,f.y),abs(f.x-f.y))+.03);
    } else { // 波形山脊
      col=vec3(.01,.0,.03); for(int i=0;i<13;i++){ float fi=float(i); float yy=.55-fi*.105; float en=exp(-q.x*q.x*1.6); float s=texture2D(uSpec,vec2(abs(q.x)*.32+fi*.012,.5)).r; float h=yy+en*(s*.42*(.6+.6*vn(vec2(q.x*7.+fi*9.,t*.9+fi)))+.05*vn(vec2(q.x*16.,fi*3.+t))); if(q.y<h) col=vec3(.01,.0,.03); col=mix(col,mix(A,B,fi/13.)*1.5,smoothstep(.014,.0,abs(q.y-h))); }
    }
    return col;
  }`;
export function ledMat({ asp = 2.5, res = [200, 80], textTex = null, offset = 0, gain = 1 }) {
  return shader({
    uniforms: { uPat: { value: 0 }, uPat2: { value: 1 }, uMix: { value: 0 }, uAsp: { value: asp }, uRes: { value: new THREE.Vector2(...res) }, uText: { value: textTex }, uTextA: { value: 0 }, uGain: { value: gain }, uOff: { value: offset } },
    vertexShader: 'varying vec2 vUv; varying float vD; void main(){ vUv=uv; vec4 m=modelViewMatrix*vec4(position,1.); vD=-m.z; gl_Position=projectionMatrix*m; }',
    fragmentShader: /* glsl */ `uniform sampler2D uSpec,uText; uniform float uTime,uBeat,uPulse,uEnergy,uFever,uPat,uPat2,uMix,uAsp,uTextA,uGain,uOff; uniform vec3 uC1,uC2,uC3; uniform vec2 uRes; varying vec2 vUv; varying float vD; ${NOISE} ${LED_GLSL}
      void main(){ vec2 cell=floor(vUv*uRes); vec2 c=(cell+.5)/uRes; vec2 f=fract(vUv*uRes)-.5; vec2 q=(c-.5)*2.; q.x*=uAsp; q.x+=uOff;
        vec3 a=ledPattern(int(uPat),q,c,uAsp); if(uMix>.001){ float w=smoothstep(0.,.12,uMix*1.3-(c.x*.5+c.y*.3+h21(cell)*.06)); a=mix(a,ledPattern(int(uPat2),q,c,uAsp),w); }
        a*=(.55+.45*uEnergy)*mix(.42,.80,smoothstep(.0,.75,c.y)); 
        if(uTextA>.01){ vec4 tx=texture2D(uText,c); a=mix(a,a*.22,uTextA*.75); a=mix(a,tx.rgb*1.35,tx.a*uTextA); }
        float dt=smoothstep(.52,.30,length(f)); float k=smoothstep(16.,7.,vD); a*=mix(1.,dt*1.5,k*.8);
        a+=uFever*.12*mix(uC1,uC2,c.x); float ed=smoothstep(0.,.006,vUv.x)*smoothstep(1.,.994,vUv.x);
        gl_FragColor=vec4(a*ed*uGain+vec3(.004,.004,.008),1.); }`,
  });
}

// 大屏文字（歌名 / 歌词）
export class TextPlate {
  constructor(w = 1024, h = 410) {
    this.c = document.createElement('canvas');
    this.c.width = w;
    this.c.height = h;
    this.tex = new THREE.CanvasTexture(this.c);
    this.tex.colorSpace = THREE.SRGBColorSpace;
    this.last = null;
  }

  set(text, c1 = '#fff', c2 = '#fff') {
    if (text === this.last) return;
    this.last = text;
    const g = this.c.getContext('2d');
    const { width: W, height: H } = this.c;
    g.clearRect(0, 0, W, H);
    if (!text) {
      this.tex.needsUpdate = true;
      return;
    }
    const parts = text.length > 8 ? text.split(/\s+/).reduce((a, w) => {
      if (a.length && (a[a.length - 1] + w).length <= 8) a[a.length - 1] += ' ' + w;
      else a.push(w);
      return a;
    }, []) : [text];
    const n = parts.length;
    let fs = Math.min((H * 0.62) / (n * 1.12), 210);
    g.font = `900 ${fs}px "Smiley Sans","Source Han Sans SC","Microsoft YaHei",sans-serif`;
    const mw = Math.max(...parts.map((p) => g.measureText(p).width));
    if (mw > W * 0.93) fs *= (W * 0.93) / mw;
    g.font = `900 ${fs}px "Smiley Sans","Source Han Sans SC","Microsoft YaHei",sans-serif`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    parts.forEach((p, i) => {
      const y = H * 0.66 + (i - (n - 1) / 2) * fs * 1.1; // 偏下，常用机位才看得全
      g.lineJoin = 'round';
      g.lineWidth = fs * 0.12;
      g.strokeStyle = c2;
      g.strokeText(p, W / 2, y);
      g.fillStyle = c1;
      g.fillText(p, W / 2, y);
    });
    this.tex.needsUpdate = true;
  }
}

// ------------------------------------------------------------ 观众（实例化剪影 + 荧光棒）
export function crowd(spots, seed = 5) {
  const R = rand(seed);
  const n = spots.length;
  const body = merge([place(new THREE.CapsuleGeometry(0.2, 0.62, 3, 8), 0, 0.62, 0, 0, 0, 0, 1, 1, 0.72), place(new THREE.SphereGeometry(0.135, 10, 8), 0, 1.32, 0), rod([0.2, 1.0, 0], [0.24, 1.52, 0.1], 0.05, 5)]);
  const stick = merge([cyl(0.022, 0.022, 0.34, 6, 0.25, 1.74, 0.12)]);
  const off = new Float32Array(n * 4);
  const sd = new Float32Array(n * 2);
  spots.forEach(([x, y, z, ry], i) => {
    off.set([x, y, z, ry], i * 4);
    sd.set([R(), R()], i * 2);
  });
  const mk = (g) => {
    const ig = new THREE.InstancedBufferGeometry();
    for (const k of ['position', 'normal']) ig.setAttribute(k, g.attributes[k]);
    ig.setAttribute('aO', new THREE.InstancedBufferAttribute(off, 4));
    ig.setAttribute('aS', new THREE.InstancedBufferAttribute(sd, 2));
    ig.instanceCount = n;
    return ig;
  };
  const vs = /* glsl */ `attribute vec4 aO; attribute vec2 aS; uniform float uBeat,uEnergy,uTime; varying vec2 vS; varying vec3 vN; varying float vY; varying float vD;
    void main(){ vec3 p=position; vS=aS; vY=p.y; float ph=uBeat*3.14159+aS.x*.7; float up=step(.25,aS.y+uEnergy*.6);
      float sw=sin(ph)*(.16+.22*uEnergy); float k=smoothstep(.85,1.75,p.y)*step(.12,p.x); p.x+=sw*k*1.3; p.y-=(1.-up)*k*.55; 
      p.y+=abs(sin(ph))*.12*uEnergy*(.4+aS.x); p.x+=sin(ph+.6)*.03*p.y; p*=.92+aS.y*.2;
      float c=cos(aO.w),s=sin(aO.w); p.xz=mat2(c,-s,s,c)*p.xz; vN=normal; vN.xz=mat2(c,-s,s,c)*vN.xz; vec4 m=viewMatrix*vec4(p+aO.xyz,1.); vD=-m.z; gl_Position=projectionMatrix*m; }`;
  const g = new THREE.Group();
  const bm = shader({ vertexShader: vs, fragmentShader: /* glsl */ `uniform vec3 uC1,uC2; uniform float uPulse,uEnergy; varying vec2 vS; varying vec3 vN; varying float vY,vD; void main(){ float rim=pow(clamp(-vN.z*.6+vN.y*.5,0.,1.),2.); vec3 c=vec3(.012,.012,.026)*(.6+vS.x)+mix(uC1,uC2,vS.x)*rim*(.10+.16*uPulse*uEnergy); gl_FragColor=vec4(c*smoothstep(-.2,1.2,vY),1.); }` });
  const sm = shader({ vertexShader: vs, fragmentShader: /* glsl */ `uniform vec3 uC1,uC2,uC3; uniform float uPulse,uEnergy,uBeat; varying vec2 vS; void main(){ vec3 c=vS.x<.46?uC1:vS.x<.88?uC2:uC3; gl_FragColor=vec4(mix(c,vec3(1.),.18)*(1.0+1.3*uEnergy+.8*uPulse),1.); }` });
  const a = new THREE.Mesh(mk(body), bm);
  const b = new THREE.Mesh(mk(stick), sm);
  a.frustumCulled = b.frustumCulled = false;
  a.layers.set(1);
  b.layers.set(1);
  g.add(a, b);
  return g;
}

// ------------------------------------------------------------ 飘浮粒子：dust / petal / snow / ember
export function floaters({ n = 300, box: B = [16, 7, 12], center = [0, 0, -1], kind = 'dust', size = 10, colors = null, speed = 0.2 }) {
  const R = rand(n + size);
  const pos = new Float32Array(n * 3);
  const sd = new Float32Array(n * 2);
  for (let i = 0; i < n; i++) {
    pos.set([R() * B[0], R() * B[1], R() * B[2]], i * 3);
    sd.set([R(), R()], i * 2);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('aS', new THREE.BufferAttribute(sd, 2));
  const petal = kind === 'petal';
  const m = shader({
    transparent: true, depthWrite: false, blending: petal ? THREE.NormalBlending : THREE.AdditiveBlending,
    uniforms: { uBox: { value: new THREE.Vector3(...B) }, uCen: { value: new THREE.Vector3(...center) }, uSize: { value: size }, uV: { value: speed }, uA: { value: new THREE.Color(colors?.[0] || '#fff') }, uB: { value: new THREE.Color(colors?.[1] || '#fff') }, uSong: { value: colors ? 0 : 1 } },
    vertexShader: /* glsl */ `attribute vec2 aS; uniform vec3 uBox,uCen; uniform float uTime,uSize,uV,uPix; varying vec2 vS; varying float vR;
      void main(){ vec3 p=position; float s=aS.x; p.y=mod(p.y${petal || kind === 'snow' ? '-' : '+'}uTime*uV*(.5+s),uBox.y); p.x=mod(p.x+uTime*uV*${petal ? '.9' : '.15'}+sin(uTime*(.4+s)+s*40.)*.5,uBox.x); p.z=mod(p.z+cos(uTime*.3+s*30.)*.4,uBox.z);
      p+=uCen-vec3(uBox.x*.5,0.,uBox.z*.5); vec4 m=modelViewMatrix*vec4(p,1.); gl_Position=projectionMatrix*m; gl_PointSize=min(uSize*.01*(.4+aS.y)*uPix/max(.5,-m.z),${petal ? '46.' : '22.'})*step(.9,-m.z); vS=aS; vR=uTime*(1.+s*2.)+s*20.; }`,
    fragmentShader: petal
      ? 'uniform vec3 uA,uB; varying vec2 vS; varying float vR; void main(){ vec2 p=gl_PointCoord-.5; float c=cos(vR),s=sin(vR); p=mat2(c,-s,s,c)*p; p.x/=.35+.65*abs(sin(vR*.7)); float d=length(p*vec2(1.,1.6))+.22*p.x; float a=smoothstep(.36,.31,d); if(a<.05) discard; gl_FragColor=vec4(mix(uA,uB,vS.y)*(.8+.4*p.x),a*.95); }'
      : 'uniform vec3 uA,uB,uC1,uC2; uniform float uSong,uTime; varying vec2 vS; varying float vR; void main(){ float d=length(gl_PointCoord-.5); float a=pow(smoothstep(.5,0.,d),2.6); vec3 c=mix(mix(uA,uB,vS.y),mix(uC1,uC2,vS.y),uSong); gl_FragColor=vec4(c*a*max(0.,.35+.5*sin(vR*1.3)),1.); }',
  });
  const p = new THREE.Points(g, m);
  p.frustumCulled = false;
  p.layers.set(1);
  return p;
}

// ------------------------------------------------------------ 爆发粒子（判定、彩带、烟火、喷焰）
export class Bursts {
  constructor(n = 2600) {
    this.n = n;
    this.next = 0;
    const f = (k) => new Float32Array(n * k);
    this.p0 = f(3);
    this.v = f(3);
    this.c = f(3);
    this.a = f(4); // 出生时间、寿命、尺寸、类型
    this.a.fill(-1e3);
    const g = new THREE.BufferGeometry();
    this.attrs = [['position', this.p0, 3], ['aV', this.v, 3], ['aC', this.c, 3], ['aA', this.a, 4]].map(([k, d, s]) => {
      const at = new THREE.BufferAttribute(d, s);
      at.setUsage(THREE.DynamicDrawUsage);
      g.setAttribute(k, at);
      return at;
    });
    const vs = /* glsl */ `attribute vec3 aV,aC; attribute vec4 aA; uniform float uTime,uPix; varying vec3 vC; varying float vL,vT,vR;
      void main(){ float t=uTime-aA.x; float l=t/aA.y; vT=aA.w; if(l<0.||l>1.){ gl_Position=vec4(2.,2.,2.,1.); gl_PointSize=0.; return; }
        float drag=aA.w>1.5?2.6:1.5; float g=aA.w>1.5?(aA.w>2.5?1.4:1.15):2.4; vec3 p=position+aV*(1.-exp(-t*drag))/drag; p.y-=g*t*t*.5*(aA.w>1.5&&aA.w<2.5?.55:1.); 
        if(aA.w>1.5&&aA.w<2.5){ p.x+=sin(t*3.+aA.z*50.)*.18; p.z+=cos(t*2.6+aA.z*70.)*.18; } p.y=max(p.y,.03);
        vec4 m=viewMatrix*vec4(p,1.); gl_Position=projectionMatrix*m; gl_PointSize=min(aA.z*uPix*(aA.w>1.5?1.:(1.-l*.6))/max(.4,-m.z),90.); vC=aC; vL=l; vR=t*7.+aA.z*90.; }`;
    this.mesh = new THREE.Group();
    // 发光粒子与纸片分两次绘制（同一缓冲）
    const add = shader({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, vertexShader: vs, fragmentShader: /* glsl */ `varying vec3 vC; varying float vL,vT; void main(){ if(vT>1.5&&vT<2.5) discard; vec2 c=abs(gl_PointCoord-.5); float d=length(c); float s=pow(smoothstep(.5,0.,d),2.4)*1.5; if(vT<1.5&&vT>.5) s+=smoothstep(.05,0.,min(c.x,c.y))*smoothstep(.5,.05,max(c.x,c.y))*1.2; gl_FragColor=vec4(vC*s*(1.-vL)*(1.-vL)*1.7,1.); }` });
    const pap = shader({ transparent: true, vertexShader: vs, fragmentShader: /* glsl */ `varying vec3 vC; varying float vL,vT,vR; void main(){ if(vT<1.5||vT>2.5) discard; vec2 p=gl_PointCoord-.5; float c=cos(vR*.6),s=sin(vR*.6); p=mat2(c,-s,s,c)*p; float f=sin(vR); if(abs(p.x)>.26||abs(p.y)>.40*abs(f)+.02) discard; gl_FragColor=vec4(vC*(.55+.6*abs(f)),smoothstep(1.,.85,vL)); }` });
    for (const m of [add, pap]) {
      const p = new THREE.Points(g, m);
      p.frustumCulled = false;
      p.layers.set(1);
      p.renderOrder = 8;
      this.mesh.add(p);
    }
  }

  // type: 0 软光点 1 星芒 2 纸片 3 火花
  emit(n, fn) {
    const t = U.uTime.value;
    for (let k = 0; k < n; k++) {
      const i = this.next;
      this.next = (i + 1) % this.n;
      const o = fn(k);
      this.p0.set(o.p, i * 3);
      this.v.set(o.v, i * 3);
      this.c.set([o.c.r, o.c.g, o.c.b], i * 3);
      this.a.set([t + (o.delay || 0), o.life || 1, o.size || 0.2, o.type || 0], i * 4);
    }
    for (const a of this.attrs) a.needsUpdate = true;
  }
}

// ------------------------------------------------------------ 通用材质
export const MATS = {
  metalDark: new THREE.MeshStandardMaterial({ color: '#1a1b26', metalness: 0.85, roughness: 0.42 }),
  metal: new THREE.MeshStandardMaterial({ color: '#7d8296', metalness: 0.9, roughness: 0.35 }),
  black: new THREE.MeshStandardMaterial({ color: '#0b0b12', metalness: 0.3, roughness: 0.6 }),
};
export const basic = (c, k = 1) => {
  const m = new THREE.MeshBasicMaterial({ color: c });
  m.color.multiplyScalar(k);
  return m;
};
export function glowSprite() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  const r = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  r.addColorStop(0, 'rgba(255,255,255,1)');
  r.addColorStop(0.15, 'rgba(255,255,255,.55)');
  r.addColorStop(0.45, 'rgba(255,255,255,.12)');
  r.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = r;
  g.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
