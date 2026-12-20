function admissionStatus(admission) {
  if (admission?.peer) return admission.peer.principal?.kind === 'owner' ? undefined : 403
  if (admission?.rejection === 403) return 403
  if (admission?.rejection === 503) return 503
  return 401
}

function rejectionStatus(connection, request) {
  if (typeof connection?.admit === 'function') {
    return admissionStatus(connection.admit(request))
  }
  // Older web hosts authenticate their browser session through this method.
  if (typeof connection?.requestRejection === 'function') {
    const rejection = connection.requestRejection(request)
    if (rejection === undefined || rejection === 401 || rejection === 403) return rejection
  }
  return 503
}

export function withHostRequestAuth(ctx, handler) {
  // DSH 0.3's connection.admit() reads the `connection.authentication`
  // sub-service through the calling fiber, so it throws "cannot get property
  // connection.authentication without inject" unless the caller injects it.
  // Keep an injected scope for admission and fall back to the legacy path when
  // the host does not provide that sub-service.
  let admitScope = null
  try {
    if (typeof ctx.inject === 'function') {
      // On 0.2 hosts `connection.authentication` does not exist, so this fiber
      // simply waits; admission then falls back to the legacy method below.
      ctx.inject(['connection', 'connection.authentication'], (scope) => {
        admitScope = scope
        scope.effect(() => () => { if (admitScope === scope) admitScope = null }, 'kb: connection admission scope')
      })
    }
  } catch {
    admitScope = null
  }
  return (request, response) => {
    let status
    try {
      if (admitScope) status = admissionStatus(admitScope.get('connection').admit(request))
      else status = rejectionStatus(ctx.get('connection'), request)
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
