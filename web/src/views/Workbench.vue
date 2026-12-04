<template>
  <div class="workbench page-enter">
    <!-- 筛选 / 工具条 -->
    <div class="card toolbar wb-toolbar-card">
      <el-input
        v-model="keyword"
        placeholder="搜索条目名 / 所属栏目"
        clearable
        :prefix-icon="Search"
        style="width: 230px"
      />
      <el-select v-model="sectionFilter" placeholder="全部栏目" clearable style="width: 150px">
        <el-option v-for="s in sections" :key="s" :label="s" :value="s" />
      </el-select>
      <el-select v-model="statusFilter" placeholder="全部状态" style="width: 132px">
        <el-option label="全部状态" value="" />
        <el-option label="待核对" value="pending" />
        <el-option label="已提交" value="submitted" />
        <el-option label="终审通过" value="approved" />
        <el-option label="已退回" value="returned" />
      </el-select>
      <el-tooltip content="只显示有本地暂存修改的行" placement="bottom">
        <el-switch v-model="onlyStaged" active-text="仅看暂存" inline-prompt style="--el-switch-on-color: #d98a1f" />
      </el-tooltip>

      <div class="tb-spacer"></div>

      <el-tooltip content="重新从本地服务拉取清单（本地暂存保留）" placement="bottom">
        <el-button :icon="Refresh" @click="reload" :loading="loading">刷新清单</el-button>
      </el-tooltip>
      <el-tooltip content="演示用：让另一名校对员对你已暂存的几行做并发修改，随后提交即可看到冲突裁决" placement="bottom">
        <el-button :icon="MagicStick" type="danger" plain :loading="demoBusy" @click="simulateConcurrent">
          模拟同事并发修改
        </el-button>
      </el-tooltip>
      <el-tooltip content="开启后，下一次提交会在服务端事务中模拟故障，验证整批回滚且暂存保留" placement="bottom">
        <el-tooltip :content="demoFail ? '已开启：下次提交将模拟失败' : '模拟服务端提交失败（回滚验证）'" placement="bottom">
          <el-switch v-model="demoFail" active-text="模拟失败" inline-prompt style="--el-switch-on-color: #b42318" />
        </el-tooltip>
      </el-tooltip>
    </div>

    <!-- 暂存状态条 -->
    <div class="staging-bar" :class="{ 'has-staged': stagedCount > 0 }">
      <div class="staging-icon"><el-icon><Files v-if="stagedCount > 0" /><EditPen v-else /></el-icon></div>
      <div class="staging-text">
        <div class="st-line1">
          本地暂存
          <span class="st-count">{{ stagedCount }}</span> 行
          <span class="muted" style="font-weight: 400">· 共 {{ stagedChangeCount }} 处修改</span>
          <el-tag v-if="errorCount" type="danger" size="small" effect="light" style="margin-left: 4px">
            {{ errorCount }} 个单元格待处理
          </el-tag>
        </div>
        <div class="st-line2">
          改动先保存在本浏览器（刷新不丢），确认无误后统一提交；提交时若某行被其他校样员改过，将逐行提示冲突由你裁决。
        </div>
      </div>
      <div class="st-actions">
        <el-button v-if="errorCount" type="danger" plain size="default" @click="openPasteDrawer">
          查看粘贴问题（{{ pasteErrors.length }}）
        </el-button>
        <el-button :disabled="stagedCount === 0" @click="clearAllStaged">撤销全部暂存</el-button>
        <el-button type="primary" size="large" :loading="submitting" :disabled="stagedCount === 0" @click="onSubmitClick">
          <el-icon style="margin-right: 6px"><Upload /></el-icon>
          确认提交{{ stagedCount ? `（${stagedCount} 行）` : '' }}
        </el-button>
      </div>
    </div>

    <!-- 虚拟网格卡片 -->
    <div class="card grid-card">
      <div class="grid-card-head">
        <span class="gch-title"><el-icon><Grid /></el-icon> 版面规格核对清单</span>
        <span class="gch-hint">
          共 {{ rows.length.toLocaleString() }} 行 · 当前显示 {{ viewRows.length.toLocaleString() }} 行 ·
          <span class="kbd">双击</span> 改单元格 · <span class="kbd">拖拽</span> 框选批量改 ·
          点选单元格后 <span class="kbd">Ctrl+V</span> 粘贴 Excel 列
        </span>
      </div>
      <ProofGrid
        ref="gridRef"
        :rows="viewRows"
        :staged="staged"
        :cell-errors="cellErrors"
        :apply-paste="applyPaste"
        :commit-edit="commitEdit"
        :batch-apply="batchApply"
      />
    </div>

    <!-- 底部统计 -->
    <div class="wb-foot">
      <span>数据来源：本地 Node + SQLite 模拟服务（31,880 行年鉴条目）</span>
      <span>账号：{{ auth.user?.name }}（{{ auth.user?.username }}）· 仅可见分配给你的 {{ rows.length.toLocaleString() }} 行</span>
      <span style="margin-left: auto">
        校验规则：版心宽 120–200mm · 版心高 210–297mm · 栏数 1–6 整数 · 字号 6–18pt(0.5 步进) · 行距 10–36pt · 图注字数 0–600
      </span>
    </div>

    <!-- 粘贴校验结果抽屉 -->
    <el-drawer v-model="pasteDrawer" title="粘贴校验结果（逐行问题）" size="440px" direction="rtl">
      <template #header="{ titleId, titleClass }">
        <div :id="titleId" :class="titleClass" style="font-size: 16px; font-weight: 700">
          粘贴校验：{{ pasteErrors.length }} 个问题单元格
        </div>
      </template>
      <el-alert v-if="pasteReport?.skippedHeader" type="info" :closable="false" show-icon style="margin-bottom: 12px">
        已自动识别并跳过粘贴内容中的表头行（“{{ pasteReport.headerText }}”）。
      </el-alert>
      <el-alert type="warning" :closable="false" show-icon style="margin-bottom: 12px">
        标红单元格未写入暂存；修正后可重新粘贴或双击编辑。点击任意问题可定位到对应行。
      </el-alert>
      <div v-for="(e, i) in pasteErrors" :key="i" class="paste-error-item" @click="locateError(e)">
        <div class="pei-head">
          <el-icon color="#b42318"><WarningFilled /></el-icon>
          <span>第 {{ e.rowIndex || '?' }} 行 · {{ e.colLabel }}</span>
          <el-tag size="small" :type="e.reason.includes('列对不上') || e.reason.includes('超出') ? 'warning' : 'danger'" effect="plain">
            {{ e.kind }}
          </el-tag>
        </div>
        <div class="pei-meta">《{{ e.rowName }}》</div>
        <div class="pei-reason">
          粘贴值 <span class="pei-value">{{ e.raw === '' ? '（空）' : e.raw }}</span>：{{ e.reason }}
        </div>
        <div style="margin-top: 8px">
          <el-button size="small" type="primary" plain @click.stop="locateError(e)">
            <el-icon><Aim /></el-icon> 定位该行
          </el-button>
        </div>
      </div>
      <template #footer>
        <el-button @click="clearErrors">清除全部红色标记</el-button>
      </template>
    </el-drawer>

    <!-- 冲突裁决 -->
    <ConflictDialog
      v-model="conflictVisible"
      :conflicts="conflicts"
      :loading="submitting"
      @confirm="onConflictConfirm"
    />

    <!-- 提交结果 -->
    <el-dialog v-model="resultVisible" title="提交完成" width="480px" :close-on-click-modal="false">
      <div style="text-align: center; padding: 8px 0 4px">
        <el-icon :size="52" color="#2e7d5b"><CircleCheckFilled /></el-icon>
        <div style="font-size: 18px; font-weight: 700; margin-top: 10px">核对结果已统一提交</div>
      </div>
      <el-descriptions :column="1" border size="small" style="margin-top: 14px">
        <el-descriptions-item label="提交批次号">
          <span class="mono">{{ result?.batchId }}</span>
        </el-descriptions-item>
        <el-descriptions-item label="提交时间">{{ result?.atText }}</el-descriptions-item>
        <el-descriptions-item label="成功提交行数">{{ result?.applied }} 行</el-descriptions-item>
        <el-descriptions-item v-if="result?.kept" label="保留服务器版行数">{{ result.kept }} 行</el-descriptions-item>
        <el-descriptions-item label="当前状态">已进入主编终审队列，可在「提交与修改记录」查看审计明细</el-descriptions-item>
      </el-descriptions>
      <template #footer>
        <el-button @click="resultVisible = false">继续核对</el-button>
        <el-button type="primary" @click="goHistory">查看提交记录</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup>
