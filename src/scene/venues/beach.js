// 落日海岸：晚霞海面、木栈舞台、棕榈、摩天轮、灯串
import * as THREE from 'three';
import { U, TAU, shader, merge, box, cyl, rod, place, truss, MirrorFloor, floaters, MATS, NOISE, rand, basic, crowd } from '../kit.js';

const SKY = /* glsl */ `
vec3 sunD=normalize(vec3(-.30,.085,-1.));
vec3 skyc(vec3 d,float t){ float e=max(d.y,0.); vec3 c=mix(vec3(1.,.56,.30),vec3(.98,.36,.42),smoothstep(0.,.14,e)); c=mix(c,vec3(.46,.25,.62),smoothstep(.08,.30,e)); c=mix(c,vec3(.12,.16,.47),smoothstep(.26,.75,e));
  float s=max(dot(d,sunD),0.); c+=vec3(1.,.52,.20)*pow(s,7.)*.26+vec3(1.,.72,.35)*pow(s,60.)*.22; return c; }`;

export function beach(q) {
  const g = new THREE.Group();
  const R = 6.6;
  const floor = new MirrorFloor({
    geo: new THREE.CircleGeometry(R, 80).rotateX(-Math.PI / 2),
    enabled: q.reflect,
    strength: 0.75,
    surface: /* glsl */ `
      float r=length(p); float w=.34; float id=floor(p.x/w); float fx=fract(p.x/w); float off=h11(id)*3.7; float zid=floor((p.y+off)/2.6); float fz=fract((p.y+off)/2.6);
      float gap=smoothstep(.45,.5,abs(fx-.5))+smoothstep(.494,.5,abs(fz-.5)); vec2 gu=vec2(p.x*9.+h11(id)*50.,p.y*.55+zid*7.); float gr=fbm(gu)*.65+.35*fbm(gu*vec2(3.,1.6)); float tone=h21(vec2(id,zid));
      base=mix(vec3(.36,.19,.115),vec3(.62,.37,.22),gr)*(.72+.42*tone); base*=1.-.78*clamp(gap,0.,1.); rough=.42+.2*gr; refl=.42; nrm=(vec2(gr)-.5)*.012;
      float sun=smoothstep(R0,0.,length(p-vec2(-1.6,-3.2))); base*=vec3(1.05,.86,.80)*(.86+.35*sun);
      vec3 C=mix(uC1,uC2,.5+.5*sin(atan(p.y,p.x)*3.+uTime*.6)); float st=ln(r-2.4,.05); 
      emi=C*(ln(r-6.45,.035)*1.6)+vec3(1.,.93,.82)*st*.55*(.6+.7*uPulse*uEnergy)+C*ln(r-2.62,.018)*(.5+uPulse*uEnergy);`,
    uniforms: { R0: { value: 6.5 } },
  }).addTo(g);
  const wood = new THREE.MeshStandardMaterial({ color: '#8a5636', roughness: 0.8 });
  const under = [new THREE.CylinderGeometry(R, R, 0.34, 80, 1, true).translate(0, -0.17, 0)];
  for (let i = 0; i < 26; i++) {
    const a = (i / 26) * TAU;
    under.push(cyl(0.11, 0.13, 1.6, 8, Math.cos(a) * (R - 0.25), -1.0, Math.sin(a) * (R - 0.25)));
  }
  for (let i = 0; i < 3; i++) under.push(box(3.2, 0.14, 0.5, 0, -0.2 - i * 0.24, R + 0.1 + i * 0.42));
  g.add(new THREE.Mesh(merge(under), wood));

  // 海面
  const sea = new THREE.Mesh(new THREE.PlaneGeometry(320, 200, 1, 1).rotateX(-Math.PI / 2).translate(0, -1.15, -92), shader({
    vertexShader: 'varying vec3 vW; void main(){ vec4 w=modelMatrix*vec4(position,1.); vW=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }',
    fragmentShader: /* glsl */ `uniform float uTime,uPulse,uEnergy; varying vec3 vW; ${NOISE} ${SKY}
      vec2 wave(vec2 p){ vec2 s=vec2(0.); float a=1.,f=.55; for(int i=0;i<5;i++){ float fi=float(i); vec2 d=vec2(cos(fi*1.9+.6),sin(fi*2.3+1.)); float x=dot(p,d)*f+uTime*(.8+fi*.35); s+=d*cos(x+.7*sin(x*.6))*a*.10; a*=.72; f*=1.85; } return s+(vec2(vn(p*3.+uTime*.7),vn(p*3.3-uTime*.6))-.5)*.16; }
      void main(){ vec3 V=normalize(cameraPosition-vW); float dist=length(cameraPosition-vW); vec2 w=wave(vW.xz)*mix(1.,.28,smoothstep(12.,90.,dist)); vec3 N=normalize(vec3(-w.x,1.,-w.y)); vec3 Rr=reflect(-V,N); Rr.y=abs(Rr.y)+.01; float fr=.05+.95*pow(1.-max(dot(N,V),0.),5.);
        vec3 deep=mix(vec3(.02,.17,.27),vec3(.05,.34,.40),smoothstep(-14.,-4.,vW.z)); vec3 c=mix(deep,skyc(normalize(Rr),uTime)*.95,clamp(fr+.12,0.,1.)); float sp=pow(max(dot(normalize(Rr),sunD),0.),240.); c+=vec3(1.,.72,.40)*sp*1.3; float gl=step(.985,h21(floor(vW.xz*vec2(5.,9.))+floor(uTime*5.)))*pow(max(dot(normalize(vec3(Rr.x,.1,Rr.z)),normalize(vec3(sunD.x,.1,sunD.z))),0.),26.); c+=vec3(1.,.85,.6)*gl*1.4;
        float shore=vW.z+7.6+sin(vW.x*.25+uTime*.4)*.8+sin(vW.x*.7-uTime*.6)*.3; float foam=smoothstep(-1.5,.2,shore)*(.45+.65*fbm(vW.xz*2.+uTime*.3)); float fl=smoothstep(.13,.0,abs(fract((shore+uTime*.5)*.22)-.5)-.02)*smoothstep(-13.,-1.,shore)*fbm(vW.xz*vec2(.8,2.)); c=mix(c,vec3(1.,.93,.88),clamp(foam*.9+fl*.55,0.,.92)); c=mix(c,skyc(normalize(vec3(-V.x,.012,-V.z)),uTime),smoothstep(60.,185.,dist)); gl_FragColor=vec4(c,1.); }`,
  }));
  g.add(sea);
  // 沙滩
  const sg = new THREE.PlaneGeometry(90, 44, 90, 40).rotateX(-Math.PI / 2).translate(0, -1.02, 14);
  const sp = sg.attributes.position;
  for (let i = 0; i < sp.count; i++) {
    const x = sp.getX(i);
    const z = sp.getZ(i);
    const k = Math.min(1, Math.max(0, (z + 8) / 10));
    sp.setY(i, -1.42 + k * 0.5 + Math.sin(x * 0.7) * Math.cos(z * 0.6) * 0.07 * k + (z > 14 ? (z - 14) * 0.06 : 0));
  }
  sg.computeVertexNormals();
  g.add(new THREE.Mesh(sg, shader({
    vertexShader: 'varying vec3 vW,vN; void main(){ vW=position; vN=normal; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: `varying vec3 vW,vN; ${NOISE} void main(){ float n=fbm(vW.xz*2.2); float gr=h21(floor(vW.xz*90.)); float l=clamp(dot(normalize(vN+vec3((n-.5)*.7,0.,(vn(vW.xz*5.)-.5)*.7)),normalize(vec3(-.4,.45,-.9))),0.,1.); vec3 c=mix(vec3(.52,.32,.30),vec3(1.,.70,.47),.32+.75*l)*(.86+.16*gr); float wet=smoothstep(-3.4,-6.8,vW.z+sin(vW.x*.25)*.8); c=mix(c,c*vec3(.50,.42,.46)+vec3(.22,.11,.09),wet); gl_FragColor=vec4(c*.93,1.); }`,
  })));
  // 天空与云
  g.add(new THREE.Mesh(new THREE.SphereGeometry(160, 48, 28), shader({
    side: THREE.BackSide, depthWrite: false,
    vertexShader: 'varying vec3 vP; void main(){ vP=normalize(position); gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: /* glsl */ `uniform float uTime; varying vec3 vP; ${NOISE} ${SKY}
      void main(){ vec3 d=normalize(vP); vec3 c=skyc(d,uTime); float a=distance(d,sunD); c=mix(c,vec3(1.,.90,.66)*1.02,smoothstep(.058,.054,a)); c+=vec3(1.,.55,.25)*exp(-a*8.)*.22;
        float e=max(d.y,.015); vec2 u=vec2(atan(d.x,-d.z)*2.4,e*7.5); float cl=fbm(u*vec2(1.1,1.9)+vec2(uTime*.008,0.)); float cl2=fbm(u*vec2(1.1,1.9)+vec2(uTime*.008+.10,.16)); float m=smoothstep(.50,.66,cl)*smoothstep(.02,.09,d.y)*smoothstep(.95,.35,d.y); float li=clamp((cl-cl2)*4.+.5,0.,1.); vec3 cc=mix(vec3(.62,.30,.52),vec3(1.12,.74,.56),li); cc=mix(cc,vec3(1.2,.62,.38),pow(max(dot(d,sunD),0.),6.)*.7); c=mix(c,cc,m*.86);
        vec2 s=d.xy*130.; c+=step(.994,h21(floor(s)))*smoothstep(.4,.1,length(fract(s)-.5))*smoothstep(.45,.9,d.y)*.7; gl_FragColor=vec4(c,1.); }`,
  })));
  // 远山岛影
  const isl = (x, z, w, h, col, seed) => {
    const s = new THREE.Shape();
    const Rn = rand(seed);
    s.moveTo(-w / 2, 0);
    for (let i = 0; i <= 24; i++) {
      const t = i / 24;
      s.lineTo(-w / 2 + w * t, Math.pow(Math.sin(t * Math.PI), 0.8) * h * (0.7 + 0.3 * Math.sin(t * 9 + seed)) + Rn() * h * 0.05);
    }
    s.lineTo(w / 2, 0);
    const m = new THREE.Mesh(new THREE.ShapeGeometry(s), basic(col));
    m.position.set(x, -1.2, z);
    g.add(m);
  };
  isl(48, -128, 74, 15, '#b3566e', 3);
  isl(74, -108, 64, 11, '#8f4468', 8);
  isl(-88, -130, 60, 9, '#c4626a', 5);

  // 棕榈
  const trunk = [];
  const leaves = [];
  const palm = (x, z, h, lean, ry, sc = 1) => {
    const pts = [];
    for (let i = 0; i <= 9; i++) {
      const t = i / 9;
      pts.push(new THREE.Vector3(Math.cos(ry) * lean * t * t, h * t, Math.sin(ry) * lean * t * t));
    }
    for (let i = 0; i < 9; i++) trunk.push(rod(pts[i].toArray(), pts[i + 1].toArray(), 0.17 - i * 0.009, 8).translate(x, -1.1, z), cyl(0.185 - i * 0.009, 0.165 - i * 0.009, 0.06, 8, x + pts[i].x, -1.1 + pts[i].y, z + pts[i].z));
    const top = pts[9];
    const n = 11;
    for (let k = 0; k < n; k++) {
      const a = (k / n) * TAU + ry;
      const L = (2.6 + (k % 3) * 0.3) * sc;
      const el = 0.55 - (k % 3) * 0.35;
      const V = [];
      const I = [];
      const S = 14;
      for (let i = 0; i <= S; i++) {
        const t = i / S;
        const rr = L * t;
        const y = Math.sin(el) * rr - 1.55 * sc * t * t * (1.1 - el * 0.4);
        const cx = Math.cos(a) * rr * Math.cos(el * 0.6);
        const cz = Math.sin(a) * rr * Math.cos(el * 0.6);
        const w = Math.sin(Math.min(1, t * 1.25 + 0.06) * Math.PI) ** 0.7 * 0.56 * sc * (i % 2 ? 1 : 0.62);
        const px = -Math.sin(a);
        const pz = Math.cos(a);
        V.push(cx + px * w, y - w * 0.55, cz + pz * w, cx, y, cz, cx - px * w, y - w * 0.55, cz - pz * w);
        if (i < S) {
          const b = i * 3;
          I.push(b, b + 3, b + 1, b + 1, b + 3, b + 4, b + 1, b + 4, b + 2, b + 2, b + 4, b + 5);
        }
      }
      const lg = new THREE.BufferGeometry();
      lg.setAttribute('position', new THREE.Float32BufferAttribute(V, 3));
      lg.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array((V.length / 3) * 2), 2));
      lg.setIndex(I);
      lg.computeVertexNormals();
      lg.translate(x + top.x, -1.1 + top.y, z + top.z);
      leaves.push(lg);
    }
    for (let k = 0; k < 4; k++) trunk.push(place(new THREE.SphereGeometry(0.13, 8, 6), x + top.x + Math.cos(k * 1.7) * 0.2, -1.3 + top.y, z + top.z + Math.sin(k * 1.7) * 0.2));
  };
  palm(-8.4, -4.6, 6.4, 1.6, 0.4);
  palm(-10.0, -3.2, 5.0, -1.4, 0.7, 0.9);
  palm(8.8, -4.0, 6.9, -1.8, 0.2);
  palm(10.6, -1.8, 5.4, 1.2, 0.9, 0.9);
  palm(-12.5, 3.5, 6.5, 1.4, 1.5);
  palm(12.8, 4.6, 6.8, -1.6, 2.4);
  const palmLit = (dark, lit) => shader({ side: THREE.DoubleSide, vertexShader: 'varying vec3 vN,vW; void main(){ vN=normal; vec3 p=position; vW=p; gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.); }', fragmentShader: `varying vec3 vN,vW; uniform vec3 uC1; void main(){ float l=abs(dot(normalize(vN),normalize(vec3(-.4,.5,-.8)))); vec3 c=mix(vec3(${dark}),vec3(${lit}),l*l*.95); gl_FragColor=vec4(c,1.); }` });
  g.add(new THREE.Mesh(merge(trunk), palmLit('.17,.085,.095', '.74,.40,.25')));
  g.add(new THREE.Mesh(merge(leaves), palmLit('.045,.115,.13', '.46,.50,.17')));

  // 摩天轮
  const wheel = new THREE.Group();
  const wr = 10;
  const wg = [];
  for (const z of [-0.6, 0.6]) {
    wg.push(new THREE.TorusGeometry(wr, 0.1, 6, 80).translate(0, 0, z), new THREE.TorusGeometry(wr * 0.62, 0.06, 6, 64).translate(0, 0, z));
    for (let i = 0; i < 18; i++) {
      const a = (i / 18) * TAU;
      wg.push(rod([0, 0, z], [Math.cos(a) * wr, Math.sin(a) * wr, z], 0.045, 4));
    }
  }
  wheel.add(new THREE.Mesh(merge(wg), basic('#6d3a5c')));
  const wl = new THREE.Mesh(merge(Array.from({ length: 90 }, (_, i) => place(new THREE.SphereGeometry(0.13, 6, 5), Math.cos((i / 90) * TAU) * wr, Math.sin((i / 90) * TAU) * wr, 0.75))), shader({ vertexShader: 'varying vec3 vP; void main(){ vP=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }', fragmentShader: 'uniform vec3 uC1,uC2,uC3; uniform float uBeat,uEnergy; varying vec3 vP; void main(){ float a=atan(vP.y,vP.x)/6.2832; float k=step(.5,fract(a*9.-uBeat*.25)); gl_FragColor=vec4(mix(uC3,uC2,k)*(1.4+uEnergy),1.); }' }));
  wheel.add(wl);
  const cab = Array.from({ length: 12 }, (_, i) => {
    const m = new THREE.Mesh(merge([new THREE.SphereGeometry(0.72, 12, 8, 0, TAU, 0, 1.6), cyl(0.72, 0.55, 0.7, 12, 0, -0.35, 0)]), basic(['#ff7a6a', '#ffd06a', '#6ad6d0', '#c98aff'][i % 4], 0.85));
    m.userData.a = (i / 12) * TAU;
    g.add(m);
    return m;
  });
  wheel.position.set(17, 9.6, -30);
  wheel.rotation.y = -0.35;
  g.add(wheel);
  g.add(new THREE.Mesh(merge([rod([13, -1.4, -28.6], [17, 9.6, -29.4], 0.22), rod([21, -1.4, -30.0], [17, 9.6, -29.4], 0.22), rod([13, -1.4, -30.6], [17, 9.6, -30.6], 0.22), rod([21, -1.4, -32], [17, 9.6, -30.6], 0.22)]), basic('#5c3252')));
  // 栈桥
  const pier = [box(26, 0.28, 3.4, 21, -0.4, -30)];
  for (let i = 0; i < 12; i++) pier.push(cyl(0.12, 0.12, 2.4, 6, 9 + i * 2.2, -1.4, -28.6));
  g.add(new THREE.Mesh(merge(pier), basic('#4e2c4a')));

  // 舞台拱架：冲浪板 + 灯串 + 音箱 + 遮阳伞
  g.add(new THREE.Mesh(merge([rod([-5.6, 0, -4.3], [-5.6, 4.7, -4.3], 0.09), rod([5.6, 0, -4.3], [5.6, 4.7, -4.3], 0.09), rod([-6.1, 4.6, -4.3], [6.1, 4.6, -4.3], 0.075), rod([-4.4, 0, 4.4], [-4.4, 4.2, 4.4], 0.07), rod([4.4, 0, 4.4], [4.4, 4.2, 4.4], 0.07)]), wood));
  const bulbs = [];
  const wire = [];
  const str = (a, b, sag, n) => {
    let prev = null;
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      const p = [0, 1, 2].map((k) => a[k] + (b[k] - a[k]) * t);
      p[1] -= Math.sin(t * Math.PI) * sag;
      if (prev) wire.push(rod(prev, p, 0.008, 4));
      if (i && i < n) bulbs.push(place(new THREE.SphereGeometry(0.06, 8, 6), p[0], p[1] - 0.09, p[2]));
      prev = p;
    }
  };
  str([-5.6, 4.5, -4.3], [0, 4.6, -4.3], 0.5, 11);
  str([0, 4.6, -4.3], [5.6, 4.5, -4.3], 0.5, 11);
  str([-5.6, 4.6, -4.3], [-4.4, 4.1, 4.4], 0.9, 14);
  str([5.6, 4.6, -4.3], [4.4, 4.1, 4.4], 0.9, 14);
  g.add(new THREE.Mesh(merge(wire), basic('#3a1d28')));
  const bulbMat = basic('#ffd9a0', 2);
  g.add(new THREE.Mesh(merge(bulbs), bulbMat));
  const lit = (c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.5 });
  const boards = [['#ff6a5a', '#fff2dc', -4.7], ['#2ec4b6', '#ffe08a', -4.05], ['#ffb703', '#ffffff', 4.2], ['#7b6cff', '#ffd0e8', 4.85]];
  for (const [a, b, x] of boards) {
    const s = new THREE.Shape();
    s.moveTo(0, -1.15);
    s.bezierCurveTo(0.42, -1.0, 0.36, 0.7, 0, 1.25);
    s.bezierCurveTo(-0.36, 0.7, -0.42, -1.0, 0, -1.15);
    const m = new THREE.Mesh(new THREE.ExtrudeGeometry(s, { depth: 0.05, bevelSize: 0.03, bevelThickness: 0.03, bevelSegments: 2 }), lit(a));
    m.position.set(x, 1.2, -4.6);
    m.rotation.set(-0.13, x > 0 ? -0.2 : 0.2, x > 0 ? -0.06 : 0.07);
    g.add(m);
    const s2 = new THREE.Mesh(new THREE.PlaneGeometry(0.09, 2.1), lit(b));
    s2.position.copy(m.position);
    s2.rotation.copy(m.rotation);
    s2.translateZ(0.09);
    g.add(s2);
  }
  const spk = [];
  for (const s of [-1, 1]) spk.push(box(0.95, 1.5, 0.75, s * 5.55, 0.75, -3.5, 0, -s * 0.35, 0));
  g.add(new THREE.Mesh(merge(spk), lit('#22202c')));
  const cone = [];
  for (const s of [-1, 1]) for (const [y, r] of [[0.42, 0.3], [1.05, 0.2]]) for (const k of [1, 0.55]) cone.push(place(new THREE.TorusGeometry(r * k, 0.02, 6, 28), s * 5.55 - s * 0.13, y, -3.14, 0, -s * 0.35, 0));
  g.add(new THREE.Mesh(merge(cone), shader({ vertexShader: 'void main(){ gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }', fragmentShader: 'uniform vec3 uC3; uniform float uPulse,uEnergy; void main(){ gl_FragColor=vec4(uC3*(.45+.9*uPulse*uEnergy),1.); }' })));
  for (const [x, z, c1] of [[-8.0, 5.2, '#ff6a5a'], [8.4, 5.6, '#2ec4b6'], [-11.5, 7.8, '#ffb703']]) {
    const um = new THREE.Group();
    for (let i = 0; i < 10; i++) um.add(new THREE.Mesh(new THREE.ConeGeometry(1.7, 0.75, 1, 1, true, (i / 10) * TAU, TAU / 10), new THREE.MeshStandardMaterial({ color: i % 2 ? '#fff4e2' : c1, side: THREE.DoubleSide, roughness: 0.8 })));
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 2.7, 8), wood);
    pole.position.y = -1.0;
    um.add(pole);
    um.position.set(x, 1.5, z);
    um.rotation.z = x > 0 ? -0.14 : 0.14;
    g.add(um);
  }
  // 沙滩观众
  const Rn = rand(31);
  const spots = [];
  while (spots.length < (q.low ? 60 : 170)) {
    const a = Math.PI * (0.08 + 0.84 * Rn());
    const r = 9 + Rn() * 6;
    spots.push([Math.cos(a) * r, -1.0, Math.sin(a) * r, -a - Math.PI / 2 + Math.PI]);
  }
  g.add(crowd(spots, 9));
  // 海鸥
  const gn = 9;
  const gulls = Array.from({ length: gn }, (_, i) => {
    const G = new THREE.BufferGeometry();
    G.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0.12, 0, 0, -0.12, 0.6, 0.12, 0, 0, 0, 0.12, 0, 0, -0.12, -0.6, 0.12, 0], 3));
    const m = new THREE.Mesh(G, new THREE.MeshBasicMaterial({ color: '#fff0e4', side: THREE.DoubleSide }));
    m.userData = { r: 14 + i * 2.4, h: 6 + (i % 4) * 1.5, p: i * 0.8, s: 0.12 + (i % 3) * 0.03 };
    g.add(m);
    return m;
  });
  g.add(floaters({ n: 110, kind: 'dust', size: 3, colors: ['#ffd9a0', '#ff9a7a'], speed: 0.12 }));

  const c = new THREE.Color();
  let rot = 0;
  return {
    group: g,
    floor,
    env: { bg: '#e07a60', fog: ['#e88a6a', 0.0], hemi: ['#ffc7b0', '#8a6a98', 0.86], key: ['#fff0dc', 1.85, [-3.6, 4.2, 4.2]], rimK: 0.62, rim: ['#ff9a4a', '#ff5f8a'], bloom: [0.20, 0.5, 1.05], grade: { lift: [0.012, 0.0, 0.016], gain: [0.98, 0.96, 0.96], sat: 1.1, vig: 0.26 } },
    setPattern() {},
    setText() {},
    burst(B, kind) {
      if (kind !== 'drop') return;
      for (const s of [-1, 1]) B.emit(90, () => ({ p: [s * 5.3, 0.4, -3.6], v: [-s * (1 + Math.random() * 3), 5 + Math.random() * 4.5, (Math.random() - 0.3) * 2.5], c: c.setHSL(Math.random(), 0.85, 0.62), life: 3 + Math.random() * 1.6, size: 0.15, type: 2, delay: Math.random() * 0.4 }));
    },
    update(dt, S) {
      rot += dt * 0.09;
      wheel.children.forEach((m) => (m.rotation.z = rot));
      cab.forEach((m) => {
        const a = m.userData.a + rot;
        m.position.set(Math.cos(a) * wr, Math.sin(a) * wr - 0.7, 0).applyAxisAngle(new THREE.Vector3(0, 1, 0), -0.35).add(wheel.position);
      });
      gulls.forEach((m) => {
        const u = m.userData;
        const a = U.uTime.value * u.s + u.p;
        m.position.set(Math.cos(a) * u.r - 3, u.h + Math.sin(a * 3) * 0.5, Math.sin(a) * u.r * 0.6 - 20);
        m.rotation.y = -a;
        const f = Math.sin(U.uTime.value * 7 + u.p * 5) * 0.28;
        m.geometry.attributes.position.setY(2, 0.1 + f);
        m.geometry.attributes.position.setY(5, 0.1 + f);
        m.geometry.attributes.position.needsUpdate = true;
      });
      bulbMat.color.set('#ffd9a0').multiplyScalar(1.5 + S.pulse * S.energy * 1.6);
    },
  };
}
