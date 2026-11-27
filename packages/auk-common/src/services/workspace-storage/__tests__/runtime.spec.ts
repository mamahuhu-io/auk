import { afterEach, describe, expect, it, vi } from "vitest"
import { WorkspaceRuntime, mergeWorkspaceData } from "../runtime"
import { WorkspaceDataSession } from "../data-session"

afterEach(() => vi.useRealTimers())
const deferred = () => {
  let resolve!: () => void
  const promise = new Promise<void>((done) => {
    resolve = done
  })
  return { promise, resolve }
}

describe("workspace queue and snapshot boundary", () => {
  it("serializes one directory but lets another make progress", async () => {
    const runtime = new WorkspaceRuntime(),
      entered = deferred(),
      finish = deferred()
    const order: string[] = []
    const a = runtime.run("a", async () => {
      order.push("a1")
      entered.resolve()
      await finish.promise
      order.push("a2")
    })
    await entered.promise
    const aNext = runtime.run("a", async () => {
      order.push("a3")
    })
    await runtime.run("b", async () => {
      order.push("b")
    })
    expect(order).toEqual(["a1", "b"])
    finish.resolve()
    await Promise.all([a, aNext])
    expect(order).toEqual(["a1", "b", "a2", "a3"])
  })

  it("can select B while A is in a network operation without reselecting A on completion", async () => {
    const runtime = new WorkspaceRuntime(),
      entered = deferred(),
      finish = deferred()
    let selected = "a"
    runtime.register("data", {
      flush: async () => {},
      prepare: async () => () => () => {},
      select: (path) => {
        selected = path
      },
    })
    const a = runtime.mutate("a", async () => {
      entered.resolve()
      await finish.promise
    })
    await entered.promise
    await runtime.switch("a", "b", async () => {})
    expect(selected).toBe("b")
    finish.resolve()
    await a
    expect(selected).toBe("b")
  })

  it("failed candidate validation does not change selection or apply an earlier participant", async () => {
    const runtime = new WorkspaceRuntime(),
      apply = vi.fn(),
      persist = vi.fn()
    runtime.register("first", {
      flush: async () => {},
      prepare: async () => () => apply,
    })
    runtime.register("broken", {
      flush: async () => {},
      prepare: async () => {
        throw new Error("invalid")
      },
    })
    await expect(runtime.switch("a", "b", persist)).rejects.toThrow("invalid")
    expect(apply).not.toHaveBeenCalled()
    expect(persist).not.toHaveBeenCalled()
  })

  it("write failure leaves the snapshot dirty for a successful retry", async () => {
    const write = vi
      .fn()
      .mockRejectedValueOnce(new Error("disk full"))
      .mockResolvedValue(undefined)
    const session = new WorkspaceDataSession(
      "test",
      async () => ({ value: 1 }),
      write,
      () => {}
    )
    await session.activate("test-retry")
    session.changed({ value: 2 })
    await expect(session.flush("test-retry")).rejects.toThrow("disk full")
    await session.flush("test-retry")
    expect(write).toHaveBeenCalledTimes(2)
    await session.flush("test-retry")
    expect(write).toHaveBeenCalledTimes(2)
    session.dispose()
  })

  it("preserves a second edit arriving during a slow write", async () => {
    const finish = deferred(),
      entered = deferred()
    let disk = { value: 1 }
    const write = vi.fn(async (_path, data) => {
      entered.resolve()
      await finish.promise
      disk = data
    })
    const session = new WorkspaceDataSession(
      "test",
      async () => disk,
      write,
      () => {}
    )
    await session.activate("test-write")
    session.changed({ value: 2 })
    const saving = session.flush("test-write")
    await entered.promise
    session.changed({ value: 3 })
    finish.resolve()
    await saving
    await session.flush("test-write")
    expect(write.mock.calls.map((call: any) => call[1].value)).toEqual([2, 3])
    session.dispose()
  })

  it("does not silently discard a modified item deleted on the other side", () => {
    expect(() =>
      mergeWorkspaceData([{ id: "1", value: 1 }], [{ id: "1", value: 2 }], [])
    ).toThrow("WORKSPACE_EDIT_CONFLICT")
    expect(() =>
      mergeWorkspaceData([{ id: "1", value: 1 }], [], [{ id: "1", value: 2 }])
    ).toThrow("WORKSPACE_EDIT_CONFLICT")
  })
  it("keeps pending saves blocked after a mutation throws", async () => {
    const runtime = new WorkspaceRuntime(),
      block = vi.fn()
    runtime.register("data", {
      flush: async () => {},
      prepare: async () => () => () => {},
      block,
    })
    await expect(
      runtime.mutate("a", async () => {
        throw new Error("interrupted Git")
      })
    ).rejects.toThrow("interrupted Git")
    expect(block).toHaveBeenCalledWith("a", expect.any(Error))
    expect(runtime.isPaused("a")).toBe(false)
  })

  it("can leave a conflicted workspace without flushing its retained draft", async () => {
    const runtime = new WorkspaceRuntime(),
      flush = vi.fn(),
      select = vi.fn()
    runtime.register("data", {
      flush,
      prepare: async () => () => () => {},
      isBlocked: (path) => path === "a",
      select,
    })
    await runtime.switch("a", "b", async () => {})
    expect(flush).not.toHaveBeenCalled()
    expect(select).toHaveBeenCalledWith("b")
  })
})

