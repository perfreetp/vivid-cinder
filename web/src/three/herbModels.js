// 程序化三维药材模型库（无外部模型资源，全部由 Three.js 几何构建）。
// 每个预设返回 { group, anchors }；anchors 的 id 与 server/src/seed-data.mjs 中
// 各分段 segment.annotationId 一一对应，播放讲解时据此点亮屏幕标注点。
import * as THREE from 'three'

// ---------- 基础辅助 ----------
function mat(color, opts = {}) {
  return new THREE.MeshStandardMaterial({ color, roughness: 0.72, metalness: 0.05, ...opts })
}
function put(parent, geo, material, p = [0, 0, 0], r = [0, 0, 0], s = null) {
  const m = new THREE.Mesh(geo, material)
  m.position.set(p[0], p[1], p[2])
  m.rotation.set(r[0], r[1], r[2])
  if (s) m.scale.set(s[0], s[1], s[2])
  m.castShadow = true
  m.receiveShadow = true
  parent.add(m)
  return m
}
function tube(parent, pts, radius, material, seg = 30, radial = 9) {
  const curve = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(p[0], p[1], p[2])))
  return put(parent, new THREE.TubeGeometry(curve, seg, radius, radial, false), material)
}
function lathe(parent, profile, material, segments = 28) {
  const pts = profile.map(([r, y]) => new THREE.Vector2(Math.max(0.002, r), y))
  return put(parent, new THREE.LatheGeometry(pts, segments), material)
}
/** 披针形/卵形叶片（基部在原点，沿 +Y 生长） */
function leafGeo(len = 0.5, wid = 0.2, serrate = false) {
  const shape = new THREE.Shape()
  shape.moveTo(0, 0)
  if (serrate) {
    const steps = 7
    for (let i = 1; i <= steps; i++) {
      const t = i / steps
      const w = wid * Math.sin(Math.PI * t) * (i % 2 ? 1.0 : 0.82)
      shape.lineTo(w, len * t)
    }
    for (let i = steps; i >= 1; i--) {
      const t = i / steps
      const w = wid * Math.sin(Math.PI * t) * (i % 2 ? 1.0 : 0.82)
      shape.lineTo(-w, len * t)
    }
  } else {
    shape.bezierCurveTo(wid, len * 0.22, wid * 0.92, len * 0.72, 0, len)
    shape.bezierCurveTo(-wid * 0.92, len * 0.72, -wid, len * 0.22, 0, 0)
  }
  return new THREE.ShapeGeometry(shape, 10)
}
function leaf(parent, len, wid, color, p, r, opts = {}) {
  const m = put(parent, leafGeo(len, wid, opts.serrate), mat(color, { side: THREE.DoubleSide, roughness: 0.82, ...opts.mat }), p, r)
  if (opts.vein) {
    const veinMat = mat(opts.veinColor || '#9db88a', { roughness: 0.9 })
    tube(parent, [[p[0], p[1], p[2] + 0.006], [p[0] + Math.sin(r[2] || 0) * 0, p[1] + len * 0.5, p[2] + 0.012]], 0.006, veinMat, 6, 5)
  }
  return m
}
/** 位置连续的不规则团块（避免非索引几何接缝开裂） */
function blob(parent, radius, color, p, s = [1, 1, 1], seed = 1, opts = {}) {
  const geo = new THREE.IcosahedronGeometry(radius, 2)
  const pos = geo.attributes.position
  const v = new THREE.Vector3()
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i)
    const n = 1 + 0.16 * Math.sin(v.x * 7 + seed) * Math.cos(v.y * 6 - seed * 1.3) * Math.sin(v.z * 8 + seed * 2.1)
    pos.setXYZ(i, v.x * n, v.y * n, v.z * n)
  }
  geo.computeVertexNormals()
  return put(parent, geo, mat(color, { roughness: 0.92, ...opts }), p, [0, 0, 0], s)
}
function textPlateTexture(text, bg = '#5a1f16', fg = '#e8c878') {
  const c = document.createElement('canvas')
  c.width = 256; c.height = 128
  const ctx = c.getContext('2d')
  ctx.fillStyle = bg; ctx.fillRect(0, 0, 256, 128)
  ctx.strokeStyle = fg; ctx.lineWidth = 6; ctx.strokeRect(10, 10, 236, 108)
  ctx.fillStyle = fg
  ctx.font = 'bold 68px "Noto Serif SC","Songti SC","SimSun",serif'
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle'
  ctx.fillText(text, 128, 70)
  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  return tex
}

