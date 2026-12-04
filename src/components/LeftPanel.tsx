import { For, Show } from 'solid-js'
import { store, removeLayer, duplicateLayer, moveLayer } from '../store'
import type { LayerType } from '../types'

const CATALOG: Array<{ kind: Exclude<LayerType, 'background'>; label: string; desc: string; icon: string }> = [
  { kind: 'jet', label: '水柱图形', desc: '按射程 / 仰角布置', icon: '⛲' },
  { kind: 'fog', label: '雾化效果', desc: '半透明椭圆 · 粒径浓度', icon: '🌫' },
  { kind: 'light', label: '灯光光斑', desc: '径向渐变 · 加色混合', icon: '💡' },
]

const TYPE_META: Record<LayerType, { label: string; color: string }> = {
  background: { label: '底片', color: '#8a93a6' },
  jet: { label: '水柱', color: '#5cc8ff' },
  fog: { label: '雾化', color: '#b8d8e8' },
  light: { label: '灯光', color: '#ffcf7d' },
}

export default function LeftPanel(props: {
  onImportFile: (f: File) => void
  onSample: () => void
  hasPlate: boolean
}) {
  let fileInput: HTMLInputElement

  const startDrag = (e: DragEvent, kind: string) => {
    e.dataTransfer!.setData('application/x-show-layer', kind)
    e.dataTransfer!.effectAllowed = 'copy'
  }

  // 数组顺序即渲染顺序(底→顶),栈列表反过来显示
  const stacked = () => [...store.layers()].reverse()

  return (
    <aside class="panel left-panel">
      <section class="block">
        <h2 class="block-title">现场底片</h2>
        <button class="btn primary block-btn" onClick={() => fileInput.click()}>
          导入实拍底片并锁定
        </button>
        <button class="btn block-btn" onClick={props.onSample}>
          载入示例:黄昏广场
        </button>
        <input
          ref={fileInput!}
          type="file"
          accept="image/*"
          hidden
          onChange={e => {
            const f = e.target.files?.[0]
            if (f) props.onImportFile(f)
            e.target.value = ''
          }}
        />
        <Show when={props.hasPlate}>
          <p class="hint ok">✓ 底片已锁定为背景层,不可移动 / 旋转</p>
        </Show>
      </section>

      <section class="block">
        <h2 class="block-title">喷头 / 特效目录</h2>
        <p class="hint">按住卡片拖到中间画布</p>
        <For each={CATALOG}>
          {item => (
            <div
              class="catalog-card"
              draggable="true"
              onDragStart={e => startDrag(e, item.kind)}
            >
              <span class="catalog-icon">{item.icon}</span>
              <div>
                <div class="catalog-label">{item.label}</div>
                <div class="catalog-desc">{item.desc}</div>
              </div>
            </div>
          )}
        </For>
      </section>

      <section class="block grow">
        <h2 class="block-title">图层栈(上层覆盖下层)</h2>
        <div class="layer-stack">
          <Show when={store.layers().length === 0}>
            <p class="hint empty-hint">暂无图层,先导入底片</p>
          </Show>
          <For each={stacked()}>
            {l => (
              <div
                class={`layer-row ${store.selectedId() === l.id ? 'active' : ''}`}
                onClick={() => store.setSelectedId(l.id)}
              >
                <span class="type-badge" style={{ background: TYPE_META[l.type].color }}>
                  {TYPE_META[l.type].label}
                </span>
                <span class="layer-name">{l.name}</span>
                <Show when={l.type === 'background'}>
                  <span class="lock-tag">🔒</span>
                </Show>
                <span class="row-actions">
                  <button
                    title="上移一层"
                    disabled={l.type === 'background'}
                    onClick={e => { e.stopPropagation(); moveLayer(l.id, 1) }}
                  >▲</button>
                  <button
                    title="下移一层"
                    disabled={l.type === 'background'}
                    onClick={e => { e.stopPropagation(); moveLayer(l.id, -1) }}
                  >▼</button>
                  <button
                    title="复制图层"
                    disabled={l.type === 'background'}
                    onClick={e => { e.stopPropagation(); duplicateLayer(l.id) }}
                  >⧉</button>
                  <button
                    title="删除图层"
                    class="danger"
                    disabled={l.type === 'background'}
                    onClick={e => { e.stopPropagation(); removeLayer(l.id) }}
                  >✕</button>
                </span>
              </div>
            )}
          </For>
        </div>
      </section>
    </aside>
  )
}
