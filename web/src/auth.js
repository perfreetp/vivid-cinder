import { reactive, computed } from 'vue';
import { tokenStore } from './api.js';

/** 全局登录态（轻量 reactive，无需 Pinia） */
export const auth = reactive({
  token: tokenStore.token,
  user: tokenStore.user
});

export function setAuth(token, user) {
  auth.token = token;
  auth.user = user;
  tokenStore.set(token, user);
}

export function clearAuth() {
  auth.token = '';
  auth.user = null;
  tokenStore.clear();
}

export const isChief = computed(() => auth.user?.role === 'chief');
export const isProofreader = computed(() => auth.user?.role === 'proofreader');

export function homeRoute() {
  return auth.user?.role === 'chief' ? '/dashboard' : '/workbench';
}
