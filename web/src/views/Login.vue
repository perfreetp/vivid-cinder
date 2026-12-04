<template>
  <div class="login-page">
    <div class="login-hero">
      <div class="hero-seal">鉴</div>
      <h1>《滨江年鉴》</h1>
      <div class="hero-year">二〇二五卷 · 版面校样核对</div>
      <p class="hero-desc">
        面向年鉴编辑部校样组的万行级版面规格核对清单：版心宽高、栏数、字号、行距、图注字数逐项滚动核对，
        框选批量修改、Excel 列粘贴校验、本地暂存、统一提交与并发冲突裁决，全程留痕。
      </p>
      <div class="hero-features">
        <div class="hero-feature"><el-icon><Histogram /></el-icon><span>3.2 万行清单虚拟滚动，任意位置编辑不卡顿</span></div>
        <div class="hero-feature"><el-icon><Freeze /></el-icon><span>条目名与修订状态双列冻结，横向滚动始终可见</span></div>
        <div class="hero-feature"><el-icon><CopyDocument /></el-icon><span>Excel 整列粘贴，越界与列错位逐行标红说明</span></div>
        <div class="hero-feature"><el-icon><Lock /></el-icon><span>乐观锁冲突逐行裁决，失败整体回滚、暂存不丢</span></div>
        <div class="hero-feature"><el-icon><DataAnalysis /></el-icon><span>主编汇总进度与提交结果，在线终审</span></div>
        <div class="hero-feature"><el-icon><Tickets /></el-icon><span>谁在何时改过哪些行，完整审计记录可查</span></div>
      </div>
    </div>

    <div class="login-panel">
      <div class="login-card">
        <div class="login-title">校样组登录</div>
        <div class="login-sub">请使用编辑部分配的校对账号进入本人工作清单</div>

        <el-form ref="formRef" :model="form" :rules="rules" size="large" @submit.prevent="onSubmit">
          <el-form-item prop="username">
            <el-input v-model="form.username" placeholder="账号，如 proof01" :prefix-icon="User" autocomplete="username" />
          </el-form-item>
          <el-form-item prop="password">
            <el-input v-model="form.password" type="password" placeholder="密码" :prefix-icon="Lock" show-password
                      autocomplete="current-password" @keyup.enter="onSubmit" />
          </el-form-item>
          <el-button type="primary" size="large" style="width: 100%" :loading="loading" @click="onSubmit">
            进入工作清单
          </el-button>
        </el-form>

        <div class="demo-accounts">
          <div class="da-label">演示账号（点击自动填充，密码见卡片）：</div>
          <div class="da-grid">
            <button v-for="a in accounts" :key="a.username" type="button" class="da-btn" @click="fill(a)">
              <b>{{ a.name }} · {{ a.roleLabel }}</b>
              {{ a.username }} / {{ a.password }}
            </button>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup>
import { reactive, ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { ElMessage } from 'element-plus';
import { User, Lock } from '@element-plus/icons-vue';
import { api } from '../api.js';
import { setAuth } from '../auth.js';

const router = useRouter();
const route = useRoute();
const formRef = ref(null);
const loading = ref(false);
const form = reactive({ username: 'proof01', password: 'proof123' });
const rules = {
  username: [{ required: true, message: '请输入账号', trigger: 'blur' }],
  password: [{ required: true, message: '请输入密码', trigger: 'blur' }]
};

const accounts = [
  { username: 'proof01', password: 'proof123', name: '林砚', roleLabel: '校对员·一组' },
  { username: 'proof02', password: 'proof123', name: '周禾', roleLabel: '校对员·一组' },
  { username: 'proof03', password: 'proof123', name: '陈墨', roleLabel: '校对员·二组' },
  { username: 'proof04', password: 'proof123', name: '苏清', roleLabel: '校对员·二组' },
  { username: 'chief', password: 'chief123', name: '沈望舒', roleLabel: '主编·终审' }
];

function fill(a) {
  form.username = a.username;
  form.password = a.password;
}

async function onSubmit() {
  if (loading.value) return;
  try {
    await formRef.value.validate();
  } catch { return; }
  loading.value = true;
  try {
    const res = await api.login(form.username.trim(), form.password);
    setAuth(res.token, res.user);
    ElMessage.success(`欢迎回来，${res.user.name}（${res.user.role === 'chief' ? '主编' : '校对员'}）`);
    const redirect = route.query.redirect;
    if (redirect && typeof redirect === 'string' && redirect.startsWith('/')) {
      router.push(redirect);
    } else {
      router.push(res.user.role === 'chief' ? '/dashboard' : '/workbench');
    }
  } catch (e) {
    ElMessage.error(e.message || '登录失败');
  } finally {
    loading.value = false;
  }
}
</script>
