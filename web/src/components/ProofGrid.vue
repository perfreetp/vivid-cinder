<template>
  <div class="grid-wrap" ref="wrapRef">
    <div
      ref="scrollRef"
      class="grid-scroll"
      tabindex="0"
      @scroll="onScroll"
      @keydown="onGridKeydown"
    >
      <!-- 表头（sticky top，冻结列 sticky left/right） -->
      <div class="grid-header" :style="{ width: CONTENT_W + 'px' }">
        <div
          v-for="col in COLUMNS"
          :key="'h-' + col.key"
          class="h-cell"
          :class="[
            col.align === 'left' ? 'align-left' : '',
            col.frozen === 'left' ? 'frozen-left' : '',
            col.frozen === 'right' ? 'frozen-right' : '',
            isFrozenLeftLast(col) ? 'frozen-left-last' : '',
            isFrozenRightFirst(col) ? 'frozen-right-first' : ''
          ]"
          :style="headerCellStyle(col)"
        >
          {{ col.label }}<span v-if="col.unit" class="h-unit">{{ col.unit }}</span>
        </div>
      </div>

      <!-- 虚拟行体 -->
      <div class="grid-body" :style="{ height: canvasHeight + 'px', width: CONTENT_W + 'px' }">
        <div
          v-for="vr in visibleRows"
          :key="vr.row.id"
          class="grid-row"
          :style="{ transform: `translateY(${vr.top}px)`, width: CONTENT_W + 'px' }"
        >
          <div
            v-for="(col, ci) in COLUMNS"
            :key="col.key"
            class="cell"
            :class="cellClass(vr, col, ci)"
            :style="cellStyle(col)"
            :data-cell="''"
            :data-row-index="vr.index"
            :data-col-key="col.key"
            :title="errorOf(vr.row, col)?.reason || ''"
            @pointerdown="onCellPointerDown($event, vr.index, col)"
            @dblclick="onCellDblClick(vr.index, col)"
          >
            <!-- 序号 -->
            <template v-if="col.type === 'index'">{{ vr.index + 1 }}</template>

            <!-- 状态胶囊 -->
            <template v-else-if="col.type === 'status'">
              <span class="status-pill" :class="'st-' + displayStatus(vr.row)">
                <span class="sp-dot"></span>{{ statusLabel(displayStatus(vr.row)) }}
              </span>
            </template>

            <!-- 编辑态输入框 -->
            <input
              v-else-if="isEditing(vr.index, col.key)"
              class="cell-editor"
              :class="{ 'err-input': editErr }"
              v-model="editDraft"
              :placeholder="col.field ? `${col.field.min}–${col.field.max}${col.unit}` : ''"
              @keydown.stop="onEditorKeydown($event)"
              @blur="commitEdit(false)"
              @pointerdown.stop
            />

            <!-- 错误态：显示被拒绝的粘贴值 + 警示图标 -->
            <template v-else-if="errorOf(vr.row, col)">
              <span class="err-value">{{ errorOf(vr.row, col).raw }}</span>
              <el-icon class="err-icon"><WarningFilled /></el-icon>
            </template>

            <!-- 普通文本/数值 -->
            <template v-else>
              <span :class="col.type === 'numeric' ? 'num-text' : ''">{{ displayText(vr.row, col) }}</span>
            </template>
          </div>
        </div>
      </div>

      <!-- 加载/空态 -->
      <div v-if="!rows.length" class="grid-state">
        <el-icon :size="34" color="#b3ab93"><Document /></el-icon>
        <div>当前筛选条件下没有清单行</div>
      </div>
    </div>

    <!-- 框选浮动批量工具条 -->
    <div v-if="selection && selRowCount > 1" class="batch-bar" @pointerdown.stop>
      <span class="bb-range">已框选 <b>{{ selRowCount }}</b> 行 × <b>{{ selColCount }}</b> 列</span>
      <span class="bb-divider"></span>
      <button type="button" class="bb-btn" @click="openBatch('fontSize')">批量改字号</button>
      <button type="button" class="bb-btn" @click="openBatch('cols')">批量改栏数</button>
      <button type="button" class="bb-btn bb-btn-ghost" @click="openBatchMenu">更多字段</button>
      <el-icon class="bb-close" title="清除框选" @click="clearSelection"><Close /></el-icon>

      <div v-if="batchPanel" class="batch-panel" @pointerdown.stop>
        <div class="bpf-title">批量修改规格值</div>
        <el-select v-model="batchField" size="small" style="width: 100%" @change="batchErr = ''">
          <el-option v-for="f in EDITABLE_FIELDS" :key="f.key" :label="`${f.label}（${f.unit}，${f.min}–${f.max}）`" :value="f.key" />
        </el-select>
        <el-input
          v-model="batchValue"
          size="small"
          :placeholder="`输入新值，范围 ${batchRule.min}–${batchRule.max}${batchRule.unit}${batchRule.integer ? '，整数' : '，步长 ' + batchRule.step}`"
          @keyup.enter="confirmBatch"
        />
        <div v-if="batchErr" class="batch-pop-err">{{ batchErr }}</div>
        <div class="bpf-hint">
          将作用于框选范围内的 <b>{{ selRowCount }}</b> 行；改动先进入本地暂存，统一提交后才生效。
        </div>
        <div style="display:flex; gap:8px; justify-content:flex-end">
          <el-button size="small" @click="batchPanel = false">取消</el-button>
          <el-button size="small" type="primary" @click="confirmBatch">应用到 {{ selRowCount }} 行</el-button>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref } from 'vue';
