import { beforeEach, describe, expect, it, vi } from "vitest"
import { TestContainer } from "dioc/testing"
import * as E from "fp-ts/Either"
import { InitializationService } from "../initialization.service"

const mocks = vi.hoisted(() => ({
  mode: "desktop",
  order: [] as string[],
  store: vi.fn(),
  first: vi.fn(),
  later: vi.fn(),
  rest: vi.fn(),
  gql: vi.fn(),
  register: vi.fn(),
  active: vi.fn(),
}))
vi.mock("@auk/kernel", () => ({ getKernelMode: () => mocks.mode }))
vi.mock("~/services/persistence", async () => {
  const { Service } = await import("dioc")
  return {
    PersistenceService: class extends Service {
      static ID = "PERSISTENCE_SERVICE"
      init = mocks.store
      setupFirst = mocks.first
      setupLater = mocks.later
    },
  }
})
vi.mock("~/services/tab/rest", async () => {
  const { Service } = await import("dioc")
  return {
    RESTTabService: class extends Service {
      static ID = "REST_TAB_SERVICE"
      init = mocks.rest
    },
  }
})
vi.mock("~/services/tab/graphql", async () => {
  const { Service } = await import("dioc")
  return {
    GQLTabService: class extends Service {
      static ID = "GQL_TAB_SERVICE"
      init = mocks.gql
    },
  }
})
vi.mock("~/services/kernel-interceptor.service", async () => {
  const { Service } = await import("dioc")
  return {
    KernelInterceptorService: class extends Service {
      static ID = "KERNEL_INTERCEPTOR_SERVICE"
      register = mocks.register
      setActive = mocks.active
    },
  }
})
vi.mock("~/platform/std/kernel-interceptors/native", async () => {
  const { Service } = await import("dioc")
  return {
    NativeKernelInterceptorService: class extends Service {
      static ID = "KERNEL_NATIVE_INTERCEPTOR_SERVICE"
    },
  }
})

function service() {
  return new TestContainer().bind(InitializationService)
}

beforeEach(() => {
  vi.resetAllMocks()
  mocks.mode = "desktop"
  mocks.order = []
  mocks.store.mockImplementation(async () => {
    mocks.order.push("store")
    return E.right(undefined)
  })
  mocks.first.mockImplementation(async () => {
    mocks.order.push("first")
  })
  mocks.later.mockImplementation(async () => {
    mocks.order.push("later")
  })
  mocks.rest.mockImplementation(async () => {
    mocks.order.push("rest")
  })
  mocks.gql.mockImplementation(async () => {
    mocks.order.push("gql")
  })
  mocks.register.mockImplementation(() => {
    mocks.order.push("native")
  })
})

describe("local initialization", () => {
  it("becomes ready only after local persistence and tabs finish, without an account", async () => {
    const init = service()
    expect(init.isInitialized()).toBe(false)
    await init.initPre()
    expect(init.isInitialized()).toBe(false)
    expect(mocks.order).toEqual(["store", "first", "native", "rest", "gql"])
    await init.initPost()
    expect(init.isInitialized()).toBe(true)
    expect(mocks.order.at(-1)).toBe("later")
    expect(mocks.active).toHaveBeenCalledWith("native")
  })

  it("joins concurrent startup calls without repeating persistence or networking", async () => {
    const init = service()
    await Promise.all([init.initPre(), init.initPre()])
    await Promise.all([init.initPost(), init.initPost()])
    expect(mocks.store).toHaveBeenCalledTimes(1)
    expect(mocks.first).toHaveBeenCalledTimes(1)
    expect(mocks.register).toHaveBeenCalledTimes(1)
    expect(mocks.later).toHaveBeenCalledTimes(1)
  })

  it("does not mount later persistence before preparation", async () => {
    const init = service()
    await expect(init.initPost()).rejects.toThrow("LOCAL_STARTUP_NOT_PREPARED")
    expect(mocks.later).not.toHaveBeenCalled()
    expect(init.isInitialized()).toBe(false)
  })

  it("propagates store failure with a safe code and stops before tabs", async () => {
    mocks.store.mockResolvedValueOnce(
      E.left({ message: "private-path-or-token" })
    )
    const init = service()
    await expect(init.initPre()).rejects.toThrow("LOCAL_STORE_INIT_FAILED")
    expect(mocks.first).not.toHaveBeenCalled()
    expect(mocks.rest).not.toHaveBeenCalled()
    expect(init.isInitialized()).toBe(false)
    await init.initPre()
    await init.initPost()
    expect(init.isInitialized()).toBe(true)
  })

  it.each(["first", "rest", "gql"] as const)(
    "does not report readiness after %s fails",
    async (stage) => {
      mocks[stage].mockRejectedValueOnce(new Error("local failure"))
      const init = service()
      await expect(init.initPre()).rejects.toThrow("local failure")
      expect(init.isInitialized()).toBe(false)
      expect(mocks.later).not.toHaveBeenCalled()
      await init.initPre()
      await init.initPost()
      expect(init.isInitialized()).toBe(true)
    }
  )

  it("propagates later persistence failure and permits an explicit retry", async () => {
    mocks.later.mockRejectedValueOnce(new Error("local write failed"))
    const init = service()
    await init.initPre()
    await expect(init.initPost()).rejects.toThrow("local write failed")
    expect(init.isInitialized()).toBe(false)
    await init.initPost()
    expect(init.isInitialized()).toBe(true)
  })

  it("retains browser-based test support without requiring native networking", async () => {
    mocks.mode = "web"
    const init = service()
    await init.initPre()
    await init.initPost()
    expect(mocks.register).not.toHaveBeenCalled()
    expect(init.isInitialized()).toBe(true)
  })
})
