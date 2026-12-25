const DEFAULT_BASE = 'https://acuity.institute';

export function libraryApiBase(): string {
  return (process.env.ACUITY_LIBRARY_API_BASE || DEFAULT_BASE).trim().replace(/\/+$/, '');
}

export async function fetchLibraryJson<T>(pathWithQuery: string): Promise<T> {
  const url = `${libraryApiBase()}${pathWithQuery}`;
  const res = await fetch(url, {
    headers: { Accept: 'application/json' },
    signal: AbortSignal.timeout(8_000),
  });
  if (!res.ok) {
    throw new Error(`Library API error (${res.status}) for ${pathWithQuery}`);
  }
  return (await res.json()) as T;
}