import { WarningFilled, Close, Document } from '@element-plus/icons-vue';
import {
  GRID_COLUMNS as COLUMNS, COL_INDEX, CONTENT_W, ROW_H, HEAD_H, OVERSCAN,
  frozenOffset, parseTsv, formatCellValue
} from '../grid-columns.js';
import { EDITABLE_FIELDS, STATUS_META, validateValue } from '../../../shared/spec-rules.js';

const props = defineProps({
  rows: { type: Array, required: true },
  staged: { type: Object, required: true },
  cellErrors: { type: Object, default: () => ({}) },
  applyPaste: { type: Function, required: true },
  commitEdit: { type: Function, required: true },
  batchApply: { type: Function, required: true }
});

const wrapRef = ref(null);
const scrollRef = ref(null);
const viewH = ref(700);
const scrollTop = ref(0);

/* ---------------- 虚拟窗口 ---------------- */
const canvasHeight = computed(() => props.rows.length * ROW_H);
const range = computed(() => {
  const n = props.rows.length;
  const first = Math.max(0, Math.floor((scrollTop.value - HEAD_H) / ROW_H) - OVERSCAN);
  const last = Math.min(n, Math.ceil((scrollTop.value + viewH.value - HEAD_H) / ROW_H) + OVERSCAN);
  return { first, last };
});
const visibleRows = computed(() => {
  const out = [];
  for (let i = range.value.first; i < range.value.last; i++) {
    out.push({ index: i, row: props.rows[i], top: i * ROW_H });
  }
  return out;
});

let scrollRaf = 0;
function onScroll() {
  if (scrollRaf) return;
  scrollRaf = requestAnimationFrame(() => {
    scrollRaf = 0;
    scrollTop.value = scrollRef.value.scrollTop;
  });
}

let resizeObs = null;
onMounted(() => {
  viewH.value = scrollRef.value.clientHeight;
  resizeObs = new ResizeObserver(() => { viewH.value = scrollRef.value.clientHeight; });
  resizeObs.observe(scrollRef.value);
  window.addEventListener('paste', onWindowPaste);
  window.addEventListener('pointerdown', onWindowPointerDownForBatch, true);
});
onBeforeUnmount(() => {
  window.removeEventListener('paste', onWindowPaste);
  window.removeEventListener('pointerdown', onWindowPointerDownForBatch, true);
  window.removeEventListener('pointermove', onDragMove);
  window.removeEventListener('pointerup', onDragUp);
  if (scrollRaf) cancelAnimationFrame(scrollRaf);
  if (dragRaf) cancelAnimationFrame(dragRaf);
  resizeObs?.disconnect();
});

