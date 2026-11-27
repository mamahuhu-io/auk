import { Service } from "dioc"
import * as E from "fp-ts/Either"
import { getKernelMode } from "@auk/kernel"
import { PersistenceService } from "~/services/persistence"
import { RESTTabService } from "~/services/tab/rest"
import { GQLTabService } from "~/services/tab/graphql"
import { KernelInterceptorService } from "~/services/kernel-interceptor.service"
import { NativeKernelInterceptorService } from "~/platform/std/kernel-interceptors/native"

type InitEvent =
  | { type: "STORE_READY" }
  | { type: "PERSISTENCE_FIRST_READY" }
  | { type: "PERSISTENCE_LATER_READY" }
  | { type: "TABS_READY" }
  | { type: "NATIVE_KERNEL_NETWORKING_READY" }
  | { type: "ALL_READY" }

/** Coordinates local persistence, networking and tabs without a product account. */
export class InitializationService extends Service<InitEvent> {
  public static readonly ID = "INITIALIZATION_SERVICE"

  private get persistenceService() {
    return this.bind(PersistenceService)
  }
  private get restTabService() {
    return this.bind(RESTTabService)
  }
  private get gqlTabService() {
    return this.bind(GQLTabService)
  }
  private get interceptorService() {
    return this.bind(KernelInterceptorService)
  }
  private get nativeInterceptorService() {
    return this.bind(NativeKernelInterceptorService)
  }

  private initState = {
    store: false,
    persistenceFirst: false,
    tabs: false,
    nativeKernelNetworking: false,
    persistenceLater: false,
  }
  private preparing?: Promise<void>
  private finishing?: Promise<void>

  public initPre(): Promise<void> {
    if (!this.preparing) {
      this.preparing = this.prepare().catch((error) => {
        this.preparing = undefined
        throw error
      })
    }
    return this.preparing
  }

  private async prepare() {
    if (!this.initState.store) {
      const result = await this.persistenceService.init()
      if (E.isLeft(result)) throw new Error("LOCAL_STORE_INIT_FAILED")
      this.initState.store = true
      this.emit({ type: "STORE_READY" })
    }
    if (!this.initState.persistenceFirst) {
      await this.persistenceService.setupFirst()
      this.initState.persistenceFirst = true
      this.emit({ type: "PERSISTENCE_FIRST_READY" })
    }
    if (
      getKernelMode() === "desktop" &&
      !this.initState.nativeKernelNetworking
    ) {
      this.interceptorService.register(this.nativeInterceptorService)
      this.interceptorService.setActive("native")
      this.initState.nativeKernelNetworking = true
      this.emit({ type: "NATIVE_KERNEL_NETWORKING_READY" })
    }
    if (!this.initState.tabs) {
      await Promise.all([this.restTabService.init(), this.gqlTabService.init()])
      this.initState.tabs = true
      this.emit({ type: "TABS_READY" })
    }
  }

  public initPost(): Promise<void> {
    if (!this.initState.persistenceFirst || !this.initState.tabs) {
      return Promise.reject(new Error("LOCAL_STARTUP_NOT_PREPARED"))
    }
    if (!this.finishing) {
      this.finishing = this.finish().catch((error) => {
        this.finishing = undefined
        throw error
      })
    }
    return this.finishing
  }

  private async finish() {
    await this.persistenceService.setupLater()
    this.initState.persistenceLater = true
    this.emit({ type: "PERSISTENCE_LATER_READY" })
    this.emit({ type: "ALL_READY" })
  }

  public isInitialized() {
    const { store, persistenceFirst, tabs, persistenceLater } = this.initState
    return (
      store &&
      persistenceFirst &&
      tabs &&
      persistenceLater &&
      (getKernelMode() !== "desktop" || this.initState.nativeKernelNetworking)
    )
  }
}
