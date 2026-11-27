<template>
  <AppPaneLayout layout-id="rest-primary">
    <template #primary>
      <div ref="toolbar" class="sticky top-0 z-20 shrink-0">
        <HttpExampleResponseRequest v-model="tab" />
      </div>
      <HttpRequestOptions
        v-model="tab.document.response.originalRequest"
        v-model:option-tab="optionTabPreference"
        :style="stickyOffsets"
      />
    </template>
    <template #secondary>
      <HttpExampleResponse v-model:document="tab.document" />
    </template>
  </AppPaneLayout>
</template>

<script setup lang="ts">
import { useRequestStickyOffsets } from "~/composables/useRequestStickyOffsets"
const { toolbar, stickyOffsets } = useRequestStickyOffsets()
import { watch, ref } from "vue"
import { useVModel } from "@vueuse/core"
import { cloneDeep } from "lodash-es"
import { AukTab } from "~/services/tab"
import { AukSavedExampleDocument } from "~/helpers/rest/document"
import { RESTOptionTabs } from "../RequestOptions.vue"
import { isEqual } from "lodash-es"

const props = defineProps<{ modelValue: AukTab<AukSavedExampleDocument> }>()

const emit = defineEmits<{
  (e: "update:modelValue", val: AukTab<AukSavedExampleDocument>): void
}>()

const tab = useVModel(props, "modelValue", emit)

const optionTabPreference = ref<RESTOptionTabs>("params")

// TODO: Come up with a better dirty check
let oldResponse = cloneDeep(tab.value.document.response)
watch(
  () => tab.value.document.response,
  (updatedValue) => {
    if (!tab.value.document.isDirty && !isEqual(oldResponse, updatedValue)) {
      tab.value.document.isDirty = true
    }

    oldResponse = cloneDeep(updatedValue)
  },
  { deep: true }
)
</script>
