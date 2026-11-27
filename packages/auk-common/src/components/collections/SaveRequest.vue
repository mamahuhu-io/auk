<!-- eslint-disable prettier/prettier -->
<template>
  <AukSmartModal
    v-if="show"
    dialog
    :title="`${t('collection.save_as')}`"
    @close="hideModal"
  >
    <template #body>
      <p class="px-4 text-xs">
        {{ t("usability.save_target", { name: localWorkspace?.name ?? "—" }) }}
      </p>
      <div class="flex flex-col">
        <div class="flex gap-1">
          <AukSmartInput
            v-model="requestName"
            class="min-w-0 flex-grow"
            styles="relative flex"
            placeholder=" "
            :label="t('request.name')"
            input-styles="floating-input"
            @submit="saveRequestAs"
          />

        </div>

        <label class="p-4">
          {{ t("collection.select_location") }}
        </label>
        <CollectionsGraphql
          v-if="mode === 'graphql'"
          :picked="picked"
          :save-request="true"
          @select="onSelect"
        />
        <Collections
          v-else
          :picked="picked"
          :save-request="true"
          @select="onSelect"
          @update-collection-type="updateCollectionType"
        />
      </div>
    </template>
    <template #footer>
      <div class="flex flex-wrap justify-between items-center gap-2 w-full">
        <div class="flex flex-wrap gap-2">
          <AukButtonPrimary
            :label="`${t('action.save')}`"
            :loading="modalLoadingState"
            outline
            @click="saveRequestAs"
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
import { useWorkspaceStore } from "~/store/workspace"
import { currentWorkspaceIdentity } from "~/services/workspace-usability"
import { useI18n } from "@composables/i18n"
import { useToast } from "@composables/toast"
import { AukGQLRequest, AukRESTRequest, isAukRESTRequest } from "@auk/data"
import { computedWithControl } from "@vueuse/core"
import { useService } from "dioc/vue"
import { cloneDeep } from "lodash-es"
import { computed, nextTick, reactive, ref, watch } from "vue"
import { Picked } from "~/helpers/types/AukPicked"
import {
  cascadeParentCollectionForProperties,
  editGraphqlRequest,
  editRESTRequest,
  saveGraphqlRequestAs,
  saveRESTRequestAs,
} from "~/store/collections"

import { GQLTabService } from "~/services/tab/graphql"
import { RESTTabService } from "~/services/tab/rest"

const t = useI18n()
const toast = useToast()

const RESTTabs = useService(RESTTabService)
const GQLTabs = useService(GQLTabService)

type CollectionType = { type: "my-collections" }

const props = withDefaults(
  defineProps<{
    show?: boolean
    mode?: "rest" | "graphql"
    request?: AukRESTRequest | AukGQLRequest | null
  }>(),
  {
    show: false,
    mode: "rest",
    request: null,
  }
)

const emit = defineEmits<{
  (
    event: "edit-request",
    payload: {
      folderPath: string
      requestIndex: string
      request: AukRESTRequest
    }
  ): void
  (e: "hide-modal"): void
}>()

const gqlRequestName = computedWithControl(
  () => GQLTabs.currentActiveTab.value,
  () => GQLTabs.currentActiveTab.value.document.request.name
)

const restRequestName = computedWithControl(
  () => RESTTabs.currentActiveTab.value,
  () =>
    RESTTabs.currentActiveTab.value.document.type === "request"
      ? RESTTabs.currentActiveTab.value.document.request.name
      : ""
)

const reqName = computed(() => {
  if (props.request) {
    return props.request.name
  } else if (props.mode === "rest") {
    return restRequestName.value
  }
  return gqlRequestName.value
})

const requestName = ref(reqName.value)

watch(
  () => [RESTTabs.currentActiveTab.value, GQLTabs.currentActiveTab.value],
  () => {
    if (
      props.mode === "rest" &&
      RESTTabs.currentActiveTab.value.document.type === "request"
    ) {
      requestName.value =
        RESTTabs.currentActiveTab.value?.document.request.name ?? ""
    } else {
      requestName.value =
        GQLTabs.currentActiveTab.value?.document.request.name ?? ""
    }
  }
)

const requestData = reactive({
  name: requestName,
  collectionIndex: undefined as number | undefined,
  folderName: undefined as number | undefined,
  requestIndex: undefined as number | undefined,
})

const collectionsType = ref<CollectionType>({
  type: "my-collections",
})

const localWorkspace = useWorkspaceStore().currentWorkspace
const picked = ref<Picked | null>(null)

watch(
  () => localWorkspace.value?.instanceId ?? localWorkspace.value?.id,
  () => {
    picked.value = null
    requestData.collectionIndex = undefined
  }
)
const modalLoadingState = ref(false)

// Resets
watch(
  () => requestData.collectionIndex,
  () => {
    requestData.folderName = undefined
    requestData.requestIndex = undefined
  }
)
watch(
  () => requestData.folderName,
  () => {
    requestData.requestIndex = undefined
  }
)

const updateCollectionType = (type: CollectionType["type"]) => {
  collectionsType.value.type = type
}

const onSelect = (pickedVal: Picked | null) => {
  picked.value = pickedVal
}