/* ---------------- 单元格显示状态 ---------------- */
function stagedPatchOf(row) { return props.staged[row.id] || null; }
function displayStatus(row) {
  if (props.staged[row.id] && Object.keys(props.staged[row.id]).length) return 'staged';
  return row.status || 'pending';
}
function statusLabel(s) { return STATUS_META[s]?.label || s; }
function displayText(row, col) {
  const v = formatCellValue(row, col, stagedPatchOf(row));
  if (col.type === 'numeric' && v !== '' && v !== null && v !== undefined) {
    return String(v);
  }
  return v ?? '';
}
function errorOf(row, col) {
  if (col.type !== 'numeric' && col.key !== 'name' && col.key !== 'section') {
    // 错误标记也可能落在被映射的任意列（含文本列错位）
  }
  return props.cellErrors[`${row.id}:${col.key}`] || null;
}

function isFrozenLeftLast(col) {
  if (col.frozen !== 'left') return false;
  const idx = COL_INDEX[col.key];
  return !COLUMNS.slice(idx + 1).some((c) => c.frozen === 'left');
}
function isFrozenRightFirst(col) {
  if (col.frozen !== 'right') return false;
  const idx = COL_INDEX[col.key];
  return !COLUMNS.slice(0, idx).some((c) => c.frozen === 'right');
}

function cellStyle(col) {
  const style = { width: col.width + 'px' };
  if (col.frozen) style.left = col.frozen === 'left' ? frozenOffset(col) + 'px' : undefined;
  if (col.frozen === 'right') style.right = frozenOffset(col) + 'px';
  return style;
}
function headerCellStyle(col) { return cellStyle(col); }

function cellClass(vr, col, ci) {
  const cls = [
    'cell-' + col.key,
    col.align === 'left' ? 'align-left' : '',
    col.type === 'index' ? 'cell-index' : '',
    col.type === 'status' ? 'cell-status' : '',
    col.type === 'numeric' ? 'cell-num' : '',
    col.frozen === 'left' ? 'frozen-left' : '',
    col.frozen === 'right' ? 'frozen-right' : '',
    isFrozenLeftLast(col) ? 'frozen-left-last' : '',
    isFrozenRightFirst(col) ? 'frozen-right-first' : '',
    isSelected(vr.index, ci) ? 'cell-selected' : '',
    activeCell.value.rowIndex === vr.index && activeCell.value.colKey === col.key && !selection.value ? 'cell-cursor' : '',
    props.staged[vr.row.id]?.[col.key] !== undefined ? 'cell-staged' : '',
    errorOf(vr.row, col) ? 'cell-error' : '',
    isEditing(vr.index, col.key) ? 'cell-editing' : '',
    flash.value?.rowIndex === vr.index && flash.value?.colKey === col.key ? 'cell-flash' : ''
  ];
  return cls;
}

/* ---------------- 活动单元格 / 键盘导航 ---------------- */
const activeCell = ref({ rowIndex: 0, colKey: 'name' });
const flash = ref(null);
let flashTimer = 0;

function revealRow(index) {
  const el = scrollRef.value;
  if (!el) return;
  const rowTop = HEAD_H + index * ROW_H;
  const rowBottom = rowTop + ROW_H;
  const viewTop = el.scrollTop;
  const viewBottom = viewTop + el.clientHeight;
  if (rowTop < viewTop + 6) el.scrollTop = Math.max(0, rowTop - 6);
  else if (rowBottom > viewBottom - 6) el.scrollTop = rowBottom - el.clientHeight + 6;
  scrollTop.value = el.scrollTop;
}