// ---------- 各药材预设 ----------
const PRESETS = {
  // 1 人参 --------------------------------------------------------
  ginseng: {
    label: '人参',
    anchors: [
      { id: 'crown', label: '芦头 · 芦碗', pos: [0, 0.82, 0] },
      { id: 'body', label: '主根 · 菊花心', pos: [0, -0.05, 0.2] },
      { id: 'rootlet', label: '须根 · 珍珠点', pos: [0.34, -1.02, 0.08] },
      { id: 'berry', label: '红果 · 参籽', pos: [0, 1.34, 0] }
    ],
    build() {
      const g = new THREE.Group()
      const rootMat = mat('#e7d6b2', { roughness: 0.88 })
      const darkRoot = mat('#cbb489', { roughness: 0.9 })
      // 主根
      lathe(g, [[0.02, -0.78], [0.1, -0.7], [0.2, -0.45], [0.23, -0.1], [0.2, 0.2], [0.13, 0.42], [0.09, 0.5]], rootMat)
      // 芦头 + 芦碗环
      tube(g, [[0, 0.48, 0], [0.02, 0.68, 0], [0, 0.9, 0]], 0.085, darkRoot)
      for (const y of [0.58, 0.68, 0.78]) put(g, new THREE.TorusGeometry(0.092, 0.018, 8, 20), mat('#a9885c'), [0, y, 0], [Math.PI / 2, 0, 0])
      // 参腿与须根
      tube(g, [[0, -0.62, 0], [-0.16, -0.85, 0.04], [-0.3, -1.02, 0.08]], 0.06, rootMat)
      tube(g, [[0.05, -0.62, 0], [0.2, -0.86, -0.03], [0.34, -1.04, 0.06]], 0.055, rootMat)
      const fine = mat('#d9c7a2', { roughness: 0.95 })
      const roots = [[-0.3, -1.02, 0.08, -0.42, -1.16, 0.12], [0.34, -1.04, 0.06, 0.46, -1.18, 0.1],
        [-0.18, -0.9, 0.04, -0.24, -1.12, -0.06], [0.2, -0.88, -0.03, 0.28, -1.12, -0.1], [0, -0.78, 0, 0.02, -1.18, 0.16]]
      for (const [x1, y1, z1, x2, y2, z2] of roots) tube(g, [[x1, y1, z1], [(x1 + x2) / 2, (y1 + y2) / 2 - 0.05, (z1 + z2) / 2], [x2, y2, z2]], 0.014, fine, 16, 6)
      // 珍珠点
      for (const [x, y, z] of [[-0.3, -1.06, 0.1], [0.36, -1.08, 0.08], [0.02, -1.1, 0.14]]) {
        put(g, new THREE.SphereGeometry(0.028, 8, 8), mat('#f2e6c8'), [x, y, z])
      }
      // 地上茎 + 掌状复叶
      tube(g, [[0, 0.9, 0], [0.02, 1.08, 0], [0, 1.18, 0]], 0.022, mat('#5d7d4a'))
      const leafM = mat('#5f8148', { side: THREE.DoubleSide, roughness: 0.8 })
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * Math.PI * 2
        const lg = new THREE.Group()
        lg.position.set(0, 1.16, 0)
        lg.rotation.set(0.5, 0, a)
        g.add(lg)
        for (let j = -1; j <= 1; j++) {
          put(lg, leafGeo(0.34 - Math.abs(j) * 0.07, 0.09), leafM, [0, 0, 0], [0, 0, j * 0.5])
        }
      }
      // 红果簇
      const berryM = mat('#c63a2b', { roughness: 0.32, metalness: 0.05 })
      for (let i = 0; i < 9; i++) {
        const a = i * 2.399, rr = 0.05 + (i % 3) * 0.035
        put(g, new THREE.SphereGeometry(0.055, 14, 12), berryM, [Math.cos(a) * rr, 1.3 + (i % 3) * 0.05, Math.sin(a) * rr * 0.7])
      }
      return g
    }
  },

  // 2 黄芪 --------------------------------------------------------
  astragalus: {
    label: '黄芪',
    anchors: [
      { id: 'stem', label: '地上茎 · 羽状复叶', pos: [0.02, 0.98, 0] },
      { id: 'root', label: '绵厚主根 · 金井玉栏', pos: [0, -0.35, 0.17] },
      { id: 'slice', label: '饮片 · 豆腥气', pos: [0.58, -0.82, 0.3] }
    ],
    build() {
      const g = new THREE.Group()
      const rootM = mat('#d8b574', { roughness: 0.86 })
      lathe(g, [[0.02, -1.12], [0.07, -1.0], [0.13, -0.6], [0.16, -0.1], [0.15, 0.35], [0.1, 0.52]], rootM)
      // 纵皱纹
      const ridge = mat('#b8914f', { roughness: 0.95 })
      for (let k = 0; k < 5; k++) {
        const a = (k / 5) * Math.PI * 2
        tube(g, [[Math.cos(a) * 0.13, -0.9, Math.sin(a) * 0.13], [Math.cos(a) * 0.16, -0.3, Math.sin(a) * 0.16], [Math.cos(a) * 0.12, 0.4, Math.sin(a) * 0.12]], 0.008, ridge, 20, 5)
      }
      // 茎与羽状复叶
      tube(g, [[0, 0.5, 0], [0.02, 0.8, 0], [0, 1.05, 0]], 0.026, mat('#7a8a4e'))
      const lm = mat('#6c9055', { side: THREE.DoubleSide })
      for (let n = 0; n < 4; n++) {
        const y = 0.62 + n * 0.13
        for (const side of [-1, 1]) {
          const lg = new THREE.Group(); lg.position.set(0, y, 0); lg.rotation.set(0.3, 0, side * 1.15)
          g.add(lg)
          put(lg, leafGeo(0.24, 0.075), lm)
          put(lg, leafGeo(0.18, 0.06), lm, [0, 0.05, 0.01], [0, 0, side * 0.5])
        }
      }
      // 饮片斜片
      const sl = new THREE.Group(); sl.position.set(0.58, -0.85, 0.28); sl.rotation.set(0.2, 0.3, 0.55); g.add(sl)
      const sideM = mat('#c39a58'), faceM = mat('#f0e0b8', { roughness: 0.9 })
      put(sl, new THREE.CylinderGeometry(0.27, 0.27, 0.09, 36), [sideM, faceM, faceM])
      put(sl, new THREE.TorusGeometry(0.17, 0.012, 8, 32), mat('#c39a58'), [0, 0.048, 0], [Math.PI / 2, 0, 0])
      put(sl, new THREE.TorusGeometry(0.08, 0.01, 8, 24), mat('#d8bd85'), [0, 0.049, 0], [Math.PI / 2, 0, 0])
      return g
    }
  },

  // 3 甘草 --------------------------------------------------------
  licorice: {
    label: '甘草',
    anchors: [
      { id: 'bark', label: '红棕栓皮', pos: [0, 0.12, 0.21] },
      { id: 'root', label: '坚实根体', pos: [0, -0.45, 0.2] },
      { id: 'slice', label: '调和诸药 · 饮片', pos: [0.52, -0.98, 0.32] }
    ],
    build() {
      const g = new THREE.Group()
      const barkM = mat('#96603c', { roughness: 0.95 })
      lathe(g, [[0.03, -1.02], [0.14, -0.9], [0.2, -0.4], [0.21, 0.1], [0.18, 0.42]], barkM)
      const groove = mat('#74482c', { roughness: 1 })
      for (let k = 0; k < 6; k++) {
        const a = (k / 6) * Math.PI * 2 + 0.3
        tube(g, [[Math.cos(a) * 0.19, -0.85, Math.sin(a) * 0.19], [Math.cos(a + 0.08) * 0.215, -0.2, Math.sin(a + 0.08) * 0.215], [Math.cos(a) * 0.18, 0.38, Math.sin(a) * 0.18]], 0.011, groove, 22, 5)
      }
      // 顶部断面
      put(g, new THREE.CylinderGeometry(0.18, 0.18, 0.04, 28), mat('#e8d3a2'), [0, 0.44, 0])
      // 饮片
      const sl = new THREE.Group(); sl.position.set(0.52, -1.0, 0.3); sl.rotation.set(0.1, -0.2, -0.35); g.add(sl)
      put(sl, new THREE.CylinderGeometry(0.26, 0.26, 0.08, 36), [mat('#7d4f30'), mat('#f2e2b6', { roughness: 0.92 }), mat('#f2e2b6')])
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2
        tube(sl, [[0, 0.045, 0], [Math.cos(a) * 0.2, 0.046, Math.sin(a) * 0.2]], 0.006, mat('#c9a86a'), 4, 4)
      }
      return g
    }
  },

  // 4 山药 --------------------------------------------------------
  yam: {
    label: '山药',
    anchors: [
      { id: 'tuber', label: '长圆柱根茎', pos: [0.02, -0.3, 0.17] },
      { id: 'skin', label: '须根痕 · 黏液', pos: [0.17, 0.16, 0.13] },
      { id: 'section', label: '白粉断面', pos: [0.48, -0.92, 0.26] }
    ],
    build() {
      const g = new THREE.Group()
      const yamM = mat('#e6dac0', { roughness: 0.92 })
      tube(g, [[0, -1.12, 0], [0.06, -0.6, 0.03], [-0.04, -0.05, 0.04], [0.02, 0.55, 0]], 0.155, yamM, 40, 14)
      // 须根痕斑点
      const spotM = mat('#b39a6e')
      for (let i = 0; i < 14; i++) {
        const y = -1 + (i / 14) * 1.4
        const a = i * 2.1
        put(g, new THREE.SphereGeometry(0.018, 7, 7), spotM, [Math.cos(a) * 0.15, y, Math.sin(a) * 0.15])
      }
      // 黏液滴
      put(g, new THREE.SphereGeometry(0.05, 12, 10), mat('#dcece6', { roughness: 0.15, transparent: true, opacity: 0.75 }), [0.16, 0.18, 0.13], [0, 0, 0], [1, 1.3, 1])
      // 断面片
      const sl = new THREE.Group(); sl.position.set(0.48, -0.95, 0.24); sl.rotation.set(0.15, 0.2, 0.4); g.add(sl)
      put(sl, new THREE.CylinderGeometry(0.22, 0.22, 0.07, 32), [mat('#d8c9a4'), mat('#f8f3e4', { roughness: 0.95 }), mat('#f8f3e4')])
      put(sl, new THREE.TorusGeometry(0.15, 0.008, 8, 28), mat('#e0d3b0'), [0, 0.037, 0], [Math.PI / 2, 0, 0])
      return g
    }
  },

  // 5 党参 --------------------------------------------------------
  codonopsis: {
    label: '党参',
    anchors: [
      { id: 'crown', label: '狮子盘头', pos: [0, 0.82, 0] },
      { id: 'rings', label: '环状横纹', pos: [0, 0.32, 0.15] },
      { id: 'root', label: '平和补气', pos: [0, -0.42, 0.15] }
    ],
    build() {
      const g = new THREE.Group()
      const rootM = mat('#c9a878', { roughness: 0.9 })
      lathe(g, [[0.02, -1.05], [0.06, -0.9], [0.11, -0.5], [0.14, -0.1], [0.13, 0.45], [0.1, 0.6]], rootM)
      // 环状横纹
      const ringM = mat('#a3824f', { roughness: 1 })
      for (let i = 0; i < 7; i++) {
        const y = 0.05 + i * 0.085
        const r = 0.14 - i * 0.004
        put(g, new THREE.TorusGeometry(r, 0.011, 7, 24), ringM, [0, y, 0], [Math.PI / 2, 0, 0])
      }
      // 狮子盘头：疣状茎痕簇
      const knobM = mat('#b3925f', { roughness: 0.95 })
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * Math.PI * 2
        const rr = 0.05 + (i % 3) * 0.035
        blob(g, 0.06 + (i % 2) * 0.015, '#b3925f', [Math.cos(a) * rr, 0.66 + (i % 4) * 0.05, Math.sin(a) * rr], [1, 0.85, 1], i + 3, { roughness: 0.95 })
      }
      put(g, new THREE.CylinderGeometry(0.05, 0.07, 0.22, 12), mat('#8f7044'), [0, 0.86, 0])
      return g
    }
  },

  // 6 当归 --------------------------------------------------------
  angelica: {
    label: '当归',
    anchors: [
      { id: 'head', label: '归头', pos: [0, 0.64, 0.2] },
      { id: 'body', label: '归身 · 棕色油点', pos: [0, 0.08, 0.22] },
      { id: 'tail', label: '归尾', pos: [0.28, -0.95, 0.06] }
    ],
    build() {
      const g = new THREE.Group()
      const m = mat('#c2a06e', { roughness: 0.85 })
      lathe(g, [[0.03, -0.4], [0.1, -0.25], [0.19, 0.0], [0.23, 0.3], [0.25, 0.55], [0.2, 0.68]], m)
      // 归头环纹
      for (const y of [0.52, 0.6]) put(g, new THREE.TorusGeometry(0.22, 0.014, 8, 28), mat('#a07c4c'), [0, y, 0], [Math.PI / 2, 0, 0])
      // 油点
      const oil = mat('#8a5a2b', { roughness: 0.4 })
      for (let i = 0; i < 14; i++) {
        const y = -0.15 + (i / 14) * 0.7
        const a = -0.9 + (i % 5) * 0.45
        const r = 0.21 - Math.max(0, y) * 0.05
        put(g, new THREE.SphereGeometry(0.017, 8, 8), oil, [Math.sin(a) * r * 0.6, y, Math.cos(a) * r * 0.85])
      }
      // 归尾分枝
      const tailM = mat('#b08a5a', { roughness: 0.9 })
      tube(g, [[0, -0.32, 0], [-0.12, -0.65, 0.03], [-0.22, -1.0, 0.05]], 0.045, tailM)
      tube(g, [[0.05, -0.32, 0], [0.16, -0.66, -0.02], [0.28, -0.98, 0.06]], 0.04, tailM)
      tube(g, [[-0.02, -0.34, 0], [0.0, -0.7, 0.1], [0.02, -1.06, 0.12]], 0.035, tailM)
      tube(g, [[0.1, -0.55, 0], [0.3, -0.8, 0.12], [0.4, -1.02, 0.1]], 0.022, tailM, 18, 7)
      return g
    }
  },

  // 7 枸杞 --------------------------------------------------------
  goji: {
    label: '枸杞子',
    anchors: [
      { id: 'fruit', label: '红实缀枝', pos: [0.32, 0.42, 0.22] },
      { id: 'branch', label: '果枝 · 刺', pos: [-0.16, -0.12, 0] },
      { id: 'leaf', label: '益精明目 · 枸杞叶', pos: [-0.46, 0.46, 0.12] }
    ],
    build() {
      const g = new THREE.Group()
      const wood = mat('#7a5a38', { roughness: 0.95 })
      tube(g, [[-0.55, -0.95, 0], [-0.3, -0.4, 0.05], [-0.05, 0.1, 0], [0.3, 0.55, 0.05]], 0.034, wood, 36, 9)
      tube(g, [[-0.05, 0.1, 0], [0.15, 0.3, 0.12], [0.35, 0.42, 0.18]], 0.02, wood, 16, 7)
      tube(g, [[-0.3, -0.4, 0.05], [-0.45, 0.0, 0.1], [-0.5, 0.35, 0.08]], 0.02, wood, 16, 7)
      const lm = mat('#6f8f52', { side: THREE.DoubleSide })
      const leafPts = [[-0.42, 0.1, 0.1, 0.7], [-0.5, 0.35, 0.08, 0.9], [0.05, 0.2, 0.05, -0.8], [0.2, 0.45, 0.1, -0.5], [-0.25, -0.2, 0.05, 0.6], [0.1, -0.1, 0.02, -0.7]]
      for (const [x, y, z, rz] of leafPts) {
        const lg = new THREE.Group(); lg.position.set(x, y, z); lg.rotation.set(0.4, 0.2, rz); g.add(lg)
        put(lg, leafGeo(0.3, 0.1), lm)
      }
      // 刺
      for (const [x, y, z, rz] of [[-0.1, 0.05, 0, 0.6], [0.12, 0.28, 0.1, -0.7]]) {
        put(g, new THREE.ConeGeometry(0.018, 0.12, 6), mat('#c9b489'), [x, y, z], [0, 0, rz])
      }
      // 浆果（椭圆）
      const berryM = mat('#d23b2a', { roughness: 0.3 })
      const berries = [[0.3, 0.4, 0.2], [0.42, 0.3, 0.16], [0.22, 0.28, 0.24], [0.36, 0.52, 0.1],
        [-0.48, 0.3, 0.14], [-0.4, 0.18, 0.18], [-0.55, 0.42, 0.05], [0.05, 0.05, 0.12], [0.12, -0.05, 0.16]]
      for (const [x, y, z] of berries) {
        tube(g, [[x, y + 0.12, z], [x, y + 0.05, z]], 0.008, wood, 4, 5)
        put(g, new THREE.SphereGeometry(0.075, 14, 12), berryM, [x, y, z], [0, 0, 0], [1, 1.35, 1])
      }
      return g
    }
  },

  // 8 熟地黄 ------------------------------------------------------
  rehmannia: {
    label: '熟地黄',
    anchors: [
      { id: 'root', label: '鲜地黄块根', pos: [-0.38, -0.18, 0.12] },
      { id: 'texture', label: '九蒸九晒 · 乌润', pos: [0.16, 0.12, 0.3] },
      { id: 'black', label: '滋阴填精', pos: [0.38, -0.42, 0.22] }
    ],
    build() {
      const g = new THREE.Group()
      // 鲜地黄（浅黄肉质块根，在左后）
      blob(g, 0.42, '#d8b98a', [-0.4, -0.2, -0.12], [0.85, 1.15, 0.8], 11, { roughness: 0.7 })
      tube(g, [[-0.4, 0.2, -0.12], [-0.42, 0.45, -0.1]], 0.03, mat('#8a7a4e'))
      // 熟地黄黑润块片
      blob(g, 0.4, '#241a14', [0.12, 0.12, 0.12], [1.15, 0.8, 0.95], 21, { roughness: 0.22, metalness: 0.08 })
      blob(g, 0.32, '#1c130e', [0.4, -0.4, 0.18], [1, 0.75, 1.05], 31, { roughness: 0.18, metalness: 0.1 })
      blob(g, 0.26, '#2e2118', [0.05, 0.5, -0.08], [1.1, 0.8, 1], 41, { roughness: 0.25 })
      // 光泽高光点
      put(g, new THREE.SphereGeometry(0.05, 10, 8), mat('#5a4636', { roughness: 0.1 }), [0.02, 0.28, 0.42], [0, 0, 0], [1.4, 0.6, 0.4])
      return g
    }
  },

  // 9 白术 --------------------------------------------------------
  baizhu: {
    label: '白术',
    anchors: [
      { id: 'rhizome', label: '瘤状肥厚根茎', pos: [0, 0.08, 0.38] },
      { id: 'nodule', label: '棕黄油点 · 清香', pos: [0.38, 0.28, 0.26] },
      { id: 'cut', label: '健脾安胎 · 切片', pos: [0.58, -0.72, 0.26] }
    ],
    build() {
      const g = new THREE.Group()
      blob(g, 0.42, '#c9a878', [0, 0, 0], [1.2, 0.95, 1], 5, { roughness: 0.95 })
      blob(g, 0.3, '#bd9a68', [0.34, 0.22, 0.1], [1, 0.9, 1], 8, { roughness: 0.95 })
      blob(g, 0.28, '#d0b184', [-0.32, -0.12, 0.08], [1, 0.85, 1], 13, { roughness: 0.95 })
      blob(g, 0.22, '#b8945f', [0.1, -0.3, 0.18], [1.1, 0.8, 1], 17, { roughness: 0.95 })
      // 瘤状突起
      for (let i = 0; i < 10; i++) {
        const a = i * 2.2
        blob(g, 0.07 + (i % 3) * 0.02, '#b3925f', [Math.cos(a) * 0.42, Math.sin(i * 1.7) * 0.28, Math.sin(a) * 0.3], [1, 1, 1], i + 50, { roughness: 0.95 })
      }
      // 油点
      const oil = mat('#8a5a2b', { roughness: 0.45 })
      for (let i = 0; i < 12; i++) {
        const a = i * 1.9
        put(g, new THREE.SphereGeometry(0.016, 8, 8), oil, [Math.cos(a) * 0.4, 0.1 + Math.sin(i) * 0.25, 0.32 + Math.sin(a) * 0.1])
      }
      // 切片
      const sl = new THREE.Group(); sl.position.set(0.58, -0.78, 0.24); sl.rotation.set(0.2, 0.3, 0.5); g.add(sl)
      put(sl, new THREE.CylinderGeometry(0.22, 0.22, 0.12, 30), [mat('#a9854f'), mat('#e3d0a4', { roughness: 0.9 }), mat('#e3d0a4')])
      for (let i = 0; i < 7; i++) {
        const a = i * 0.9
        put(sl, new THREE.SphereGeometry(0.014, 7, 7), oil, [Math.cos(a) * 0.13, 0.065, Math.sin(a) * 0.13])
      }
      return g
    }
  },

  // 10 麦冬 -------------------------------------------------------
  ophiopogon: {
    label: '麦冬',
    anchors: [
      { id: 'leaf', label: '丛生细叶 · 沿阶草', pos: [0, 0.78, 0] },
      { id: 'tuber', label: '纺锤块根', pos: [0, -0.86, 0.18] },
      { id: 'fiber', label: '润肺清心 · 细根', pos: [0.12, -1.06, 0.06] }
    ],
    build() {
      const g = new THREE.Group()
      const lm = mat('#4f7a4a', { side: THREE.DoubleSide, roughness: 0.85 })
      const lm2 = mat('#5d8a55', { side: THREE.DoubleSide, roughness: 0.85 })
      // 叶丛（细长 blades 从基部放射）
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * Math.PI * 2
        const tilt = 0.25 + (i % 3) * 0.18
        const lg = new THREE.Group()
        lg.position.set(0, -0.5, 0)
        lg.rotation.set(Math.sin(a) * tilt, 0, Math.cos(a) * tilt)
        g.add(lg)
        put(lg, leafGeo(1.15 - (i % 3) * 0.12, 0.045), i % 2 ? lm : lm2, [0, 0, 0], [0, 0, 0])
      }
      // 须根与纺锤块根
      const rootM = mat('#e6d7b2', { roughness: 0.85 })
      const tubers = [[-0.26, -0.82, 0.1], [0.2, -0.88, 0], [0.02, -0.98, -0.12], [0.36, -0.72, 0.16], [-0.36, -0.74, -0.1]]
      for (const [x, y, z] of tubers) {
        tube(g, [[0, -0.52, 0], [x * 0.6, y + 0.2, z * 0.6], [x, y + 0.12, z]], 0.012, mat('#cbb489'), 14, 6)
        put(g, new THREE.SphereGeometry(0.12, 14, 12), rootM, [x, y, z], [0, 0, 0], [0.62, 1.5, 0.62])
      }
      const fiberM = mat('#d8c6a0')
      for (let i = 0; i < 6; i++) {
        const x = -0.2 + i * 0.08
        tube(g, [[x, -0.95, 0.05], [x + (i % 2 ? 0.05 : -0.04), -1.12 - (i % 3) * 0.03, 0.08]], 0.008, fiberM, 10, 5)
      }
      return g
    }
  },

  // 11 金银花 -----------------------------------------------------
  honeysuckle: {
    label: '金银花',
    anchors: [
      { id: 'flower', label: '金银双色花蕾', pos: [0.32, 0.52, 0.22] },
      { id: 'vine', label: '缠绕藤茎 · 忍冬', pos: [-0.12, -0.18, 0] },
      { id: 'leaf', label: '清热解毒 · 叶', pos: [-0.48, 0.28, 0.16] }
    ],
    build() {
      const g = new THREE.Group()
      const wood = mat('#6b5236', { roughness: 0.95 })
      tube(g, [[-0.6, -0.85, 0], [-0.35, -0.3, 0.06], [-0.05, 0.15, 0], [0.25, 0.62, 0.06]], 0.028, wood, 40, 9)
      tube(g, [[-0.35, -0.3, 0.06], [-0.5, 0.1, 0.12], [-0.48, 0.45, 0.1]], 0.018, wood, 18, 7)
      const lm = mat('#557a48', { side: THREE.DoubleSide })
      for (const [x, y, z, rz] of [[-0.45, 0.15, 0.12, 0.8], [-0.5, 0.42, 0.1, 0.5], [0.0, 0.05, 0.04, -0.9], [0.18, 0.4, 0.08, -0.6], [-0.2, -0.45, 0.05, 0.7]]) {
        const lg = new THREE.Group(); lg.position.set(x, y, z); lg.rotation.set(0.4, 0.3, rz); g.add(lg)
        put(lg, leafGeo(0.28, 0.11), lm)
      }
      // 管状花（成对）
      const white = mat('#f2efe2', { roughness: 0.55 })
      const yellow = mat('#e8c95a', { roughness: 0.5 })
      const flowerAt = (x, y, z, rz, open) => {
        const fg = new THREE.Group(); fg.position.set(x, y, z); fg.rotation.set(0.3, 0, rz); g.add(fg)
        put(fg, new THREE.CylinderGeometry(0.022, 0.045, 0.34, 12), white, [0, 0, 0])
        if (open) {
          for (let i = 0; i < 5; i++) {
            const a = (i / 5) * Math.PI * 2
            put(fg, new THREE.ConeGeometry(0.028, 0.12, 6), yellow, [Math.cos(a) * 0.03, 0.22, Math.sin(a) * 0.03], [Math.sin(a) * 0.9, 0, -Math.cos(a) * 0.9])
          }
          put(fg, new THREE.SphereGeometry(0.02, 8, 8), mat('#c9a23f'), [0, 0.2, 0])
        } else {
          put(fg, new THREE.SphereGeometry(0.04, 10, 8), yellow, [0, 0.18, 0], [0, 0, 0], [1, 1.6, 1])
        }
      }
      flowerAt(0.28, 0.5, 0.18, -0.5, true)
      flowerAt(0.42, 0.42, 0.14, -0.9, false)
      flowerAt(0.18, 0.38, 0.24, -0.2, true)
      flowerAt(-0.48, 0.42, 0.14, 0.7, false)
      flowerAt(-0.4, 0.28, 0.18, 1.0, true)
      return g
    }
  },

  // 12 菊花 -------------------------------------------------------
  chrysanthemum: {
    label: '菊花',
    anchors: [
      { id: 'inflorescence', label: '头状花序', pos: [0, 0.64, 0.18] },
      { id: 'petal', label: '舌状花瓣', pos: [0.44, 0.74, 0.12] },
      { id: 'stem', label: '茎 · 平肝明目', pos: [0, -0.42, 0.06] }
    ],
    build() {
      const g = new THREE.Group()
      const stemM = mat('#5d7d4a')
      tube(g, [[0, -1.05, 0], [0.02, -0.4, 0], [0, 0.35, 0]], 0.032, stemM, 24, 9)
      const lm = mat('#648a52', { side: THREE.DoubleSide })
      for (const [y, rz, side] of [[-0.7, 0.9, 1], [-0.35, -0.9, -1], [0.0, 0.7, 1]]) {
        const lg = new THREE.Group(); lg.position.set(0, y, 0); lg.rotation.set(0.35, 0, rz); g.add(lg)
        put(lg, leafGeo(0.42, 0.17, true), lm)
      }
      // 花序（面向 +Z）
      const head = new THREE.Group(); head.position.set(0, 0.62, 0); head.rotation.x = -0.15; g.add(head)
      put(head, new THREE.SphereGeometry(0.13, 18, 14), mat('#7a8a4e'), [0, 0, -0.05])
      const petalGeo = new THREE.SphereGeometry(1, 10, 8)
      const layers = [
        { n: 16, r: 0.2, len: 0.2, wid: 0.05, color: '#f5efd9', z: 0 },
        { n: 14, r: 0.13, len: 0.17, wid: 0.05, color: '#f2dfa0', z: 0.03 },
        { n: 10, r: 0.07, len: 0.13, wid: 0.045, color: '#e9c46a', z: 0.06 }
      ]
      for (const L of layers) {
        const pm = mat(L.color, { roughness: 0.6 })
        for (let i = 0; i < L.n; i++) {
          const a = (i / L.n) * Math.PI * 2 + L.r
          const p = put(head, petalGeo, pm, [Math.cos(a) * L.r, Math.sin(a) * L.r, L.z], [0, 0, a - Math.PI / 2], [L.wid, L.len, 0.018])
          p.castShadow = false
        }
      }
      put(head, new THREE.SphereGeometry(0.11, 18, 14), mat('#d9a441', { roughness: 0.8 }), [0, 0, 0.08], [0, 0, 0], [1, 1, 0.55])
      return g
    }
  },

  // 13 薄荷 -------------------------------------------------------
  mint: {
    label: '薄荷',
    anchors: [
      { id: 'leaf', label: '对生锯齿叶 · 清凉', pos: [0.34, 0.32, 0.14] },
      { id: 'stem', label: '方柱形茎', pos: [0, -0.32, 0] },
      { id: 'spike', label: '轮伞花序', pos: [0, 0.92, 0] }
    ],
    build() {
      const g = new THREE.Group()
      // 四棱茎
      put(g, new THREE.CylinderGeometry(0.034, 0.04, 1.5, 4), mat('#6f8f5a', { roughness: 0.8 }), [0, -0.25, 0], [0, Math.PI / 4, 0])
      const lm = mat('#5c8a52', { side: THREE.DoubleSide, roughness: 0.8 })
      const nodes = [-0.75, -0.35, 0.05, 0.4]
      nodes.forEach((y, ni) => {
        for (const side of [-1, 1]) {
          const lg = new THREE.Group(); lg.position.set(0, y, 0); lg.rotation.set(0.25, 0, side * (1.05 + ni * 0.05)); g.add(lg)
          put(lg, leafGeo(0.36 - ni * 0.02, 0.16, true), lm)
          // 叶脉
          tube(lg, [[0, 0.02, 0.012], [0, 0.3, 0.014]], 0.005, mat('#9cbb8c'), 6, 4)
        }
      })
      // 顶端轮伞花序
      const flowerM = mat('#b9a7c9', { roughness: 0.6 })
      for (let n = 0; n < 5; n++) {
        const y = 0.62 + n * 0.075
        for (let i = 0; i < 5; i++) {
          const a = (i / 5) * Math.PI * 2 + n
          put(g, new THREE.SphereGeometry(0.032, 8, 8), flowerM, [Math.cos(a) * 0.05, y, Math.sin(a) * 0.05])
        }
      }
      put(g, new THREE.SphereGeometry(0.04, 10, 8), mat('#8fa878'), [0, 1.0, 0])
      return g
    }
  },

  // 14 连翘 -------------------------------------------------------
  forsythia: {
    label: '连翘',
    anchors: [
      { id: 'fruit', label: '卵形蒴果', pos: [0.26, 0.36, 0.16] },
      { id: 'branch', label: '果枝 · 黄绶带', pos: [-0.16, -0.12, 0] },
      { id: 'shell', label: '青翘 / 老翘果壳', pos: [0.52, 0.06, 0.22] }
    ],
    build() {
      const g = new THREE.Group()
      const wood = mat('#7d6244', { roughness: 0.95 })
      tube(g, [[-0.55, -0.9, 0], [-0.25, -0.35, 0.04], [0.05, 0.15, 0], [0.42, 0.62, 0.05]], 0.03, wood, 36, 9)
      const lm = mat('#6f8f52', { side: THREE.DoubleSide })
      for (const [x, y, z, rz] of [[-0.3, -0.3, 0.05, 0.8], [0.1, 0.2, 0.02, -0.8], [0.3, 0.5, 0.05, -0.5]]) {
        const lg = new THREE.Group(); lg.position.set(x, y, z); lg.rotation.set(0.4, 0.2, rz); g.add(lg)
        put(lg, leafGeo(0.26, 0.1), lm)
      }
      const fruitM = mat('#c9a24b', { roughness: 0.7 })
      const fruits = [[0.24, 0.34, 0.14], [0.38, 0.22, 0.1], [0.12, 0.12, 0.16], [-0.1, -0.1, 0.1], [0.3, -0.18, 0.12]]
      for (const [x, y, z] of fruits) {
        tube(g, [[x, y + 0.16, z], [x, y + 0.08, z]], 0.008, wood, 4, 5)
        put(g, new THREE.SphereGeometry(0.1, 14, 12), fruitM, [x, y, z], [0.1, 0, 0], [0.72, 1.35, 0.72])
        put(g, new THREE.ConeGeometry(0.03, 0.09, 8), mat('#a8843a'), [x, y + 0.15, z])
      }
      // 开裂老翘果壳
      const shell = new THREE.Group(); shell.position.set(0.52, 0.02, 0.2); shell.rotation.set(0.3, 0.2, -0.4); g.add(shell)
      const halfGeo = new THREE.SphereGeometry(0.13, 16, 12, 0, Math.PI * 2, 0, Math.PI / 2)
      put(shell, halfGeo, mat('#d8b86a', { side: THREE.DoubleSide, roughness: 0.8 }), [0, 0, 0], [Math.PI, 0, 0], [0.8, 1.2, 0.8])
      put(shell, halfGeo, mat('#c9a24b', { side: THREE.DoubleSide, roughness: 0.8 }), [0.06, 0.02, 0.02], [Math.PI * 0.85, 0.3, 0.4], [0.8, 1.2, 0.8])
      return g
    }
  },

  // 15 陈皮 -------------------------------------------------------
  tangerine: {
    label: '陈皮',
    anchors: [
      { id: 'peel', label: '卷曲果皮 · 陈化', pos: [0, 0.18, 0.12] },
      { id: 'oilcell', label: '点状油室', pos: [0.38, 0.42, 0.22] },
      { id: 'inner', label: '橘白 · 理气化痰', pos: [-0.32, -0.32, 0.16] }
    ],
    build() {
      const g = new THREE.Group()
      const peelM = mat('#d97b2b', { roughness: 0.62 })
      const peelDark = mat('#b35e1e', { roughness: 0.7 })
      const curl = (x, y, z, R, arc, rz, ry, scale = 1) => {
        const cg = new THREE.Group(); cg.position.set(x, y, z); cg.rotation.set(0.2, ry, rz); cg.scale.setScalar(scale); g.add(cg)
        put(cg, new THREE.TorusGeometry(R, 0.11, 14, 44, arc), peelM, [0, 0, 0], [0, 0, 0], [1, 1, 0.55])
        // 油室点
        for (let i = 0; i < 12; i++) {
          const u = (i / 12) * arc
          put(cg, new THREE.SphereGeometry(0.016, 7, 7), peelDark,
            [(R + 0.09) * Math.cos(u), (R + 0.09) * Math.sin(u), 0.07])
        }
        return cg
      }
      curl(0, 0.05, 0, 0.42, Math.PI * 1.25, 0.7, 0.1)
      curl(-0.38, -0.4, 0.1, 0.3, Math.PI * 1.15, -0.5, 0.5, 0.85)
      curl(0.4, -0.42, -0.08, 0.28, Math.PI * 1.3, 2.2, -0.4, 0.8)
      // 橘白（内面海绵层）
      put(g, new THREE.TorusGeometry(0.3, 0.075, 12, 36, Math.PI * 1.1), mat('#f0e6cf', { roughness: 0.95 }), [-0.3, -0.3, 0.14], [0.2, 0.4, -0.5], [1, 1, 0.5])
      return g
    }
  },

  // 16 肉桂 -------------------------------------------------------
  cinnamon: {
    label: '肉桂',
    anchors: [
      { id: 'quill', label: '桂筒 · 卷筒树皮', pos: [0, 0.22, 0.17] },
      { id: 'bark', label: '红棕油层 · 桂皮醛', pos: [0.14, 0.42, 0.16] },
      { id: 'cross', label: '断面黄线 · 温通经脉', pos: [0.52, -0.74, 0.22] }
    ],
    build() {
      const g = new THREE.Group()
      const barkM = mat('#96603c', { roughness: 0.75, side: THREE.DoubleSide })
      const innerM = mat('#b07a4e', { roughness: 0.7, side: THREE.DoubleSide })
      const quill = (x, y, z, h, r, ry = 0) => {
        const q = new THREE.Group(); q.position.set(x, y, z); q.rotation.y = ry; g.add(q)
        put(q, new THREE.CylinderGeometry(r, r, h, 28, 1, true, 0.2, Math.PI * 1.55), barkM)
        put(q, new THREE.CylinderGeometry(r * 0.82, r * 0.82, h * 0.98, 24, 1, true, 0.2, Math.PI * 1.5), innerM, [0.01, 0, 0])
        put(q, new THREE.TorusGeometry(r, 0.016, 8, 28), mat('#6f4528'), [0, h / 2, 0], [Math.PI / 2, 0, 0])
        put(q, new THREE.TorusGeometry(r, 0.016, 8, 28), mat('#6f4528'), [0, -h / 2, 0], [Math.PI / 2, 0, 0])
        return q
      }
      quill(0, 0, 0, 1.25, 0.17, 0.2)
      quill(-0.34, -0.18, 0.06, 1.0, 0.14, 1.1)
      quill(0.32, -0.22, -0.1, 0.9, 0.13, -0.8)
      // 断面片
      const cr = new THREE.Group(); cr.position.set(0.52, -0.78, 0.2); cr.rotation.set(0.1, 0.2, 0.2); g.add(cr)
      put(cr, new THREE.CylinderGeometry(0.17, 0.17, 0.06, 30), [mat('#7d4f30'), mat('#c98f5a'), mat('#c98f5a')])
      put(cr, new THREE.TorusGeometry(0.12, 0.01, 8, 26), mat('#d9b06a'), [0, 0.033, 0], [Math.PI / 2, 0, 0])
      return g
    }
  },

  // 17 艾草 -------------------------------------------------------
  mugwort: {
    label: '艾草',
    anchors: [
      { id: 'leaf', label: '羽状裂叶', pos: [0.4, 0.26, 0.12] },
      { id: 'fuzz', label: '叶背灰白绒毛 · 艾绒', pos: [-0.36, 0.02, 0.14] },
      { id: 'stem', label: '灸法之本 · 艾', pos: [0, -0.42, 0] }
    ],
    build() {
      const g = new THREE.Group()
      put(g, new THREE.CylinderGeometry(0.028, 0.038, 1.5, 10), mat('#7a8a5e', { roughness: 0.9 }), [0, -0.15, 0])
      const upper = mat('#6f8f5a', { side: THREE.DoubleSide, roughness: 0.85 })
      const fuzzM = mat('#e8ecdd', { side: THREE.DoubleSide, roughness: 1 })
      const nodes = [-0.7, -0.35, 0, 0.35]
      nodes.forEach((y, ni) => {
        for (const side of [-1, 1]) {
          const lg = new THREE.Group(); lg.position.set(0, y, 0); lg.rotation.set(0.3, side * 0.15, side * (1.0 + ni * 0.08)); g.add(lg)
          put(lg, leafGeo(0.52, 0.2, true), upper, [0, 0, 0.004])
          put(lg, leafGeo(0.48, 0.18, true), fuzzM, [0, 0.01, -0.006])
          // 侧裂小叶
          for (let k = 1; k <= 3; k++) {
            const t = k / 4
            for (const s2 of [-1, 1]) {
              const sub = new THREE.Group(); sub.position.set(0, 0.52 * t, 0.005); sub.rotation.z = s2 * 0.9; lg.add(sub)
              put(sub, leafGeo(0.16, 0.06, true), upper)
            }
          }
        }
      })
      return g
    }
  },

  // 18 茯苓 -------------------------------------------------------
  poria: {
    label: '茯苓',
    anchors: [
      { id: 'sclerotium', label: '黑褐菌核', pos: [-0.2, -0.1, 0.42] },
      { id: 'skin', label: '粗糙外皮 · 茯苓皮', pos: [-0.52, 0.26, 0.26] },
      { id: 'cube', label: '白云苓块', pos: [0.46, -0.5, 0.32] }
    ],
    build() {
      const g = new THREE.Group()
      blob(g, 0.55, '#6b5138', [-0.22, -0.12, 0], [1.15, 0.95, 1], 7, { roughness: 1 })
      // 外皮皱纹条
      const wrinkle = mat('#4e3a28', { roughness: 1 })
      for (let i = 0; i < 7; i++) {
        const y = -0.4 + i * 0.11
        tube(g, [[-0.6 + (i % 2) * 0.1, y, 0.35], [-0.25, y + 0.04, 0.5], [0.1, y - 0.02, 0.42]], 0.012, wrinkle, 12, 5)
      }
      // 白色苓块
      const cubeM = mat('#f2ead8', { roughness: 0.82 })
      const cubes = [[0.45, -0.55, 0.18, 0.28, 0.3], [0.18, -0.78, 0.28, 0.24, 0.9], [0.62, -0.34, -0.02, 0.26, 0.15], [0.34, -0.24, 0.32, 0.22, 1.2]]
      for (const [x, y, z, sz, ry] of cubes) {
        put(g, new THREE.BoxGeometry(sz, sz, sz), cubeM, [x, y, z], [0.15, ry, 0.1])
      }
      return g
    }
  },

  // 19 大枣 -------------------------------------------------------
  jujube: {
    label: '大枣',
    anchors: [
      { id: 'fruit', label: '红熟枣果', pos: [0.16, 0.26, 0.22] },
      { id: 'branch', label: '之字形果枝 · 托刺', pos: [-0.12, -0.12, 0] },
      { id: 'flesh', label: '糖性果肉', pos: [0.46, -0.6, 0.32] }
    ],
    build() {
      const g = new THREE.Group()
      const wood = mat('#8a6238', { roughness: 0.95 })
      tube(g, [[-0.55, -0.85, 0], [-0.2, -0.4, 0.04], [-0.3, 0.0, 0], [0.05, 0.3, 0.05], [0.4, 0.55, 0.02]], 0.03, wood, 40, 9)
      const lm = mat('#6f8f52', { side: THREE.DoubleSide })
      for (const [x, y, z, rz] of [[-0.28, -0.1, 0.04, 0.8], [0.08, 0.25, 0.05, -0.7], [0.3, 0.5, 0.02, -0.4]]) {
        const lg = new THREE.Group(); lg.position.set(x, y, z); lg.rotation.set(0.4, 0.2, rz); g.add(lg)
        put(lg, leafGeo(0.26, 0.1), lm)
      }
      const dateM = mat('#9e2f22', { roughness: 0.38 })
      const dates = [[0.12, 0.2, 0.16], [0.3, 0.08, 0.2], [-0.2, -0.2, 0.12], [-0.34, 0.22, 0.06], [0.36, -0.12, 0.16], [-0.05, -0.42, 0.1], [0.18, -0.5, 0.2]]
      for (const [x, y, z] of dates) {
        tube(g, [[x, y + 0.14, z], [x, y + 0.07, z]], 0.008, wood, 4, 5)
        put(g, new THREE.SphereGeometry(0.095, 14, 12), dateM, [x, y, z], [0, 0, 0], [0.85, 1.25, 0.85])
      }
      // 切开的枣（露出果肉）
      put(g, new THREE.SphereGeometry(0.1, 14, 12), dateM, [0.46, -0.62, 0.2], [0, 0, 0], [0.85, 1.25, 0.85])
      put(g, new THREE.SphereGeometry(0.075, 12, 10), mat('#c98a5a', { roughness: 0.6 }), [0.46, -0.62, 0.28], [0, 0, 0], [0.75, 1.05, 0.35])
      return g
    }
  },

  // 20 龙眼肉 -----------------------------------------------------
  longan: {
    label: '龙眼肉',
    anchors: [
      { id: 'shell', label: '黄褐色瘤点果壳', pos: [-0.16, 0.26, 0.22] },
      { id: 'fruit', label: '成串果穗', pos: [0.06, 0.12, 0.26] },
      { id: 'flesh', label: '半透明假种皮', pos: [0.42, -0.5, 0.3] }
    ],
    build() {
      const g = new THREE.Group()
      const wood = mat('#7a5a38', { roughness: 0.95 })
      tube(g, [[-0.5, -0.8, 0], [-0.2, -0.3, 0.05], [0, 0.2, 0], [0.25, 0.55, 0.04]], 0.032, wood, 36, 9)
      // 羽状复叶
      const lm = mat('#4f7a4a', { side: THREE.DoubleSide })
      for (let n = 0; n < 3; n++) {
        const y = 0.1 + n * 0.18
        for (const side of [-1, 1]) {
          const lg = new THREE.Group(); lg.position.set(0.02, y, 0); lg.rotation.set(0.3, 0, side * 1.2); g.add(lg)
          put(lg, leafGeo(0.4, 0.09), lm)
        }
      }
      // 果串
      const shellM = mat('#b08a5a', { roughness: 0.85 })
      const fruits = [[-0.15, 0.25, 0.15], [0.05, 0.15, 0.2], [0.2, 0.28, 0.1], [-0.05, -0.02, 0.18], [0.18, -0.1, 0.16], [-0.22, 0.02, 0.1]]
      for (const [x, y, z] of fruits) {
        tube(g, [[x * 0.5, y + 0.18, z * 0.5], [x, y + 0.12, z]], 0.009, wood, 6, 5)
        put(g, new THREE.SphereGeometry(0.13, 16, 14), shellM, [x, y, z])
        for (let k = 0; k < 5; k++) {
          const a = k * 1.7
          put(g, new THREE.SphereGeometry(0.014, 6, 6), mat('#8f6c42'), [x + Math.cos(a) * 0.12, y + Math.sin(k) * 0.08, z + Math.sin(a) * 0.12])
        }
      }
      // 剥开的龙眼（半透明果肉）
      put(g, new THREE.SphereGeometry(0.14, 16, 14), shellM, [0.42, -0.52, 0.18], [0, 0, 0], [1, 0.9, 0.9])
      put(g, new THREE.SphereGeometry(0.115, 16, 14), mat('#f7f2e2', { roughness: 0.22, transparent: true, opacity: 0.94 }), [0.42, -0.52, 0.28])
      put(g, new THREE.SphereGeometry(0.05, 12, 10), mat('#3a2a1c', { roughness: 0.4 }), [0.42, -0.52, 0.36])
      return g
    }
  },

  // 21 阿胶 -------------------------------------------------------
  ejiao: {
    label: '阿胶',
    anchors: [
      { id: 'block', label: '琥珀胶块', pos: [-0.26, 0.12, 0.16] },
      { id: 'texture', label: '透光断面', pos: [-0.52, -0.46, 0.24] },
      { id: 'mark', label: '胶块印字', pos: [0.16, 0.02, 0.17] }
    ],
    build() {
      const g = new THREE.Group()
      const gel = mat('#43200f', { roughness: 0.16, metalness: 0.08 })
      const gel2 = mat('#35180c', { roughness: 0.2, metalness: 0.06 })
      // 主胶块
      const main = new THREE.Group(); main.position.set(0, 0, 0); main.rotation.y = -0.18; g.add(main)
      put(main, new THREE.BoxGeometry(0.98, 0.56, 0.24), gel)
      const labelTex = textPlateTexture('阿胶')
      put(main, new THREE.PlaneGeometry(0.52, 0.26), new THREE.MeshStandardMaterial({ map: labelTex, roughness: 0.5 }), [0, 0.02, 0.125])
      // 叠放的第二块
      const top = new THREE.Group(); top.position.set(-0.12, 0.44, -0.06); top.rotation.set(0.05, 0.18, 0.04); g.add(top)
      put(top, new THREE.BoxGeometry(0.82, 0.5, 0.22), gel2)
      // 第三块
      const side = new THREE.Group(); side.position.set(0.56, -0.42, 0.08); side.rotation.set(0.1, -0.5, 0.12); g.add(side)
      put(side, new THREE.BoxGeometry(0.7, 0.42, 0.18), gel)
      // 透光碎片
      const shard = put(g, new THREE.BoxGeometry(0.18, 0.3, 0.03), mat('#6b3a20', { roughness: 0.12, transparent: true, opacity: 0.85 }), [-0.52, -0.46, 0.22], [0.2, 0.4, 0.25])
      shard.castShadow = true
      // 边缘高光
      put(g, new THREE.BoxGeometry(0.9, 0.02, 0.01), mat('#7a4a2c', { roughness: 0.1 }), [0, 0.26, 0.13], [0, -0.18, 0])
      return g
    }
  }
}

