<template>
  <div class="history-page page-enter" style="height: 100%; display: flex; flex-direction: column; gap: 14px; min-height: 0">
    <el-tabs v-model="tab" class="history-tabs" style="flex: 1; min-height: 0; display: flex; flex-direction: column">
      <!-- 变更审计记录 -->
      <el-tab-pane name="changes" label="行级修改记录（谁在何时改过哪些行）">
        <div class="card" style="display: flex; flex-direction: column; min-height: 0; flex: 1">
          <div class="history-filter">
            <el-input v-model="chgQuery.q" placeholder="搜索条目名 / 校对员" clearable :prefix-icon="Search" style="width: 220px" @keyup.enter="loadChanges(1)" />
            <el-select v-model="chgQuery.action" placeholder="全部动作" clearable style="width: 150px" @change="loadChanges(1)">
              <el-option v-for="(meta, key) in ACTION_META" :key="key" :label="meta.label" :value="key" />
            </el-select>
            <el-select v-if="isChief" v-model="chgQuery.userId" placeholder="全部校对员" clearable style="width: 150px" @change="loadChanges(1)">
              <el-option v-for="u in proofreaders" :key="u.id" :label="`${u.name}（${u.username}）`" :value="u.id" />
            </el-select>
            <el-button type="primary" :icon="Search" @click="loadChanges(1)">查询</el-button>
            <div style="flex: 1"></div>
            <span class="muted" style="font-size: 12.5px">
              {{ isChief ? '主编可查看全部校对员的审计记录' : '这里展示你本人的全部提交与冲突裁决记录' }}
            </span>
          </div>
          <div class="history-table-wrap" style="flex: 1; min-height: 0; overflow: auto">
            <el-table :data="changes" v-loading="chgLoading" stripe size="default" height="100%">
              <el-table-column label="时间" prop="created_at_text" width="168" fixed>
                <template #default="{ row }"><span class="mono" style="font-size: 12.5px">{{ row.created_at_text }}</span></template>
              </el-table-column>
              <el-table-column label="校对员" width="110">
                <template #default="{ row }">
                  <b>{{ row.user_name }}</b>
                  <el-tag v-if="row.action === 'chief_approve' || row.action === 'chief_return'" size="small" type="danger" effect="plain" style="margin-left: 4px">主编</el-tag>
                </template>
              </el-table-column>
              <el-table-column label="动作" width="120">
                <template #default="{ row }">
                  <span class="action-tag" :style="{ background: actionColor(row.action) }">{{ actionLabel(row.action) }}</span>
                </template>
              </el-table-column>
              <el-table-column label="条目 / 栏目" min-width="240">
                <template #default="{ row }">
                  <span class="ai-row">《{{ row.row_name }}》</span>
                  <span v-if="row.submission_id" class="mono muted" style="font-size: 11px; margin-left: 8px">{{ row.submission_id }}</span>
                </template>
              </el-table-column>
              <el-table-column label="字段变更（旧值 → 新值）" min-width="320">
                <template #default="{ row }">
                  <span v-for="(ch, i) in row.changes" :key="i" class="diff-chip">
                    <b style="color: var(--ink-2)">{{ ch.label || ch.field }}</b>
                    <span class="dc-old">{{ ch.old === null || ch.old === undefined ? '—' : ch.old }}</span>
                    <span class="dc-arrow">→</span>
                    <span class="dc-new">{{ ch.new }}</span>
                  </span>
                </template>
              </el-table-column>
            </el-table>
          </div>
          <div class="pager-row" style="padding-right: 16px">
            <el-pagination
              background layout="total, prev, pager, next"
              :total="chgTotal" :page-size="chgQuery.pageSize" :current-page="chgQuery.page"
              @current-change="(p) => loadChanges(p)"
            />
          </div>
        </div>
      </el-tab-pane>

      <!-- 提交批次 -->
      <el-tab-pane name="batches" label="提交批次与终审结果">
        <div class="card" style="display: flex; flex-direction: column; min-height: 0; flex: 1">
          <div class="history-filter">
            <span class="muted" style="font-size: 12.5px">
              {{ isChief ? '全部校对员的统一提交批次；待终审批次可直接在这里终审' : '你本人的提交批次与主编终审结果' }}
            </span>
            <div style="flex: 1"></div>
            <el-button :icon="Refresh" @click="loadBatches(batchQuery.page)">刷新</el-button>
          </div>
          <div class="history-table-wrap" style="flex: 1; min-height: 0; overflow: auto">
            <el-table :data="batches" v-loading="batchLoading" stripe height="100%">
              <el-table-column label="批次号" width="180">
                <template #default="{ row }"><span class="mono" style="font-size: 12px">{{ row.id }}</span></template>
              </el-table-column>
              <el-table-column v-if="isChief" label="校对员" width="150">
                <template #default="{ row }"><b>{{ row.user_name }}</b><span class="muted" style="font-size: 12px; margin-left: 6px">{{ row.user_team }}</span></template>
              </el-table-column>
              <el-table-column label="提交行数" prop="total_rows" width="90" align="center" />
              <el-table-column label="覆盖冲突" prop="applied_count" width="90" align="center" />
              <el-table-column label="保留服务器" prop="kept_count" width="100" align="center" />
              <el-table-column label="状态" width="110">
                <template #default="{ row }">
                  <el-tag :type="batchTag(row.status)" effect="light">{{ batchLabel(row.status) }}</el-tag>
                </template>
              </el-table-column>
              <el-table-column label="提交时间" width="170">
                <template #default="{ row }">{{ row.created_at_text }}</template>
              </el-table-column>
              <el-table-column label="终审意见 / 时间" min-width="220">
                <template #default="{ row }">
                  <template v-if="row.status === 'pending'"><span class="muted">等待主编终审…</span></template>
                  <template v-else>
                    <div>{{ row.review_comment || '（无意见）' }}</div>
                    <span class="muted" style="font-size: 12px">{{ row.reviewed_at_text }}</span>
                  </template>
                </template>
              </el-table-column>
              <el-table-column v-if="isChief" label="终审操作" width="190" align="center" fixed="right">
                <template #default="{ row }">
                  <template v-if="row.status === 'pending'">
                    <el-button type="success" size="small" :icon="Check" @click="review(row, 'approve')">通过</el-button>
                    <el-button type="danger" size="small" :icon="Close" @click="review(row, 'reject')">退回</el-button>
                  </template>
                  <span v-else class="muted" style="font-size: 12px">已处理</span>
                </template>
              </el-table-column>
            </el-table>
          </div>
          <div class="pager-row" style="padding-right: 16px">
            <el-pagination
              background layout="total, prev, pager, next"
              :total="batchTotal" :page-size="batchQuery.pageSize" :current-page="batchQuery.page"
              @current-change="(p) => loadBatches(p)"
            />
          </div>
        </div>
      </el-tab-pane>
    </el-tabs>
  </div>