import { computed, onMounted, reactive, ref, watch } from 'vue';
import { useRouter } from 'vue-router';
import { ElMessage, ElMessageBox } from 'element-plus';
import {
  Search, Refresh, MagicStick, Upload, Grid, Files, EditPen, WarningFilled, Aim, CircleCheckFilled
} from '@element-plus/icons-vue';
import ProofGrid from '../components/ProofGrid.vue';
import ConflictDialog from '../components/ConflictDialog.vue';
import { api } from '../api.js';
import { auth } from '../auth.js';
import { stagingBus } from '../staging-bus.js';
import { GRID_COLUMNS } from '../grid-columns.js';
import { EDITABLE_FIELDS, FIELD_MAP, validateValue } from '../../../shared/spec-rules.js';

const router = useRouter();
const gridRef = ref(null);

const loading = ref(false);
const rows = ref([]);

/* 筛选 */
const keyword = ref('');
const sectionFilter = ref('');
const statusFilter = ref('');
const onlyStaged = ref(false);

/* 本地暂存：rowId -> { field: value } */
const staged = reactive({});
/* 粘贴/编辑错误标记：`${rowId}:${field}` -> { reason, raw } */
const cellErrors = reactive({});
const pasteErrors = ref([]);
const pasteReport = ref(null);
const pasteDrawer = ref(false);

