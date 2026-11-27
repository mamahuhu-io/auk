import { z } from "zod"
import type { AukCollection } from "../collection"
export type Collections = { rest: AukCollection[]; graphql: AukCollection[] }
export const EnvironmentFileSchema = z.object({
  version: z.literal(1),
  id: z.string(),
  name: z.string(),
  variables: z.array(
    z.object({
      id: z.string().optional(),
      secretRef: z.string().optional(),
      key: z.string(),
      value: z.string(),
      secret: z.boolean().default(false),
    })
  ),
  createdAt: z.string(),
  updatedAt: z.string(),
})

export type EnvironmentFile = z.infer<typeof EnvironmentFileSchema>