</template>

<script setup>
import { onMounted, reactive, ref, computed } from 'vue';
import { ElMessage, ElMessageBox } from 'element-plus';
import { Search, Refresh, Check, Close } from '@element-plus/icons-vue';
import { api } from '../api.js';
import { auth, isChief } from '../auth.js';
import { ACTION_META } from '../../../shared/spec-rules.js';

const tab = ref('changes');
const proofreaders = ref([]);

const chgLoading = ref(false);
const changes = ref([]);
const chgTotal = ref(0);
const chgQuery = reactive({ q: '', action: '', userId: '', page: 1, pageSize: 30 });

const batchLoading = ref(false);
const batches = ref([]);
const batchTotal = ref(0);
const batchQuery = reactive({ page: 1, pageSize: 20 });

function actionLabel(a) { return ACTION_META[a]?.label || a; }
function actionColor(a) { return ACTION_META[a]?.color || '#64748b'; }
function batchLabel(s) { return { pending: '待终审', approved: '已通过', returned: '已退回' }[s] || s; }
function batchTag(s) { return { pending: 'warning', approved: 'success', returned: 'danger' }[s] || 'info'; }

async function loadChanges(page) {
  if (page) chgQuery.page = page;
  chgLoading.value = true;
  try {
    const res = await api.changes({
      q: chgQuery.q, action: chgQuery.action, userId: chgQuery.userId,
      page: chgQuery.page, pageSize: chgQuery.pageSize
    });
    changes.value = res.rows;
    chgTotal.value = res.total;
  } catch (e) {
    ElMessage.error(e.message || '记录加载失败');
  } finally {
    chgLoading.value = false;
  }
}

async function loadBatches(page) {
  if (page) batchQuery.page = page;
  batchLoading.value = true;
  try {
    const res = await api.submissions({ page: batchQuery.page, pageSize: batchQuery.pageSize, mine: isChief.value ? '' : '1' });
    batches.value = res.rows;
    batchTotal.value = res.total;
  } catch (e) {
    ElMessage.error(e.message || '批次加载失败');
  } finally {
    batchLoading.value = false;
  }
}

async function review(batch, decision) {
  let comment = '';
  try {
    const { value } = await ElMessageBox.prompt(
      decision === 'approve' ? `确认通过批次 ${batch.id}（${batch.total_rows} 行）？` : `确认退回批次 ${batch.id}？请填写退回原因。`,
      decision === 'approve' ? '终审通过' : '退回批次',
      {
        confirmButtonText: decision === 'approve' ? '确认通过' : '确认退回',
        cancelButtonText: '取消', type: decision === 'approve' ? 'success' : 'warning',
        inputType: 'textarea',
        inputValidator: (v) => (decision === 'reject' && !String(v || '').trim() ? '退回时请填写原因' : true)
      }
    );
    comment = value || '';
  } catch { return; }
  try {
    await api.review(batch.id, decision, comment);
    ElMessage.success('终审操作完成');
    await loadBatches();
    loadChanges(1);
  } catch (e) {
    ElMessage.error(e.message || '终审失败');
  }
}

onMounted(async () => {
  try {
    const meta = await api.meta();
    proofreaders.value = meta.proofreaders;
  } catch { /* 筛选下拉可选 */ }
  loadChanges(1);
  loadBatches(1);
});
</script>

<style scoped>
.history-tabs :deep(.el-tabs__content) { flex: 1; min-height: 0; display: flex; flex-direction: column; }
.history-tabs :deep(.el-tab-pane) { flex: 1; min-height: 0; display: flex; flex-direction: column; }
.history-tabs :deep(.el-tabs__header) { margin-bottom: 10px; flex: 0 0 auto; }
</style>