function revealCell(rowIndex, colKey) {
  activeCell.value = { rowIndex, colKey };
  selection.value = null;
  revealRow(rowIndex);
  flash.value = { rowIndex, colKey, n: Date.now() };
  clearTimeout(flashTimer);
  flashTimer = setTimeout(() => { flash.value = null; }, 1300);
}
defineExpose({ revealCell, scrollToRow: (i) => revealCell(i, activeCell.value.colKey) });

function onGridKeydown(e) {
  if (editing.value) return;
  const cur = activeCell.value;
  const ci = COL_INDEX[cur.colKey] ?? 0;
  let { rowIndex } = cur;
  let colKey = cur.colKey;
  let handled = true;
  switch (e.key) {
    case 'ArrowUp': rowIndex = Math.max(0, rowIndex - 1); break;
    case 'ArrowDown': rowIndex = Math.min(props.rows.length - 1, rowIndex + 1); break;
    case 'ArrowLeft': colKey = COLUMNS[Math.max(0, ci - 1)].key; break;
    case 'ArrowRight': colKey = COLUMNS[Math.min(COLUMNS.length - 1, ci + 1)].key; break;
    case 'Enter':
    case 'F2': {
      const col = COLUMNS[ci];
      if (col.type === 'numeric') { e.preventDefault(); startEdit(rowIndex, col); }
      return;
    }
    case 'Escape': selection.value = null; batchPanel.value = false; return;
    default: handled = false;
  }
  if (handled) {
    e.preventDefault();
    activeCell.value = { rowIndex, colKey };
    revealRow(rowIndex);
  }
}

/* ---------------- 单元格编辑 ---------------- */
const editing = ref(null); // { rowIndex, colKey }
const editDraft = ref('');
const editErr = ref('');

function isEditing(rowIndex, colKey) {
  return editing.value?.rowIndex === rowIndex && editing.value?.colKey === colKey;
}

function onCellDblClick(rowIndex, col) {
  if (col.type !== 'numeric') return;
  startEdit(rowIndex, col);
}

function startEdit(rowIndex, col) {
  const row = props.rows[rowIndex];
  if (!row) return;
  activeCell.value = { rowIndex, colKey: col.key };
  selection.value = null;
  const cur = formatCellValue(row, col, stagedPatchOf(row));
  editing.value = { rowIndex, colKey: col.key };
  editDraft.value = cur === '' || cur === null || cur === undefined ? '' : String(cur);
  editErr.value = '';
  nextTick(() => {
    const input = scrollRef.value?.querySelector('.cell-editor');
    if (input) { input.focus(); input.select(); }
  });
}

function onEditorKeydown(e) {
  if (e.key === 'Enter') { e.preventDefault(); commitEdit(true); }
  else if (e.key === 'Escape') { e.preventDefault(); editing.value = null; }
  // Tab：提交并移到下一列
  else if (e.key === 'Tab') {
    e.preventDefault();
    const ed = editing.value;
    const ok = commitEdit(true);
    if (ok && ed) {
      const idx = COL_INDEX[ed.colKey] ?? 0;
      const next = COLUMNS[Math.min(COLUMNS.length - 1, idx + 1)];
      if (next.type === 'numeric') startEdit(ed.rowIndex, next);
      else activeCell.value = { rowIndex: ed.rowIndex, colKey: next.key };
    }
  }
}

function commitEdit(byEnter) {
  const ed = editing.value;
  if (!ed) return true;
  const col = COLUMNS[COL_INDEX[ed.colKey]];
  const result = props.commitEdit(props.rows[ed.rowIndex].id, ed.colKey, editDraft.value);
  if (result?.ok) {
    editing.value = null;
    editErr.value = '';
    return true;
  }
  editErr.value = result?.reason || '数值无效';
  if (byEnter) {
    nextTick(() => {
      const input = scrollRef.value?.querySelector('.cell-editor');
      input?.focus();
      input?.select();
    });
  } else {
    // 失焦提交失败：提示已由 Workbench 弹出，关闭编辑器还原显示
    editing.value = null;
    editErr.value = '';
  }
  return false;
}

