<template>
  <div class="flex flex-col gap-2 p-3 text-sm">
    <p>{{ t("usability.empty_request") }}</p>
    <div class="flex flex-wrap gap-2">
      <AukButtonSecondary
        :label="t('usability.import_curl')"
        @click="invokeAction('request.import-curl')"
      />
      <AukButtonSecondary
        :label="t('usability.import_data')"
        @click="invokeAction('modals.collection.import')"
      />
      <AukButtonSecondary :label="t('usability.start_guide')" @click="reopen" />
    </div>
  </div>
</template>
<script setup lang="ts">
import { useI18n } from "~/composables/i18n"
import { invokeAction } from "~/helpers/actions"
const t = useI18n()
function reopen() {
  window.dispatchEvent(new CustomEvent("auk:getting-started"))
}
</script>