/* 提交与冲突 */
const submitting = ref(false);
const conflictVisible = ref(false);
const conflicts = ref([]);
const resultVisible = ref(false);
const result = ref(null);
const demoFail = ref(false);
const demoBusy = ref(false);

const storageKey = `yyb_staging_${auth.user?.id || 'anon'}`;

const sections = computed(() => {
  const set = new Set();
  for (const r of rows.value) set.add(r.section);
  return [...set].sort((a, b) => a.localeCompare(b, 'zh-Hans-CN'));
});

const rowById = computed(() => {
  const m = new Map();
  for (const r of rows.value) m.set(r.id, r);
  return m;
});

const stagedCount = computed(() => Object.keys(staged).length);
const stagedChangeCount = computed(() => Object.values(staged).reduce((n, p) => n + Object.keys(p).length, 0));
const errorCount = computed(() => Object.keys(cellErrors).length);

const viewRows = computed(() => {
  const kw = keyword.value.trim().toLowerCase();
  return rows.value.filter((r) => {
    if (sectionFilter.value && r.section !== sectionFilter.value) return false;
    if (statusFilter.value) {
      const st = staged[r.id] && Object.keys(staged[r.id]).length ? 'staged' : r.status;
      if (statusFilter.value === 'pending') {
        if (st !== 'pending') return false;
      } else if (st !== statusFilter.value) return false;
    }
    if (onlyStaged.value && !staged[r.id]) return false;
    if (kw && !(String(r.name).toLowerCase().includes(kw) || String(r.section).toLowerCase().includes(kw))) return false;
    return true;
  });
});

/* 暂存持久化 + 侧边栏徽标同步 */
let saveTimer = 0;
watch(
  staged,
  () => {
    stagingBus.emit('count', stagedCount.value);
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      try { localStorage.setItem(storageKey, JSON.stringify(staged)); } catch { /* 存储满等情况忽略 */ }
    }, 200);
  },
  { deep: true }
);

onMounted(loadRows);

async function loadRows() {
  loading.value = true;
  try {
    const res = await api.myRows();
    rows.value = res.rows;
    // 恢复刷新前的本地暂存
    try {
      const saved = JSON.parse(localStorage.getItem(storageKey) || 'null');
      if (saved && typeof saved === 'object') {
        for (const [id, patch] of Object.entries(saved)) {
          if (rowById.value.has(Number(id)) && patch && typeof patch === 'object') staged[id] = { ...patch };
        }
        if (Object.keys(staged).length) ElMessage.info(`已恢复本浏览器中未提交的 ${Object.keys(staged).length} 行暂存`);
      }
    } catch { /* 损坏的缓存忽略 */ }
    stagingBus.emit('count', stagedCount.value);
  } catch (e) {
    ElMessage.error(e.message || '清单加载失败');
  } finally {
    loading.value = false;
  }
}

async function reload() {
  await loadRows();
  ElMessage.success('清单已重新拉取，本地暂存保留');
}

/* ---------------- 暂存写入（与基准值相同则撤销该字段） ---------------- */
function stageValue(row, field, value) {
  if (!row) return;
  const base = row[field];
  if (Number(base) === Number(value)) {
    if (staged[row.id] && field in staged[row.id]) {
      delete staged[row.id][field];
      if (Object.keys(staged[row.id]).length === 0) delete staged[row.id];
    }
  } else {
    if (!staged[row.id]) staged[row.id] = {};
    staged[row.id][field] = value;
  }
}

function commitEdit(rowId, field, raw) {
  const row = rowById.value.get(rowId);
  const checked = validateValue(field, raw);
  if (!checked.ok) {
    ElMessage.error(checked.reason);
    return { ok: false, reason: checked.reason };
  }
  stageValue(row, field, checked.value);
  delete cellErrors[`${rowId}:${field}`];
  return { ok: true, value: checked.value };
}

