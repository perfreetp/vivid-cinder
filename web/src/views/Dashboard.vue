<template>
  <div class="dash-page page-enter" v-loading="loading">
    <!-- 统计卡片 -->
    <div class="dash-grid">
      <div class="stat-card">
        <div class="sc-icon ic-total"><el-icon><Files /></el-icon></div>
        <div>
          <div class="sc-num">{{ (summary.totalRows || 0).toLocaleString() }}</div>
          <div class="sc-label">清单总行数（22 个栏目）</div>
        </div>
      </div>
      <div class="stat-card">
        <div class="sc-icon ic-pending"><el-icon><EditPen /></el-icon></div>
        <div>
          <div class="sc-num">{{ sc.pending || 0 }}</div>
          <div class="sc-label">校对中 / 待核对</div>
        </div>
      </div>
      <div class="stat-card">
        <div class="sc-icon ic-submit"><el-icon><Upload /></el-icon></div>
        <div>
          <div class="sc-num">{{ sc.submitted || 0 }}</div>
          <div class="sc-label">已提交 · 待终审</div>
        </div>
      </div>
      <div class="stat-card">
        <div class="sc-icon ic-ok"><el-icon><CircleCheckFilled /></el-icon></div>
        <div>
          <div class="sc-num">{{ (sc.approved || 0) + (sc.returned || 0) }}</div>
          <div class="sc-label">已终审（通过 {{ sc.approved || 0 }} / 退回 {{ sc.returned || 0 }}）</div>
        </div>
      </div>
    </div>

    <!-- 待终审批次 -->
    <div class="panel">
      <div class="panel-head">
        <h3><el-icon style="vertical-align: -3px; color: var(--vermilion)"><Stamp /></el-icon> 待终审提交批次</h3>
        <span class="ph-sub">主编只看汇总与提交结果；通过后批次内各行标记为「终审通过」，退回则回到校对员清单</span>
        <div style="flex: 1"></div>
        <el-button :icon="Refresh" size="small" @click="load">刷新</el-button>
      </div>
      <div class="panel-body" style="padding-top: 6px">
        <el-table :data="pendingBatches" size="default" stripe empty-text="当前没有待终审的批次">
          <el-table-column label="批次号" prop="id" width="170">
            <template #default="{ row }"><span class="mono" style="font-size: 12px">{{ row.id }}</span></template>
          </el-table-column>
          <el-table-column label="校对员" width="150">
            <template #default="{ row }">
              <b>{{ row.user_name }}</b>
              <span class="muted" style="font-size: 12px; margin-left: 6px">{{ row.user_team }}</span>
            </template>
          </el-table-column>
          <el-table-column label="提交行数" prop="total_rows" width="90" align="center" />
          <el-table-column label="其中保留服务器版" prop="kept_count" width="120" align="center" />
          <el-table-column label="提交时间" width="170">
            <template #default="{ row }">{{ row.created_at_text }}</template>
          </el-table-column>
          <el-table-column label="操作" width="200" align="center" fixed="right">
            <template #default="{ row }">
              <el-button type="success" size="small" :icon="Check" @click="review(row, 'approve')">终审通过</el-button>
              <el-button type="danger" size="small" :icon="Close" @click="review(row, 'reject')">退回</el-button>
            </template>
          </el-table-column>
        </el-table>
      </div>
    </div>

    <div class="dash-cols">
      <div>
        <!-- 校对员进度 -->
        <div class="panel">
          <div class="panel-head">
            <h3><el-icon style="vertical-align: -3px; color: var(--primary)"><User /></el-icon> 校对员工作进度</h3>
          </div>
          <div class="panel-body">
            <div v-for="p in summary.perProof || []" :key="p.id" class="proof-card">
              <div class="pc-top">
                <div class="user-avatar" style="width:32px;height:32px;flex-basis:32px;font-size:13px">{{ p.name.slice(0, 1) }}</div>
                <div>
                  <div class="pc-name">{{ p.name }} <span class="pc-team">{{ p.title }} · {{ p.team }}</span></div>
                </div>
                <div class="pc-nums">
                  分配 <b>{{ p.assigned }}</b> · 待核 {{ p.pending }} · 已提交 {{ p.submitted }} ·
                  通过 <b class="text-ok">{{ p.approved }}</b> · 退回 <span class="text-danger">{{ p.returned }}</span>
                </div>
              </div>
              <div class="mini-progress">
                <i class="mp-approved" :style="{ width: pct(p.approved, p.assigned) + '%' }" :title="`终审通过 ${p.approved}`"></i>
                <i class="mp-submitted" :style="{ width: pct(p.submitted, p.assigned) + '%' }" :title="`待终审 ${p.submitted}`"></i>
                <i class="mp-returned" :style="{ width: pct(p.returned, p.assigned) + '%' }" :title="`退回 ${p.returned}`"></i>
              </div>
            </div>
          </div>
        </div>

        <!-- 栏目进度 -->
        <div class="panel">
          <div class="panel-head">
            <h3><el-icon style="vertical-align: -3px; color: var(--primary)"><Files /></el-icon> 各栏目核对进度</h3>
            <span class="ph-sub">已完成 = 已提交 + 终审通过</span>
          </div>
          <div class="panel-body" style="max-height: 360px; overflow-y: auto">
            <el-table :data="summary.perSection || []" size="small" stripe>
              <el-table-column label="栏目" prop="name" width="110" />
              <el-table-column label="条目数" prop="total" width="80" align="right" />
              <el-table-column label="完成率" min-width="180">
                <template #default="{ row }">
                  <div class="flex-row">
                    <el-progress :percentage="pct(row.done, row.total)" :stroke-width="12"
                                 :status="row.returned ? 'warning' : undefined" style="flex: 1" />
                    <span class="mono muted" style="width: 96px; text-align: right; font-size: 12px">
                      {{ row.done }}/{{ row.total }}
                    </span>
                  </div>
                </template>
              </el-table-column>
              <el-table-column label="退回" prop="returned" width="60" align="center">
                <template #default="{ row }">
                  <span :class="{ 'text-danger': row.returned > 0 }">{{ row.returned }}</span>
                </template>
              </el-table-column>
            </el-table>
          </div>
        </div>
      </div>

      <div>
        <!-- 近 7 天活动 -->
        <div class="panel">
          <div class="panel-head"><h3><el-icon style="vertical-align: -3px; color: var(--primary)"><TrendCharts /></el-icon> 近 7 天修改活动</h3></div>
          <div class="panel-body">
            <div class="daily-bars">
              <div v-for="d in dailyBars" :key="d.day" class="daily-bar-col">
                <span class="db-num">{{ d.n }}</span>
                <div class="daily-bar" :style="{ height: barHeight(d.n) + '%' }"></div>
                <span class="db-day">{{ d.label }}</span>
              </div>
            </div>
          </div>
        </div>

        <!-- 最新动态 -->
        <div class="panel">
          <div class="panel-head">
            <h3><el-icon style="vertical-align: -3px; color: var(--primary)"><Bell /></el-icon> 最新修改动态</h3>
            <div style="flex:1"></div>
            <el-button link type="primary" size="small" @click="router.push('/history')">查看全部记录 →</el-button>
          </div>
          <div class="panel-body" style="max-height: 430px; overflow-y: auto">
            <div v-for="c in (summary.recentChanges || []).slice(0, 18)" :key="c.id" class="activity-item">
              <span class="ai-time">{{ c.created_at_text?.slice(5) }}</span>
              <div class="ai-body">
                <span class="action-tag" :style="{ background: actionColor(c.action) }">{{ actionLabel(c.action) }}</span>
                <span class="ai-row">《{{ c.row_name }}》</span>
                <span style="color: var(--ink-3)"> — {{ c.user_name }}</span>
                <div style="margin-top: 3px">
                  <span v-for="(ch, i) in c.changes" :key="i" class="diff-chip">
                    {{ ch.label || ch.field }}
                    <span class="dc-old">{{ ch.old }}</span>→<span class="dc-new">{{ ch.new }}</span>
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>

        <!-- 最近批次 -->
        <div class="panel">
          <div class="panel-head"><h3><el-icon style="vertical-align: -3px; color: var(--primary)"><Tickets /></el-icon> 最近提交批次</h3></div>
          <div class="panel-body" style="padding-top: 6px">
            <el-table :data="(summary.recentBatches || []).slice(0, 8)" size="small" stripe>
              <el-table-column label="批次" width="120">
                <template #default="{ row }"><span class="mono" style="font-size: 11px">{{ row.id.slice(0, 12) }}</span></template>
              </el-table-column>
              <el-table-column label="校对员" prop="user_name" width="80" />
              <el-table-column label="行" prop="total_rows" width="50" align="center" />
              <el-table-column label="状态" width="92">
                <template #default="{ row }">
                  <el-tag size="small" :type="batchTag(row.status)" effect="light">{{ batchLabel(row.status) }}</el-tag>
                </template>
              </el-table-column>
              <el-table-column label="时间" width="120">
                <template #default="{ row }"><span style="font-size: 11.5px">{{ row.created_at_text?.slice(5, 16) }}</span></template>
              </el-table-column>
            </el-table>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup>
