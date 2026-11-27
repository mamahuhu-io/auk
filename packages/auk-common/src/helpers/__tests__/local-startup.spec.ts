import { afterEach, describe, expect, it } from "vitest"
import { showLocalStartupFailure } from "../local-startup"

afterEach(() => {
  document.documentElement.lang = "en"
})
describe("local startup recovery message", () => {
  it.each(["en", "zh-CN"])(
    "shows a local recovery message in %s without a backend login prompt",
    (lang) => {
      document.documentElement.lang = lang
      const target = document.createElement("main")
      target.innerHTML = "<button>Incomplete application</button>"
      showLocalStartupFailure(target)
      expect(target.querySelector("button")).toBeNull()
      expect(target.querySelector('[role="alert"]')?.textContent).toContain(
        lang === "en" ? "Restart Auk" : "重新启动 Auk"
      )
      expect(target.textContent).not.toMatch(/backend|login|后端|登录/i)
    }
  )
})
