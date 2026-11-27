<template>
  <div>
    <div class="container divide-y divide-dividerLight">
      <div class="lg:grid lg:grid-cols-3 lg:gap-4">
        <div class="p-8 lg:col-span-1">
          <h3 class="heading">
            {{ t("settings.general") }}
          </h3>
          <p class="my-1 text-secondaryLight">
            {{ t("settings.general_description") }}
          </p>
        </div>
        <div class="min-w-0 space-y-8 p-4 sm:p-8 lg:col-span-2">
          <section>
            <h4 class="font-semibold text-secondaryDark">
              {{ t("settings.language") }}
            </h4>
            <div class="mt-4">
              <SmartChangeLanguage />
            </div>
          </section>

          <section>
            <h4 class="font-semibold text-secondaryDark">
              {{ t("settings.query_parameters_encoding") }}
            </h4>
            <div class="my-1 text-secondaryLight">
              {{ t("settings.query_parameters_encoding_description") }}
            </div>
            <div class="mt-4">
              <SmartEncodingPicker />
            </div>
          </section>

          <section>
            <h4 class="font-semibold text-secondaryDark">
              {{ t("settings.experiments") }}
            </h4>
            <div class="my-1 text-secondaryLight">
              {{ t("settings.experiments_notice") }}
              <AukSmartAnchor
                class="link"
                to="https://github.com/mamahuhu-io/auk"
                blank
                :label="t('app.contact_us')"
              />.
            </div>
            <div class="space-y-4 py-4">
              <div class="flex items-center">
                <AukSmartToggle
                  :on="EXPAND_NAVIGATION"
                  @change="toggleSetting('EXPAND_NAVIGATION')"
                >
                  {{ t("settings.expand_navigation") }}
                </AukSmartToggle>
              </div>
              <div class="flex items-center">
                <AukSmartToggle
                  :on="SIDEBAR_ON_LEFT"
                  @change="toggleSetting('SIDEBAR_ON_LEFT')"
                >
                  {{ t("settings.sidebar_on_left") }}
                </AukSmartToggle>
              </div>
            </div>

            <div class="flex flex-col space-y-4 py-4">
              <div class="flex items-center">
                <AukSmartToggle
                  :on="EXPERIMENTAL_SCRIPTING_SANDBOX"
                  @change="toggleSetting('EXPERIMENTAL_SCRIPTING_SANDBOX')"
                >
                  {{ t("settings.experimental_scripting_sandbox") }}
                </AukSmartToggle>
              </div>
              <div class="flex items-center">
                <AukSmartToggle
                  :on="ENABLE_EXPERIMENTAL_MOCK_SERVERS"
                  @change="toggleSetting('ENABLE_EXPERIMENTAL_MOCK_SERVERS')"
                >
                  {{ t("settings.enable_experimental_mock_servers") }}
                </AukSmartToggle>
              </div>
              <div class="flex items-center">
                <AukSmartToggle
                  :on="ENABLE_EXPERIMENTAL_DOCUMENTATION"
                  @change="toggleSetting('ENABLE_EXPERIMENTAL_DOCUMENTATION')"
                >
                  {{ t("settings.enable_experimental_documentation") }}
                </AukSmartToggle>
              </div>
            </div>
          </section>
        </div>
      </div>

      <div class="lg:grid lg:grid-cols-3 lg:gap-4">
        <div class="p-8 lg:col-span-1">
          <h3 class="heading">
            {{ t("settings.theme") }}
          </h3>
          <p class="my-1 text-secondaryLight">
            {{ t("settings.theme_description") }}
          </p>
        </div>
        <div class="min-w-0 space-y-8 p-4 sm:p-8 lg:col-span-2">
          <section>
            <h4 class="font-semibold text-secondaryDark">
              {{ t("settings.background") }}
            </h4>
            <div class="my-1 text-secondaryLight">
              {{ t(getColorModeName(colorMode.preference)) }}
              <span v-if="colorMode.preference === 'system'">
                ({{ t(getColorModeName(colorMode.value)) }})
              </span>
            </div>
            <div class="mt-4">
              <SmartColorModePicker />
            </div>
          </section>
          <section>
            <h4 class="font-semibold text-secondaryDark">
              {{ t("settings.accent_color") }}
            </h4>
            <div class="my-1 text-secondaryLight">
              {{ ACCENT_COLOR.charAt(0).toUpperCase() + ACCENT_COLOR.slice(1) }}
            </div>
            <div class="mt-4">
              <SmartAccentModePicker />
            </div>
          </section>
        </div>
      </div>

      <!-- NOTE: Old interceptors
      <div class="md:grid md:grid-cols-3 md:gap-4">
        <div class="p-8 md:col-span-1">
          <h3 class="heading">
            {{ t("settings.interceptor") }}
          </h3>
          <p class="my-1 text-secondaryLight">
            {{ t("settings.interceptor_description") }}
          </p>
        </div>
        <div class="space-y-8 p-8 md:col-span-2">
          <section class="flex flex-col space-y-2">
            <h4 class="font-semibold text-secondaryDark">
              {{ t("settings.interceptor") }}
            </h4>
            <AppInterceptor :is-tooltip-component="false" />
          </section>
          <section v-for="[id, settings] in interceptorsWithSettings" :key="id">
            <h4 class="font-semibold text-secondaryDark">
              {{ settings.entryTitle(t) }}
            </h4>
            <component :is="settings.component" />
          </section>
        </div>
      </div>
      -->

      <div class="lg:grid lg:grid-cols-3 lg:gap-4">
        <div class="p-8 lg:col-span-1">
          <h3 class="heading">
            {{ t("settings.kernel_interceptor") }}
          </h3>
          <p class="my-1 text-secondaryLight">
            {{ t("settings.kernel_interceptor_description") }}
          </p>
        </div>
        <div class="min-w-0 space-y-8 p-4 sm:p-8 lg:col-span-2">
          <section class="flex flex-col space-y-2">
            <h4 class="font-semibold text-secondaryDark">
              {{ t("settings.kernel_interceptor") }}
            </h4>
            <AppKernelInterceptor :is-tooltip-component="false" />
          </section>
          <section
            v-for="[id, settings] in kernelInterceptorsWithSettings"
            :key="id"
          >
            <h4 class="font-semibold text-secondaryDark">
              {{ settings.title(t) }}
            </h4>
            <component :is="settings.component" />
          </section>
        </div>
      </div>

      <template v-if="platform.ui?.additionalSettingsSections?.length">
        <template
          v-for="item in platform.ui?.additionalSettingsSections"
          :key="item.id"
        >
          <component :is="item" />
        </template>
      </template>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed } from "vue"