import { computed, onMounted, ref } from 'vue';
import { useRouter } from 'vue-router';
import { ElMessage, ElMessageBox } from 'element-plus';
import {
  Files, EditPen, Upload, CircleCheckFilled, Stamp, Refresh, Check, Close,
  User, TrendCharts, Bell, Tickets
} from '@element-plus/icons-vue';
import { api } from '../api.js';
import { ACTION_META } from '../../../shared/spec-rules.js';

const router = useRouter();
const loading = ref(false);
const summary = ref({});

const sc = computed(() => summary.value.statusCounts || {});
const pendingBatches = computed(() => (summary.value.recentBatches || []).filter((b) => b.status === 'pending'));

const dailyBars = computed(() => {
  const days = summary.value.daily || [];
  const map = new Map(days.map((d) => [d.day, d.n]));
  const out = [];
  // 服务端按服务器本地日期聚合；浏览器与服务端同机，用本地年月日键对齐
  const p = (n) => String(n).padStart(2, '0');
  for (let i = 6; i >= 0; i--) {
    const d = new Date(Date.now() - i * 86400000);
    const key = `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
    out.push({ day: `${d.getMonth() + 1}/${d.getDate()}`, n: map.get(key) || 0 });
  }
  return out;
});
const maxDaily = computed(() => Math.max(1, ...dailyBars.value.map((d) => d.n)));
function barHeight(n) { return Math.max(4, Math.round((n / maxDaily.value) * 100)); }

function pct(part, total) { return total ? Math.round((Number(part) || 0) / total * 100) : 0; }
function actionLabel(a) { return ACTION_META[a]?.label || a; }
function actionColor(a) { return ACTION_META[a]?.color || '#64748b'; }
function batchLabel(s) { return { pending: '待终审', approved: '已通过', returned: '已退回' }[s] || s; }
function batchTag(s) { return { pending: 'warning', approved: 'success', returned: 'danger' }[s] || 'info'; }

async function load() {
  loading.value = true;
  try {
    summary.value = await api.summary();
  } catch (e) {
    ElMessage.error(e.message || '汇总数据加载失败');
  } finally {
    loading.value = false;
  }
}

async function review(batch, decision) {
  let comment = '';
  try {
    const { value } = await ElMessageBox.prompt(
      decision === 'approve'
        ? `确认通过「${batch.user_name}」提交的批次 ${batch.id}（${batch.total_rows} 行）？可填写终审意见。`
        : `确认退回「${batch.user_name}」的批次 ${batch.id}（${batch.total_rows} 行）？请说明退回原因，校对员将在清单中看到退回状态。`,
      decision === 'approve' ? '终审通过' : '退回批次',
      {
        confirmButtonText: decision === 'approve' ? '确认通过' : '确认退回',
        cancelButtonText: '取消',
        type: decision === 'approve' ? 'success' : 'warning',
        inputType: 'textarea',
        inputPlaceholder: decision === 'approve' ? '终审意见（可选）' : '退回原因（建议填写）',
        inputValidator: (v) => (decision === 'reject' && !String(v || '').trim() ? '退回时请填写原因' : true)
      }
    );
    comment = value || '';
  } catch { return; }
  try {
    await api.review(batch.id, decision, comment);
    ElMessage.success(decision === 'approve' ? '已终审通过，批次内各行标记为终审通过' : '已退回，校对员可在清单中看到退回状态');
    await load();
  } catch (e) {
    ElMessage.error(e.message || '终审操作失败');
  }
}

onMounted(load);
</script>

<style scoped>
.dash-page { height: 100%; overflow-y: auto; padding-right: 4px; }
</style>
