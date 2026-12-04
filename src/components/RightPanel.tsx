import { For, Show, type JSX } from 'solid-js'
import {
  store, updateLayer, addKeyframe, removeKeyframe,
  togglePlay, scrubTo, valueAtBeat,
} from '../store'
import {
  BLEND_LABELS, BLEND_OPTIONS,
  type ShowLayer, type JetLayer, type FogLayer, type LightLayer,
} from '../types'

/* ---------- 通用小控件 ---------- */
function Slider(props: {
  label: string
  value: number
  min: number
  max: number
  step?: number
  unit?: string
  onInput: (v: number) => void
}) {
  return (
    <label class="field">
      <span class="field-label">
        {props.label}
        <em>{props.value.toFixed(props.step && props.step < 1 ? 2 : 0)}{props.unit ?? ''}</em>
      </span>
      <input
        type="range"
        min={props.min}
        max={props.max}
        step={props.step ?? 1}
        value={props.value}
        onInput={e => props.onInput(+e.currentTarget.value)}
      />
    </label>
  )
}

function NumberBox(props: { label: string; value: number; min: number; max: number; onInput: (v: number) => void }) {
  return (
    <label class="field inline">
      <span class="field-label">{props.label}</span>
      <input
        type="number"
        min={props.min}
        max={props.max}
        value={props.value}
        onInput={e => props.onInput(+e.currentTarget.value)}
      />
    </label>
  )
}

function SectionTitle(props: { children: JSX.Element }) {
  return <h3 class="section-title">{props.children}</h3>
}

/* ---------- 按类型收窄的专属属性 ---------- */
function JetProps(props: { l: JetLayer }) {
  const l = () => props.l
  return (
    <>
      <Slider label="射程" value={l().range} min={60} max={520} unit="px"
        onInput={v => updateLayer(l().id, { range: v })} />
      <Slider label="仰角" value={l().elevation} min={5} max={88} unit="°"
        onInput={v => updateLayer(l().id, { elevation: v })} />
      <Slider label="水柱粗细" value={l().thickness} min={2} max={30}
        onInput={v => updateLayer(l().id, { thickness: v })} />
      <Slider label="实时高度倍率(可被关键帧驱动)" value={l().heightScale} min={0.1} max={1.4} step={0.01}
        onInput={v => updateLayer(l().id, { heightScale: v })} />
      <label class="field inline">
        <span class="field-label">水柱颜色</span>
        <input type="color" value={l().color}
          onChange={e => updateLayer(l().id, { color: e.currentTarget.value })} />
      </label>
    </>
  )
}

function FogProps(props: { l: FogLayer }) {
  const l = () => props.l
  return (
    <>
      <Slider label="雾团宽度" value={l().width} min={80} max={600} unit="px"
        onInput={v => updateLayer(l().id, { width: v })} />
      <Slider label="雾团高度" value={l().height} min={40} max={300} unit="px"
        onInput={v => updateLayer(l().id, { height: v })} />
      <Slider label="粒径(越大越柔散)" value={l().particle} min={4} max={120}
        onInput={v => updateLayer(l().id, { particle: v })} />
      <Slider label="浓度" value={l().density} min={0.05} max={1} step={0.01}
        onInput={v => updateLayer(l().id, { density: v })} />
      <label class="field inline">
        <span class="field-label">雾色</span>
        <input type="color" value={l().color}
          onChange={e => updateLayer(l().id, { color: e.currentTarget.value })} />
      </label>
    </>
  )
}