export const GLB_ANCHORS = [
  { id: 'glb-top', label: '模型顶部', pos: [0, 0.95, 0] },
  { id: 'glb-body', label: '模型主体', pos: [0, 0, 0.32] },
  { id: 'glb-base', label: '模型基部', pos: [0, -0.95, 0] },
  { id: 'glb-detail', label: '关键细节', pos: [0, 0.25, 0.78] }
]

export const MODEL_KINDS = Object.keys(PRESETS)
export function modelLabel(kind) { return PRESETS[kind]?.label || kind }

/** 展柜当前生效的标注锚点（自定义 GLB 用通用锚点） */
export function anchorsForCase(caseData) {
  if (caseData?.modelUrl) return GLB_ANCHORS
  return PRESETS[caseData?.modelKind]?.anchors || PRESETS.ginseng.anchors
}

/** 构建预设模型，并在组内放置同名锚点 Object3D（name = anchor:<id>） */
export function createPresetModel(kind) {
  const preset = PRESETS[kind] || PRESETS.ginseng
  const group = preset.build()
  for (const a of preset.anchors) {
    const marker = new THREE.Object3D()
    marker.name = `anchor:${a.id}`
    marker.position.set(a.pos[0], a.pos[1], a.pos[2])
    group.add(marker)
  }
  return { group, anchors: preset.anchors }
}

export { PRESETS }
