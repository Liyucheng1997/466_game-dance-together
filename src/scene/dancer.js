// 舞者：VRM 角色 + 造型切换 + 表情/口型/眼神 + 手指 + 布料弹簧
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { VRMLoaderPlugin, VRMUtils } from '@pixiv/three-vrm';
import { Pose, VRM_BONES } from './motion.js';

const BASE = import.meta.env.BASE_URL;
const texLoader = new THREE.TextureLoader();
const loader = new GLTFLoader();
loader.register((p) => new VRMLoaderPlugin(p));
let index = null;

export async function loadDancerIndex() {
  if (!index) index = await fetch(BASE + 'dancers/dancers.json').then((r) => r.json());
  return index;
}

const SLOT = [['Body_00_SKIN', 'body'], ['Tops', 'top'], ['Bottoms', 'bottom'], ['Shoes', 'shoes'], ['AccessoryNeck', 'neck']];
const slotOf = (name) => (SLOT.find(([k]) => name.includes(k)) || [])[1];

// 手型：四指弯曲、拇指收拢、张开程度
const HANDS = {
  relax: [0.35, 0.2, 0.05],
  open: [0.04, 0.0, 0.16],
  fist: [1.45, 0.7, 0],
  point: [1.4, 0.6, 0],
  soft: [0.18, 0.12, 0.08],
};
const FINGERS = ['Index', 'Middle', 'Ring', 'Little'];
const SEGS = ['Proximal', 'Intermediate', 'Distal'];

const q0 = new THREE.Quaternion();
const q1 = new THREE.Quaternion();
const e0 = new THREE.Euler();
const v0 = new THREE.Vector3();
const v1 = new THREE.Vector3();

export class Dancer {
  static async create(id) {
    const idx = await loadDancerIndex();
    const g = await loader.loadAsync(`${BASE}dancers/${id}.vrm`);
    const d = new Dancer(id, g.userData.vrm, idx[id]);
    return d;
  }

  constructor(id, vrm, info) {
    this.id = id;
    this.vrm = vrm;
    this.info = info;
    this.group = new THREE.Group();
    VRMUtils.rotateVRM0(vrm);
    this.group.add(vrm.scene);
    const H = vrm.humanoid;
    this.nodes = VRM_BONES.map((b) => H.getNormalizedBoneNode(b));
    this.raw = { hips: H.getRawBoneNode('hips'), head: H.getRawBoneNode('head'), chest: H.getRawBoneNode('chest'), lh: H.getRawBoneNode('leftHand'), rh: H.getRawBoneNode('rightHand'), lf: H.getRawBoneNode('leftFoot'), rf: H.getRawBoneNode('rightFoot') };
    this.hipH = H.normalizedRestPose.hips.position[1];
    this.fingers = [];
    for (const s of ['left', 'right']) {
      for (let f = 0; f < 4; f++) for (let k = 0; k < 3; k++) this.fingers.push({ n: H.getNormalizedBoneNode(s + FINGERS[f] + SEGS[k]), s, f, k });
      for (const [k, b] of [['Metacarpal', 0], ['Proximal', 1], ['Distal', 2]]) this.fingers.push({ n: H.getNormalizedBoneNode(s + 'Thumb' + k), s, f: 4, k: b });
    }
    this.hand = { left: [...HANDS.relax], right: [...HANDS.relax] };
    this.handTo = { left: HANDS.relax, right: HANDS.relax };
    this.materials = [];
    this.outlines = [];
    vrm.scene.traverse((o) => {
      if (!o.isMesh) return;
      o.frustumCulled = false;
      o.castShadow = true;
      o.receiveShadow = false;
      for (const m of [].concat(o.material)) {
        if (this.materials.includes(m)) continue;
        this.materials.push(m);
        m.userData.slot = slotOf(m.name);
        if (m.isOutline) this.outlines.push(m);
        m.giEqualizationFactor = 0.9;
        m.userData.baseColor = m.color.clone();
        // 皮肤与脸的阴影更柔和，衣物更利落
        const soft = /SKIN|FACE|EYE/.test(m.name);
        m.shadingToonyFactor = soft ? 0.86 : 0.9;
        m.shadingShiftFactor = soft ? 0.12 : -0.04;
        m.parametricRimColorFactor?.set(0.6, 0.6, 0.6);
        m.parametricRimFresnelPowerFactor = 4.2;
        m.parametricRimLiftFactor = 0.02;
        m.rimLightingMixFactor = 1;
      }
    });
    this.glow = 1;
    this.look = -1;
    this.expr = vrm.expressionManager;
    this.face = { happy: 0, sad: 0, angry: 0, relaxed: 0, surprised: 0, blink: 0, aa: 0, ih: 0, ou: 0, ee: 0, oh: 0 };
    this.faceTo = { ...this.face };
    this.mood = 'neutral';
    this.moodT = 0;
    this.blinkT = 1 + Math.random() * 3;
    this.lookTarget = new THREE.Object3D();
    this.lookAmt = 0.7;
    if (vrm.lookAt) vrm.lookAt.target = this.lookTarget;
    this.headYaw = 0;
    this.headPitch = 0;
    this.pose = new Pose();
    this.time = Math.random() * 10;
    this.texCache = new Map();
    this.tunePhysics();
  }

