<template>
  <section class="border border-divider rounded p-3 flex flex-col gap-2">
    <h3>{{ t("workspace.reliability_backups") }}</h3>
    <p class="text-xs">{{ t("workspace.reliability_retention") }}</p>
    <AukButtonSecondary
      :label="t('workspace.reliability_refresh')"
      :disabled="busy"
      @click="refresh"
    />
    <p v-if="error" role="alert">
      {{ t("workspace.reliability_operation_failed") }}
    </p>
    <p v-if="loaded && !items.length">
      {{ t("workspace.reliability_no_backups") }}
    </p>
    <div
      v-for="item in items"
      :key="item.id"
      class="border-t border-divider py-2 text-xs"
    >
      <p class="break-all">
        {{ item.updated || t("workspace.reliability_unknown_date") }} ·
        {{ item.files }} JSON · {{ item.bytes }} B
      </p>
      <p>
        {{ t("workspace.reliability_backup_format") }}:
        {{ backupFormat(item.format) }} ·
        {{ t("workspace.reliability_backup_source") }}:
        {{ backupSource(item.source) }}
      </p>
      <p>
        {{
          item.valid
            ? t("workspace.reliability_backup_valid")
            : t("workspace.reliability_backup_invalid")
        }}
      </p>
      <p v-if="item.localState">
        {{ t("workspace.reliability_local_backup_hint") }}
      </p>
      <div class="flex flex-wrap gap-2">
        <AukButtonSecondary
          :label="t('workspace.reliability_preview')"
          :disabled="busy || !item.valid"
          @click="preview(item.id)"
        />
        <AukButtonSecondary
          :label="
            t(
              item.pinned
                ? 'workspace.reliability_unpin'
                : 'workspace.reliability_pin'
            )
          "
          :disabled="busy || !item.valid"
          @click="pin(item)"
        />
        <AukButtonSecondary
          :label="t('action.delete')"
          :disabled="busy"
          @click="remove(item.id)"
        />
      </div>
    </div>
    <div v-if="selected" class="text-xs">
      <p>{{ t("workspace.reliability_restore_hint") }}</p>
      <ul class="max-h-40 overflow-auto">
        <li v-for="file in selected.added" :key="'a' + file">+ {{ file }}</li>
        <li v-for="file in selected.modified" :key="'m' + file">
          ~ {{ file }}
        </li>
        <li v-for="file in selected.deleted" :key="'d' + file">− {{ file }}</li>
      </ul>
      <AukButtonPrimary
        :label="t('workspace.reliability_restore')"
        :disabled="busy"
        @click="restore"
      />
      <AukButtonSecondary
        :label="t('action.cancel')"
        :disabled="busy"
        @click="selected = undefined"
      />
    </div>
  </section>
</template>
<script setup lang="ts">
import { ref, watch } from "vue"
import { useI18n } from "~/composables/i18n"
import { useWorkspaceStore } from "~/store/workspace"
import {
  getWorkspaceRepository,
  type BackupInfo,
  type RestorePreview,
} from "~/services/workspace-storage/repository"
import { workspaceRuntime } from "~/services/workspace-storage/runtime"
import { getGitService } from "~/services/git/tauri-git"
import { getFileSystem } from "~/services/workspace-storage/filesystem"
const t = useI18n(),
  workspace = useWorkspaceStore().currentWorkspace
const backupFormat = (format: BackupInfo["format"]) =>
  format === "v2"
    ? "v2"
    : t(
        (
          {
            legacy: "workspace.reliability_format_legacy",
            empty: "workspace.reliability_format_empty",
            unknown: "workspace.reliability_format_unknown",
          } as const
        )[format]
      )
const backupSource = (source: BackupInfo["source"]) =>
  t(
    (
      {
        initialize: "workspace.reliability_source_initialize",
        save: "workspace.reliability_source_save",
        migration: "workspace.reliability_source_migration",
        restore: "workspace.reliability_source_restore",
        unknown: "workspace.reliability_source_unknown",
      } as const
    )[source]
  )
const repository = getWorkspaceRepository()
const items = ref<BackupInfo[]>([]),
  selected = ref<RestorePreview>()
const busy = ref(false),
  error = ref(false),
  loaded = ref(false)
async function perform(action: (path: string) => Promise<void>) {
  const current = workspace.value
  if (!current || busy.value) return false
  busy.value = true
  error.value = false
  try {
    await workspaceRuntime.run(current.path, () => action(current.path))
    return true
  } catch {
    error.value = true
    return false
  } finally {
    busy.value = false
  }
}
async function refresh() {
  await perform(async (path) => {
    const result = await repository.listBackups(path)
    if (workspace.value?.path === path) {
      items.value = result
      loaded.value = true
    }
  })
}
async function preview(id: string) {
  await perform(async (path) => {
    const result = await repository.previewRestore(path, id)
    if (workspace.value?.path === path) selected.value = result
  })
}
async function pin(item: BackupInfo) {
  const success = await perform(async (path) => {
    await repository.pinBackup(path, item.id, !item.pinned)
  })
  if (success) await refresh()
}
async function remove(id: string) {
  if (!window.confirm(t("workspace.reliability_delete_confirm"))) return
  const success = await perform(async (path) => {
    await repository.deleteBackup(path, id)
    selected.value = undefined
  })
  if (success) await refresh()
}
async function restore() {
  const preview = selected.value
  if (!preview || !window.confirm(t("workspace.reliability_restore_hint")))
    return
  const success = await perform(async (path) => {
    const fs = getFileSystem()
    for (const marker of [
      "MERGE_HEAD",
      "rebase-merge",
      "rebase-apply",
      "CHERRY_PICK_HEAD",
      "REVERT_HEAD",
      "index.lock",
    ]) {
      const file = fs.joinPath(path, ".git", marker)
      if ((await fs.fileExists(file)) || (await fs.dirExists(file)))
        throw new Error("WORKSPACE_GIT_OPERATION_IN_PROGRESS")
    }
    if (await fs.fileExists(fs.joinPath(path, ".git")))
      throw new Error("WORKSPACE_LINKED_WORKTREE_UNSUPPORTED")
    if (
      (await fs.dirExists(fs.joinPath(path, ".git"))) &&
      (await getGitService().getConflicts(path)).length
    )
      throw new Error("WORKSPACE_GIT_CONFLICTS")
    await workspaceRuntime.flush(path)
    await repository.restoreBackup(path, preview)
    ;(await workspaceRuntime.prepare(path))()
    selected.value = undefined
  })
  if (success) await refresh()
}
watch(
  () => workspace.value?.instanceId ?? workspace.value?.id,
  () => {
    items.value = []
    selected.value = undefined
    loaded.value = false
  },
  { immediate: true }
)
</script>
