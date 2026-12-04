// AR / 预览共用的 Three.js 场景：透明渲染（叠加相机画面）、轨道旋转缩放、
// 预设程序化模型或上传的 GLB、锚点屏幕投影、激活标注光环。
import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { createPresetModel, anchorsForCase, GLB_ANCHORS } from './herbModels.js'

const TARGET_SIZE = 2.3

export class ARScene {
  /**
   * @param {HTMLElement} container
   * @param {object} opts { onFrame, onViewChange, autoRotate, showShadow }
   */
  constructor(container, opts = {}) {
    this.container = container
    this.opts = opts
    this.onFrame = opts.onFrame || null
    this.onViewChange = opts.onViewChange || null
    this.raf = 0
    this.disposed = false
    this.anchorObjects = []
    this.anchorMeta = []
    this.activeAnchorId = null

    const w = container.clientWidth || window.innerWidth
    const h = container.clientHeight || window.innerHeight

    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' })
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
    this.renderer.setSize(w, h)
    this.renderer.setClearColor(0x000000, 0)
    this.renderer.shadowMap.enabled = true
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping
    this.renderer.toneMappingExposure = 1.12
    this.renderer.outputColorSpace = THREE.SRGBColorSpace
    this.renderer.domElement.style.touchAction = 'none'
    container.appendChild(this.renderer.domElement)

    this.scene = new THREE.Scene()
    this.camera = new THREE.PerspectiveCamera(42, w / h, 0.05, 100)
    this.camera.position.set(1.15, 0.65, 3.35)

    // 灯光（博物馆暖光）
    const hemi = new THREE.HemisphereLight(0xfff2dd, 0x3a2f22, 1.05)
    this.scene.add(hemi)
    const key = new THREE.DirectionalLight(0xffe6c4, 1.9)
    key.position.set(3.2, 5, 4)
    key.castShadow = true
    key.shadow.mapSize.set(1024, 1024)
    key.shadow.camera.near = 0.5; key.shadow.camera.far = 15
    key.shadow.camera.left = -3; key.shadow.camera.right = 3
    key.shadow.camera.top = 3; key.shadow.camera.bottom = -3
    key.shadow.bias = -0.0004
    this.scene.add(key)
    const fill = new THREE.DirectionalLight(0xbcd0ff, 0.4)
    fill.position.set(-4, 2, -3)
    this.scene.add(fill)
    const front = new THREE.PointLight(0xffd9a8, 0.55, 12)
    front.position.set(0, 0.6, 3.2)
    this.scene.add(front)

    // 地面柔影（径向渐变贴图）
    this.shadowBlob = this.createShadowBlob()
    this.scene.add(this.shadowBlob)

    // 模型根节点
    this.modelRoot = new THREE.Group()
    this.scene.add(this.modelRoot)

    // 激活标注光环
    this.halo = new THREE.Mesh(
      new THREE.RingGeometry(0.1, 0.135, 40),
      new THREE.MeshBasicMaterial({ color: 0xffd98a, transparent: true, opacity: 0.95, side: THREE.DoubleSide, depthWrite: false })
    )
    this.halo.visible = false
    this.scene.add(this.halo)

    this.controls = new OrbitControls(this.camera, this.renderer.domElement)
    this.controls.enableDamping = true
    this.controls.dampingFactor = 0.08
    this.controls.enablePan = false
    this.controls.minDistance = 1.7
    this.controls.maxDistance = 6.2
    this.controls.minPolarAngle = 0.18
    this.controls.maxPolarAngle = Math.PI * 0.88
    this.controls.rotateSpeed = 0.9
    this.controls.zoomSpeed = 0.85
    this.controls.autoRotate = !!opts.autoRotate
    this.controls.autoRotateSpeed = 0.55
    this._onInteract = () => { this.controls.autoRotate = false }
    this.controls.addEventListener('start', this._onInteract)
    this.controls.addEventListener('end', () => this.onViewChange && this.onViewChange(this.getView()))

    this.clock = new THREE.Clock()
    this._vec = new THREE.Vector3()

    this.ro = new ResizeObserver(() => this.resize())
    this.ro.observe(container)

    this.loop = this.loop.bind(this)
    this.raf = requestAnimationFrame(this.loop)
  }