/* ---------------- 鼠标框选 ---------------- */
const selection = ref(null); // {r0,r1,c0,c1}
const selectAnchor = ref(null);
let dragState = null;
let dragRaf = 0;

const selRowCount = computed(() => selection.value ? selection.value.r1 - selection.value.r0 + 1 : 0);
const selColCount = computed(() => selection.value ? selection.value.c1 - selection.value.c0 + 1 : 0);

function isSelected(rowIndex, colIndex) {
  const s = selection.value;
  return !!s && rowIndex >= s.r0 && rowIndex <= s.r1 && colIndex >= s.c0 && colIndex <= s.c1;
}

function cellFromPoint(x, y) {
  const el = document.elementFromPoint(x, y);
  const cell = el?.closest?.('[data-cell]');
  if (!cell || !scrollRef.value.contains(cell)) return null;
  return { i: Number(cell.dataset.rowIndex), c: COL_INDEX[cell.dataset.colKey] };
}

function onCellPointerDown(e, rowIndex, col) {
  // 点击落在编辑器自身时输入框已 @pointerdown.stop，不会走到这里；
  // 若仍有打开的编辑器（例如键盘提交后的残留状态），先按失焦规则提交/关闭，再开始本次选择
  if (editing.value) commitEdit(false);
  if (e.pointerType === 'mouse' && e.button !== 0) return;
  e.preventDefault();
  scrollRef.value?.focus({ preventScroll: true });

  const ci = COL_INDEX[col.key];
  activeCell.value = { rowIndex, colKey: col.key };

  // Shift+点击：从上次锚点扩展选区
  if (e.shiftKey && selectAnchor.value) {
    selection.value = normRect(selectAnchor.value, { i: rowIndex, c: ci });
    batchPanel.value = false;
    return;
  }

  selectAnchor.value = { i: rowIndex, c: ci };
  selection.value = { r0: rowIndex, r1: rowIndex, c0: ci, c1: ci };
  batchPanel.value = false;

  dragState = { start: { i: rowIndex, c: ci }, x: e.clientX, y: e.clientY, moved: false };
  window.addEventListener('pointermove', onDragMove);
  window.addEventListener('pointerup', onDragUp, { once: true });
  if (!dragRaf) dragRaf = requestAnimationFrame(dragLoop);
}

function normRect(a, b) {
  return {
    r0: Math.min(a.i, b.i), r1: Math.max(a.i, b.i),
    c0: Math.min(a.c, b.c), c1: Math.max(a.c, b.c)
  };
}

function onDragMove(e) {
  if (!dragState) return;
  dragState.x = e.clientX;
  dragState.y = e.clientY;
  const hit = cellFromPoint(e.clientX, e.clientY);
  if (hit) updateDragSelection(hit);
}

function updateDragSelection(hit) {
  if (!dragState) return;
  if (hit.i !== dragState.start.i || hit.c !== dragState.start.c) dragState.moved = true;
  if (dragState.moved) selection.value = normRect(dragState.start, hit);
}

function dragLoop() {
  if (!dragState) { dragRaf = 0; return; }
  const el = scrollRef.value;
  if (el) {
    const r = el.getBoundingClientRect();
    const EDGE = 46, STEP = 20;
    if (dragState.y < r.top + EDGE) el.scrollTop -= STEP;
    else if (dragState.y > r.bottom - EDGE) el.scrollTop += STEP;
    if (dragState.x < r.left + EDGE) el.scrollLeft -= STEP;
    else if (dragState.x > r.right - EDGE) el.scrollLeft += STEP;
    scrollTop.value = el.scrollTop;
    const hit = cellFromPoint(dragState.x, dragState.y);
    if (hit) updateDragSelection(hit);
  }
  dragRaf = requestAnimationFrame(dragLoop);
}

function onDragUp() {
  window.removeEventListener('pointermove', onDragMove);
  if (dragRaf) { cancelAnimationFrame(dragRaf); dragRaf = 0; }
  if (dragState && !dragState.moved) selection.value = null; // 单击只留光标
  dragState = null;
}

