export const languages = ["zh", "en"]
export const repository = "https://github.com/mamahuhu-io/auk"
export const releases = `${repository}/releases`
export const groups = [
  ["start", "开始使用", "Getting started"],
  ["requests", "请求与测试", "Requests & tests"],
  ["workspace", "工作区与 Git", "Workspaces & Git"],
  ["reference", "参考与支持", "Reference & support"],
]
export function language(pathname) {
  return /^\/zh(?:\/|$)/.test(pathname) ? "zh" : "en"
}
export function localized(path, lang) {
  const clean =
    "/" + path.replace(/^\/(?:en|zh)(?=\/|$)/, "").replace(/^\/+|\/+$/g, "")
  return (lang === "zh" ? "/zh" : "") + (clean === "/" ? "/" : clean + "/")
}
export function searchDocuments(items, query, lang, limit = 20) {
  const terms = query.trim().toLocaleLowerCase().split(/\s+/).filter(Boolean)
  if (!terms.length) return []
  return items
    .filter((item) => item.lang === lang)
    .map((item) => {
      const title = item.title.toLocaleLowerCase()
      const text =
        `${title} ${item.description} ${item.text}`.toLocaleLowerCase()
      return {
        item,
        score: terms.every((term) => text.includes(term))
          ? terms.reduce(
              (sum, term) => sum + (title.includes(term) ? 8 : 1),
              item.legacy ? 0 : 4
            )
          : 0,
      }
    })
    .filter((result) => result.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map((result) => result.item)
}
export function themePreference(saved, dark) {
  return saved === "light" || saved === "dark" ? saved : dark ? "dark" : "light"
}
