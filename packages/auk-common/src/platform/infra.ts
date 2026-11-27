import * as E from "fp-ts/Either"

type ProxyAppUrl = {
  value: string
  name: string
}

export type InfraPlatformDef = {
  getProxyAppUrl?: () => Promise<E.Either<string, ProxyAppUrl>>
}
