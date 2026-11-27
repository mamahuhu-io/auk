import { computed, ref } from "vue"
import { useElementSize } from "@vueuse/core"

/** Each request pane can be narrower than the window; follow the rendered toolbar. */
export function useRequestStickyOffsets() {
  const toolbar = ref<HTMLElement>()
  const { height } = useElementSize(toolbar, { width: 0, height: 64 })
  const stickyOffsets = computed(() => {
    const base = `${height.value || 64}px`
    return {
      "--upper-primary-sticky-fold": base,
      "--upper-secondary-sticky-fold": `calc(${base} + 2.188rem)`,
      "--upper-tertiary-sticky-fold": `calc(${base} + 4.25rem)`,
      "--upper-fourth-sticky-fold": `calc(${base} + 6.2rem)`,
      "--upper-mobile-primary-sticky-fold": base,
      "--upper-mobile-secondary-sticky-fold": `calc(${base} + 2.063rem)`,
      "--upper-mobile-sticky-fold": `calc(${base} + 4.125rem)`,
      "--upper-mobile-tertiary-sticky-fold": `calc(${base} + 4.25rem)`,
    }
  })
  return { toolbar, stickyOffsets }
}