  createShadowBlob() {
    const c = document.createElement('canvas')
    c.width = c.height = 256
    const ctx = c.getContext('2d')
    const grad = ctx.createRadialGradient(128, 128, 10, 128, 128, 128)
    grad.addColorStop(0, 'rgba(0,0,0,0.42)')
    grad.addColorStop(0.55, 'rgba(0,0,0,0.18)')
    grad.addColorStop(1, 'rgba(0,0,0,0)')
    ctx.fillStyle = grad
    ctx.fillRect(0, 0, 256, 256)
    const tex = new THREE.CanvasTexture(c)
    const m = new THREE.Mesh(
      new THREE.CircleGeometry(1.55, 40),
      new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false })
    )
    m.rotation.x = -Math.PI / 2
    m.position.y = -1.2
    return m
  }

  resize() {
    if (this.disposed) return
    const w = this.container.clientWidth || window.innerWidth
    const h = this.container.clientHeight || window.innerHeight
    if (!w || !h) return
    this.camera.aspect = w / h
    this.camera.updateProjectionMatrix()
    this.renderer.setSize(w, h)
  }

  /** 载入展柜模型；GLB 失败时回退到对应程序化预设 */
  async loadCase(caseData) {
    this.clearModel()
    let built = null
    let usedFallback = false
    if (caseData.modelUrl) {
      try {
        const loader = new GLTFLoader()
        const gltf = await loader.loadAsync(caseData.modelUrl)
        built = { group: gltf.scene, anchors: GLB_ANCHORS }
      } catch (err) {
        console.warn('[ARScene] GLB 加载失败，回退程序化模型：', err)
        usedFallback = true
        built = createPresetModel(caseData.modelKind || 'ginseng')
      }
    } else {
      built = createPresetModel(caseData.modelKind || 'ginseng')
    }

    this.inner = built.group
    this.modelRoot.add(this.inner)

    // 归一化：最大边 -> TARGET_SIZE，包围盒中心移到原点
    const box = new THREE.Box3().setFromObject(this.inner)
    const size = box.getSize(new THREE.Vector3())
    const center = box.getCenter(new THREE.Vector3())
    const maxDim = Math.max(size.x, size.y, size.z) || 1
    const k = TARGET_SIZE / maxDim
    this.inner.scale.setScalar(k)
    this.inner.position.set(-center.x * k, -center.y * k, -center.z * k)

    this.anchorMeta = anchorsForCase({ ...caseData, modelUrl: caseData.modelUrl && !usedFallback ? caseData.modelUrl : null })
    this.anchorObjects = []
    this.inner.traverse((o) => {
      if (o.name && o.name.startsWith('anchor:')) this.anchorObjects.push(o)
    })
    // 若 GLB 无内置锚点对象，按元数据创建
    if (this.anchorObjects.length === 0) {
      for (const a of this.anchorMeta) {
        const m = new THREE.Object3D()
        m.name = `anchor:${a.id}`
        m.position.set(a.pos[0], a.pos[1], a.pos[2])
        this.modelRoot.add(m)
        this.anchorObjects.push(m)
      }
    }
    this.modelRoot.updateMatrixWorld(true)
    this.shadowBlob.position.y = -TARGET_SIZE / 2 - 0.02
    return { usedFallback, anchorCount: this.anchorObjects.length }
  }

  clearModel() {
    if (this.inner) {
      this.modelRoot.remove(this.inner)
      this.disposeObject(this.inner)
      this.inner = null
    }
    // 移除动态挂在 modelRoot 上的锚点 Object3D
    for (const child of [...this.modelRoot.children]) {
      if (child.name && child.name.startsWith('anchor:')) {
        this.modelRoot.remove(child)
      }
    }
    this.anchorObjects = []
    this.halo.visible = false
    this.activeAnchorId = null
  }

  disposeObject(root) {
    root.traverse((o) => {
      if (o.geometry) o.geometry.dispose?.()
      const mats = Array.isArray(o.material) ? o.material : o.material ? [o.material] : []
      for (const m of mats) {
        for (const key of ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'emissiveMap', 'alphaMap']) {
          if (m[key]) m[key].dispose?.()
        }
        m.dispose?.()
      }
    })
  }

  setActiveAnchor(id) {
    this.activeAnchorId = id || null
    this.halo.visible = !!id && this.anchorObjects.some((o) => o.name === `anchor:${id}`)
  }

  getView() {
    const t = this.controls.target
    return {
      px: this.camera.position.x, py: this.camera.position.y, pz: this.camera.position.z,
      tx: t.x, ty: t.y, tz: t.z
    }
  }
  setView(v) {
    if (!v) return
    this.camera.position.set(v.px ?? 1.15, v.py ?? 0.65, v.pz ?? 3.35)
    this.controls.target.set(v.tx ?? 0, v.ty ?? 0, v.tz ?? 0)
    this.controls.update()
  }

  projectPoint(v) {
    const w = this.container.clientWidth || 1
    const h = this.container.clientHeight || 1
    const p = v.clone().project(this.camera)
    return { x: (p.x * 0.5 + 0.5) * w, y: (-p.y * 0.5 + 0.5) * h, visible: p.z > -1 && p.z < 1 }
  }

  projectAnchors() {
    const w = this.container.clientWidth || 1
    const h = this.container.clientHeight || 1
    const out = []
    for (const meta of this.anchorMeta) {
      const obj = this.anchorObjects.find((o) => o.name === `anchor:${meta.id}`)
      if (!obj) { out.push({ id: meta.id, label: meta.label, x: 0, y: 0, visible: false }); continue }
      obj.getWorldPosition(this._vec)
      const p = this._vec.clone().project(this.camera)
      out.push({
        id: meta.id, label: meta.label,
        x: (p.x * 0.5 + 0.5) * w,
        y: (-p.y * 0.5 + 0.5) * h,
        visible: p.z > -1 && p.z < 1 && p.x > -1.2 && p.x < 1.2 && p.y > -1.2 && p.y < 1.2
      })
    }
    const center = this.projectPoint(new THREE.Vector3(0, 0.1, 0))
    const top = this.projectPoint(new THREE.Vector3(0, TARGET_SIZE * 0.42, 0))
    return { anchors: out, center, top, width: w, height: h }
  }

  loop() {
    if (this.disposed) return
    this.raf = requestAnimationFrame(this.loop)
    this.controls.update()
    const t = this.clock.getElapsedTime()

    // 激活光环跟随锚点并脉冲、朝向相机
    if (this.activeAnchorId) {
      const obj = this.anchorObjects.find((o) => o.name === `anchor:${this.activeAnchorId}`)
      if (obj) {
        obj.getWorldPosition(this._vec)
        this.halo.position.copy(this._vec)
        this.halo.lookAt(this.camera.position)
        const s = 1 + Math.sin(t * 4) * 0.18
        this.halo.scale.setScalar(s)
        this.halo.material.opacity = 0.65 + Math.sin(t * 4) * 0.25
      }
    }

    this.renderer.render(this.scene, this.camera)
    if (this.onFrame) this.onFrame(this.projectAnchors())
  }

  dispose() {
    this.disposed = true
    cancelAnimationFrame(this.raf)
    this.ro?.disconnect()
    this.controls?.removeEventListener('start', this._onInteract)
    this.controls?.dispose()
    this.clearModel()
    this.disposeObject(this.scene)
    this.renderer.dispose()
    this.renderer.domElement.remove()
  }
}
