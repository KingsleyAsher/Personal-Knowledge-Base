function rejectionStatus(connection, request) {
  if (typeof connection?.admit === 'function') {
    const admission = connection.admit(request)
    if (admission?.peer) return admission.peer.principal?.kind === 'owner' ? undefined : 403
    return admission?.rejection === 403 ? 403 : 401
  }
  // Older web hosts authenticate their browser session through this method.
  if (typeof connection?.requestRejection === 'function') {
    const rejection = connection.requestRejection(request)
    if (rejection === undefined || rejection === 401 || rejection === 403) return rejection
  }
  return 503
}

export function withHostRequestAuth(ctx, handler) {
  return (request, response) => {
    let status
    try {
      status = rejectionStatus(ctx.get('connection'), request)
    } catch {
      status = 503
    }
    response.setHeader('cache-control', 'no-store')
    if (status === undefined) return handler(request, response)

    response.statusCode = status
    response.setHeader('content-type', 'application/json; charset=utf-8')
    const code = status === 401 ? 'HOST_AUTH_REQUIRED' : status === 403 ? 'FORBIDDEN' : 'HOST_AUTH_UNAVAILABLE'
    response.end(JSON.stringify({ ok: false, code }))
  }
}
