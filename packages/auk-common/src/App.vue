<template>
  <div>
    <div
      v-if="isLoadingInitialRoute"
      class="flex min-h-screen flex-col items-center justify-center"
    >
      <AukSmartSpinner />
    </div>
    <ErrorPage v-if="errorInfo !== null" :error="errorInfo" />
    <RouterView v-else />
    <Toaster rich-colors />
    <!-- First Run Wizard for onboarding -->
    <OnboardingFirstRunWizard />
    <WorkspaceImportResult
      class="fixed bottom-8 right-4 max-w-sm bg-primary z-30 shadow-lg"
    />
  </div>
</template>

<script setup lang="ts">
import WorkspaceImportResult from "~/components/workspace/ImportResult.vue"
import { ref } from "vue"
import ErrorPage, { ErrorPageData } from "~/pages/_.vue"
import { AUK_MODULES } from "@modules/."
import { isLoadingInitialRoute } from "@modules/router"
import { useI18n } from "@composables/i18n"
import { APP_IS_IN_DEV_MODE } from "@helpers/dev"
import { platform } from "./platform"
import { Toaster } from "@auk/ui"

const t = useI18n()

const errorInfo = ref<ErrorPageData | null>(null)

// App Crash Handler
// If the below code gets more complicated, move this onto a module
const formatErrorMessage = (err: Error | null | undefined) => {
  if (!err) return null
  return `${err.name}: ${err.message}`
}

// App Crash Handler is only a thing in Dev Mode
if (APP_IS_IN_DEV_MODE) {
  window.onerror = (_, _1, _2, _3, err) => {
    errorInfo.value = {
      statusCode: 500,
      message: formatErrorMessage(err) ?? t("error.something_went_wrong"),
    }

    // Returning false here will not cancel the error and will log it to console
    return false
  }
}

// Run module root component setup code
AUK_MODULES.forEach((mod) => mod.onRootSetup?.())
platform.addedAukModules?.forEach((mod) => mod.onRootSetup?.())
</script>
