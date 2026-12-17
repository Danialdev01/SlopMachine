export async function planApi<T>(
    url: string,
    data?: Record<string, unknown> | FormData,
    method = data === undefined ? 'GET' : 'POST',
    key?: string,
): Promise<T> {
    const target = new URL(url, location.origin)
    if (target.origin !== location.origin)
        throw new Error('Invalid studio address.')
    const headers = new Headers({ Accept: 'application/json' })
    const read = method.toUpperCase() === 'GET'
    if (!read) {
        const csrf = document.cookie
            .split('; ')
            .find((c) => c.startsWith('XSRF-TOKEN='))
        if (csrf)
            headers.set('X-XSRF-TOKEN', decodeURIComponent(csrf.slice(11)))
        headers.set('Idempotency-Key', key ?? crypto.randomUUID())
        if (!(data instanceof FormData))
            headers.set('Content-Type', 'application/json')
    }
    const response = await fetch(target, {
        method,
        headers,
        mode: 'same-origin',
        cache: 'no-store',
        body: read
            ? undefined
            : data instanceof FormData
              ? data
              : JSON.stringify(data ?? {}),
        signal: AbortSignal.timeout(read ? 30000 : 180000),
    })
    if (response.status === 204) return undefined as T
    const result = response.headers.get('content-type')?.includes('json')
        ? await response.json()
        : null
    if (!response.ok || result === null) {
        const detail = result?.errors && Object.values(result.errors).flat()[0]
        const message =
            response.status >= 500
                ? 'Studio processing failed. Check activity before retrying.'
                : detail ||
                  result?.message ||
                  'Refresh the page and sign in again.'
        throw Object.assign(new Error(message), {
            status: response.status,
            errors: result?.errors,
            body: result,
        })
    }
    return result as T
}
