<template>
  <div
    class="flex flex-wrap items-center gap-2 px-4 py-2 border-b border-dividerLight text-xs"
    role="status"
  >
    <span>{{
      t("usability.workspace_context", { name: workspace?.name ?? "—" })
    }}</span>
    <span>{{
      t("usability.environment_context", { name: environmentName })
    }}</span>
    <span>{{
      t(
        document.saveContext
          ? document.isDirty
            ? "usability.request_modified"
            : "usability.request_saved"
          : "usability.request_temporary"
      )
    }}</span>
    <span v-if="document.saveContext">{{
      t("usability.saved_workspace_context", {
        name: origin?.name ?? t("usability.unknown_workspace"),
      })
    }}</span>
    <template v-if="!matches">
      <span class="text-amber-500">{{
        t("usability.workspace_mismatch")
      }}</span>
      <AukButtonSecondary
        v-if="origin"
        :label="t('usability.switch_origin')"
        @click="switchOrigin"
      />
      <AukButtonSecondary
        :label="t('usability.detach_request')"
        @click="detach"
      />
    </template>
    <p v-if="error" role="alert">{{ t("usability.switch_failed") }}</p>
  </div>
</template>
<script setup lang="ts">
import { computed, ref } from "vue"
import { useI18n } from "~/composables/i18n"
import { useReadonlyStream } from "~/composables/stream"
import { useWorkspaceStore } from "~/store/workspace"
import { environmentsStore, getCurrentEnvironment } from "~/store/environments"
import { documentWorkspaceMatches } from "~/services/workspace-usability"
const props = defineProps<{
  document: {
    saveContext?: { workspaceInstanceId?: string } | null
    isDirty: boolean
  }
}>()
const emit = defineEmits<{ (event: "detach"): void }>()
const t = useI18n(),
  store = useWorkspaceStore(),
  workspace = store.currentWorkspace
const environment = useReadonlyStream(
  environmentsStore.subject$,
  environmentsStore.value
)
const environmentName = computed(() => {
  void environment.value
  return getCurrentEnvironment().name
})
const matches = computed(() => documentWorkspaceMatches(props.document))
const origin = computed(() =>
  store.workspaces.value.find(
    (item) =>
      (item.instanceId ?? item.id) ===
      props.document.saveContext?.workspaceInstanceId
  )
)
const error = ref(false)
async function switchOrigin() {
  if (!origin.value) return
  try {
    await store.switchWorkspace(origin.value.id)
    error.value = false
  } catch {
    error.value = true
  }
}
function detach() {
  if (window.confirm(t("usability.detach_confirm"))) emit("detach")
}
</script>