function batchApply(field, rawValue, rowIndices) {
  const rule = FIELD_MAP[field];
  const checked = validateValue(field, rawValue);
  if (!checked.ok) {
    ElMessage.error(checked.reason);
    return { ok: false, reason: checked.reason };
  }
  let n = 0;
  for (const i of rowIndices) {
    const row = viewRows.value[i];
    if (!row) continue;
    stageValue(row, field, checked.value);
    delete cellErrors[`${row.id}:${field}`];
    n++;
  }
  ElMessage.success(`已将框选范围内 ${n} 行的「${rule.label}」批量设为 ${checked.value}${rule.unit}（已暂存，提交后生效）`);
  return { ok: true, applied: n };
}

function clearAllStaged() {
  ElMessageBox.confirm(`确定撤销全部 ${stagedCount.value} 行本地暂存吗？服务器数据不受影响。`, '撤销暂存', {
    confirmButtonText: '全部撤销', cancelButtonText: '取消', type: 'warning'
  }).then(() => {
    for (const id of Object.keys(staged)) delete staged[id];
    try { localStorage.removeItem(storageKey); } catch { /* ignore */ }
    ElMessage.success('已清空本地暂存');
  }).catch(() => {});
}

function clearErrors() {
  for (const k of Object.keys(cellErrors)) delete cellErrors[k];
  pasteErrors.value = [];
  pasteReport.value = null;
  ElMessage.success('已清除全部错误标记');
}

function openPasteDrawer() { pasteDrawer.value = true; }

function locateError(e) {
  if (e.rowIndex && e.colKey) {
    gridRef.value?.revealCell(e.rowIndex - 1, e.colKey);
  } else {
    ElMessage.info('该问题超出当前清单行范围，无法定位');
  }
}

/* ---------------- Excel 粘贴校验与映射 ---------------- */
function applyPaste({ anchorRowIndex, anchorColIndex, matrix }) {
  const errors = [];
  let appliedCells = 0;
  const affectedRows = new Set();
  let dataMatrix = matrix;
  let skippedHeader = 0;
  let headerText = '';

  // 表头识别：首行首格恰好是某个字段名（如“字号”）则跳过
  const firstRow = matrix[0] || [];
  const firstRaw = String(firstRow[0] ?? '').trim();
  const headerField = EDITABLE_FIELDS.find(
    (f) => f.label === firstRaw || `${f.label}(${f.unit})` === firstRaw || `${f.label}（${f.unit}）` === firstRaw
  );
  if (headerField && matrix.length > 1) {
    dataMatrix = matrix.slice(1);
    skippedHeader = 1;
    headerText = firstRaw;
  }

  const maxCols = Math.max(...matrix.map((r) => r.length), 1);

  for (let k = 0; k < maxCols; k++) {
    const targetCol = GRID_COLUMNS[anchorColIndex + k];
    for (let ri = 0; ri < dataMatrix.length; ri++) {
      const raw = String(dataMatrix[ri][k] ?? '').trim();
      const rowIndex = anchorRowIndex + ri;
      const row = viewRows.value[rowIndex];
      const baseErr = {
        raw,
        rowIndex: row ? rowIndex + 1 : null,
        rowName: row?.name || `粘贴区第 ${ri + 1} 行`,
        colKey: targetCol?.key || null,
        colLabel: targetCol?.label || '超出表格列范围'
      };

      // 列对不上：映射目标不是可数值编辑列，或超出列范围
      if (!targetCol || !targetCol.field) {
        const reason = !targetCol
          ? `列对不上：粘贴第 ${k + 1} 列从锚点列起超出了表格列范围（锚点为「${GRID_COLUMNS[anchorColIndex].label}」）`
          : `列对不上：粘贴第 ${k + 1} 列映射到「${targetCol.label}」，该列是${targetCol.type === 'status' ? '状态列' : '文本列'}，不能粘贴规格数值`;
        errors.push({ ...baseErr, kind: '列错位', reason });
        if (row) cellErrors[`${row.id}:${targetCol?.key || '__none__'}`] = { reason, raw };
        continue;
      }

      // 行超出清单
      if (!row) {
        errors.push({
          ...baseErr, colKey: targetCol.key, colLabel: targetCol.label, kind: '行超范围',
          reason: `数值越界/范围：从第 ${anchorRowIndex + 1} 行起粘贴 ${dataMatrix.length} 行，当前筛选清单只剩 ${viewRows.value.length - anchorRowIndex} 行`
        });
        continue;
      }

      const checked = validateValue(targetCol.key, raw);
      const errKey = `${row.id}:${targetCol.key}`;
      if (!checked.ok) {
        errors.push({ ...baseErr, rowIndex: rowIndex + 1, rowName: row.name, colKey: targetCol.key, colLabel: targetCol.label, kind: '数值问题', reason: checked.reason });
        cellErrors[errKey] = { reason: checked.reason, raw };
        continue;
      }

      // 合法值 → 暂存并清除旧错误
      stageValue(row, targetCol.key, checked.value);
      delete cellErrors[errKey];
      appliedCells++;
      affectedRows.add(row.id);
    }
  }

  pasteReport.value = { appliedCells, affectedRows: affectedRows.size, errors: errors.length, skippedHeader, headerText };
  pasteErrors.value = errors;

  if (errors.length) {
    pasteDrawer.value = true;
    ElMessage.error(`粘贴完成：${appliedCells} 个值已暂存，${errors.length} 个单元格有问题（已逐行标红并列出原因）`);
  } else {
    ElMessage.success(`粘贴成功：${appliedCells} 个数值已写入 ${affectedRows.size} 行本地暂存`);
  }
  return pasteReport.value;
}

