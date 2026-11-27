<template>
  <WorkspaceRequestContext
    :document="tabs.currentActiveTab.value.document"
    @detach="detachWorkspace"
  />
  <AukSmartTabs
    v-model="selectedOptionTab"
    styles="sticky bg-primary top-0 z-10 border-b-0"
    :render-inactive-tabs="true"
  >
    <AukSmartTab
      :id="'query'"
      :label="`${t('tab.query')}`"
      :indicator="request.query && request.query.length > 0 ? true : false"
    >
      <GraphqlQuery
        v-model="request.query"
        @run-query="runQuery"
        @save-request="saveRequest"
        @cursor-position="updateCursorPos"
      />
    </AukSmartTab>
    <AukSmartTab
      :id="'variables'"
      :label="`${t('tab.variables')}`"
      :indicator="
        request.variables && request.variables.length > 0 ? true : false
      "
    >
      <GraphqlVariable
        v-model="request.variables"
        @run-query="runQuery"
        @save-request="saveRequest"
      />
    </AukSmartTab>
    <AukSmartTab
      :id="'headers'"
      :label="`${t('tab.headers')}`"
      :info="activeGQLHeadersCount === 0 ? null : `${activeGQLHeadersCount}`"
    >
      <GraphqlHeaders
        v-model="request"
        :inherited-properties="inheritedProperties"
        @change-tab="changeOptionTab"
      />
    </AukSmartTab>
    <AukSmartTab :id="'authorization'" :label="`${t('tab.authorization')}`">
      <GraphqlAuthorization
        v-model="request.auth"
        :inherited-properties="inheritedProperties"
      />
    </AukSmartTab>
  </AukSmartTabs>
  <CollectionsSaveRequest
    mode="graphql"
    :show="showSaveRequestModal"
    @hide-modal="hideRequestModal"
  />
</template>

<script setup lang="ts">
import WorkspaceRequestContext from "~/components/workspace/RequestContext.vue"
import { documentWorkspaceMatches } from "~/services/workspace-usability"
import { useI18n } from "@composables/i18n"
import { useToast } from "@composables/toast"
import { AukGQLAuth, AukGQLRequest } from "@auk/data"
import { computedWithControl, useVModel } from "@vueuse/core"
import { useService } from "dioc/vue"
import * as gql from "graphql"
import { clone } from "lodash-es"
import { computed, ref, watch } from "vue"
import { defineActionHandler } from "~/helpers/actions"
import {
  connection,
  gqlMessageEvent,
  GQLResponseEvent,
  runGQLOperation,
} from "~/helpers/graphql/connection"
import { AukInheritedProperty } from "~/helpers/types/AukInheritedProperties"
import { completePageProgress, startPageProgress } from "~/modules/loadingbar"
import { editGraphqlRequest } from "~/store/collections"

import { GQLTabService } from "~/services/tab/graphql"

const _VALID_GQL_OPERATIONS = [
  "query",
  "headers",
  "variables",
  "authorization",
] as const

export type GQLOptionTabs = (typeof _VALID_GQL_OPERATIONS)[number]

const t = useI18n()
const toast = useToast()

const tabs = useService(GQLTabService)

// v-model integration with props and emit
const props = withDefaults(
  defineProps<{
    modelValue: AukGQLRequest
    response?: GQLResponseEvent[] | null
    optionTab?: GQLOptionTabs
    tabId: string
    inheritedProperties?: AukInheritedProperty
  }>(),
  {
    response: null,
    optionTab: "query",
    inheritedProperties: undefined,
  }
)
const emit = defineEmits<{
  (e: "update:modelValue", value: AukGQLRequest): void
  (e: "update:optionTab", value: GQLOptionTabs): void
  (e: "update:response", value: GQLResponseEvent[]): void
}>()

const selectedOptionTab = useVModel(props, "optionTab", emit)

const request = useVModel(props, "modelValue", emit)

const url = computedWithControl(
  () => tabs.currentActiveTab.value,
  () => tabs.currentActiveTab.value.document.request.url
)

