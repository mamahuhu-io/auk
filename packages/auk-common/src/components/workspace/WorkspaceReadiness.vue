<template>
  <div>
    <button
      type="button"
      class="inline-flex shrink-0 min-h-8 items-center justify-center rounded px-2 font-semibold text-secondary hover:text-secondaryDark focus-visible:bg-primaryDark"
      :title="t('usability.local_values', { count: missing.length })"
      :aria-label="t('usability.local_values', { count: missing.length })"
      @click="show = true"
    >
      <IconKey
        v-if="compact"
        class="w-4 h-4 xl:hidden"
        :class="{ 'text-amber-500': missing.length }"
        aria-hidden="true"
      />
      <span class="truncate" :class="{ 'hidden xl:inline': compact }">{{
        t("usability.local_values", { count: missing.length })
      }}</span>
    </button>
    <AukSmartModal
      v-if="show"
      :title="t('usability.missing_secrets')"
      @close="close"
    >
      <template #body>
        <ImportResult />
        <p>{{ workspace?.name }}</p>
        <p class="text-xs">{{ t("usability.secrets_hint") }}</p>
        <p v-if="!missing.length">{{ t("usability.secrets_ready") }}</p>
        <div
          v-for="field in missing"
          :key="field.scope + ':' + (field.variableId ?? field.index)"
          class="my-3"
        >
          <label :for="inputId(field)"
            >{{ field.name }} / {{ field.key }}</label
          >
          <p v-if="field.unsupported">
            {{ t("usability.unsupported_secret") }}
          </p>
          <input
            v-else
            :id="inputId(field)"
            v-model="values[inputId(field)]"
            type="password"
            autocomplete="new-password"
            class="input w-full"
          />
        </div>
        <p v-if="error" role="alert">{{ t("usability.secrets_failed") }}</p>
        <p v-if="saved" role="status">{{ t("usability.secrets_saved") }}</p>
      </template>
      <template #footer>
        <AukButtonPrimary
          :label="t('usability.save_local_values')"
          :disabled="busy"
          @click="save"
        />
        <AukButtonSecondary
          :label="t('action.close')"
          :disabled="busy"
          @click="close"
        />
      </template>
    </AukSmartModal>
  </div>
</template>
<script setup lang="ts">
import { computed, ref, watch, onMounted, onUnmounted, nextTick } from "vue"
import IconKey from "~icons/lucide/key"
withDefaults(defineProps<{ compact?: boolean }>(), { compact: false })
import { useService } from "dioc/vue"
import type { AukCollection } from "@auk/data"
import { useReadonlyStream } from "~/composables/stream"
import { useI18n } from "~/composables/i18n"
import { useWorkspaceStore } from "~/store/workspace"
import { environments$ } from "~/store/environments"
import { restCollections$, graphqlCollections$ } from "~/store/collections"
import { SecretEnvironmentService } from "~/services/secret-environment.service"
import {
  missingSecretFields,
  type SecretScope,
  type MissingSecret,
} from "~/services/workspace-readiness"
import { waitForPersistence } from "~/services/workspace-storage/reliability"
import { retryLocalValues } from "~/services/workspace-storage/local-writes"
import ImportResult from "./ImportResult.vue"
const t = useI18n(),
  workspace = useWorkspaceStore().currentWorkspace
const secrets = useService(SecretEnvironmentService)
const environments = useReadonlyStream(environments$, []),
  rest = useReadonlyStream(restCollections$, []),
  graphql = useReadonlyStream(graphqlCollections$, [])
function collectionScopes(items: AukCollection[]): SecretScope[] {
  return items.flatMap((item) => [
    {
      id: item._ref_id ?? item.id ?? "",
      name: item.name,
      variables: item.variables,
    },
    ...collectionScopes(item.folders),
  ])
}
const missing = computed(() => {
  // Read identity so the list is re-evaluated on a clone/workspace switch.
  if (!workspace.value) return []
  return missingSecretFields(
    [
      ...environments.value,
      ...collectionScopes(rest.value),
      ...collectionScopes(graphql.value),
    ].filter((scope) => !!scope.id),
    (scope, index, id) =>
      !!secrets.getSecretEnvironmentVariable(scope, index, id)
  )
})
const show = ref(false),
  values = ref<Record<string, string>>({}),
  error = ref(false),
  saved = ref(false),
  busy = ref(false)
function inputId(field: MissingSecret) {
  return (
    "secret-" +
    encodeURIComponent(
      JSON.stringify([field.scope, field.variableId ?? field.index])
    )
  )
}
function open() {
  show.value = true
  saved.value = false
}
function close() {
  if (!busy.value) {
    show.value = false
    values.value = {}
  }
}
async function save() {
  const current = workspace.value
  if (!current || busy.value) return
  const instance = current.instanceId ?? current.id
  const fields = missing.value.filter(
    (field) => !field.unsupported && values.value[inputId(field)] !== undefined
  )
  if (!fields.length && !error.value) return
  busy.value = true
  error.value = false
  saved.value = false
  try {
    for (const field of fields) {
      if ((workspace.value?.instanceId ?? workspace.value?.id) !== instance)
        throw new Error("WORKSPACE_CHANGED")
      const existing = secrets.getSecretEnvironment(field.scope) ?? []
      secrets.addSecretEnvironment(field.scope, [
        ...existing.filter((entry) =>
          field.variableId
            ? entry.variableId !== field.variableId
            : entry.varIndex !== field.index
        ),
        {
          key: field.key,
          varIndex: field.index,
          variableId: field.variableId,
          value: values.value[inputId(field)],
        },
      ])
    }
    await nextTick()
    await waitForPersistence()
    await retryLocalValues(current.path)
    if ((workspace.value?.instanceId ?? workspace.value?.id) === instance) {
      values.value = {}
      saved.value = true
    }
  } catch {
    if ((workspace.value?.instanceId ?? workspace.value?.id) === instance)
      error.value = true
  } finally {
    busy.value = false
  }
}
watch(
  () => workspace.value?.instanceId ?? workspace.value?.id,
  () => {
    values.value = {}
    saved.value = false
    error.value = false
    show.value = false
  }
)
onMounted(() => window.addEventListener("auk:missing-secrets", open))
onUnmounted(() => window.removeEventListener("auk:missing-secrets", open))
</script>