function LightProps(props: {
  l: LightLayer
  suggestion: { dx: number; dy: number; label: string } | null
  onApplyLightHint: (id: string) => void
}) {
  const l = () => props.l
  return (
    <>
      <Slider label="光斑半径" value={l().radius} min={40} max={420} unit="px"
        onInput={v => updateLayer(l().id, { radius: v })} />
      <Slider label="亮度(可被关键帧驱动)" value={l().brightness} min={0} max={1.5} step={0.01}
        onInput={v => updateLayer(l().id, { brightness: v })} />
      <Slider label="渐变中心 X 偏移" value={l().offsetX} min={-0.5} max={0.5} step={0.01}
        onInput={v => updateLayer(l().id, { offsetX: v })} />
      <Slider label="渐变中心 Y 偏移" value={l().offsetY} min={-0.5} max={0.5} step={0.01}
        onInput={v => updateLayer(l().id, { offsetY: v })} />
      <label class="field inline">
        <span class="field-label">光色</span>
        <input type="color" value={l().color}
          onChange={e => updateLayer(l().id, { color: e.currentTarget.value })} />
      </label>
      <Show when={props.suggestion}>
        <div class="hint-box">
          底片光向为 <b>{props.suggestion!.label}</b>,建议光斑渐变中心同向偏移。
          <button class="btn small" onClick={() => props.onApplyLightHint(l().id)}>
            自动对齐光向
          </button>
        </div>
      </Show>
    </>
  )
}
export default function RightPanel(props: {
  suggestion: { dx: number; dy: number; label: string } | null
  onApplyLightHint: (id: string) => void
}) {
  const sel = (): ShowLayer | undefined =>
    store.layers().find(l => l.id === store.selectedId())

  const animTargetLabel = (l: ShowLayer) =>
    l.type === 'jet' ? '水柱高度倍率'
    : l.type === 'light' ? '光斑亮度'
    : l.type === 'fog' ? '雾化浓度'
    : '透明度'

  const animBaseValue = (l: ShowLayer) =>
    l.type === 'jet' ? l.heightScale
    : l.type === 'light' ? l.brightness
    : l.type === 'fog' ? l.density
    : l.opacity

  return (
    <aside class="panel right-panel">
      <div class="props-scroll">
        <Show when={!sel()} fallback={null}>
          <div class="empty-props">
            <p>未选中图层</p>
            <p class="hint">在画布上点选,或从左侧图层栈选择</p>
          </div>
        </Show>

        <Show when={sel()} keyed>
          {l => (
            <>
              <section class="block">
                <SectionTitle>图层属性 · {l.name}</SectionTitle>
                <label class="field">
                  <span class="field-label">图层名称</span>
                  <input
                    class="text-input"
                    value={l.name}
                    onInput={e => updateLayer(l.id, { name: e.currentTarget.value })}
                  />
                </label>

                {/* —— 水柱专属 —— */}
                <Show when={l.type === 'jet'}>
                  <JetProps l={l as JetLayer} />
                </Show>

                {/* —— 雾化专属 —— */}
                <Show when={l.type === 'fog'}>
                  <FogProps l={l as FogLayer} />
                </Show>

                {/* —— 灯光专属 —— */}
                <Show when={l.type === 'light'}>
                  <LightProps
                    l={l as LightLayer}
                    suggestion={props.suggestion}
                    onApplyLightHint={props.onApplyLightHint}
                  />
                </Show>

                {/* —— 通用:透明度 / 混合 / 旋转 / 位置 —— */}
                <SectionTitle>合成</SectionTitle>
                <Slider label="图层透明度" value={l.opacity} min={0} max={1} step={0.01}
                  onInput={v => updateLayer(l.id, { opacity: v })} />
                <label class="field inline">
                  <span class="field-label">混合模式</span>
                  <select
                    class="text-input"
                    value={l.blend}
                    onChange={e => updateLayer(l.id, { blend: e.currentTarget.value as ShowLayer['blend'] })}
                  >
                    <For each={BLEND_OPTIONS}>{b => <option value={b}>{BLEND_LABELS[b]}</option>}</For>
                  </select>
                </label>
                <Show when={l.type !== 'background'}>
                  <Slider label="旋转" value={l.rotation} min={-180} max={180} unit="°"
                    onInput={v => updateLayer(l.id, { rotation: v })} />
                  <div class="num-row">
                    <NumberBox label="X" value={Math.round(l.x)} min={-600} max={1880}
                      onInput={v => updateLayer(l.id, { x: v })} />
                    <NumberBox label="Y" value={Math.round(l.y)} min={-400} max={1120}
                      onInput={v => updateLayer(l.id, { y: v })} />
                  </div>
                </Show>
              </section>

              {/* —— 时间轴 —— */}
              <section class="block timeline-block">
                <SectionTitle>时间轴 · {animTargetLabel(l)}</SectionTitle>
                <div class="transport">
                  <button class="btn small" onClick={togglePlay}>
                    {store.playing() ? '⏸ 暂停' : '▶ 按节拍播放'}
                  </button>
                  <span class="beat-readout">
                    第 <b>{store.currentBeat()}</b> / {store.totalBeats()} 拍 · {store.bpm()} BPM
                  </span>
                </div>
                <Slider label="BPM 速度" value={store.bpm()} min={40} max={160}
                  onInput={v => store.setBpm(v)} />
                <Slider label="总拍数" value={store.totalBeats()} min={4} max={32}
                  onInput={v => store.setTotalBeats(v)} />

                <button
                  class="btn primary small block-btn"
                  onClick={() => addKeyframe(l.id, store.currentBeat(), animBaseValue(l))}
                >
                  在第 {store.currentBeat()} 拍打关键帧(当前值 {animBaseValue(l).toFixed(2)})
                </button>

                <div class="beat-ruler" onClick={e => {
                  const rect = e.currentTarget.getBoundingClientRect()
                  const beat = Math.round(((e.clientX - rect.left) / rect.width) * store.totalBeats())
                  scrubTo(Math.max(0, Math.min(store.totalBeats(), beat)))
                }}>
                  <For each={Array.from({ length: store.totalBeats() + 1 }, (_, i) => i)}>
                    {b => (
                      <div
                        class={`beat-cell ${store.currentBeat() === b ? 'cur' : ''}`}
                        title={`第 ${b} 拍`}
                      >
                        <Show when={l.keyframes.some(k => k.beat === b)}>
                          <span class="kf-diamond" />
                        </Show>
                        <Show when={b % 4 === 0}><span class="beat-num">{b}</span></Show>
                      </div>
                    )}
                  </For>
                </div>

                <div class="kf-list">
                  <Show when={l.keyframes.length === 0}>
                    <p class="hint">还没有关键帧。移动播放头后调整数值再打点,水柱高度 / 光斑亮度就会随音乐节拍变化。</p>
                  </Show>
                  <For each={l.keyframes}>
                    {k => (
                      <div class="kf-row">
                        <span>第 {k.beat} 拍</span>
                        <span>值 {k.value.toFixed(2)}</span>
                        <span class="interp">插值 {valueAtBeat(l, store.currentBeat())?.toFixed(2) ?? '—'}</span>
                        <button class="btn mini danger" onClick={() => removeKeyframe(l.id, k.id)}>删除</button>
                      </div>
                    )}
                  </For>
                </div>
              </section>
            </>
          )}
        </Show>
      </div>
    </aside>
  )
}
