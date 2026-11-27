import { defineCollection } from "astro:content"
import { glob } from "astro/loaders"

export const collections = {
  en: defineCollection({
    loader: glob({ pattern: "**/*.{md,mdx}", base: "./src/content/en" }),
  }),
  zh: defineCollection({
    loader: glob({ pattern: "**/*.{md,mdx}", base: "./src/content/zh" }),
  }),
}
