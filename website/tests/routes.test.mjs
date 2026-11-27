import test from "node:test"
import assert from "node:assert/strict"
import {
  language,
  localized,
  searchDocuments,
  themePreference,
} from "../src/lib/routes.mjs"
test("English is default and language switches preserve document location", () => {
  assert.equal(language("/"), "en")
  assert.equal(language("/docs/"), "en")
  assert.equal(language("/zh/"), "zh")
  assert.equal(language("/zh/docs/"), "zh")
  assert.equal(language("/zhang/"), "en")
  assert.equal(localized("/docs/start/install/", "en"), "/docs/start/install/")
  assert.equal(localized("/docs/start/install/", "zh"), "/zh/docs/start/install/")
  assert.equal(localized("/zh/docs/start/install/", "en"), "/docs/start/install/")
  assert.equal(localized("/en/docs/start/install/", "en"), "/docs/start/install/")
  assert.equal(localized("/en/", "zh"), "/zh/")
  assert.equal(localized("/zh/", "en"), "/")
})
test("search isolates language, requires every term and favors current guides", () => {
  const base = {
    title: "Git sync",
    description: "",
    text: "SSH authentication",
    lang: "en",
  }
  const docs = [
    { ...base, href: "/old", legacy: true },
    { ...base, href: "/new", legacy: false },
    { ...base, href: "/zh", lang: "zh" },
  ]
  assert.deepEqual(
    searchDocuments(docs, " git SSH ", "en").map((doc) => doc.href),
    ["/new", "/old"]
  )
  assert.deepEqual(searchDocuments(docs, "git absent", "en"), [])
  assert.deepEqual(searchDocuments(docs, "   ", "en"), [])
  assert.equal(searchDocuments(docs, "git", "en", 1).length, 1)
})
test("only valid explicit themes override system preference", () => {
  assert.equal(themePreference("dark", false), "dark")
  assert.equal(themePreference("light", true), "light")
  assert.equal(themePreference("unknown", true), "dark")
  assert.equal(themePreference(null, false), "light")
})
