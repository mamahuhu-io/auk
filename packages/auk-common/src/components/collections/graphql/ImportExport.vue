<template>
  <ImportExportBase
    ref="collections-import-export"
    modal-title="graphql_collections.title"
    :importer-modules="importerModules"
    :exporter-modules="exporterModules"
    @hide-modal="emit('hide-modal')"
  />
</template>

<script setup lang="ts">
import IconUser from "~icons/lucide/user"
import { graphqlCollections$ } from "~/store/collections"

import {
  currentWorkspaceIdentity,
  reportImport,
} from "~/services/workspace-usability"
import { AukCollection } from "@auk/data"
import * as E from "fp-ts/Either"

import { useI18n } from "~/composables/i18n"
import { useToast } from "~/composables/toast"
import { ImporterOrExporter } from "~/components/importExport/types"
import { FileSource } from "~/helpers/import-export/import/import-sources/FileSource"
import { GistSource } from "~/helpers/import-export/import/import-sources/GistSource"

import IconFolderPlus from "~icons/lucide/folder-plus"
import { initializeDownloadFile } from "~/helpers/import-export/export"
import { useReadonlyStream } from "~/composables/stream"

import { appendGraphqlCollections } from "~/store/collections"
import { aukGqlCollectionsImporter } from "~/helpers/import-export/import/aukGql"
import { gqlCollectionsExporter } from "~/helpers/import-export/export/gqlCollections"

import { aukGQLImporter } from "~/helpers/import-export/import/auk"

const importTarget = currentWorkspaceIdentity()
const t = useI18n()
const toast = useToast()

const gqlCollections = useReadonlyStream(graphqlCollections$, [])

const GqlCollectionsAukImporter: ImporterOrExporter = {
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
    caption: "import.from_json_description",
    onImportFromFile: async (gqlCollections) => {
      const res = await aukGqlCollectionsImporter(gqlCollections)

      if (E.isLeft(res)) {
        showImportFailedError()
        return
      }
      const validatedCollection = await aukGQLImporter(
        JSON.stringify(res.right)
      )()

      if (E.isRight(validatedCollection)) {
        if (!(await handleImportToStore(validatedCollection.right))) return
      }

      emit("hide-modal")
    },
  }),
}

const GqlCollectionsGistImporter: ImporterOrExporter = {
  metadata: {
    id: "import.from_gist",
    name: "import.from_gist",
    icon: IconFolderPlus,
    title: "import.from_gist",
    applicableTo: ["personal-workspace"],
    disabled: false,
  },
  component: GistSource({
    caption: "import.gql_collections_from_gist_description",
    onImportFromGist: async (gqlCollections) => {
      if (E.isLeft(gqlCollections)) {
        showImportFailedError()
        return
      }

      const res = await aukGqlCollectionsImporter(gqlCollections.right)

      if (E.isLeft(res)) {
        showImportFailedError()
        return
      }

      if (!(await handleImportToStore(res.right))) return

      emit("hide-modal")
    },
  }),
}

const GqlCollectionsAukExporter: ImporterOrExporter = {
  metadata: {
    id: "export.as_json",
    name: "export.as_json",
    title: "action.download_file",
    icon: IconUser,
    disabled: false,
    applicableTo: ["personal-workspace"],
  },
  action: async () => {
    if (!gqlCollections.value.length) {
      return toast.error(t("error.no_collections_to_export"))
    }

    const message = await initializeDownloadFile(
      gqlCollectionsExporter(gqlCollections.value),
      "auk-gql-collections"
    )

    if (E.isLeft(message)) {
      toast.error(t("export.failed"))
      return
    }

    toast.success(t("state.download_started"))
  },
}

const importerModules = [GqlCollectionsAukImporter, GqlCollectionsGistImporter]

const exporterModules = [GqlCollectionsAukExporter]

const showImportFailedError = () => {
  toast.error(t("import.failed"))
}

const handleImportToStore = async (gqlCollections: AukCollection[]) => {
  if (!importTarget || importTarget !== currentWorkspaceIdentity()) {
    toast.error(t("usability.import_workspace_changed"))
    return false
  }
  appendGraphqlCollections(gqlCollections)
  await reportImport(gqlCollections)
  toast.success(t("state.file_imported"))
  return true
}

const emit = defineEmits<{
  (e: "hide-modal"): () => void
}>()
</script>
