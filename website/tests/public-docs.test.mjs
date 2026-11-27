import test from "node:test"
import assert from "node:assert/strict"
import { readdirSync } from "node:fs"

test("public content collections contain no internal review directory", () => {
  for (const lang of ["en", "zh"]) {
    assert.ok(
      !readdirSync(new URL("../src/content/" + lang, import.meta.url)).includes(
        "legacy"
      )
    )
  }
})
