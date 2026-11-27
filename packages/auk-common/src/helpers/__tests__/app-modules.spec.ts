import { describe, expect, it, vi } from "vitest"
import { createApp } from "vue"
import { initializeAppModules } from "../app-modules"

describe("application module startup", () => {
  it("waits for asynchronous setup before initializing dependent modules", async () => {
    const app = createApp({})
    let finish!: () => void
    const pending = new Promise<void>((resolve) => {
      finish = resolve
    })
    const nextModule = vi.fn()
    let ready = false
    const startup = initializeAppModules(app, [
      { onVueAppInit: () => pending },
      { onVueAppInit: nextModule },
    ]).then(() => {
      ready = true
    })
    await Promise.resolve()
    expect(ready).toBe(false)
    expect(nextModule).not.toHaveBeenCalled()
    finish()
    await startup
    expect(ready).toBe(true)
    expect(nextModule).toHaveBeenCalledWith(app)
  })

  it("propagates asynchronous failure without running later modules", async () => {
    const failure = new Error("locale initialization failed")
    const nextModule = vi.fn()
    await expect(
      initializeAppModules(createApp({}), [
        {
          onVueAppInit: async () => {
            throw failure
          },
        },
        { onVueAppInit: nextModule },
      ])
    ).rejects.toBe(failure)
    expect(nextModule).not.toHaveBeenCalled()
  })

  it("keeps synchronous and platform modules in their declared order", async () => {
    const order: string[] = []
    await initializeAppModules(createApp({}), [
      {},
      {
        onVueAppInit: () => {
          order.push("shared")
        },
      },
      {
        onVueAppInit: async () => {
          order.push("platform")
        },
      },
    ])
    expect(order).toEqual(["shared", "platform"])
  })
})
