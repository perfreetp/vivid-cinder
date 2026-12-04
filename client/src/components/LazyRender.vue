<script>
// 长列表项: 进入视口才真正渲染内容,占位高度固定避免跳动
export default {
  name: 'LazyRender',
  props: {
    height: { type: Number, default: 56 },
  },
  data: () => ({ visible: false }),
  mounted() {
    if (typeof IntersectionObserver === 'undefined') {
      this.visible = true
      return
    }
    this._io = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting)) {
        this.visible = true
        this._io.disconnect()
      }
    }, { rootMargin: '200px' })
    this._io.observe(this.$el)
  },
  beforeUnmount() {
    this._io?.disconnect()
  },
}
</script>

<template>
  <div class="lazy-render" :style="visible ? null : { height: height + 'px' }">
    <slot v-if="visible" />
    <div v-else class="skeleton skeleton-line" style="margin: 8px 0" />
  </div>
</template>
