import { FetchError } from 'ofetch'

/** A human sentence for whatever went wrong. The API puts its message in statusMessage. */
export function describe(error: unknown) {
  if (error instanceof FetchError) {
    const body = error.data as { statusMessage?: string, message?: string } | undefined

    return body?.statusMessage ?? body?.message ?? error.statusMessage ?? error.message
  }

  return error instanceof Error ? error.message : String(error)
}

/** The current row from a 409, if that is what this error is. */
export function conflictRow<Row>(error: unknown): Row | null {
  if (error instanceof FetchError && error.status === 409) return (error.data as { data?: { current?: Row } } | undefined)?.data?.current ?? null

  return null
}

/**
 * A call to the BOS API. The browser sends its Cloudflare Access cookie by itself. If the session has expired Access
 * answers 401 or 403, so reload and let Access ask for a login again (at most once a minute, so it can never loop).
 */
export async function api<T>(url: string, options: { method?: 'GET' | 'POST' | 'PATCH' | 'DELETE', body?: unknown, raw?: Blob } = {}): Promise<T> {
  const ui = useUiStore()
  ui.pending++
  try {
    return await $fetch<T>(url, { method: options.method ?? 'GET', body: (options.raw ?? options.body) as BodyInit | Record<string, unknown> | undefined })
  } catch (error) {
    if (error instanceof FetchError && [401, 403].includes(error.status ?? 0) && import.meta.client) {
      const last = Number(sessionStorage.getItem('bos-reload') ?? 0)
      if (Date.now() - last > 60000) {
        sessionStorage.setItem('bos-reload', String(Date.now()))
        location.reload()
      }
    }
    throw error
  } finally {
    ui.pending--
  }
}
