import "server-only";

/*
  A time limit for a storage call that a request waits on. Storage can accept a
  connection and never answer, and the client in lib/storage.ts has no limit of
  its own.
*/

const STORAGE_LIMIT_MS = 10_000;

/**
 * Rejects when `call` takes longer than the limit, so the caller can treat it
 * like any other storage failure. The call itself is not cancelled: it may
 * still finish later, and if it fails then, the race has already handled the
 * rejection.
 */
export async function withStorageTimeLimit<T>(call: Promise<T>): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const limit = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      const err = new Error(`Storage did not answer within ${STORAGE_LIMIT_MS / 1000} seconds`);
      err.name = "TimeoutError";
      reject(err);
    }, STORAGE_LIMIT_MS);
  });
  try {
    return await Promise.race([call, limit]);
  } finally {
    clearTimeout(timer);
  }
}
