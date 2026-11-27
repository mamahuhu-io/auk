<template>
  <div
    v-if="workspace && phase"
    class="text-xs flex items-center gap-2"
    role="status"
    aria-live="polite"
  >
    <button
      class="inline-flex shrink-0 items-center justify-center min-h-8 min-w-8 max-w-[110px]"
      :aria-label="t(`workspace.reliability_save_${phase}`)"
      :title="t(`workspace.reliability_save_${phase}`)"
      @click="show = !show"
    >
      <component
        :is="
          phase === 'saving'
            ? IconLoader
            : phase === 'saved'
              ? IconCheck
              : IconAlert
        "
        v-if="compact"
        class="w-4 h-4 xl:hidden"
        :class="{ 'animate-spin': phase === 'saving' }"
        aria-hidden="true"
      />
      <span class="truncate" :class="{ 'hidden xl:inline': compact }">{{
        t(`workspace.reliability_save_${phase}`)
      }}</span>
    </button>
    <AukSmartModal
      v-if="show"
      :title="t('workspace.reliability_local_title')"
      @close="show = false"
    >
      <template #body>
        <p>{{ t(`workspace.reliability_save_${phase}`) }}</p>
        <p v-if="problem" role="alert">
          {{
            t(
              `workspace.reliability_error_${describeWorkspaceError(problem).category}`
            )
          }}
        </p>
        <p v-if="actionError" role="alert">
          {{ t("workspace.reliability_close_blocked") }}
        </p>
        <div class="flex flex-wrap gap-2 my-4">
          <AukButtonSecondary
            :label="t('action.retry')"
            :disabled="busy"
            @click="retry"
          />
          <AukButtonSecondary
            :label="t('workspace.reliability_export')"
            @click="exportCopy"
          />
          <AukButtonSecondary
            :label="t('workspace.reliability_discard')"
            :disabled="busy"
            @click="discard"
          />
        </div>
      </template>
    </AukSmartModal>
  </div>
</template>
<script setup lang="ts">
import { computed, ref, onMounted, onUnmounted } from "vue"
import IconCheck from "~icons/lucide/check"
import IconAlert from "~icons/lucide/triangle-alert"
import IconLoader from "~icons/lucide/loader"
withDefaults(defineProps<{ compact?: boolean }>(), { compact: false })
import { useI18n } from "~/composables/i18n"
import { useWorkspaceStore } from "~/store/workspace"
import {
  localSavePhase,
  describeWorkspaceError,
} from "~/services/workspace-storage/reliability"
import {
  sessionRecovery,
  workspaceDataErrors,
} from "~/services/workspace-storage/data-session"
import {
  retryLocalValues,
  pendingLocalValues,
} from "~/services/workspace-storage/local-writes"
import { workspaceRuntime } from "~/services/workspace-storage/runtime"
const t = useI18n()
const workspace = useWorkspaceStore().currentWorkspace
const phase = computed(() =>
  workspace.value ? localSavePhase(workspace.value.path) : undefined
)
const problem = computed(
  () =>
    Object.entries(workspaceDataErrors.value).find(([key]) =>
      key.startsWith(workspace.value?.path + ":")
    )?.[1]
)
const closingBlocked = ref(false)
const show = ref(false),
  busy = ref(false),
  actionError = ref(false)
function openRecovery() {
  closingBlocked.value = false
  show.value = true
  actionError.value = false
}
function closeBlocked() {
  closingBlocked.value = true
  show.value = true
  actionError.value = true
}
onMounted(() => {
  window.addEventListener("auk:close-blocked", closeBlocked)
  window.addEventListener("auk:local-recovery", openRecovery)
})
onUnmounted(() => {
  window.removeEventListener("auk:close-blocked", closeBlocked)
  window.removeEventListener("auk:local-recovery", openRecovery)
})
function entries(path: string) {
  return [...sessionRecovery].filter(([key]) => key.startsWith(path + ":"))
}
async function retry() {
  const path = workspace.value?.path
  if (!path) return
  busy.value = true
  actionError.value = false
  try {
    await retryLocalValues(path)
    await workspaceRuntime.run(path, () => workspaceRuntime.flush(path))
  } catch {
    actionError.value = true
  } finally {
    busy.value = false
  }
}
function exportCopy() {
  if (
    !workspace.value ||
    !window.confirm(t("workspace.reliability_export_hint"))
  )
    return
  const recovery = Object.fromEntries(
    entries(workspace.value.path).map(([key, entry]) => [key, entry.snapshot()])
  )
  const blob = new Blob(
    [
      JSON.stringify(
        { recovery, localValues: pendingLocalValues(workspace.value.path) },
        null,
        2
      ),
    ],
    { type: "application/json" }
  )
  const url = URL.createObjectURL(blob),
    link = document.createElement("a")
  link.href = url
  link.download = "auk-local-recovery.json"
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
async function discard() {
  const path = workspace.value?.path
  if (!path || !window.confirm(t("workspace.reliability_discard_confirm")))
    return
  busy.value = true
  actionError.value = false
  try {
    await workspaceRuntime.run(path, async () => {
      for (const [, entry] of entries(path)) await entry.discard()
    })
  } catch {
    actionError.value = true
  } finally {
    busy.value = false
  }
}
</script>
