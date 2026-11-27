import { groups, localized } from "./routes.mjs"
const raw = import.meta.glob("../content/**/*.{md,mdx}", {
  eager: true,
  query: "?raw",
  import: "default",
})
const sources = import.meta.glob("../content/**/*.{md,mdx}", { eager: true })
export const documents = Object.entries(sources).map(([path, page]) => {
  const [lang, ...parts] = path
    .split("/content/")[1]
    .replace(/\.(md|mdx)$/, "")
    .split("/")
  const slug = parts.join("/")
  return {
    lang,
    slug,
    page,
    raw: raw[path],
    title: page.frontmatter.title || slug,
    description: page.frontmatter.description || "",
    legacy: false,
    href: localized("/docs/" + slug, lang),
    order: page.frontmatter.order || 50,
  }
})
export function forLanguage(lang) {
  return documents
    .filter((doc) => doc.lang === lang)
    .sort((a, b) => {
      const section = (doc) =>
        groups.findIndex(([key]) => doc.slug.startsWith(key + "/"))
      return (
        section(a) - section(b) ||
        a.order - b.order ||
        a.title.localeCompare(b.title)
      )
    })
}
export function navigation(lang) {
  return groups.map(([key, zh, en]) => ({
    title: lang === "en" ? en : zh,
    docs: forLanguage(lang).filter((doc) => doc.slug.startsWith(key + "/")),
  }))
}
