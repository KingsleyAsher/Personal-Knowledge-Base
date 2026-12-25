// Startup indexing and pipe disconnects can outlive the health response.
// Retry only an explicit refusal, never a request with an unknown outcome.
export async function prepareWhenIdle(prepare) {
  const deadline = Date.now() + 5000
  for (;;) {
    try { return await prepare() } catch (error) {
      if (error.code !== 'STATE_BUSY' || Date.now() >= deadline) throw error
      await new Promise(resolve => setTimeout(resolve, 50))
    }
  }
}
