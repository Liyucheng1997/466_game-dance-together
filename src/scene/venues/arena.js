// 星穹巨蛋：万人演唱会。弧形巨幕 + 环形桁架 + 摇头灯阵 + 激光 + 看台灯海 + 冷焰火
import * as THREE from 'three';
import { U, TAU, shader, merge, box, cyl, truss, rod, place, MirrorFloor, MovingHead, LaserFan, ledMat, crowd, floaters, MATS, rand, basic } from '../kit.js';

export function arena(q) {
  const g = new THREE.Group();
  const R = 7.2;
  const floor = new MirrorFloor({
    geo: new THREE.CircleGeometry(R, 96).rotateX(-Math.PI / 2),
    enabled: q.reflect,
    strength: 1.15,
    surface: /* glsl */ `
      float r=length(p),a=atan(p.y,p.x);
      // 六边形面板
      vec2 h=p*1.15; vec2 s=vec2(1.,1.732); vec2 ga=mod(h,s)-s*.5, gb=mod(h-s*.5,s)-s*.5; vec2 gv=dot(ga,ga)<dot(gb,gb)?ga:gb; vec2 id=h-gv; float hd=.5-max(dot(abs(gv),normalize(s)),abs(gv.x));
      float seam=smoothstep(.022,.0,hd); float hh=h21(id*3.1);
      base=vec3(.010,.011,.022)*(1.+.7*hh); rough=.20+.16*hh; refl=.70-.2*hh; nrm=(vec2(vn(p*3.),vn(p*3.+9.))-.5)*.0016;
      float wave=exp(-abs(length(id)*.9-fract(uBeat*.25)*9.)*1.6); vec3 C=mix(uC1,uC2,.5+.5*sin(length(id)*.8-uBeat*.4));
      emi=C*seam*(.10+.9*wave*uEnergy)+C*step(.86,h21(id+floor(uBeat)))*uPulse*uEnergy*.30*smoothstep(.0,.2,hd);
      emi+=mix(uC1,uC2,.5+.5*sin(a*2.+uTime))*(ln(r-2.35,.018)*1.3+ln(r-2.47,.007)*.8+ln(r-6.95,.05)*2.2+ln(r-5.2,.012)*.7);
      emi+=uC3*ln(r-2.35-uPulse*.0,.05)*uFever*1.2;`,
  }).addTo(g);
  const st = [];
  st.push(new THREE.CylinderGeometry(R, R + 0.1, 0.9, 96, 1, true).translate(0, -0.45, 0));
  st.push(new THREE.CylinderGeometry(R + 1.3, R + 1.4, 0.5, 96, 1).translate(0, -0.85, 0));
  // 后台阶平台
  for (let i = 0; i < 4; i++) st.push(box(13 - i * 1.2, 0.26, 0.75, 0, 0.13 + i * 0.26, -5.0 - i * 0.62));
  g.add(new THREE.Mesh(merge(st), MATS.black));
  const stripMat = shader({ vertexShader: 'varying vec3 vP; void main(){ vP=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }', fragmentShader: 'uniform vec3 uC1,uC2; uniform float uBeat,uEnergy,uPulse; varying vec3 vP; void main(){ float a=atan(vP.z,vP.x); float w=.5+.5*sin(a*8.-uBeat*3.1416); vec3 c=mix(uC1,uC2,.5+.5*sin(vP.x*.5+vP.y*2.)); gl_FragColor=vec4(c*(.8+w*w*1.6*uEnergy+uPulse*.6),1.); }' });
  const sg = [new THREE.TorusGeometry(R + 0.03, 0.035, 6, 160).rotateX(Math.PI / 2).translate(0, -0.02, 0), new THREE.TorusGeometry(R + 1.36, 0.03, 6, 160).rotateX(Math.PI / 2).translate(0, -0.62, 0)];
  for (let i = 0; i < 4; i++) sg.push(box(13 - i * 1.2, 0.03, 0.03, 0, 0.25 + i * 0.26, -4.62 - i * 0.62));
  g.add(new THREE.Mesh(merge(sg), stripMat));

  // 主屏：弧形 + 两侧竖屏 + 顶部环屏
  const leds = [];
  const curve = (w, h, rad, seg = 48) => {
    const a = w / rad;
    const c = new THREE.CylinderGeometry(rad, rad, h, seg, 1, true, Math.PI - a / 2, a);
    c.scale(-1, 1, 1);
    return c;
  };
  const main = new THREE.Mesh(curve(17, 6.8, 19), ledMat({ asp: 2.5, res: q.low ? [320, 128] : [560, 224], textTex: q.text.tex }));
  main.position.set(0, 4.75, 10.6);
  g.add(main);
  leds.push(main.material);
  for (const s of [-1, 1]) {
    for (let i = 0; i < 3; i++) {
      const m = ledMat({ asp: 0.3, res: [54, 180], offset: s * (3.4 + i), gain: 0.85 });
      const p = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 6.2 - i * 0.7), m);
      p.position.set(s * (10.0 + i * 1.85), 4.4 - i * 0.2, -7.1 + i * 1.5);
      p.rotation.y = -s * (0.45 + i * 0.16);
      g.add(p);
      leds.push(m);
      const b = new THREE.Mesh(new THREE.BoxGeometry(1.66, 6.4 - i * 0.7, 0.16), MATS.metalDark);
      b.position.copy(p.position);
      b.rotation.copy(p.rotation);
      b.translateZ(-0.1);
      g.add(b);
    }
  }
  // 桁架：前后横梁、立柱、中央环
  const tg = [truss([-11, 9.1, -6.6], [11, 9.1, -6.6]), truss([-11, 9.1, 2.4], [11, 9.1, 2.4]), truss([-9.6, -1, -7.2], [-9.6, 9.3, -7.2], 0.42), truss([9.6, -1, -7.2], [9.6, 9.3, -7.2], 0.42), truss([-11, 9.1, -6.6], [-11, 9.1, 2.4]), truss([11, 9.1, -6.6], [11, 9.1, 2.4])];
  const ringPts = 28;
  for (let i = 0; i < ringPts; i++) {
    const a = (i / ringPts) * TAU;
    const b = ((i + 1) / ringPts) * TAU;
    tg.push(truss([Math.cos(a) * 4.3, 0, Math.sin(a) * 4.3], [Math.cos(b) * 4.3, 0, Math.sin(b) * 4.3], 0.26, 0.022).translate(0, 7.9, -1.6));
  }
  for (const [x, z] of [[-3, -4.4], [3, -4.4], [-3, 1.2], [3, 1.2]]) tg.push(rod([x, 7.9, z], [x, 9.1, z > 0 ? 2.4 : -6.6], 0.015));
  g.add(new THREE.Mesh(merge(tg), MATS.metal));
  const halo = new THREE.Mesh(merge([new THREE.TorusGeometry(4.3, 0.05, 6, 120).rotateX(Math.PI / 2).translate(0, 7.7, -1.6), new THREE.TorusGeometry(3.3, 0.028, 6, 120).rotateX(Math.PI / 2).translate(0, 7.75, -1.6)]), stripMat);
  g.add(halo);

  // 灯阵
  const heads = [];
  const H = (o) => {
    const h = new MovingHead({ ...o, idx: heads.length });
    h.kind = o.kind;
    g.add(h.root);
    heads.push(h);
  };
  const nb = q.low ? 6 : 10;
  for (let i = 0; i < nb; i++) H({ pos: [-9 + (18 * i) / (nb - 1), 8.85, -6.5], kind: 'back', len: 14, spread: 0.85 });
  if (!q.low) for (let i = 0; i < 8; i++) {
    const a = (i / 8) * TAU + 0.39;
    H({ pos: [Math.cos(a) * 4.3, 7.72, Math.sin(a) * 4.3 - 1.6], kind: 'ring', len: 9.5, spread: 0.6 });
  }
  for (const x of [-7.4, -5.6, 5.6, 7.4]) H({ pos: [x, 1.2, -6.3], kind: 'floor', down: false, len: 15, spread: 0.7 });
  // 爆闪排灯
  const blind = new THREE.InstancedMesh(new THREE.CircleGeometry(0.11, 12), new THREE.MeshBasicMaterial({ color: '#fff' }), 64);
  const m4 = new THREE.Matrix4();
  for (let i = 0; i < 64; i++) {
    m4.makeTranslation(-8.6 + (i % 32) * 0.555, 8.3 - Math.floor(i / 32) * 0.28, -6.35);
    blind.setMatrixAt(i, m4);
    blind.setColorAt(i, new THREE.Color(1, 1, 1));
  }
  g.add(blind);
  const lasers = [-6.5, 6.5].map((x) => {
    const l = new LaserFan({ pos: [x, 1.4, -6.6] });
    g.add(l.root);
    return l;
  });

  // 观众：环形看台与前区
  const Rn = rand(11);
  const spots = [];
  const cn = q.low ? 420 : 1500;
  while (spots.length < cn * 0.45) {
    const a = Math.PI * (0.02 + 0.96 * Rn());
    const r = 9.4 + Rn() * 9;
    spots.push([Math.cos(a) * r, -1.55, Math.sin(a) * r, -a - Math.PI / 2 + Math.PI]);
  }
  for (let t = 0; spots.length < cn; t++) {
    const row = t % 12;
    const a = -0.35 + Math.PI * 1.7 * Rn() - 0.0;
    const r = 20 + row * 1.15;
    const y = 0.6 + row * 0.72;
    spots.push([Math.cos(a) * r, y, Math.sin(a) * r, -a - Math.PI / 2 + Math.PI]);
  }
  g.add(crowd(spots));
  // 看台碗
  const bowl = new THREE.Mesh(new THREE.CylinderGeometry(35, 19, 9.4, 64, 1, true).translate(0, 4.1, 0), new THREE.MeshBasicMaterial({ color: '#05060d', side: THREE.BackSide }));
  g.add(bowl);
  const dome = new THREE.Mesh(new THREE.SphereGeometry(44, 40, 20, 0, TAU, 0, Math.PI / 2), shader({
    side: THREE.BackSide, depthWrite: false,
    vertexShader: 'varying vec3 vP; void main(){ vP=normalize(position); gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: /* glsl */ `uniform vec3 uC1,uC2; uniform float uTime,uPulse,uEnergy; varying vec3 vP; float h(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5); }
      void main(){ float a=atan(vP.z,vP.x); float e=vP.y; vec3 c=mix(vec3(.010,.010,.024),vec3(.003,.003,.010),e); float ribs=smoothstep(.03,.0,abs(fract(a/6.2832*24.)-.5)-.0)*.06+smoothstep(.02,.0,abs(fract(e*7.)-.5))*.05; c+=mix(uC1,uC2,.5+.5*sin(a*3.))*ribs*(.5+uPulse*uEnergy)*(1.-e);
      vec2 g=vec2(a*60.,e*70.); vec2 id=floor(g); float s=step(.965,h(id))*smoothstep(.35,.1,length(fract(g)-.5)); c+=s*vec3(.8,.85,1.)*(.3+.4*sin(uTime*2.+h(id+3.)*40.))*step(e,.55); c+=mix(uC1,uC2,.5+.5*sin(a))*exp(-e*9.)*.11; gl_FragColor=vec4(c,1.); }`,
  }));
  dome.position.y = -2;
  g.add(dome);
  const ground = new THREE.Mesh(new THREE.CircleGeometry(36, 48).rotateX(-Math.PI / 2), basic('#04040a'));
  ground.position.y = -1.6;
  g.add(ground);
  g.add(floaters({ n: 260, kind: 'dust', size: 3.2 }));

  const c = new THREE.Color();
  const w = new THREE.Color(1, 1, 1);
  let pat = 0;
  return {
    group: g,
    floor,
    env: { bg: '#04040c', fog: ['#06061a', 0.012], hemi: ['#8f9cff', '#2a1a48', 0.7], key: ['#fff1ea', 1.75, [2.2, 5.5, 5.5]], rimK: 1, bloom: [0.42, 0.55, 1.02], grade: { lift: [0.0, 0.0, 0.012], gain: [1.02, 1.0, 1.05], sat: 1.12, vig: 0.42 } },
    setPattern(p) {
      if (p === pat) return;
      for (const m of leds) {
        m.uniforms.uPat.value = pat;
        m.uniforms.uPat2.value = p;
        m.uniforms.uMix.value = 0.001;
      }
      pat = p;
    },
    setText(on) {
      this.textOn = on;
    },
    burst(B, kind) {
      // 冷焰火柱
      if (kind !== 'drop') return;
      for (const x of [-6.2, -4.2, 4.2, 6.2]) {
        B.emit(70, () => ({ p: [x, 0.1, -4.2], v: [(Math.random() - 0.5) * 0.9, 7 + Math.random() * 5, (Math.random() - 0.5) * 0.9], c: c.setHSL(0.1 + Math.random() * 0.04, 0.9, 0.6 + Math.random() * 0.3), life: 0.7 + Math.random() * 0.8, size: 0.16, type: 3, delay: Math.random() * 0.9 }));
      }
    },
    update(dt, S) {
      for (const m of leds) {
        const x = m.uniforms.uMix;
        if (x.value > 0) {
          x.value += dt * 1.5;
          if (x.value >= 1) {
            m.uniforms.uPat.value = m.uniforms.uPat2.value;
            x.value = 0;
          }
        }
      }
      const ta = leds[0].uniforms.uTextA;
      ta.value += ((this.textOn ? 1 : 0) - ta.value) * Math.min(1, dt * 7);
      const { beat, energy: E, pulse, fever } = S;
      const bar = Math.floor(beat / 4);
      const mode = Math.floor(beat / 16) % 4;
      for (const h of heads) {
        const i = h.idx;
        const side = h.root.position.x >= 0 ? 1 : -1;
        const ph = beat * Math.PI * 0.25;
        let ax;
        let az;
        let on = 0.18 + E * 0.75 + pulse * E * 0.5;
        if (h.kind === 'back') {
          if (mode === 0) { ax = -0.55 + 0.18 * Math.sin(ph); az = Math.sin(ph + i * 0.5) * 0.5; }
          else if (mode === 1) { ax = -0.35; az = side * (0.15 + 0.45 * (0.5 + 0.5 * Math.sin(ph * 2))) * (0.4 + Math.abs(i - 4.5) / 5); }
          else if (mode === 2) { ax = -0.7 + 0.5 * ((bar + i) % 2); az = 0.28 * side; }
          else { ax = -0.5 + 0.35 * Math.sin(ph + i); az = 0.55 * Math.cos(ph + i); }
          if (E > 0.9 && mode === 2) on *= (Math.floor(beat * 2) + i) % 2 ? 1.4 : 0.15;
        } else if (h.kind === 'ring') {
          const a = Math.atan2(h.root.position.z + 1.6, h.root.position.x);
          const k = 0.35 + 0.3 * Math.sin(ph + (mode % 2 ? i * 0.8 : 0));
          ax = Math.sin(a) * -k;
          az = Math.cos(a) * k;
          on *= E > 0.55 ? 0.7 : 0.15;
        } else {
          ax = 0.12 + 0.3 * Math.sin(ph * 0.8 + i);
          az = side * (0.12 + 0.3 * Math.sin(ph * 0.5 + i));
          on *= 0.75;
        }
        c.copy(i % 3 === 0 ? U.uC3.value : i % 2 ? U.uC1.value : U.uC2.value).lerp(w, 0.12);
        const k = 1 - Math.exp(-dt * 6);
        h.ax = (h.ax || 0) + (ax - (h.ax || 0)) * k;
        h.az = (h.az || 0) + (az - (h.az || 0)) * k;
        h.set(c, on * (1 + fever * 0.5), h.ax, h.az);
      }
      for (let i = 0; i < 64; i++) {
        const chase = Math.max(0, Math.cos(((i % 32) / 32) * TAU * 3 - beat * Math.PI)) ** 8;
        c.copy(U.uC3.value).lerp(w, 0.6).multiplyScalar(0.05 + E * chase * 1.3 + (E > 0.85 ? pulse * 1.6 : pulse * 0.2));
        blind.setColorAt(i, c);
      }
      blind.instanceColor.needsUpdate = true;
      lasers.forEach((l, i) => l.set(i ? U.uC1.value : U.uC2.value, E > 0.85 ? (0.5 + pulse) * 1.2 : 0, 0.35 + 0.25 * Math.sin(beat * 0.4), Math.sin(beat * 0.39 + i * 3) * 0.7));
    },
  };
}
