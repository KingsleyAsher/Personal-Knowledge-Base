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
  // DSH 0.4 renamed dotted sub-services to their colon form. Keep one injected
  // scope per spelling; only the running host's name resolves, and the legacy
  // path below still serves hosts that provide neither sub-service.
  const admitScopes = []
  try {
    if (typeof ctx.inject === 'function') {
      for (const name of ['connection:authentication', 'connection.authentication']) {
        try {
          ctx.inject(['connection', name], (scope) => {
            admitScopes.push(scope)
            scope.effect(() => () => {
              const index = admitScopes.indexOf(scope)
              if (index >= 0) admitScopes.splice(index, 1)
            }, 'kb: connection admission scope')
          })
        } catch {
          /* Unsupported sub-service spelling on this host. */
        }
      }
    }
  } catch {
    admitScopes.length = 0
  }
  return (request, response) => {
    let status
    try {
      const admitScope = admitScopes[admitScopes.length - 1]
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
