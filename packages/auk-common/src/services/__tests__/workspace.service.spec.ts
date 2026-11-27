import { describe, expect, it } from "vitest"
import { TestContainer } from "dioc/testing"
import { WorkspaceService } from "../workspace.service"

describe("WorkspaceService", () => {
  describe("Initialization", () => {
    it("should initialize with the personal workspace selected", () => {
      const container = new TestContainer()

      const service = container.bind(WorkspaceService)

      expect(service.currentWorkspace.value).toEqual({ type: "personal" })
    })
  })

  describe("currentWorkspace", () => {
    it("should always return personal workspace in local-only mode", () => {
      const container = new TestContainer()

      const service = container.bind(WorkspaceService)

      // In local-only mode, workspace is always personal
      expect(service.currentWorkspace.value.type).toBe("personal")
    })
  })
})