/* ---------------- 提交 / 冲突裁决 ---------------- */
function makeBatchId() {
  return 'C' + Date.now().toString(36).toUpperCase() + Math.random().toString(36).slice(2, 8).toUpperCase();
}

function buildItems() {
  return Object.keys(staged).map((id) => ({
    rowId: Number(id),
    baseVersion: rowById.value.get(Number(id))?.version ?? 1,
    changes: { ...staged[id] }
  }));
}

function onSubmitClick() {
  if (stagedCount.value === 0) { ElMessage.info('暂存区为空，请先修改清单'); return; }
  ElMessageBox.confirm(
    `本次将统一提交 ${stagedCount.value} 行、${stagedChangeCount.value} 处修改到本地服务。提交采用乐观锁：若期间有其他校样员改过同一行，会弹出冲突清单由你逐行裁决。是否继续？`,
    '确认提交核对结果',
    { confirmButtonText: '确认提交', cancelButtonText: '再检查一下', type: 'info', width: 520 }
  ).then(() => doSubmit()).catch(() => {});
}

async function doSubmit(resolutions) {
  const items = buildItems();
  const ids = items.map((i) => i.rowId);
  submitting.value = true;
  try {
    const res = await api.submit(
      { clientBatchId: makeBatchId(), items, resolutions: resolutions || {} },
      { simulateFail: demoFail.value }
    );
    // 成功：用服务端返回的最新行覆盖本地基准，并清除已提交暂存
    for (const r of res.rows || []) {
      const idx = rows.value.findIndex((x) => x.id === r.id);
      if (idx >= 0) rows.value[idx] = r;
    }
    for (const id of ids) delete staged[id];
    try { localStorage.removeItem(storageKey); } catch { /* ignore */ }

    conflictVisible.value = false;
    conflicts.value = [];
    result.value = res;
    resultVisible.value = true;
    ElMessage.success(`提交成功：批次 ${res.batchId}，${res.applied} 行已提交${res.kept ? `，${res.kept} 行保留服务器版` : ''}`);
  } catch (e) {
    if (e.code === 'CONFLICT' && e.data?.conflicts?.length) {
      conflicts.value = e.data.conflicts;
      conflictVisible.value = true;
    } else if (e.code === 'SIMULATED_FAILURE') {
      demoFail.value = false;
      ElMessage.error(e.message || '提交失败：事务已整体回滚，暂存已保留');
    } else {
      ElMessage.error(e.message || '提交失败，整批已回滚，本地暂存保留');
    }
  } finally {
    submitting.value = false;
  }
}

function onConflictConfirm(resolutions) {
  doSubmit(resolutions);
}

function goHistory() {
  resultVisible.value = false;
  router.push('/history');
}

/* ---------------- 演示：模拟并发修改 ---------------- */
async function simulateConcurrent() {
  const ids = Object.keys(staged).map(Number).filter((id) => rowById.value.has(id));
  if (!ids.length) {
    ElMessage.warning('请先双击修改或框选批量改至少 1 行（产生本地暂存），再模拟同事并发修改这些行');
    return;
  }
  const picked = ids.slice(0, 3);
  demoBusy.value = true;
  try {
    const res = await api.concurrentEdit(picked);
    ElMessage.info(`已模拟「${res.editor.name}（${res.editor.team}）」并发修改 ${res.rows.length} 行；现在点击提交即可看到冲突裁决`);
  } catch (e) {
    ElMessage.error(e.message || '并发模拟失败');
  } finally {
    demoBusy.value = false;
  }
}
</script>