const saveRequestAs = async () => {
  if (!requestName.value) {
    toast.error(`${t("error.empty_req_name")}`)
    return
  }
  if (picked.value === null) {
    toast.error(`${t("collection.select")}`)
    return
  }

  const requestUpdated =
    props.mode === "rest"
      ? cloneDeep(
          RESTTabs.currentActiveTab.value.document.type === "request"
            ? RESTTabs.currentActiveTab.value.document.request
            : null
        )
      : cloneDeep(GQLTabs.currentActiveTab.value.document.request)

  if (!requestUpdated) return

  requestUpdated.name = requestName.value

  if (picked.value.pickedType === "my-collection") {
    if (!isAukRESTRequest(requestUpdated))
      throw new Error("requestUpdated is not a REST Request")

    const insertionIndex = saveRESTRequestAs(
      `${picked.value.collectionIndex}`,
      requestUpdated
    )

    if (RESTTabs.currentActiveTab.value.document.type !== "request") return

    RESTTabs.currentActiveTab.value.document = {
      request: requestUpdated,
      isDirty: false,
      type: "request",
      saveContext: {
        workspaceInstanceId: currentWorkspaceIdentity(),
        originLocation: "user-collection",
        folderPath: `${picked.value.collectionIndex}`,
        requestIndex: insertionIndex,
        exampleID: undefined,
      },
    }

    RESTTabs.currentActiveTab.value.document.inheritedProperties =
      cascadeParentCollectionForProperties(
        `${picked.value.collectionIndex}`,
        "rest"
      )

    requestSaved()
  } else if (picked.value.pickedType === "my-folder") {
    if (!isAukRESTRequest(requestUpdated))
      throw new Error("requestUpdated is not a REST Request")

    const insertionIndex = saveRESTRequestAs(
      picked.value.folderPath,
      requestUpdated
    )

    RESTTabs.currentActiveTab.value.document = {
      request: requestUpdated,
      isDirty: false,
      type: "request",
      saveContext: {
        workspaceInstanceId: currentWorkspaceIdentity(),
        originLocation: "user-collection",
        folderPath: picked.value.folderPath,
        requestIndex: insertionIndex,
      },
    }

    RESTTabs.currentActiveTab.value.document.inheritedProperties =
      cascadeParentCollectionForProperties(picked.value.folderPath, "rest")

    requestSaved()
  } else if (picked.value.pickedType === "my-request") {
    if (!isAukRESTRequest(requestUpdated))
      throw new Error("requestUpdated is not a REST Request")

    editRESTRequest(
      picked.value.folderPath,
      picked.value.requestIndex,
      requestUpdated
    )

    RESTTabs.currentActiveTab.value.document = {
      request: requestUpdated,
      isDirty: false,
      type: "request",
      saveContext: {
        workspaceInstanceId: currentWorkspaceIdentity(),
        originLocation: "user-collection",
        folderPath: picked.value.folderPath,
        requestIndex: picked.value.requestIndex,
      },
    }

    RESTTabs.currentActiveTab.value.document.inheritedProperties =
      cascadeParentCollectionForProperties(picked.value.folderPath, "rest")

    requestSaved()
  } else if (picked.value.pickedType === "gql-my-request") {
    // TODO: Check for GQL request ?
    editGraphqlRequest(
      picked.value.folderPath,
      picked.value.requestIndex,
      requestUpdated as AukGQLRequest
    )

    GQLTabs.currentActiveTab.value.document = {
      request: requestUpdated as AukGQLRequest,
      isDirty: false,
      saveContext: {
        workspaceInstanceId: currentWorkspaceIdentity(),
        originLocation: "user-collection",
        folderPath: picked.value.folderPath,
        requestIndex: picked.value.requestIndex,
      },
    }

    GQLTabs.currentActiveTab.value.document.inheritedProperties =
      cascadeParentCollectionForProperties(picked.value.folderPath, "graphql")

    requestSaved("GQL")
  } else if (picked.value.pickedType === "gql-my-folder") {
    // TODO: Check for GQL request ?
    const insertionIndex = saveGraphqlRequestAs(
      picked.value.folderPath,
      requestUpdated as AukGQLRequest
    )

    GQLTabs.currentActiveTab.value.document = {
      request: requestUpdated as AukGQLRequest,
      isDirty: false,
      saveContext: {
        workspaceInstanceId: currentWorkspaceIdentity(),
        originLocation: "user-collection",
        folderPath: picked.value.folderPath,
        requestIndex: insertionIndex,
      },
    }

    GQLTabs.currentActiveTab.value.document.inheritedProperties =
      cascadeParentCollectionForProperties(picked.value.folderPath, "graphql")

    requestSaved("GQL")
  } else if (picked.value.pickedType === "gql-my-collection") {
    // TODO: Check for GQL request ?
    const insertionIndex = saveGraphqlRequestAs(
      `${picked.value.collectionIndex}`,
      requestUpdated as AukGQLRequest
    )

    GQLTabs.currentActiveTab.value.document = {
      request: requestUpdated as AukGQLRequest,
      isDirty: false,
      saveContext: {
        workspaceInstanceId: currentWorkspaceIdentity(),
        originLocation: "user-collection",
        folderPath: `${picked.value.collectionIndex}`,
        requestIndex: insertionIndex,
      },
    }

    GQLTabs.currentActiveTab.value.document.inheritedProperties =
      cascadeParentCollectionForProperties(
        `${picked.value.collectionIndex}`,
        "graphql"
      )

    requestSaved("GQL")
  }
}

const requestSaved = (tab: "REST" | "GQL" = "REST") => {
  toast.success(`${t("request.added")}`)
  nextTick(() => {
    if (tab === "REST") {
      RESTTabs.currentActiveTab.value.document.isDirty = false
    } else {
      GQLTabs.currentActiveTab.value.document.isDirty = false
    }
  })
  hideModal()
}

const hideModal = () => {
  picked.value = null
  emit("hide-modal")
}
</script>
