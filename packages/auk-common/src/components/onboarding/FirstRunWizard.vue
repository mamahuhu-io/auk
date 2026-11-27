<template>
  <AukSmartModal
    v-if="show"
    :title="t('onboarding.welcome')"
    dialog
    @close="dismiss"
  >
    <template #body>
      <div class="flex flex-col gap-4 p-4">
        <p>{{ t("usability.welcome") }}</p>
        <AukButtonPrimary
          :label="t('usability.try_request')"
          @click="choose('try')"
        />
        <AukButtonSecondary
          :label="t('usability.import_data')"
          @click="choose('import')"
        />
        <AukButtonSecondary
          :label="t('usability.open_workspace')"
          @click="choose('existing')"
        />
        <AukButtonSecondary
          :label="t('usability.clone_workspace')"
          @click="choose('git')"
        />
        <p class="text-xs text-secondaryLight">
          {{ t("usability.first_task") }}
        </p>
      </div>
    </template>
    <template #footer
      ><AukButtonSecondary :label="t('action.close')" @click="dismiss"
    /></template>
  </AukSmartModal>
</template>
<script setup lang="ts">
import { ref, onMounted, onUnmounted, nextTick } from "vue"
import { useRouter } from "vue-router"
import { useI18n } from "~/composables/i18n"
import { useLocalState } from "~/store/localstate"
import { invokeAction } from "~/helpers/actions"
import { openWorkspaceTask } from "~/services/workspace-usability"
const t = useI18n(),
  router = useRouter()
// Compatibility key records dismissal, not completion of a first request.
const dismissed = useLocalState("FIRST_RUN_COMPLETED"),
  show = ref(false)
function reopen() {
  show.value = true
}
function dismiss() {
  dismissed.value = true
  show.value = false
}
async function choose(task: "try" | "import" | "existing" | "git") {
  await router.push("/")
  await nextTick()
  dismiss()
  await nextTick()
  if (task === "try") invokeAction("tab.open-new")
  else if (task === "import") invokeAction("modals.collection.import")
  else openWorkspaceTask(task)
}
onMounted(() => {
  show.value = !dismissed.value
  window.addEventListener("auk:getting-started", reopen)
})
onUnmounted(() => window.removeEventListener("auk:getting-started", reopen))
</script>
