// 午夜天台：雨后积水、层叠天际线、霓虹招牌、空中车流
import * as THREE from 'three';
import { U, TAU, shader, merge, box, cyl, rod, place, truss, MirrorFloor, floaters, MATS, NOISE, rand, basic, MovingHead } from '../kit.js';

function neonTex(draw, w = 512, h = 256) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}
function sign(text, color, { vertical = false, w = 2, h = 1, frame = true, font = '900 150px "Smiley Sans","Microsoft YaHei",sans-serif', sub = '' } = {}) {
  const W = vertical ? 256 : 512;
  const H = Math.round((W * h) / w);
  return neonTex((g, a, b) => {
    g.lineJoin = 'round';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    const tube = (fn) => {
      for (const [lw, al, col, bl] of [[20, 0.22, color, 30], [9, 0.9, color, 14], [3.2, 1, '#fff', 0]]) {
        g.globalAlpha = al;
        g.strokeStyle = col;
        g.lineWidth = lw;
        g.shadowColor = color;
        g.shadowBlur = bl;
        fn();
      }
    };
    if (frame) tube(() => g.strokeRect(18, 18, a - 36, b - 36));
    const chars = vertical ? [...text] : [text];
    let fs = vertical ? Math.min(a * 0.62, (b * 0.86) / chars.length) : b * (sub ? 0.46 : 0.58);
    g.font = font.replace(/\d+px/, `${fs}px`);
    while (!vertical && g.measureText(text).width > a * 0.82) {
      fs *= 0.94;
      g.font = font.replace(/\d+px/, `${fs}px`);
    }
    chars.forEach((ch, i) => tube(() => g.strokeText(ch, a / 2, vertical ? b / 2 + (i - (chars.length - 1) / 2) * fs * 1.04 : b * (sub ? 0.42 : 0.53))));
    if (sub) {
      g.font = `700 ${b * 0.15}px "Segoe UI",sans-serif`;
      tube(() => g.strokeText(sub, a / 2, b * 0.78));
    }
  }, W, H);
}

