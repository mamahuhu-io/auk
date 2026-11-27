<template>
  <AukSmartModal
    v-if="show"
    dialog
    :title="`${t('modal.edit_request')}`"
    @close="hideModal"
  >
    <template #body>
      <div class="flex gap-1">
        <AukSmartInput
          v-model="editingName"
          class="flex-grow"
          placeholder=" "
          :label="t('action.label')"
          input-styles="floating-input"
          @submit="saveRequest"
        />
      </div>
    </template>
    <template #footer>
      <div class="flex justify-between items-center w-full">
        <div class="flex space-x-2">
          <AukButtonPrimary
            :label="`${t('action.save')}`"
            outline
            @click="saveRequest"
          />
          <AukButtonSecondary
            :label="`${t('action.cancel')}`"
            outline
            filled
            @click="hideModal"
          />
        </div>
      </div>
    </template>
  </AukSmartModal>
</template>

<script setup lang="ts">
import { useI18n } from "@composables/i18n"
import { useToast } from "@composables/toast"
import { AukGQLRequest } from "@auk/data"
import { nextTick, ref, watch } from "vue"
import { useService } from "dioc/vue"
import { editGraphqlRequest } from "~/store/collections"
import { GQLTabService } from "~/services/tab/graphql"

const t = useI18n()
const toast = useToast()
const tabs = useService(GQLTabService)

const props = defineProps<{
  show: boolean
  folderPath?: string
  requestIndex: number | null
  request: AukGQLRequest | null
  editingRequestName: string
  requestContext: AukGQLRequest | null
}>()

const emit = defineEmits<{
  (e: "hide-modal"): void
}>()

const editingName = ref("")

watch(
  () => props.editingRequestName,
  (val) => {
    editingName.value = val
  }
)

const saveRequest = async () => {
  if (!editingName.value) {
    toast.error(`${t("collection.invalid_name")}`)
    return
  }

  const requestUpdated = {
    ...(props.request as any),
    name: editingName.value || (props.request as any).name,
  }

  // Future TODO: Move below store and follow up tab updates to the page level
  const possibleActiveTab = tabs.getTabRefWithSaveContext({
    originLocation: "user-collection",
    requestIndex: props.requestIndex!,
    folderPath: props.folderPath!,
  })

  editGraphqlRequest(props.folderPath!, props.requestIndex!, requestUpdated)

  if (possibleActiveTab) {
    possibleActiveTab.value.document.request.name = requestUpdated.name

    nextTick(() => {
      possibleActiveTab.value.document.isDirty = false
    })
  }

  hideModal()
}

const hideModal = () => {
  editingName.value = ""
  emit("hide-modal")
}
</script>