it("defers rather than drops watcher events while a fetch-only operation owns the queue", async () => {
  vi.useFakeTimers()
  const runtime = new WorkspaceRuntime(),
    entered = deferred(),
    finish = deferred(),
    apply = vi.fn()
  runtime.register("data", {
    flush: async () => {},
    prepare: async () => () => apply,
  })
  const operation = runtime.mutate(
    "a",
    async () => {
      entered.resolve()
      await finish.promise
    },
    false,
    false
  )
  await entered.promise
  runtime.scheduleReload("a", vi.fn())
  await vi.advanceTimersByTimeAsync(250)
  expect(apply).not.toHaveBeenCalled()
  finish.resolve()
  await operation
  await vi.advanceTimersByTimeAsync(250)
  expect(apply).toHaveBeenCalledOnce()
})

it("captures user edits while an asynchronous reload is reading", async () => {
  const entered = deferred(),
    finish = deferred()
  let slow = false,
    published = { left: 0, right: 0 }
  const session = new WorkspaceDataSession(
    "review-read",
    async () => {
      if (slow) {
        entered.resolve()
        await finish.promise
      }
      return { left: 0, right: slow ? 1 : 0 }
    },
    async () => {},
    (data) => {
      published = data
    }
  )
  await session.activate("review-read")
  slow = true
  const read = session.prepare("review-read")
  await entered.promise
  expect(session.isApplying).toBe(false)
  session.changed({ left: 2, right: 0 })
  finish.resolve()
  ;(await read)()()
  expect(published).toEqual({ left: 2, right: 1 })
  session.dispose()
})

it("merges unseen external edits before save and rejects same-field conflicts without writing", async () => {
  let disk = { left: 0, right: 0 },
    published = disk
  const write = vi.fn(async (_path, data) => {
    disk = data
  })
  const session = new WorkspaceDataSession(
    "review-save",
    async () => disk,
    write,
    (data) => {
      published = data
    }
  )
  await session.activate("review-save")
  session.changed({ left: 1, right: 0 })
  disk = { left: 0, right: 2 }
  await session.flush("review-save")
  expect(disk).toEqual({ left: 1, right: 2 })
  expect(published).toEqual(disk)
  session.changed({ left: 3, right: 2 })
  disk = { left: 4, right: 2 }
  await expect(session.flush("review-save")).rejects.toThrow(
    "WORKSPACE_EDIT_CONFLICT"
  )
  expect(write).toHaveBeenCalledTimes(1)
  expect(disk.left).toBe(4)
  session.dispose()
})
