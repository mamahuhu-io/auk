import { describe, expect, it } from "vitest"
import {
  getDefaultSettings,
  performSettingsDataMigrations,
} from "~/store/settings"
import { SETTINGS_SCHEMA, VUEX_SCHEMA } from "../validation-schemas"

const retired = {
  EXTENSIONS_ENABLED: "true",
  PROXY_ENABLED: "true",
  CURRENT_INTERCEPTOR_ID: "agent",
  TELEMETRY_ENABLED: true,
  ENABLE_AI_EXPERIMENTS: true,
  AI_REQUEST_NAMING_STYLE: "CUSTOM",
  CUSTOM_NAMING_STYLE: "Old naming instructions",
}

const preferences = {
  ...getDefaultSettings(),
  THEME_COLOR: "green" as const,
  SIDEBAR_ON_LEFT: true,
  CURRENT_KERNEL_INTERCEPTOR_ID: "proxy",
}

describe("retired feature settings compatibility", () => {
  it.each([
    retired,
    Object.fromEntries(
      Object.keys(retired).map((key) => [key, { obsolete: true }])
    ),
  ])(
    "ignores retired fields without resetting active preferences",
    (legacy) => {
      const result = SETTINGS_SCHEMA.parse({ ...preferences, ...legacy })
      expect(result).toEqual(preferences)
      expect(performSettingsDataMigrations(result)).toEqual(preferences)
    }
  )

  it("accepts new preferences without any retired fields", () => {
    expect(SETTINGS_SCHEMA.parse(preferences)).toEqual(preferences)
    for (const key of Object.keys(retired)) {
      expect(getDefaultSettings()).not.toHaveProperty(key)
    }
  })

  it("accepts historical Vuex settings while preserving current preferences", () => {
    const result = VUEX_SCHEMA.parse({
      postwoman: { settings: { ...preferences, ...retired } },
    })
    expect(result.postwoman?.settings).toEqual(preferences)
  })

  it("does not mutate the source when ignoring retired fields", () => {
    const source = { ...preferences, ...retired }
    const original = structuredClone(source)
    expect(performSettingsDataMigrations(source)).toEqual(preferences)
    expect(source).toEqual(original)
  })
})