const neonMat = (tex, seed) => shader({
  transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
  uniforms: { uT: { value: tex }, uS: { value: seed } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
  fragmentShader: 'uniform sampler2D uT; uniform float uS,uTime,uPulse,uEnergy; varying vec2 vUv; void main(){ vec4 t=texture2D(uT,vUv); float n=fract(sin(floor(uTime*14.)*12.9+uS*78.2)*43758.5); float fl=(uS>.8&&n>.86)?.35:1.; gl_FragColor=vec4(t.rgb*t.a*(1.15+.75*uPulse*uEnergy)*fl,1.); }',
});

export function rooftop(q) {
  const g = new THREE.Group();
  const floor = new MirrorFloor({
    geo: new THREE.PlaneGeometry(22, 15).rotateX(-Math.PI / 2).translate(0, 0, -0.6),
    enabled: q.reflect,
    strength: 1.2,
    surface: /* glsl */ `
      vec2 t=p*.62; vec2 id=floor(t); vec2 f=abs(fract(t)-.5); float seam=smoothstep(.487,.5,max(f.x,f.y));
      float n=fbm(p*1.9), m=fbm(p*.42+3.); float wet=smoothstep(.40,.56,m+(n-.5)*.16);
      vec3 con=mix(vec3(.040,.042,.058),vec3(.075,.074,.092),n)*(.82+.3*h21(id)); con*=1.-seam*.7;
      base=mix(con,vec3(.008,.009,.016),wet); rough=mix(.72,.03,wet); refl=mix(.20,1.05,wet);
      vec2 rp=vec2(0.); for(int i=0;i<3;i++){ float fi=float(i); vec2 c=p*1.7+fi*11.3; vec2 ci=floor(c); vec2 q2=fract(c)-.5-(h22(ci)-.5)*.5; float tt=fract(uTime*(.5+.3*fi)+h21(ci+fi)); float d=length(q2); float w=sin((d-tt*.5)*48.)*smoothstep(.06,.0,abs(d-tt*.5))*(1.-tt); rp+=normalize(q2+1e-4)*w; }
      nrm=(vec2(vn(p*7.+uTime*.4),vn(p*7.+5.-uTime*.3))-.5)*.010*wet+rp*.011*wet;
      float pad=max(abs(p.x)-3.6,abs(p.y+.35)-2.35); float edge=ln(pad,.03)+ln(pad-.12,.012); float dash=step(.5,fract((p.x+p.y)*1.1-uBeat*.5));
      emi=mix(uC1,uC2,.5+.5*sin(p.x*.6+uTime*.4))*edge*(.75+1.1*uPulse*uEnergy)+uC3*ln(pad-.32,.03)*dash*.5*uEnergy;`,
  }).addTo(g);

  // 女儿墙、栏杆、设备
  const con = new THREE.MeshStandardMaterial({ color: '#3a3b4c', roughness: 0.9 });
  const wall = [box(22, 0.62, 0.3, 0, 0.31, -8.1), box(0.3, 0.62, 15, -11, 0.31, -0.6), box(0.3, 0.62, 15, 11, 0.31, -0.6), box(22, 10, 15, 0, -5.02, -0.6)];
  g.add(new THREE.Mesh(merge(wall), con));
  const rail = [];
  for (const y of [0.95, 1.25]) rail.push(rod([-11, y, -8.1], [11, y, -8.1], 0.022), rod([-11, y, -8.1], [-11, y, 6.9], 0.022), rod([11, y, -8.1], [11, y, 6.9], 0.022));
  for (let x = -11; x <= 11; x += 1.1) rail.push(rod([x, 0.6, -8.1], [x, 1.28, -8.1], 0.02));
  for (let z = -8; z <= 7; z += 1.1) rail.push(rod([-11, 0.6, z], [-11, 1.28, z], 0.02), rod([11, 0.6, z], [11, 1.28, z], 0.02));
  g.add(new THREE.Mesh(merge(rail), MATS.metal));
  // 空调外机、管道、水塔、楼梯间
  const eq = [];
  for (const [x, z, r] of [[-8.6, -6.6, 0], [-7.1, -6.7, 0], [8.8, -5.2, 1.2]]) {
    eq.push(box(1.2, 0.95, 0.62, x, 0.55, z, 0, r, 0), box(1.3, 0.1, 0.7, x, 0.06, z, 0, r, 0));
    const fan = new THREE.TorusGeometry(0.34, 0.035, 6, 24);
    eq.push(place(fan, x + Math.sin(r) * 0.33, 0.55, z + Math.cos(r) * 0.33, 0, r, 0));
  }
  eq.push(box(3.0, 3.1, 2.4, 8.9, 1.55, -7.0), box(3.3, 0.16, 2.7, 8.9, 3.15, -7.0));
  for (let i = 0; i < 3; i++) eq.push(cyl(0.09, 0.09, 6, 10, -5.2 + i * 0.26, 0.12, -7.6, 0, 0, Math.PI / 2));
  g.add(new THREE.Mesh(merge(eq), new THREE.MeshStandardMaterial({ color: '#585b70', roughness: 0.55, metalness: 0.45 })));
  const tank = [cyl(1.25, 1.25, 2.0, 24, -9.0, 3.9, -7.0), place(new THREE.ConeGeometry(1.42, 0.8, 24), -9.0, 5.3, -7.0)];
  for (const [a, b] of [[-0.9, -0.9], [0.9, -0.9], [-0.9, 0.9], [0.9, 0.9]]) tank.push(rod([-9 + a, 0, -7 + b], [-9 + a * 0.85, 3, -7 + b * 0.85], 0.07));
  tank.push(rod([-9.9, 0.4, -6.1], [-8.1, 2.6, -6.1], 0.035), rod([-8.1, 0.4, -6.1], [-9.9, 2.6, -6.1], 0.035));
  g.add(new THREE.Mesh(merge(tank), new THREE.MeshStandardMaterial({ color: '#6a4a44', roughness: 0.85 })));

  // 灯架与音箱
  g.add(new THREE.Mesh(merge([truss([-5.4, 0, -5.0], [-5.4, 5.3, -5.0], 0.3), truss([5.4, 0, -5.0], [5.4, 5.3, -5.0], 0.3), truss([-5.4, 5.3, -5.0], [5.4, 5.3, -5.0], 0.3), rod([-1.9, 5.2, -5.1], [-1.9, 4.8, -5.1], 0.02), rod([1.9, 5.2, -5.1], [1.9, 4.8, -5.1], 0.02)]), MATS.metal));
  const spk = [];
  for (const s of [-1, 1]) for (let i = 0; i < 3; i++) spk.push(box(1.0, 0.92, 0.8, s * 6.6, 0.46 + i * 0.95, -4.9, 0, -s * 0.25, 0));
  g.add(new THREE.Mesh(merge(spk), MATS.black));
  const cones = [];
  for (const s of [-1, 1]) for (let i = 0; i < 3; i++) for (const r of [0.33, 0.2]) cones.push(place(new THREE.TorusGeometry(r, 0.022, 6, 32), s * 6.6 - s * 0.1, 0.46 + i * 0.95, -4.48, 0, -s * 0.25, 0));
  const coneMesh = new THREE.Mesh(merge(cones), shader({ vertexShader: 'varying vec3 vP; void main(){ vP=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }', fragmentShader: 'uniform vec3 uC1,uC2; uniform float uPulse,uEnergy; varying vec3 vP; void main(){ gl_FragColor=vec4(mix(uC1,uC2,step(0.,vP.x))*(.35+2.2*uPulse*uEnergy),1.); }' }));
  g.add(coneMesh);
  const heads = [-4.6, -2.3, 0, 2.3, 4.6].map((x, i) => {
    const h = new MovingHead({ pos: [x, 5.08, -4.8], idx: i, len: 9, spread: 0.8 });
    g.add(h.root);
    return h;
  });

  // 霓虹招牌
  const S = (tex, w, h, x, y, z, ry, seed) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), neonMat(tex, seed));
    m.position.set(x, y, z);
    m.rotation.y = ry;
    g.add(m);
    const b = new THREE.Mesh(new THREE.PlaneGeometry(w * 1.02, h * 1.02), new THREE.MeshBasicMaterial({ color: '#08080f', side: THREE.DoubleSide }));
    b.position.copy(m.position);
    b.rotation.y = ry;
    b.translateZ(-0.06);
    g.add(b);
  };
  S(sign('不夜城', '#ff3f8e', { w: 5.2, h: 2.1, sub: 'ALL NIGHT DANCE' }), 4.4, 1.78, 0, 3.95, -5.15, 0, 0.3);
  S(sign('星律舞厅', '#37e4ff', { vertical: true, w: 1.1, h: 4 }), 1.1, 4.0, 7.15, 5.1, -5.7, -0.25, 0.9);
  S(sign('营业中', '#ffcf4a', { w: 1.9, h: 0.8 }), 1.9, 0.8, 8.3, 2.3, -5.75, -0.1, 0.5);
  S(sign('夜航', '#a071ff', { vertical: true, w: 0.95, h: 2.1 }), 0.95, 2.1, -7.2, 4.0, -5.6, 0.3, 0.2);
  S(sign('面', '#ff8a3a', { w: 1.15, h: 1.15 }), 1.15, 1.15, -7.2, 2.15, -5.6, 0.3, 0.95);

  // 天际线：实例化楼体 + 着色器窗户
  const Rn = rand(77);
  const N = q.low ? 170 : 360;
  const bg = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0);
  const im = new THREE.InstancedMesh(bg, shader({
    vertexShader: /* glsl */ `varying vec3 vP,vN,vS; flat varying float vId; varying float vD; void main(){ vec3 sc=vec3(length(instanceMatrix[0].xyz),length(instanceMatrix[1].xyz),length(instanceMatrix[2].xyz)); vS=sc; vP=position*sc; vN=normal; vId=fract(sin(dot(instanceMatrix[3].xz,vec2(12.98,78.23)))*43758.5); vec4 m=viewMatrix*modelMatrix*instanceMatrix*vec4(position,1.); vD=-m.z; gl_Position=projectionMatrix*m; }`,
    fragmentShader: /* glsl */ `uniform float uTime,uPulse,uEnergy,uBeat; uniform vec3 uC1,uC2,uC3; varying vec3 vP,vN,vS; flat varying float vId; varying float vD; ${NOISE}
      void main(){ vec3 col=vec3(.020,.022,.046)*(1.+vN.x*.35); if(abs(vN.y)<.5){ vec2 u=abs(vN.x)>.5?vP.zy:vP.xy; vec2 sz=vId<.4?vec2(.50,.66):vec2(.74,.52); vec2 id=floor(u/sz); vec2 f=fract(u/sz); float lit=step(.60,h21(id+vId*91.)); float w=step(.18,f.x)*step(f.x,.82)*step(.22,f.y)*step(f.y,.78); vec3 wc=mix(vec3(1.,.74,.42),vec3(.62,.82,1.),step(.62,h21(id*1.7+vId))); wc*=.35+.75*h21(id+7.); float blink=step(.985,h21(id+floor(uTime*.5))); col+=wc*w*max(lit,blink)*.85*step(u.y,vS.y-.8);
        float ed=step(vS.y-.35,vP.y); col+=mix(uC1,uC2,vId)*ed*step(.45,vId)*(.7+1.1*uPulse*uEnergy); float st=step(.86,vId)*smoothstep(.12,.0,abs(abs(u.x)-min(vS.x,vS.z)*.42)); col+=mix(uC2,uC1,vId*3.-2.5)*st*(.5+.5*step(.5,fract(vP.y*.12-uBeat*.25)))*1.3; }
        vec3 fog=mix(vec3(.115,.050,.165),vec3(.045,.050,.135),clamp(vP.y/26.,0.,1.)); col=mix(col,fog,1.-exp(-pow(vD/85.,1.6))); gl_FragColor=vec4(col,1.); }`,
  }), N);
  const m4 = new THREE.Matrix4();
  for (let i = 0; i < N; i++) {
    const a = -Math.PI * 0.5 + (Rn() - 0.5) * Math.PI * 1.75;
    const d = 33 + Rn() ** 1.25 * 95;
    const w = 4.5 + Rn() * 6.5;
    const h = 7 + Rn() * 9 + (d > 55 ? Rn() * 15 : 0) + (Rn() > 0.94 ? 16 : 0);
    m4.makeScale(w, h + 8, 4.5 + Rn() * 6);
    m4.setPosition(Math.cos(a) * d, -14, Math.sin(a) * d);
    im.setMatrixAt(i, m4);
  }
  im.frustumCulled = false;
  g.add(im);
  // 夜空：城市光污染 + 月亮 + 云
  const sky = new THREE.Mesh(new THREE.SphereGeometry(110, 40, 24), shader({
    side: THREE.BackSide, depthWrite: false,
    vertexShader: 'varying vec3 vP; void main(){ vP=normalize(position); gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: /* glsl */ `uniform float uTime; varying vec3 vP; ${NOISE}
      void main(){ float e=vP.y; vec3 c=mix(vec3(.17,.065,.20),vec3(.030,.036,.115),smoothstep(-.05,.35,e)); c=mix(c,vec3(.010,.014,.048),smoothstep(.3,.9,e)); vec2 u=vP.xz/(abs(e)+.22); float cl=fbm(u*1.3+uTime*.012); c+=mix(vec3(.20,.07,.19),vec3(.07,.06,.17),smoothstep(0.,.5,e))*smoothstep(.45,.85,cl)*.75;
      vec3 M=normalize(vec3(-.36,.235,-1.)); float d=distance(vP,M); vec3 mo=vec3(1.,.95,.86)*(1.05-.35*fbm((vP-M).xy*26.)); c=mix(c,mo*1.15,smoothstep(.088,.084,d)); c+=vec3(.5,.42,.6)*exp(-d*7.)*.42; vec2 s=vP.xy*110.; float st=step(.993,h21(floor(s)))*smoothstep(.4,.1,length(fract(s)-.5))*smoothstep(.2,.6,e); c+=st*.8; gl_FragColor=vec4(c,1.); }`,
  }));
  g.add(sky);
  // 空中车流
  const nc = 90;
  const carG = new THREE.InstancedBufferGeometry();
  carG.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0]), 3));
  carG.setIndex([0, 1, 2, 0, 2, 3]);
  const cd = new Float32Array(nc * 4);
  for (let i = 0; i < nc; i++) cd.set([Rn(), Math.floor(Rn() * 4), Rn(), Rn()], i * 4);
  carG.setAttribute('aD', new THREE.InstancedBufferAttribute(cd, 4));
  carG.instanceCount = nc;
  const cars = new THREE.Mesh(carG, shader({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: 'attribute vec4 aD; uniform float uTime; varying vec2 vU; varying float vK; void main(){ vU=position.xy; vK=mod(aD.y,2.); float dir=vK<.5?1.:-1.; float x=(fract(aD.x+uTime*(.010+.006*aD.z))-.5)*150.*dir; vec3 w=vec3(x,2.4+aD.y*2.6+aD.w*.7,-32.-aD.y*9.); vec4 m=viewMatrix*vec4(w,1.); m.xy+=position.xy*vec2(1.7,.34); gl_Position=projectionMatrix*m; }',
    fragmentShader: 'varying vec2 vU; varying float vK; void main(){ float a=smoothstep(.5,0.,length(vU*vec2(1.,1.))); gl_FragColor=vec4((vK<.5?vec3(1.,.25,.22):vec3(1.,.93,.78))*a*a*1.6,1.); }',
  }));
  cars.frustumCulled = false;
  g.add(cars);
  // 彩灯串
  const bulbs = [];
  const wire = [];
  for (const [a, b, sag] of [[[-5.4, 4.7, -5], [-11, 3.4, 3], 1.0], [[5.4, 4.7, -5], [11, 3.4, 3], 1.0], [[-5.4, 4.7, -5], [-9, 3.0, -6], 0.5], [[-11, 3.6, 0], [-2, 5.6, 6.5], 1.1], [[11, 3.6, 0], [2, 5.6, 6.5], 1.1]]) {
    let prev = null;
    for (let i = 0; i <= 14; i++) {
      const t = i / 14;
      const p = [0, 1, 2].map((k) => a[k] + (b[k] - a[k]) * t);
      p[1] -= Math.sin(t * Math.PI) * sag;
      if (prev) wire.push(rod(prev, p, 0.008, 4));
      if (i && i < 14) bulbs.push(place(new THREE.SphereGeometry(0.055, 8, 6), p[0], p[1] - 0.09, p[2]));
      prev = p;
    }
  }
  for (const x of [-11, 11]) wire.push(rod([x, 0, 0], [x, 3.7, 0], 0.04), rod([x, 0, 3], [x, 3.5, 3], 0.04));
  g.add(new THREE.Mesh(merge(wire), MATS.black));
  const bulbMat = basic('#ffc37a', 2.2);
  g.add(new THREE.Mesh(merge(bulbs), bulbMat));
  // 细雨
  const rn = q.low ? 400 : 1100;
  const rp = new Float32Array(rn * 6);
  for (let i = 0; i < rn; i++) {
    const x = (Rn() - 0.5) * 26;
    const y = Rn() * 11;
    const z = (Rn() - 0.5) * 20 - 2;
    rp.set([x, y, z, x + 0.02, y + 0.42, z], i * 6);
  }
  const rg = new THREE.BufferGeometry();
  rg.setAttribute('position', new THREE.BufferAttribute(rp, 3));
  const rain = new THREE.LineSegments(rg, shader({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uA: { value: 0.2 } }, vertexShader: 'uniform float uTime; void main(){ vec3 p=position; float s=fract(sin(floor(p.x*50.)*7.13+floor(p.z*50.)*3.7)*437.5); float o=mod(uTime*(8.+s*3.),11.); float b=p.y; p.y=b-o; if(p.y<0.) p.y+=11.; gl_Position=projectionMatrix*viewMatrix*vec4(p,1.); }', fragmentShader: 'uniform float uA; void main(){ gl_FragColor=vec4(vec3(.55,.66,.95)*uA,1.); }' }));
  rain.frustumCulled = false;
  rain.layers.set(1);
  g.add(rain);
  g.add(floaters({ n: 90, kind: 'dust', size: 3 }));

  const c = new THREE.Color();
  return {
    group: g,
    floor,
    env: { bg: '#0a0a20', fog: ['#1a1034', 0.006], hemi: ['#96a0ff', '#4a2050', 0.8], key: ['#ffe9dc', 1.7, [-2.4, 5, 5]], rimK: 1.05, bloom: [0.42, 0.58, 1.0], grade: { lift: [0.010, 0.002, 0.022], gain: [1.03, 0.99, 1.06], sat: 1.12, vig: 0.4 } },
    setPattern() {},
    setText() {},
    burst(B, kind) {
      if (kind !== 'drop') return;
      for (const x of [-5.4, 5.4]) B.emit(110, () => ({ p: [x, 4.9, -4.8], v: [(Math.random() - 0.5) * 2.4, 1 + Math.random() * 1.6, 0.6 + Math.random() * 1.6], c: c.setHSL(0.08 + Math.random() * 0.06, 0.95, 0.66), life: 1 + Math.random() * 0.9, size: 0.12, type: 3, delay: Math.random() * 1.2 }));
    },
    update(dt, St) {
      const { beat, energy: E, pulse, fever } = St;
      for (const h of heads) {
        const ph = beat * Math.PI * 0.25;
        c.copy(h.idx % 2 ? U.uC1.value : U.uC2.value);
        h.set(c, (0.12 + E * 0.6 + pulse * E * 0.5) * (1 + fever * 0.6), -0.28 + 0.25 * Math.sin(ph + h.idx), Math.sin(ph * 0.7 + h.idx * 1.3) * 0.5);
      }
      bulbMat.color.set('#ffc37a').multiplyScalar(1.4 + pulse * E * 1.6);
    },
  };
}