  // 模型自带的弹簧是为站立设计的（刚度 0.4），跳舞时惯性会把刘海掀翻、裙摆揉皱。按部位重设
  tunePhysics() {
    const V = this.vrm;
    this.group.updateMatrixWorld(true);
    const head = this.raw.head.getWorldPosition(new THREE.Vector3());
    const p = new THREE.Vector3();
    for (const j of V.springBoneManager?.joints || []) {
      const n = j.bone.name;
      j.bone.getWorldPosition(p).sub(head);
      let k; // [刚度, 阻力, 重力, 碰撞半径]
      if (/Skirt/i.test(n)) k = [2.6, 0.5, 0.12, 0.018];
      else if (/Bust/i.test(n)) k = [4, 0.75, 0, 0];
      else if (/Hair/i.test(n)) {
        const bangs = p.z > 0.03 && p.y > 0.03;
        if (bangs) {
          k = [9, 0.8, 0, 0];
          j.colliderGroups = [];
        } else k = [p.y > 0.02 ? 3.6 : 1.9, 0.5, 0.1, 0.018];
      } else k = [2.4, 0.5, 0.1, 0.015];
      j.settings = { ...j.settings, stiffness: k[0], dragForce: k[1], gravityPower: k[2], gravityDir: new THREE.Vector3(0, -1, 0), hitRadius: k[3] };
    }
  }

  // ------------------------------------------------------------ 造型
  loadTex(fn) {
    if (!this.texCache.has(fn)) {
      this.texCache.set(fn, texLoader.loadAsync(BASE + 'dancers/' + fn).then((t) => {
        t.colorSpace = THREE.SRGBColorSpace;
        t.flipY = false;
        t.anisotropy = 8;
        t.wrapS = t.wrapT = THREE.RepeatWrapping;
        return t;
      }));
    }
    return this.texCache.get(fn);
  }

  async setLook(k) {
    k = Math.max(0, Math.min(this.info.looks.length - 1, k | 0));
    if (k === this.look) return;
    this.look = k;
    const L = this.info.looks[k];
    const load = async (o) => Object.fromEntries(await Promise.all(Object.entries(o).map(async ([s, fn]) => [s, await this.loadTex(fn)])));
    const [tex, glow] = await Promise.all([load(L.tex), load(L.glow)]);
    if (this.look !== k) return;
    for (const m of this.materials) {
      const s = m.userData.slot;
      if (!s) continue;
      if (tex[s]) {
        m.map = tex[s];
        m.shadeMultiplyTexture = tex[s];
        if (s !== 'body') m.shadeColorFactor.set(0.56, 0.5, 0.74);
      }
      m.color.setScalar(s === 'body' ? 0.96 : 0.92);
      m.emissiveMap = glow[s] || null;
      m.emissive.setScalar(glow[s] && !m.isOutline ? 1 : 0);
      m.userData.glows = !!glow[s] && !m.isOutline;
      m.needsUpdate = true;
    }
  }

  // ------------------------------------------------------------ 姿态
  applyPose(P) {
    const N = this.nodes;
    const Q = P.q;
    for (let i = 0; i < 22; i++) {
      const n = N[i];
      if (n) n.quaternion.set(-Q[i * 4], Q[i * 4 + 1], -Q[i * 4 + 2], Q[i * 4 + 3]);
    }
    N[0].position.set(-P.h[0] * this.hipH, P.h[1] * this.hipH, -P.h[2] * this.hipH);
  }

  setHands(l, r = l) {
    this.handTo.left = HANDS[l] || HANDS.relax;
    this.handTo.right = HANDS[r] || HANDS.relax;
    this.pointL = l === 'point';
    this.pointR = r === 'point';
  }

