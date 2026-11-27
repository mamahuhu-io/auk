<template>
  <button
    :aria-label="t('app.search')"
    :title="t('app.search')"
    class="relative flex min-w-0 w-full max-w-sm flex-1 cursor-text items-center justify-between self-stretch rounded bg-primaryDark px-2 text-secondaryLight transition hover:border-dividerDark hover:bg-primaryLight hover:text-secondary focus-visible:border-dividerDark focus-visible:bg-primaryLight focus-visible:text-secondary overflow-hidden"
    @click="invokeAction('modals.search.toggle', undefined, 'mouseclick')"
  >
    <span class="inline-flex min-w-0 flex-1 items-center">
      <icon-lucide-search class="svg-icons shrink-0 lg:mr-2" />

      <span class="hidden truncate lg:inline">{{ t("app.search") }}</span>
    </span>
    <span class="hidden shrink-0 space-x-1 xl:flex">
      <kbd class="shortcut-key">{{ getPlatformSpecialKey() }}</kbd>
      <kbd class="shortcut-key">K</kbd>
    </span>
  </button>
</template>

<script lang="ts" setup>
import { useI18n } from "~/composables/i18n"
import { invokeAction } from "~/helpers/actions"
import { getPlatformSpecialKey } from "~/helpers/platformutils"

const t = useI18n()
</script>
