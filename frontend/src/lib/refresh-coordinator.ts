/**
 * Ensures concurrent 401 failures share one in-flight refresh-token rotation call,
 * preventing backend REFRESH_TOKEN_REUSED revocation.
 */
export function createSingleFlightRefresher<T>(
  refreshFn: () => Promise<T>,
): () => Promise<T> {
  let inFlight: Promise<T> | null = null;

  return () => {
    if (!inFlight) {
      inFlight = Promise.resolve()
        .then(refreshFn)
        .finally(() => {
          inFlight = null;
        });
    }
    return inFlight;
  };
}
