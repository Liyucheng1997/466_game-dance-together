// 月下云阙：巨月、水面莲台、飞檐亭阁、孔明灯、梅树落英、水墨远山
import * as THREE from 'three';
import { U, TAU, shader, merge, box, cyl, rod, place, MirrorFloor, floaters, MATS, NOISE, rand, basic, glowSprite } from '../kit.js';

export function moon(q) {
  const g = new THREE.Group();
  const lacq = new THREE.MeshStandardMaterial({ color: '#9c1f2e', roughness: 0.42, metalness: 0.1 });
  const dark = new THREE.MeshStandardMaterial({ color: '#23222e', roughness: 0.55, metalness: 0.2 });
  const gold = new THREE.MeshStandardMaterial({ color: '#e8b04a', roughness: 0.3, metalness: 0.85, emissive: '#6a3a08', emissiveIntensity: 0.6 });
  const stone = new THREE.MeshStandardMaterial({ color: '#8b8fa8', roughness: 0.78 });

  // 圆形玉石舞台 + 四周水面（同一平面镜）
  const floor = new MirrorFloor({
    geo: new THREE.PlaneGeometry(150, 150).rotateX(-Math.PI / 2).translate(0, 0, -30),
    enabled: q.reflect,
    strength: 1,
    y: 0,
    surface: /* glsl */ `
      float r=length(p),a=atan(p.y,p.x); 
      if(r<5.6){ // 白玉盘：同心回纹
        float ring=floor(r/1.4); float seg=8.+ring*8.; float sa=fract(a/6.2832*seg+ring*.5); float seam=smoothstep(.475,.5,abs(sa-.5))+smoothstep(.475,.5,abs(fract(r/1.4)-.5)); float n=fbm(p*2.+ring*7.); float vein=smoothstep(.035,.0,abs(n-.5));
        base=mix(vec3(.13,.145,.235),vec3(.225,.24,.345),n)*(.9+.2*h21(vec2(ring,floor(a/6.2832*seg)))); base+=vein*vec3(.08,.09,.12); base*=1.-.6*clamp(seam,0.,1.); rough=.30+.2*n; refl=.36;
        float pet=0.; for(int k=0;k<3;k++){ float fk=float(k); float nn=8.; float aa=abs(mod(a+fk*.1309*3.,6.2832/nn)-3.1416/nn); float rr=r/(1.25+fk*.62); float e=rr-(.62+.38*cos(aa*nn*.5+3.1416*.0)*1.)*1.; pet+=ln(e,.018); }
        emi=uC3*pet*(.35+.8*uPulse*uEnergy)+uC3*(ln(r-5.35,.03)*1.1+ln(r-5.0,.012)*.6)+mix(uC1,uC2,.5+.5*sin(a*3.+uTime*.5))*exp(-abs(r-fract(uBeat*.25)*6.5)*3.5)*.30*uEnergy;
      } else { // 水面
        vec2 w=vec2(vn(p*1.3+uTime*.35),vn(p*1.3+7.-uTime*.3))-.5; w+=.5*(vec2(vn(p*4.+uTime*.8),vn(p*4.+3.-uTime*.7))-.5); float dd=r-5.6; float rp=sin(dd*7.-uTime*4.-uBeat*0.)*exp(-dd*.55)*.35; w+=normalize(p)*rp; nrm=w*.020; base=vec3(.012,.026,.060); rough=.02; refl=1.15;
        float sp=step(.996,h21(floor(p*vec2(3.,7.))+floor(uTime*3.))); emi=vec3(.7,.8,1.)*sp*.25*exp(-abs(p.x)*.09); emi+=uC3*exp(-dd*5.)*.20;
      }`,
  }).addTo(g);
  g.add(new THREE.Mesh(merge([new THREE.CylinderGeometry(5.72, 5.95, 0.36, 96, 1, true).translate(0, -0.17, 0)]), stone));

  // 天空 + 巨月 + 云海
  const Mdir = 'normalize(vec3(.0,.205,-1.))';
  g.add(new THREE.Mesh(new THREE.SphereGeometry(140, 48, 28), shader({
    side: THREE.BackSide, depthWrite: false,
    vertexShader: 'varying vec3 vP; void main(){ vP=normalize(position); gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: /* glsl */ `uniform float uTime,uPulse,uEnergy; varying vec3 vP; ${NOISE}
      void main(){ vec3 d=normalize(vP); float e=d.y; vec3 c=mix(vec3(.17,.20,.42),vec3(.052,.066,.20),smoothstep(-.02,.42,e)); c=mix(c,vec3(.016,.020,.075),smoothstep(.35,.95,e)); vec3 M=${Mdir}; float r=distance(d,M);
        vec3 t=(d-M)*1.5; float cr=fbm(t.xy*13.+3.); float cr2=fbm(t.xy*34.); vec3 mo=mix(vec3(1.,.93,.78),vec3(.80,.72,.66),smoothstep(.42,.68,cr)*.75+.18*cr2); mo*=.98-.2*smoothstep(.07,.158,r); c=mix(c,mo*.97,smoothstep(.161,.158,r)); c+=step(.158,r)*vec3(1.,.82,.56)*(exp(-max(r-.159,0.)*11.)*.30+exp(-max(r-.159,0.)*3.)*.13);
        vec2 u=vec2(atan(d.x,-d.z)*2.1,e*6.5); float cl=fbm(u*vec2(.9,2.3)+vec2(uTime*.012,0.)); float b=smoothstep(.46,.72,cl)*smoothstep(.75,.12,e)*smoothstep(-.03,.05,e); float ed=smoothstep(.46,.56,cl)*smoothstep(.70,.56,cl); vec3 cc=mix(vec3(.12,.14,.32),vec3(.98,.78,.62),ed*.75*exp(-r*1.8)+.05); c=mix(c,cc,b*.72);
        vec2 s=d.xy*120.; float st=step(.990,h21(floor(s)))*smoothstep(.42,.05,length(fract(s)-.5)); c+=st*vec3(.85,.9,1.)*(.45+.4*sin(uTime*1.5+h21(floor(s)+2.)*40.))*smoothstep(.26,.5,r)*smoothstep(.05,.3,e); gl_FragColor=vec4(c,1.); }`,
  })));
  // 水墨远山：三层，底部化入雾
  for (let l = 0; l < 4; l++) {
    const z = -88 + l * 17;
    const W = 190;
    const Rn = rand(40 + l * 7);
    const P = Array.from({ length: 6 }, () => [Rn() * 6, 1 + Rn() * 2]);
    const seg = 200;
    const V = [];
    const uv = [];
    const I = [];
    for (let i = 0; i <= seg; i++) {
      const t = i / seg;
      let h = 0;
      P.forEach(([p, a], k) => (h += (a / (k + 1)) * Math.abs(Math.sin(t * (3 + k * 5.3) * 2 + p))));
      const side = Math.min(1, Math.abs(t - 0.5) * 3.2 + 0.18);
      h = (2 + h * 5.2) * side * (1.25 - l * 0.22);
      V.push((t - 0.5) * W, 0, 0, (t - 0.5) * W, h, 0);
      uv.push(t, 0, t, h);
      if (i < seg) I.push(i * 2, i * 2 + 2, i * 2 + 1, i * 2 + 1, i * 2 + 2, i * 2 + 3);
    }
    const mg = new THREE.BufferGeometry();
    mg.setAttribute('position', new THREE.Float32BufferAttribute(V, 3));
    mg.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    mg.setIndex(I);
    const m = new THREE.Mesh(mg, shader({ transparent: true, depthWrite: false, uniforms: { uL: { value: l / 3 } }, vertexShader: 'varying vec3 vP; varying vec2 vU; void main(){ vP=position; vU=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }', fragmentShader: `uniform float uL,uTime; varying vec3 vP; varying vec2 vU; ${NOISE} void main(){ float n=fbm(vP.xy*vec2(.22,.5)+uL*9.); vec3 c=mix(vec3(.165,.20,.40),vec3(.045,.060,.155),uL); c*=.80+.45*n; float a=smoothstep(.2,5.5+n*3.,vP.y+n*2.-uL*.5); gl_FragColor=vec4(c,a*.97); }` }));
    m.position.set((l % 2 ? 6 : -9), -0.4, z);
    m.renderOrder = -5 + l;
    g.add(m);
  }

  // 飞檐：参数化歇山顶
  const roofGeo = (w, d, h, lift, over) => {
    const n = 26;
    const V = [];
    const I = [];
    for (let s = 0; s < 4; s++) {
      const base = V.length / 3;
      for (let j = 0; j <= 12; j++) {
        const t = j / 12; // 0 檐口 → 1 屋脊
        const cur = Math.pow(t, 1.75);
        for (let i = 0; i <= n; i++) {
          const u = (i / n) * 2 - 1;
          const hw = (w / 2 + over) * (1 - t) + w * 0.2 * t;
          const hd = (d / 2 + over) * (1 - t) + 0.03 * t;
          const cor = Math.pow(Math.abs(u), 5) * (1 - t) ** 1.6;
          let x;
          let z;
          if (s % 2 === 0) {
            x = u * hw * (1 + cor * 0.07);
            z = hd * (1 + cor * 0.07);
          } else {
            x = hw * (1 + cor * 0.07);
            z = u * hd * (1 + cor * 0.07);
          }
          if (s >= 2) {
            x = -x;
            z = -z;
          }
          const rib = Math.abs(Math.sin(i * Math.PI * 0.5)) * 0.03;
          V.push(x, h * cur + lift * cor + rib, z);
        }
      }
      for (let j = 0; j < 12; j++) for (let i = 0; i < n; i++) {
        const a = base + j * (n + 1) + i;
        const flip = s % 2 === 0;
        const f = [a, a + 1, a + n + 1, a + 1, a + n + 2, a + n + 1];
        I.push(...(flip ? f : [f[0], f[2], f[1], f[3], f[5], f[4]]));
      }
    }
    const G = new THREE.BufferGeometry();
    G.setAttribute('position', new THREE.Float32BufferAttribute(V, 3));
    G.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array((V.length / 3) * 2), 2));
    G.setIndex(I);
    G.computeVertexNormals();
    return G;
  };
  const tile = new THREE.MeshStandardMaterial({ color: '#27435a', roughness: 0.42, metalness: 0.25, side: THREE.DoubleSide });
  const lampMat = shader({ uniforms: { uK: { value: 1 } }, vertexShader: 'varying vec3 vN,vV; varying float vY; void main(){ vN=normalize(normalMatrix*normal); vec4 m=modelViewMatrix*vec4(position,1.); vV=normalize(-m.xyz); vY=normal.y; gl_Position=projectionMatrix*m; }', fragmentShader: 'uniform float uK; varying vec3 vN,vV; varying float vY; void main(){ float f=clamp(dot(normalize(vN),vV),0.,1.); float a=atan(vN.x,vN.z); vec3 c=mix(vec3(.72,.10,.05),vec3(1.,.66,.26)*1.25,pow(f,1.3)); c*=.82+.18*cos(a*9.); c=mix(c,vec3(.95,.70,.25)*.7,smoothstep(.86,.93,abs(vY))); gl_FragColor=vec4(c*uK,1.); }' });
  const lampG = [];
  const winMat = shader({ side: THREE.DoubleSide, vertexShader: 'varying vec2 vU; void main(){ vU=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }', fragmentShader: 'uniform float uPulse,uEnergy; varying vec2 vU; void main(){ vec2 g=abs(fract(vU*vec2(6.,5.))-.5); float l=step(.43,max(g.x,g.y)); float d=step(.47,max(abs(vU.x-.5),abs(vU.y-.5))); vec3 c=mix(vec3(1.,.62,.26)*(1.15+.45*uPulse*uEnergy)*(1.15-.6*length(vU-.5)),vec3(.20,.04,.05),max(l,d)); gl_FragColor=vec4(c,1.); }' });
  const pavilion = (x, z, ry, sc, floors = 2) => {
    const G = new THREE.Group();
    const col = [];
    const gd = [];
    const st = [box(6.4, 0.5, 4.6, 0, 0.25, 0), box(6.9, 0.22, 5.1, 0, 0.02, 0)];
    let y = 0.5;
    for (let f = 0; f < floors; f++) {
      const k = 1 - f * 0.22;
      const w = 5.4 * k;
      const d = 3.6 * k;
      const H = 2.5 * (1 - f * 0.12);
      for (const cx of [-0.5, -0.18, 0.18, 0.5]) for (const cz of [-0.5, 0.5]) col.push(cyl(0.11, 0.12, H, 10, cx * w, y + H / 2, cz * d));
      col.push(box(w + 0.2, 0.2, 0.14, 0, y + H - 0.12, d / 2), box(w + 0.2, 0.2, 0.14, 0, y + H - 0.12, -d / 2), box(0.14, 0.2, d, w / 2, y + H - 0.12, 0), box(0.14, 0.2, d, -w / 2, y + H - 0.12, 0));
      for (let i = 0; i < 9; i++) gd.push(box(0.12, 0.16, 0.34, (-0.5 + i / 8) * w, y + H + 0.06, d / 2 + 0.12));
      for (const [px, pw] of [[0, 0.34], [-0.34, 0.3], [0.34, 0.3]]) {
        const pn = new THREE.Mesh(new THREE.PlaneGeometry(pw * w, H - 0.42), winMat);
        pn.position.set(px * w, y + (H - 0.42) / 2, d / 2 - 0.12);
        G.add(pn);
      }
      const rail = [];
      for (let i = 0; i <= 14; i++) rail.push(rod([(-0.5 + i / 14) * w, y, d / 2 + 0.32], [(-0.5 + i / 14) * w, y + 0.5, d / 2 + 0.32], 0.02, 4));
      rail.push(rod([-w / 2, y + 0.5, d / 2 + 0.32], [w / 2, y + 0.5, d / 2 + 0.32], 0.035));
      col.push(...rail);
      const rf = new THREE.Mesh(roofGeo(w, d, f === floors - 1 ? 1.9 : 1.05, 0.75, 1.0), tile);
      rf.position.y = y + H + 0.06;
      G.add(rf);
      if (f === floors - 1) {
        gd.push(box(w * 0.42, 0.14, 0.14, 0, y + H + 1.98, 0), place(new THREE.SphereGeometry(0.17, 10, 8), 0, y + H + 2.2, 0), place(new THREE.ConeGeometry(0.1, 0.5, 8), 0, y + H + 2.5, 0));
        for (const s of [-1, 1]) gd.push(place(new THREE.TorusGeometry(0.2, 0.05, 6, 14, Math.PI * 1.3), s * w * 0.21, y + H + 2.12, 0, 0, s > 0 ? 0 : Math.PI, 0));
      }
      for (const s of [-1, 1]) lampG.push(place(new THREE.SphereGeometry(0.2, 12, 10), 0, 0, 0, 0, 0, 0, 1, 0.86, 1).applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(s * (w / 2 + 0.55), y + H - 0.5, d / 2 + 0.7).applyAxisAngle(new THREE.Vector3(0, 1, 0), ry).multiplyScalar(sc).add(new THREE.Vector3(x, 0, z)), new THREE.Quaternion(), new THREE.Vector3(sc, sc, sc))));
      y += H + 0.95;
    }
    G.add(new THREE.Mesh(merge(col), lacq), new THREE.Mesh(merge(gd), gold), new THREE.Mesh(merge(st), stone));
    G.position.set(x, 0, z);
    G.rotation.y = ry;
    G.scale.setScalar(sc);
    g.add(G);
  };
  pavilion(-12.2, -13, 0.5, 1.12, 2);
  pavilion(12.6, -14.5, -0.52, 1.2, 3);
  pavilion(-25, -31, 0.4, 1.3, 1);
  pavilion(27, -35, -0.4, 1.4, 2);

  // 拱桥
  const br = [];
  for (const s of [-1, 1]) {
    for (let i = 0; i < 16; i++) {
      const t0 = i / 16;
      const x = s * (6.2 + t0 * 5.2);
      const z = -5.4 - t0 * 5.6;
      const y = 0.15 + Math.sin(t0 * Math.PI) * 1.1;
      br.push(box(0.62, 0.16, 1.7, x, y, z, 0, s * 0.82, 0));
      if (i % 2 === 0) for (const k of [-0.8, 0.8]) br.push(cyl(0.055, 0.065, 0.62, 8, x + Math.sin(s * 0.82) * k, y + 0.36, z + Math.cos(s * 0.82) * k), place(new THREE.SphereGeometry(0.085, 8, 6), x + Math.sin(s * 0.82) * k, y + 0.72, z + Math.cos(s * 0.82) * k));
    }
  }
  g.add(new THREE.Mesh(merge(br), stone));

  // 舞台前的立灯与环形月门
  const gate = [new THREE.TorusGeometry(3.55, 0.17, 10, 96).translate(0, 3.35, -5.1), new THREE.TorusGeometry(3.9, 0.07, 8, 96).translate(0, 3.35, -5.1)];
  g.add(new THREE.Mesh(merge(gate), lacq));
  const cl = [];
  for (let i = 0; i < 7; i++) {
    const a = -0.35 + (i / 6) * 1.35;
    for (const s of [-1, 1]) {
      const x = s * Math.cos(a - 0.45) * 3.75;
      const y = 3.35 + Math.sin(a - 0.45) * 3.75;
      cl.push(place(new THREE.SphereGeometry(0.085, 10, 8), x, y, -4.9, 0, 0, 0, 1, 1, 0.5));
    }
  }
  g.add(new THREE.Mesh(merge(cl), gold));
  const gateGlow = new THREE.Mesh(new THREE.TorusGeometry(3.72, 0.03, 6, 120).translate(0, 3.35, -5.0), shader({ vertexShader: 'varying vec3 vP; void main(){ vP=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }', fragmentShader: 'uniform vec3 uC1,uC2,uC3; uniform float uPulse,uEnergy,uBeat; varying vec3 vP; void main(){ float a=atan(vP.y-3.35,vP.x); float k=.5+.5*sin(a*3.-uBeat*1.57); gl_FragColor=vec4(mix(uC3,uC1,k)*(1.+1.4*uPulse*uEnergy),1.); }' }));
  g.add(gateGlow);
  const post = [];
  for (let i = 0; i < 8; i++) {
    const a = Math.PI * 0.12 + (i / 7) * Math.PI * 0.76 + Math.PI;
    if (i > 2 && i < 5) continue;
    const x = Math.cos(a) * 5.15;
    const z = Math.sin(a) * 5.15;
    post.push(cyl(0.05, 0.07, 1.9, 8, x, 0.95, z), rod([x, 1.85, z], [x * 0.92, 1.95, z * 0.92], 0.03));
    lampG.push(place(new THREE.SphereGeometry(0.2, 14, 10), x * 0.92, 1.6, z * 0.92, 0, 0, 0, 1, 1.15, 1));
  }
  g.add(new THREE.Mesh(merge(post), dark));
  g.add(new THREE.Mesh(merge(lampG), lampMat));

  // 梅树
  const Rt = rand(9);
  const branch = [];
  const blos = [];
  const grow = (p, d, len, r, depth) => {
    const e = p.clone().addScaledVector(d, len);
    branch.push(rod(p.toArray(), e.toArray(), r, 7));
    if (depth === 0) {
      for (let k = 0; k < 7; k++) blos.push([e.x + (Rt() - 0.5) * 0.75, e.y + (Rt() - 0.5) * 0.55, e.z + (Rt() - 0.5) * 0.75, 0.05 + Rt() * 0.055]);
      return;
    }
    const n = depth > 3 ? 2 : 2 + (Rt() > 0.6 ? 1 : 0);
    for (let k = 0; k < n; k++) {
      const nd = d.clone().add(new THREE.Vector3((Rt() - 0.5) * 1.5, (Rt() - 0.32) * 0.9, (Rt() - 0.5) * 1.3)).normalize();
      grow(e, nd, len * (0.72 + Rt() * 0.14), r * 0.66, depth - 1);
    }
    if (depth < 3) for (let k = 0; k < 3; k++) blos.push([e.x + (Rt() - 0.5) * 0.4, e.y + (Rt() - 0.5) * 0.3, e.z + (Rt() - 0.5) * 0.4, 0.05 + Rt() * 0.04]);
  };
  grow(new THREE.Vector3(-6.9, -0.2, -3.9), new THREE.Vector3(0.28, 1, 0.1).normalize(), 1.45, 0.24, 5);
  grow(new THREE.Vector3(7.3, -0.2, -3.4), new THREE.Vector3(-0.34, 1, 0.05).normalize(), 1.3, 0.21, 5);
  g.add(new THREE.Mesh(merge(branch), new THREE.MeshStandardMaterial({ color: '#2c2028', roughness: 0.9 })));
  g.add(new THREE.Mesh(merge([place(new THREE.DodecahedronGeometry(1.15, 1), -7, -0.25, -4, 0, 0, 0, 1.4, 0.55, 1.1), place(new THREE.DodecahedronGeometry(1.0, 1), 7.4, -0.25, -3.5, 0, 0, 0, 1.4, 0.55, 1.1)]), stone));
  const fl = merge(Array.from({ length: 5 }, (_, i) => place(new THREE.CircleGeometry(0.62, 7), Math.cos((i / 5) * TAU) * 0.62, Math.sin((i / 5) * TAU) * 0.62, 0, 0.35, 0, 0)));
  const bm = new THREE.InstancedMesh(fl, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }), blos.length);
  const m4 = new THREE.Matrix4();
  const cc = new THREE.Color();
  blos.forEach(([x, y, z, s], i) => {
    m4.compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(Rt() * 3, Rt() * 6, Rt() * 6)), new THREE.Vector3(s, s, s));
    bm.setMatrixAt(i, m4);
    bm.setColorAt(i, cc.setHSL(0.955 + Rt() * 0.03, 0.72, 0.62 + Rt() * 0.26));
  });
  g.add(bm);
  // 荷叶与荷花
  const pads = [];
  const lot = [];
  const Rl = rand(21);
  for (let i = 0; i < 60; i++) {
    const a = Rl() * TAU;
    const r = 6.5 + Rl() * 11;
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r * 0.9;
    const s = 0.25 + Rl() * 0.5;
    pads.push(place(new THREE.CircleGeometry(s, 18, 0.2, TAU - 0.4).rotateX(-Math.PI / 2), x, 0.02 + Rl() * 0.02, z, 0, Rl() * 6, 0));
    if (i % 5 === 0) for (let k = 0; k < 12; k++) lot.push(place(new THREE.SphereGeometry(0.16, 6, 5), x + Math.cos((k / 6) * TAU) * (k < 6 ? 0.17 : 0.1), 0.16 + (k < 6 ? 0 : 0.07), z + Math.sin((k / 6) * TAU) * (k < 6 ? 0.17 : 0.1), 0, -(k / 6) * TAU, k < 6 ? -0.7 : -1.15, 1, 0.24, 0.5));
  }
  g.add(new THREE.Mesh(merge(pads), new THREE.MeshStandardMaterial({ color: '#1f5a52', roughness: 0.6, side: THREE.DoubleSide })));
  g.add(new THREE.Mesh(merge(lot), new THREE.MeshStandardMaterial({ color: '#ff9fc0', roughness: 0.55, emissive: '#8a2350', emissiveIntensity: 0.55 })));
  // 孔明灯
  const ln = q.low ? 40 : 110;
  const Lg = new THREE.InstancedBufferGeometry();
  const lgeo = new THREE.CylinderGeometry(0.34, 0.24, 0.72, 10, 1).toNonIndexed();
  for (const k of ['position', 'normal']) Lg.setAttribute(k, lgeo.attributes[k]);
  const ld = new Float32Array(ln * 4);
  const Rk = rand(66);
  for (let i = 0; i < ln; i++) {
    const near = i % 5 === 0;
    const ang = -Math.PI / 2 + (Rk() - 0.5) * 2.6;
    const r = near ? 9 + Rk() * 6 : 16 + Rk() * 48;
    ld.set([Math.cos(ang) * r, Rk() * 26, Math.sin(ang) * r, Rk()], i * 4);
  }
  Lg.setAttribute('aD', new THREE.InstancedBufferAttribute(ld, 4));
  Lg.instanceCount = ln;
  const lan = new THREE.Mesh(Lg, shader({ vertexShader: 'attribute vec4 aD; uniform float uTime; varying float vY,vS; void main(){ vec3 p=position; vY=p.y; vS=aD.w; vec3 o=aD.xyz; o.y=mod(o.y+uTime*(.22+aD.w*.25),26.)+.6; o.x+=sin(uTime*.3+aD.w*30.)*.6; gl_Position=projectionMatrix*viewMatrix*vec4(p+o,1.); }', fragmentShader: 'uniform float uTime,uPulse,uEnergy; varying float vY,vS; void main(){ float f=.85+.15*sin(uTime*6.+vS*50.); vec3 c=mix(vec3(1.,.78,.36)*1.9,vec3(.95,.30,.13),smoothstep(-.36,.34,vY)); gl_FragColor=vec4(c*f*(1.+.25*uPulse*uEnergy),1.); }' }));
  lan.frustumCulled = false;
  g.add(lan);
  // 雾带
  const gs = glowSprite();
  const fogs = [];
  const Rf = rand(3);
  for (let i = 0; i < 16; i++) {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: gs, color: '#8fa0d8', transparent: true, opacity: 0.10, depthWrite: false }));
    s.scale.set(20 + Rf() * 14, 3.4 + Rf() * 2, 1);
    s.position.set((Rf() - 0.5) * 66, 0.7 + Rf() * 0.9, -13 - Rf() * 34);
    s.userData.v = 0.1 + Rf() * 0.22;
    s.layers.set(1);
    g.add(s);
    fogs.push(s);
  }
  g.add(floaters({ n: q.low ? 90 : 240, kind: 'petal', size: 9, colors: ['#ffd3e0', '#ff8fb0'], speed: 0.62, box: [18, 7.5, 13], center: [0, 0, -1.5] }));
  g.add(floaters({ n: 90, kind: 'dust', size: 3.4, colors: ['#ffe2a0', '#ffd070'], speed: 0.1 }));

  const c = new THREE.Color();
  return {
    group: g,
    floor,
    env: { bg: '#141a3a', fog: ['#20284e', 0.0], hemi: ['#b9c4ff', '#4a3a6a', 0.85], key: ['#fff0dc', 1.75, [2.2, 5.2, 5.2]], rimK: 1.15, rim: ['#ffd49a', '#8fb0ff'], bloom: [0.26, 0.55, 1.02], grade: { lift: [0.004, 0.006, 0.020], gain: [1.03, 1.0, 1.02], sat: 1.14, vig: 0.4 } },
    setPattern() {},
    setText() {},
    burst(B, kind) {
      if (kind !== 'drop') return;
      B.emit(220, () => {
        const a = Math.random() * TAU;
        return { p: [Math.cos(a) * 4.6, 0.2, Math.sin(a) * 4.6 - 0.5], v: [Math.cos(a + 1.5) * 2.2, 3 + Math.random() * 3.5, Math.sin(a + 1.5) * 2.2], c: c.setHSL(0.94 + Math.random() * 0.05, 0.8, 0.72), life: 3 + Math.random() * 1.6, size: 0.12, type: 2, delay: Math.random() * 0.5 };
      });
    },
    update(dt, S) {
      lampMat.uniforms.uK.value = 1 + S.pulse * S.energy * 0.6;
      for (const s of fogs) {
        s.position.x += s.userData.v * dt;
        if (s.position.x > 36) s.position.x = -36;
      }
    },
  };
}