function clearSelection() {
  selection.value = null;
  batchPanel.value = false;
}

/* 点击批量工具条外部时关闭批量面板 */
function onWindowPointerDownForBatch(e) {
  if (!batchPanel.value) return;
  const bar = wrapRef.value?.querySelector('.batch-bar');
  if (bar && !bar.contains(e.target)) batchPanel.value = false;
}

/* ---------------- 框选批量修改 ---------------- */
const batchPanel = ref(false);
const batchField = ref('fontSize');
const batchValue = ref('');
const batchErr = ref('');
const batchRule = computed(() => EDITABLE_FIELDS.find((f) => f.key === batchField.value) || EDITABLE_FIELDS[0]);

function openBatch(field) {
  batchField.value = field;
  batchValue.value = '';
  batchErr.value = '';
  batchPanel.value = true;
}
function openBatchMenu() {
  batchField.value = 'width';
  batchValue.value = '';
  batchErr.value = '';
  batchPanel.value = true;
}

function confirmBatch() {
  const s = selection.value;
  if (!s) return;
  const raw = batchValue.value.trim();
  const checked = validateValue(batchField.value, raw);
  if (!checked.ok) { batchErr.value = checked.reason; return; }
  const indices = [];
  for (let i = s.r0; i <= s.r1; i++) indices.push(i);
  const result = props.batchApply(batchField.value, raw, indices);
  if (result?.ok) {
    batchPanel.value = false;
    batchValue.value = '';
    batchErr.value = '';
  } else {
    batchErr.value = result?.reason || '应用失败';
  }
}

/* ---------------- Excel 粘贴 ---------------- */
function onWindowPaste(e) {
  const ae = document.activeElement;
  // 正在输入框/编辑器内粘贴时交给原生处理
  if (ae && (ae.tagName === 'INPUT' || ae.tagName === 'TEXTAREA' || ae.isContentEditable)) return;
  if (!props.rows.length) return;
  const text = e.clipboardData?.getData('text/plain') || '';
  if (!text.trim()) return;
  e.preventDefault();
  const matrix = parseTsv(text);
  if (!matrix.length) return;

  let anchorRowIndex = activeCell.value.rowIndex;
  let anchorColIndex = COL_INDEX[activeCell.value.colKey];
  if (selection.value) {
    anchorRowIndex = selection.value.r0;
    anchorColIndex = selection.value.c0;
  }
  props.applyPaste({ anchorRowIndex, anchorColIndex, matrix });
}
</script>

<style scoped>
.num-text { font-family: "Consolas", "SF Mono", "Courier New", monospace; font-size: 12.5px; }
.bb-btn {
  appearance: none; border: 1px solid rgba(255, 255, 255, 0.28);
  background: rgba(255, 255, 255, 0.1); color: #f2f4f8;
  font-size: 12.5px; padding: 5px 12px; border-radius: 6px; cursor: pointer;
  transition: background 0.15s, border-color 0.15s; white-space: nowrap;
}
.bb-btn:hover { background: rgba(255, 255, 255, 0.22); border-color: rgba(255, 255, 255, 0.5); }
.bb-btn-ghost { background: transparent; }
.bb-close { cursor: pointer; font-size: 15px; color: #9aa4b5; padding: 3px; border-radius: 4px; }
.bb-close:hover { color: #fff; background: rgba(255, 255, 255, 0.15); }
.batch-panel {
  position: absolute; top: calc(100% + 10px); right: 0; width: 272px;
  background: var(--card); color: var(--ink);
  border: 1px solid var(--line); border-radius: 10px;
  box-shadow: var(--shadow-pop);
  padding: 14px; z-index: 70;
  display: flex; flex-direction: column; gap: 10px;
  text-align: left;
}
.batch-panel .bpf-title { font-size: 13.5px; font-weight: 700; }
.batch-panel .bpf-hint { font-size: 12px; color: var(--ink-3); line-height: 1.6; }
.batch-panel .batch-pop-err { color: var(--error-ink); font-size: 12px; line-height: 1.5; }
</style>
