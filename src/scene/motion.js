// 动作库：真人动捕（AIST++，按拍采样）的解码、采样与混合
export const SPB = 16; // 每拍采样数
const STRIDE = 3 + 22 * 3;

export class Pose {
  constructor() {
    this.q = new Float32Array(22 * 4);
    this.h = new Float32Array(3); // 胯部位置，以站立胯高为 1
    for (let i = 0; i < 22; i++) this.q[i * 4 + 3] = 1;
    this.h[1] = 1;
  }

  copy(p) {
    this.q.set(p.q);
    this.h.set(p.h);
    return this;
  }

  // this = lerp(this, b, t)
  blend(b, t) {
    if (t <= 0) return this;
    if (t >= 1) return this.copy(b);
    const A = this.q;
    const B = b.q;
    for (let i = 0; i < 88; i += 4) {
      const d = A[i] * B[i] + A[i + 1] * B[i + 1] + A[i + 2] * B[i + 2] + A[i + 3] * B[i + 3];
      const s = d < 0 ? -t : t;
      const u = 1 - t;
      const x = A[i] * u + B[i] * s;
      const y = A[i + 1] * u + B[i + 1] * s;
      const z = A[i + 2] * u + B[i + 2] * s;
      const w = A[i + 3] * u + B[i + 3] * s;
      const l = 1 / Math.sqrt(x * x + y * y + z * z + w * w || 1);
      A[i] = x * l;
      A[i + 1] = y * l;
      A[i + 2] = z * l;
      A[i + 3] = w * l;
    }
    for (let k = 0; k < 3; k++) this.h[k] += (b.h[k] - this.h[k]) * t;
    return this;
  }
}

const MIRROR = [0, 2, 1, 3, 5, 4, 6, 8, 7, 9, 11, 10, 12, 14, 13, 15, 17, 16, 19, 18, 21, 20];

export class MotionLib {
  constructor() {
    this.clips = new Map();
    this.list = [];
  }

  async load(base, onProgress) {
    const [idx, res] = await Promise.all([fetch(base + 'motions.json').then((r) => r.json()), fetch(base + 'motions.bin')]);
    if (!res.ok) throw new Error('动作数据加载失败 ' + res.status);
    let buf = await res.arrayBuffer();
    const head = new Uint8Array(buf, 0, 2);
    // 有的静态服务器会自动解压，按魔数判断
    if (head[0] === 0x1f && head[1] === 0x8b) buf = await new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
    const u8 = new Uint8Array(buf);
    for (const c of idx.clips) {
      const n = c.frames;
      const total = n * STRIDE;
      const data = new Int16Array(total);
      for (let ch = 0; ch < STRIDE; ch++) {
        let acc = 0;
        for (let f = 0; f < n; f++) {
          const k = c.off + ch * n + f;
          acc = (acc + (u8[k] | (u8[k + total] << 8))) << 16 >> 16;
          data[f * STRIDE + ch] = acc;
        }
      }
      const clip = { ...c, data };
      this.clips.set(c.id, clip);
      this.list.push(clip);
    }
    onProgress && onProgress(1);
    return this;
  }

  get(id) {
    return this.clips.get(id);
  }

  // beat: 片段内的拍位置（可为小数），越界时夹紧
  sample(clip, beat, out, mirror = false) {
    const f = Math.min(clip.frames - 1.0001, Math.max(0, beat * SPB));
    const i = Math.floor(f);
    const t = f - i;
    const a = i * STRIDE;
    const b = a + STRIDE;
    const D = clip.data;
    for (let k = 0; k < 3; k++) out.h[k] = (D[a + k] * (1 - t) + D[b + k] * t) / 8192;
    if (mirror) out.h[0] = -out.h[0];
    for (let j = 0; j < 22; j++) {
      const s = 3 + j * 3;
      let ax = D[a + s] / 32767;
      let ay = D[a + s + 1] / 32767;
      let az = D[a + s + 2] / 32767;
      let aw = Math.sqrt(Math.max(0, 1 - ax * ax - ay * ay - az * az));
      const bx = D[b + s] / 32767;
      const by = D[b + s + 1] / 32767;
      const bz = D[b + s + 2] / 32767;
      const bw = Math.sqrt(Math.max(0, 1 - bx * bx - by * by - bz * bz));
      const u = ax * bx + ay * by + az * bz + aw * bw < 0 ? -t : t;
      ax = ax * (1 - t) + bx * u;
      ay = ay * (1 - t) + by * u;
      az = az * (1 - t) + bz * u;
      aw = aw * (1 - t) + bw * u;
      const l = 1 / Math.sqrt(ax * ax + ay * ay + az * az + aw * aw || 1);
      const o = (mirror ? MIRROR[j] : j) * 4;
      out.q[o] = ax * l;
      out.q[o + 1] = (mirror ? -ay : ay) * l;
      out.q[o + 2] = (mirror ? -az : az) * l;
      out.q[o + 3] = aw * l;
    }
    return out;
  }
}

export const VRM_BONES = ['hips', 'leftUpperLeg', 'rightUpperLeg', 'spine', 'leftLowerLeg', 'rightLowerLeg', 'chest', 'leftFoot', 'rightFoot', 'upperChest', 'leftToes', 'rightToes', 'neck', 'leftShoulder', 'rightShoulder', 'head', 'leftUpperArm', 'rightUpperArm', 'leftLowerArm', 'rightLowerArm', 'leftHand', 'rightHand'];
