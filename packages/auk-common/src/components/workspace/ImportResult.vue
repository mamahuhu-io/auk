<template>
  <div
    v-if="report"
    class="border border-divider rounded p-3 text-sm"
    role="status"
  >
    <p>{{ t("usability.import_target", { name: report.workspace }) }}</p>
    <p>
      {{
        t("usability.import_counts", {
          collections: report.collections,
          requests: report.requests,
          environments: report.environments,
        })
      }}
    </p>
    <p>
      {{
        t(report.saved ? "usability.import_saved" : "usability.import_pending")
      }}
    </p>
    <AukButtonSecondary
      :label="t('usability.missing_secrets')"
      @click="openMissingSecrets"
    />
    <AukButtonSecondary
      :label="t('action.close')"
      @click="importReport = undefined"
    />
  </div>
</template>
<script setup lang="ts">
import { computed } from "vue"
import { useI18n } from "~/composables/i18n"
import { useWorkspaceStore } from "~/store/workspace"
import {
  importReport,
  openMissingSecrets,
} from "~/services/workspace-usability"
const t = useI18n(),
  workspace = useWorkspaceStore().currentWorkspace
const report = computed(() =>
  importReport.value?.instance ===
  (workspace.value?.instanceId ?? workspace.value?.id)
    ? importReport.value
    : undefined
)
</script>
