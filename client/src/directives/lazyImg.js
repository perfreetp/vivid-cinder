// v-lazy-img: 进入视口才加载图片,加载完成前显示骨架
const observer = typeof IntersectionObserver !== 'undefined'
  ? new IntersectionObserver((entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue
        const el = entry.target
        observer.unobserve(el)
        load(el)
      }
    }, { rootMargin: '120px' })
  : null

function load(el) {
  const src = el.dataset.src
  if (!src) return
  el.classList.add('lazy-loading')
  const img = new Image()
  img.onload = () => {
    el.src = src
    el.classList.remove('lazy-loading')
    el.classList.add('lazy-loaded')
  }
  img.onerror = () => {
    el.classList.remove('lazy-loading')
    el.classList.add('lazy-error')
  }
  img.src = src
}

export const lazyImg = {
  mounted(el, binding) {
    el.dataset.src = binding.value
    el.classList.add('lazy-img')
    if (observer) observer.observe(el)
    else load(el)
  },
  updated(el, binding) {
    if (binding.value !== binding.oldValue) {
      el.dataset.src = binding.value
      el.removeAttribute('src')
      el.classList.remove('lazy-loaded', 'lazy-error')
      if (observer) observer.observe(el)
      else load(el)
    }
  },
  unmounted(el) {
    if (observer) observer.unobserve(el)
  },
}
