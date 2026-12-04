import { createSignal, For, Show } from 'solid-js'
import LeftPanel from './components/LeftPanel'
import CanvasStage from './components/CanvasStage'
import RightPanel from './components/RightPanel'
import {
  store, addBackground, addJet, addFog, addLight,
  updateLayer, pushToast, dismissToast,
} from './store'
import { analyzeLightDirection, loadImage } from './lib/lightAnalysis'
import { buildSamplePlate } from './lib/samplePlate'
import type { LightDirection } from './types'

export default function App() {
  const [suggestion, setSuggestion] = createSignal<LightDirection | null>(null)

  /** 底片入库 → 九宫格光向分析 → 提示 + 自动校正已有/后续光斑 */
  const ingestPlate = async (src: string, sourceName: string) => {
    const img = await loadImage(src)
    const dir = analyzeLightDirection(img)
    addBackground(img, src)
    setSuggestion(dir)

    if (dir.label !== '均匀漫射') {
      pushToast(
        `底片光向识别:${dir.label}`,
        `已分析「${sourceName}」的亮度分布,建议灯光光斑的渐变中心与光向保持一致;现有光斑已自动偏移,新建光斑将沿用该方向。`,
        'suggest',
      )
      // 自动把当前所有光斑的渐变中心偏到光向
      for (const l of store.layers()) {
        if (l.type === 'light') applyLightHint(l.id, dir)
      }
    } else {
      pushToast('底片已导入', `「${sourceName}」整体光照均匀,未检测到明显主光向。`)
    }
  }

  const onImportFile = (file: File) => {
    const reader = new FileReader()
    reader.onload = () => ingestPlate(reader.result as string, file.name)
    reader.readAsDataURL(file)
  }

  const onSample = async () => {
    await ingestPlate(buildSamplePlate(), '黄昏广场示例底片')
  }

  /** 渐变中心向光向偏移 0.32(留余量,避免贴边) */
  const applyLightHint = (id: string, dir: LightDirection = suggestion()!) => {
    if (!dir) return
    updateLayer(id, {
      offsetX: Math.max(-0.5, Math.min(0.5, dir.dx * 0.32)),
      offsetY: Math.max(-0.5, Math.min(0.5, dir.dy * 0.32)),
    })
  }

  const onDropKind = (kind: string, x: number, y: number) => {
    if (kind === 'jet') {
      addJet(x, y)
      pushToast('水柱已添加', '在右侧调整射程与仰角,或拖动画布重新定位。')
    } else if (kind === 'fog') {
      addFog(x, y)
      pushToast('雾化已添加', '半透明椭圆叠加,可调粒径与浓度。')
    } else if (kind === 'light') {
      const l = addLight(x, y)
      if (suggestion()) {
        applyLightHint(l.id)
        pushToast(
          '灯光光斑已添加并自动对齐光向',
          `渐变中心已偏向${suggestion()!.label},与底片光照一致,可在右侧微调。`,
          'suggest',
        )
      } else {
        pushToast('灯光光斑已添加', '默认加色混合,可调亮度与径向渐变中心。')
      }
    }
  }

  return (
    <div class="app-shell">
      <header class="topbar">
        <div class="brand">
          <span class="brand-mark">水舞</span>
          <div>
            <h1>水舞秀效果预演台</h1>
            <p>实拍底片 · 水柱 / 雾化 / 灯光分层合成 · 音乐节拍打关键帧 —— 进场施工前的导演组预览</p>
          </div>
        </div>
        <Show when={suggestion()}>
          <div class="topbar-hint">
            底片光向:<b>{suggestion()!.label}</b>(自动对齐光斑方向)
          </div>
        </Show>
      </header>

      <main class="workspace">
        <LeftPanel
          onImportFile={onImportFile}
          onSample={onSample}
          hasPlate={store.layers().some(l => l.type === 'background')}
        />

        <section class="stage-area">
          <CanvasStage onDropKind={onDropKind} />
          <Show when={!store.layers().some(l => l.type === 'background')}>
            <div class="canvas-placeholder">
              <div class="placeholder-card">
                <div class="placeholder-icon">🎬</div>
                <h2>中间为实拍底片画布</h2>
                <p>先在左侧导入现场实拍底片(将锁定为背景层),<br />再把水柱、雾化、灯光从目录拖入画面</p>
                <div class="placeholder-actions">
                  <button class="btn primary" onClick={onSample}>载入黄昏广场示例</button>
                </div>
              </div>
            </div>
          </Show>
        </section>

        <RightPanel suggestion={suggestion()} onApplyLightHint={id => applyLightHint(id)} />
      </main>

      <div class="toast-stack">
        <For each={store.toasts()}>
          {t => (
            <div class={`toast ${t.kind}`} onClick={() => dismissToast(t.id)}>
              <div class="toast-title">{t.kind === 'suggest' ? '💡 ' : 'ℹ️ '}{t.title}</div>
              <Show when={t.body}><div class="toast-body">{t.body}</div></Show>
            </div>
          )}
        </For>
      </div>
    </div>
  )
}
