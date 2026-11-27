<template>
  <ImportExportBase
    ref="collections-import-export"
    modal-title="environment.title"
    :importer-modules="importerModules"
    :exporter-modules="exporterModules"
    @hide-modal="emit('hide-modal')"
  />
</template>

<script setup lang="ts">
import { environments$ } from "~/store/environments"
import IconUser from "~icons/lucide/user"

import {
  currentWorkspaceIdentity,
  reportImport,
} from "~/services/workspace-usability"
import { Environment } from "@auk/data"
import * as E from "fp-ts/Either"
import { ref } from "vue"

import { ImporterOrExporter } from "~/components/importExport/types"
import { useI18n } from "~/composables/i18n"
import { useToast } from "~/composables/toast"
import { aukEnvImporter } from "~/helpers/import-export/import/aukEnv"
import { FileSource } from "~/helpers/import-export/import/import-sources/FileSource"
import { GistSource } from "~/helpers/import-export/import/import-sources/GistSource"

import { addGlobalEnvVariable, appendEnvironments } from "~/store/environments"

import { insomniaEnvImporter } from "~/helpers/import-export/import/insomnia/insomniaEnv"
import { postmanEnvImporter } from "~/helpers/import-export/import/postmanEnv"

import { computed } from "vue"
import { useReadonlyStream } from "~/composables/stream"
import { initializeDownloadFile } from "~/helpers/import-export/export"
import { transformEnvironmentVariables } from "~/helpers/import-export/export/environment"
import { environmentsExporter } from "~/helpers/import-export/export/environments"

import IconInsomnia from "~icons/auk/insomnia"
import IconPostman from "~icons/auk/postman"
import IconFolderPlus from "~icons/lucide/folder-plus"

const importTarget = currentWorkspaceIdentity()
const t = useI18n()
const toast = useToast()

defineProps<{
  environmentType: "WORKSPACE_ENV"
}>()

const myEnvironments = useReadonlyStream(environments$, [])

const isPostmanImporterInProgress = ref(false)
const isInsomniaImporterInProgress = ref(false)
const isRESTImporterInProgress = ref(false)
const isGistImporterInProgress = ref(false)

const environmentJson = computed(() => {
  return myEnvironments.value.map(transformEnvironmentVariables)
})

const AukEnvironmentsImport: ImporterOrExporter = {
  metadata: {
    id: "import.from_json",
    name: "import.from_json",
    icon: IconFolderPlus,
    title: "import.from_json",
    applicableTo: ["personal-workspace"],
    disabled: false,
  },
  component: FileSource({
    acceptedFileTypes: "application/json",
    caption: "import.auk_environment_description",
    onImportFromFile: async (environments) => {
      isRESTImporterInProgress.value = true

      const res = await aukEnvImporter(environments)()

      if (E.isRight(res)) {
        if (!(await handleImportToStore(res.right))) return

        emit("hide-modal")
      } else {
        showImportFailedError()
      }

      isRESTImporterInProgress.value = false
    },
    isLoading: isRESTImporterInProgress,
  }),
}

const PostmanEnvironmentsImport: ImporterOrExporter = {
  metadata: {
    id: "import.from_postman",
    name: "import.from_postman",
    icon: IconPostman,
    title: "import.from_json",
    applicableTo: ["personal-workspace"],
    disabled: false,
  },
  component: FileSource({
    acceptedFileTypes: "application/json",
    caption: "import.postman_environment_description",
    onImportFromFile: async (environments) => {
      isPostmanImporterInProgress.value = true

      const res = await postmanEnvImporter(environments)()

      if (E.isRight(res)) {
        if (!(await handleImportToStore(res.right))) return

        emit("hide-modal")
      } else {
        showImportFailedError()
      }

      isPostmanImporterInProgress.value = false
    },
    isLoading: isPostmanImporterInProgress,
  }),
}

const insomniaEnvironmentsImport: ImporterOrExporter = {
  metadata: {
    id: "import.from_insomnia",
    name: "import.from_insomnia",
    icon: IconInsomnia,
    title: "import.from_json",
    applicableTo: ["personal-workspace"],
    disabled: false,
  },
  component: FileSource({
    acceptedFileTypes: ".json, .yaml, .yml",
    caption: "import.insomnia_environment_description",
    onImportFromFile: async (environments) => {
      isInsomniaImporterInProgress.value = true

      const res = await insomniaEnvImporter(environments)()

      if (E.isRight(res)) {
        const globalEnvs = res.right.filter(
          (env) => env.name === "Base Environment"
        )
        const otherEnvs = res.right.filter(
          (env) => env.name !== "Base Environment"
        )

        if (!(await handleImportToStore(otherEnvs, globalEnvs))) return

        emit("hide-modal")
      } else {
        showImportFailedError()
      }

      isInsomniaImporterInProgress.value = false
    },
    isLoading: isInsomniaImporterInProgress,
  }),
}

const EnvironmentsImportFromGIST: ImporterOrExporter = {
  metadata: {
    id: "import.environments_from_gist",
    name: "import.environments_from_gist",
    icon: IconFolderPlus,
    title: "import.environments_from_gist",
    applicableTo: ["personal-workspace"],
    disabled: false,
  },
  component: GistSource({
    caption: "import.environments_from_gist_description",
    onImportFromGist: async (environments) => {
      if (E.isLeft(environments)) {
        showImportFailedError()
        return
      }

      isGistImporterInProgress.value = true

      const res = await aukEnvImporter(environments.right)()

      if (E.isRight(res)) {
        if (!(await handleImportToStore(res.right))) return
        emit("hide-modal")
      } else {
        showImportFailedError()
      }

      isGistImporterInProgress.value = false
    },
    isLoading: isGistImporterInProgress,
  }),
}

const AukEnvironmentsExport: ImporterOrExporter = {
  metadata: {
    id: "export.as_json",
    name: "export.as_json",
    title: "action.download_file",
    icon: IconUser,
    disabled: false,
    applicableTo: ["personal-workspace"],
  },
  action: async () => {
    if (!environmentJson.value.length) {
      return toast.error(t("error.no_environments_to_export"))
    }

    const message = await initializeDownloadFile(
      environmentsExporter(environmentJson.value),
      `auk-personal-environments`
    )

    if (E.isLeft(message)) {
      toast.error(t("export.failed"))
      return
    }

    toast.success(t("state.download_started"))
  },
}

const importerModules = [
  AukEnvironmentsImport,
  EnvironmentsImportFromGIST,
  PostmanEnvironmentsImport,
  insomniaEnvironmentsImport,
]

const exporterModules = [AukEnvironmentsExport]

const showImportFailedError = () => {
  toast.error(t("import.failed").toString())
}

const handleImportToStore = async (
  environments: Environment[],
  globalEnvs: Environment[] = []
) => {
  if (!importTarget || importTarget !== currentWorkspaceIdentity()) {
    toast.error(t("usability.import_workspace_changed"))
    isPostmanImporterInProgress.value = false
    isInsomniaImporterInProgress.value = false
    isRESTImporterInProgress.value = false
    isGistImporterInProgress.value = false
    return false
  }
  globalEnvs.forEach(({ variables }) =>
    variables.forEach(({ key, initialValue, currentValue, secret }) =>
      addGlobalEnvVariable({ key, initialValue, currentValue, secret })
    )
  )
  appendEnvironments(environments)
  await reportImport([], environments.length + globalEnvs.length)
  toast.success(t("state.file_imported"))
  return true
}

const emit = defineEmits<{
  (e: "hide-modal"): () => void
}>()
</script>