const activeGQLHeadersCount = computed(
  () =>
    request.value.headers.filter(
      (x) => x.active && (x.key !== "" || x.value !== "")
    ).length
)
const showSaveRequestModal = ref(false)
function detachWorkspace() {
  const document = tabs.currentActiveTab.value.document
  document.saveContext = null
  document.inheritedProperties = undefined
  document.isDirty = true
}
const runQuery = async (
  definition: gql.OperationDefinitionNode | null = null
) => {
  if (!documentWorkspaceMatches(tabs.currentActiveTab.value.document)) {
    toast.error(t("usability.workspace_mismatch"))
    return
  }
  const startTime = Date.now()
  startPageProgress()
  try {
    const runURL = clone(url.value)
    const runQuery = clone(request.value.query)
    const runVariables = clone(request.value.variables)

    const inheritedHeaders =
      tabs.currentActiveTab.value.document.inheritedProperties?.headers.map(
        (header) => header.inheritedHeader
      ) ?? []

    await runGQLOperation({
      name: request.value.name,
      url: runURL,
      request: request.value,
      inheritedHeaders,
      inheritedVariables:
        tabs.currentActiveTab.value.document.inheritedProperties?.variables,
      inheritedAuth: tabs.currentActiveTab.value.document.inheritedProperties
        ?.auth.inheritedAuth as AukGQLAuth | undefined,
      query: runQuery,
      variables: runVariables,
      operationName: definition?.name?.value,
      operationType: definition?.operation ?? "query",
    })
    const duration = Date.now() - startTime
    completePageProgress()
    toast.success(`${t("state.finished_in", { duration })}`)
    if (definition?.operation === "subscription" && request.value.auth) {
      toast.success(t("authorization.graphql_headers"))
    }
  } catch (e: any) {
    if (String(e).includes("WORKSPACE_SECRET_MISSING"))
      toast.error(t("usability.missing_secrets"))
    else if (String(e).includes("WORKSPACE_"))
      toast.error(t("usability.workspace_mismatch"))
    completePageProgress()
    console.error(e)
  }
}

watch(
  () => gqlMessageEvent.value,
  (event) => {
    if (event === "reset") {
      emit("update:response", [])
      return
    }

    try {
      if (
        event?.type === "response" &&
        event?.operationType !== "subscription"
      ) {
        // response.value = [event]
        emit("update:response", [event])
      } else if (event) {
        emit("update:response", [...(props.response ?? []), event])

        // TODO: subscription indicator??
      }
    } catch (error) {
      console.log(error)
    }
  },
  { deep: true }
)

watch(
  () => connection,
  (newVal) => {
    if (
      newVal.error &&
      (newVal.state === "DISCONNECTED" || newVal.state === "ERROR")
    ) {
      const response: GQLResponseEvent[] = [
        {
          type: "error",
          error: {
            message: newVal.error.message(t),
            type: newVal.error.type,
            component: newVal.error.component,
          },
        },
      ]
      emit("update:response", response)
    }
  },
  { deep: true }
)

const updateCursorPos = (pos: number) => {
  tabs.currentActiveTab.value.document.cursorPosition = pos
}

const hideRequestModal = () => {
  showSaveRequestModal.value = false
}
const saveRequest = () => {
  if (!documentWorkspaceMatches(tabs.currentActiveTab.value.document)) {
    toast.error(t("usability.workspace_mismatch"))
    return
  }

  if (
    tabs.currentActiveTab.value.document.saveContext &&
    tabs.currentActiveTab.value.document.saveContext.originLocation ===
      "user-collection"
  ) {
    editGraphqlRequest(
      tabs.currentActiveTab.value.document.saveContext.folderPath,
      tabs.currentActiveTab.value.document.saveContext.requestIndex,
      tabs.currentActiveTab.value.document.request
    )

    tabs.currentActiveTab.value.document.isDirty = false
  } else {
    showSaveRequestModal.value = true
  }
}
const clearGQLQuery = () => {
  request.value.query = ""
}

const changeOptionTab = (e: GQLOptionTabs) => {
  selectedOptionTab.value = e
}

defineActionHandler("request.send-cancel", runQuery)
defineActionHandler("request-response.save", saveRequest)
defineActionHandler("request.save-as", () => {
  showSaveRequestModal.value = true
})
defineActionHandler("request.reset", clearGQLQuery)

defineActionHandler("request.open-tab", ({ tab }) => {
  selectedOptionTab.value = tab as GQLOptionTabs
})
</script>

<style lang="scss" scoped>
:deep(.cm-panels) {
  @apply top-upperPrimaryStickyFold #{!important};
}
</style>
