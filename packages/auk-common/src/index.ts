import { getKernelMode, initKernel } from "@auk/kernel"
import { AUK_MODULES } from "@modules/."
import { createApp } from "vue"

import { loader } from "@guolao/vue-monaco-editor"
import * as monaco from "monaco-editor"
import editorWorker from "monaco-editor/esm/vs/editor/editor.worker?worker"
import tsWorker from "monaco-editor/esm/vs/language/typescript/ts.worker?worker"

import { PlatformDef, setPlatformDef } from "./platform"

import "nprogress/nprogress.css"
import "../assets/scss/styles.scss"
import "../assets/scss/tailwind.scss"
import "../assets/themes/themes.scss"

import "unfonts.css"

import App from "./App.vue"
import { getService } from "./modules/dioc"
import { InitializationService } from "./services/initialization.service"
import { showLocalStartupFailure } from "./helpers/local-startup"
import { initializeAppModules } from "./helpers/app-modules"

export async function createAukApp(
  el: string | Element,
  platformDef: PlatformDef
) {
  let app: ReturnType<typeof createApp> | undefined
  let mounted = false
  try {
    await initKernel(getKernelMode())
    setPlatformDef(platformDef)
    const localApp = createApp(App)
    app = localApp
    const initService = getService(InitializationService)
    await initService.initPre()

    self.MonacoEnvironment = {
      getWorker(_, label) {
        if (label === "typescript") {
          return new tsWorker()
        }

        return new editorWorker()
      },
    }

    loader.config({ monaco })

    await initializeAppModules(localApp, [
      ...AUK_MODULES,
      ...(platformDef.addedAukModules ?? []),
    ])

    localApp.mount(el)
    mounted = true

    await initService.initPost()
  } catch (error) {
    if (mounted) app?.unmount()
    const target = typeof el === "string" ? document.querySelector(el) : el
    if (target) showLocalStartupFailure(target)
    throw error
  }

  console.info(
    "%cWE ♥️ OPEN SOURCE",
    "margin:8px 0;font-family:sans-serif;font-weight:600;font-size:60px;color:violet;"
  )
  console.info(
    "%cContribute: https://github.com/mamahuhu-io/auk",
    "margin:8px 0;font-family:sans-serif;font-weight:500;font-size:24px;color:violet;"
  )
}