  updateFingers(dt) {
    const k = 1 - Math.exp(-dt * 14);
    for (const s of ['left', 'right']) for (let i = 0; i < 3; i++) this.hand[s][i] += (this.handTo[s][i] - this.hand[s][i]) * k;
    for (const f of this.fingers) {
      if (!f.n) continue;
      const [curl, thumb, spread] = this.hand[f.s];
      const sg = f.s === 'left' ? 1 : -1;
      if (f.f === 4) {
        e0.set(0, sg * (f.k === 0 ? -0.25 - thumb * 0.5 : -thumb * 0.7), 0);
      } else {
        let c = curl * (0.86 + f.f * 0.09);
        if (f.f === 0 && (f.s === 'left' ? this.pointL : this.pointR)) c = 0.05;
        e0.set(0, f.k === 0 ? sg * (1.5 - f.f) * spread : 0, sg * c * (f.k === 0 ? 0.85 : f.k === 1 ? 1.05 : 0.7));
      }
      f.n.quaternion.setFromEuler(e0);
    }
  }

  // ------------------------------------------------------------ 表情
  setMood(m, hold = 1.2) {
    this.mood = m;
    this.moodT = hold;
  }

  setMouth(v) {
    this.mouth = v; // {aa,ih,ou,ee,oh} 或 null
  }

  updateFace(dt) {
    this.moodT -= dt;
    const mood = this.moodT > 0 ? this.mood : this.baseMood || 'smile';
    const T = this.faceTo;
    for (const k in T) T[k] = 0;
    if (mood === 'happy') T.happy = 0.85;
    else if (mood === 'smile') T.relaxed = 0.45;
    else if (mood === 'cool') T.relaxed = 0.12;
    else if (mood === 'sad') T.sad = 0.8;
    else if (mood === 'surprised') T.surprised = 0.9;
    const M = this.mouth;
    if (M && mood !== 'sad') for (const k of ['aa', 'ih', 'ou', 'ee', 'oh']) T[k] = (M[k] || 0) * (mood === 'happy' ? 0.55 : 0.85);
    this.blinkT -= dt;
    let bl = 0;
    if (this.blinkT < 0) {
      bl = 1;
      if (this.blinkT < -0.09) this.blinkT = 1.6 + Math.random() * 3.6;
    }
    if (mood === 'happy') bl *= 0.2;
    T.blink = bl;
    for (const k in T) {
      const sp = k === 'blink' ? 40 : k.length === 2 ? 26 : 9;
      this.face[k] += (T[k] - this.face[k]) * (1 - Math.exp(-dt * sp));
      if (this.expr) this.expr.setValue(k === 'surprised' ? 'Surprised' : k, this.face[k]);
    }
  }

  // ------------------------------------------------------------ 每帧
  update(dt, pose, camera, pulse = 0) {
    this.time += dt;
    this.applyPose(pose);
    this.updateFingers(dt);
    // 头部稍微转向镜头
    const head = this.nodes[15];
    if (camera && this.raw.head) {
      this.raw.head.getWorldPosition(v0);
      v1.copy(camera.position).sub(v0);
      this.group.getWorldQuaternion(q0);
      const par = this.raw.chest || this.raw.hips;
      par.getWorldQuaternion(q1);
      // 胸口坐标系里镜头的方位
      v1.applyQuaternion(q1.invert());
      const yaw = Math.atan2(-v1.x, -v1.z);
      const pitch = Math.atan2(v1.y, Math.hypot(v1.x, v1.z));
      const on = Math.abs(yaw) < 1.25 ? this.lookAmt : 0;
      const k = 1 - Math.exp(-dt * 5);
      this.headYaw += (yaw * 0.42 * on - this.headYaw) * k;
      this.headPitch += (Math.max(-0.4, Math.min(0.35, pitch)) * 0.4 * on - this.headPitch) * k;
      e0.set(-this.headPitch, this.headYaw, 0, 'YXZ');
      head.quaternion.premultiply(q0.setFromEuler(e0));
      this.lookTarget.position.copy(camera.position);
      this.lookTarget.updateMatrixWorld();
    }
    this.updateFace(dt);
    // 发光纹路随拍呼吸
    const g = this.glow * (0.55 + 0.95 * pulse);
    for (const m of this.materials) if (m.userData.glows) m.emissiveIntensity = g;
    // 布料与头发：低帧率时细分步长，保持弹簧稳定
    const n = Math.min(4, Math.max(1, Math.ceil(dt * 75)));
    const V = this.vrm;
    V.humanoid.update();
    V.lookAt?.update(dt);
    V.expressionManager?.update();
    V.nodeConstraintManager?.update();
    V.scene.updateMatrixWorld(true);
    for (let i = 0; i < n; i++) V.springBoneManager?.update(dt / n);
    for (const m of this.materials) m.update?.(dt);
  }

  resetPhysics() {
    this.vrm.springBoneManager?.reset();
  }

  dispose() {
    this.group.removeFromParent();
    VRMUtils.deepDispose(this.vrm.scene);
    for (const p of this.texCache.values()) p.then((t) => t.dispose());
  }
}
