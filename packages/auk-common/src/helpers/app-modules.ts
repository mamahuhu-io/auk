import type { App } from "vue"
import type { AukModule } from "~/modules"

/** Finish module setup before mounting; rejected async hooks abort startup. */
export async function initializeAppModules(
  app: App,
  modules: readonly AukModule[]
): Promise<void> {
  for (const module of modules) {
    await module.onVueAppInit?.(app)
  }
}