import { toggleSetting } from "~/store/settings"
import { useSetting } from "@composables/settings"
import { useI18n } from "@composables/i18n"
import { useColorMode } from "@composables/theming"
import { usePageHead } from "@composables/head"
import { useService } from "dioc/vue"
import { pipe } from "fp-ts/function"
import * as O from "fp-ts/Option"
import * as A from "fp-ts/Array"
import { platform } from "~/platform"

import { KernelInterceptorService } from "~/services/kernel-interceptor.service"

const t = useI18n()
const colorMode = useColorMode()

usePageHead({
  title: computed(() => t("navigation.settings")),
})

const kernelInterceptorService: KernelInterceptorService = useService(
  KernelInterceptorService
)
const kernelInterceptorsWithSettings = computed(() =>
  pipe(
    kernelInterceptorService.available.value,
    A.filterMap((kernelInterceptor) =>
      kernelInterceptor.settingsEntry
        ? O.some([
            kernelInterceptor.id,
            kernelInterceptor.settingsEntry,
          ] as const)
        : O.none
    )
  )
)

const ACCENT_COLOR = useSetting("THEME_COLOR")
const EXPAND_NAVIGATION = useSetting("EXPAND_NAVIGATION")
const SIDEBAR_ON_LEFT = useSetting("SIDEBAR_ON_LEFT")

const EXPERIMENTAL_SCRIPTING_SANDBOX = useSetting(
  "EXPERIMENTAL_SCRIPTING_SANDBOX"
)
const ENABLE_EXPERIMENTAL_MOCK_SERVERS = useSetting(
  "ENABLE_EXPERIMENTAL_MOCK_SERVERS"
)
const ENABLE_EXPERIMENTAL_DOCUMENTATION = useSetting(
  "ENABLE_EXPERIMENTAL_DOCUMENTATION"
)

const getColorModeName = (colorMode: string) => {
  switch (colorMode) {
    case "system":
      return "settings.system_mode"
    case "light":
      return "settings.light_mode"
    case "dark":
      return "settings.dark_mode"
    case "black":
      return "settings.black_mode"
    default:
      return "settings.system_mode"
  }
}
</script>
