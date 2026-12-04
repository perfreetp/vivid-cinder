/**
 * 极简事件总线：工作台把暂存行数/错误数广播给 App 侧边栏等组件。
 * 也用于「提交记录页」等场景的轻量跨组件通信。
 */
class StagingBus {
  constructor() {
    this.count = 0;
    this.listeners = new Map();
  }
  on(event, fn) {
    if (!this.listeners.has(event)) this.listeners.set(event, new Set());
    this.listeners.get(event).add(fn);
    return () => this.listeners.get(event)?.delete(fn);
  }
  emit(event, payload) {
    if (event === 'count') this.count = payload;
    this.listeners.get(event)?.forEach((fn) => {
      try { fn(payload); } catch { /* 监听异常不影响主流程 */ }
    });
  }
}

export const stagingBus = new StagingBus();
