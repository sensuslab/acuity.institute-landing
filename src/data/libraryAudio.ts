export type LibraryAudioMediaType = 'audiobook_single' | 'audiobook_playlist' | 'explainer_overview';

export type LibraryAudioChapter = {
  index: number;
  title: string;
  videoId: string;
};

export type LibraryAudio = {
  mediaType: LibraryAudioMediaType;
  youtubeUrl: string;
  videoId?: string;
  playlistId?: string;
  title: string;
  channel: string;
  duration?: string;
  playlistCount?: number;
  chapters?: LibraryAudioChapter[];
  matchConfidence?: 'high' | 'medium' | 'low';
  notes?: string;
};

const YOUTUBE_HOSTS = new Set(['www.youtube.com', 'youtube.com', 'm.youtube.com', 'youtu.be']);
const VIDEO_ID_RE = /^[A-Za-z0-9_-]{11}$/;
const PLAYLIST_ID_RE = /^[A-Za-z0-9_-]{10,}$/;

export function isAudiobook(audio?: LibraryAudio): boolean {
  return audio?.mediaType === 'audiobook_single' || audio?.mediaType === 'audiobook_playlist';
}

export function isExplainerVideo(audio?: LibraryAudio): boolean {
  return audio?.mediaType === 'explainer_overview';
}

export function audioBadgeLabel(audio: LibraryAudio): string {
  return isExplainerVideo(audio) ? 'Explainer video available' : 'Audio version available';
}

export function audioCompactLabel(audio: LibraryAudio): string {
  return isExplainerVideo(audio) ? 'Explainer video' : 'Audio version';
}

export function audioActionLabel(audio: LibraryAudio): string {
  return isExplainerVideo(audio) ? 'Watch explainer video' : 'Listen to audiobook';
}

export function youtubeEmbedUrl(audio: LibraryAudio, chapter?: LibraryAudioChapter): string {
  if (audio.mediaType === 'audiobook_playlist' && audio.playlistId) {
    if (chapter) {
      return `https://www.youtube-nocookie.com/embed/${chapter.videoId}?list=${encodeURIComponent(audio.playlistId)}&autoplay=1&rel=0`;
    }
    return `https://www.youtube-nocookie.com/embed/videoseries?list=${encodeURIComponent(audio.playlistId)}&autoplay=1&rel=0`;
  }
  if (audio.videoId) {
    return `https://www.youtube-nocookie.com/embed/${audio.videoId}?autoplay=1&rel=0`;
  }
  return audio.youtubeUrl;
}

export function youtubeWatchUrl(audio: LibraryAudio, chapter?: LibraryAudioChapter): string {
  if (chapter && audio.playlistId) {
    return `https://www.youtube.com/watch?v=${chapter.videoId}&list=${encodeURIComponent(audio.playlistId)}`;
  }
  return audio.youtubeUrl;
}

export function validateAudioMetadata(raw: unknown): LibraryAudio | undefined {
  if (raw === undefined) return undefined;
  if (!raw || typeof raw !== 'object') throw new Error('Invalid public audio');
  const candidate = raw as Record<string, unknown>;
  const mediaType = candidate.mediaType;
  if (
    mediaType !== 'audiobook_single' &&
    mediaType !== 'audiobook_playlist' &&
    mediaType !== 'explainer_overview'
  ) {
    throw new Error('Invalid public audio');
  }
  if (typeof candidate.youtubeUrl !== 'string' || typeof candidate.title !== 'string' || typeof candidate.channel !== 'string') {
    throw new Error('Invalid public audio');
  }
  let parsed: URL;
  try {
    parsed = new URL(candidate.youtubeUrl);
  } catch {
    throw new Error('Invalid public audio');
  }
  if (parsed.protocol !== 'https:' || !YOUTUBE_HOSTS.has(parsed.hostname)) {
    throw new Error('Invalid public audio');
  }

  if (mediaType === 'audiobook_playlist') {
    if (typeof candidate.playlistId !== 'string' || !PLAYLIST_ID_RE.test(candidate.playlistId)) {
      throw new Error('Invalid public audio');
    }
  } else if (typeof candidate.videoId !== 'string' || !VIDEO_ID_RE.test(candidate.videoId)) {
    throw new Error('Invalid public audio');
  }

  if (candidate.chapters !== undefined) {
    if (!Array.isArray(candidate.chapters)) throw new Error('Invalid public audio');
    for (const ch of candidate.chapters) {
      if (
        !ch ||
        typeof ch !== 'object' ||
        !Number.isSafeInteger((ch as LibraryAudioChapter).index) ||
        typeof (ch as LibraryAudioChapter).title !== 'string' ||
        typeof (ch as LibraryAudioChapter).videoId !== 'string' ||
        !VIDEO_ID_RE.test((ch as LibraryAudioChapter).videoId)
      ) {
        throw new Error('Invalid public audio');
      }
    }
  }

  return candidate as unknown as LibraryAudio;
}

/** Preserve bundled audio companions when an older R2 public catalogue lacks the `audio` field. */
export function mergeBundledAudio<T extends { id: string; audio?: LibraryAudio }>(
  remoteBooks: T[],
  bundledBooks: readonly { id: string; audio?: LibraryAudio }[],
): T[] {
  const byId = new Map<string, LibraryAudio>();
  for (const book of bundledBooks) {
    if (book.audio) byId.set(book.id, book.audio);
  }
  return remoteBooks.map(book => {
    if (book.audio) return book;
    const fallback = byId.get(book.id);
    return fallback ? { ...book, audio: fallback } : book;
  });
}

type MergeableBook = {
  id: string;
  categoryKey: string;
  categoryPath: string[];
  audio?: LibraryAudio;
  overviews?: unknown[];
};

type DerivedCategory = {
  key: string;
  label: string;
  path: string[];
  depth: number;
  count: number;
};

/**
 * Reconcile a live R2 public catalogue with the repository's compiled catalogue so newly
 * added codebase editions, visual overviews, and audio companions stay visible in all views
 * even while the live R2 release is behind the repository.
 */
export function mergeCatalogueWithBundled<T extends MergeableBook>(
  remoteBooks: T[],
  bundledBooks: readonly T[],
): { books: T[]; categories: DerivedCategory[] } {
  const bundledById = new Map(bundledBooks.map(book => [book.id, book]));
  const seenIds = new Set<string>();
  const merged = remoteBooks.map(remote => {
    seenIds.add(remote.id);
    const bundled = bundledById.get(remote.id);
    if (!bundled) return remote;
    const audio = remote.audio ?? bundled.audio;
    const overviews = remote.overviews?.length ? remote.overviews : bundled.overviews;
    return {
      ...remote,
      ...(audio ? { audio } : {}),
      ...(overviews ? { overviews } : {}),
    };
  });

  for (const bundled of bundledBooks) {
    if (!seenIds.has(bundled.id)) {
      merged.push(bundled);
    }
  }

  const categoryMap = new Map<string, DerivedCategory>();
  for (const book of merged) {
    for (let depth = 1; depth <= book.categoryPath.length; depth++) {
      const key = book.categoryKey.split('/').slice(0, depth).join('/');
      const entry = categoryMap.get(key) || {
        key,
        label: book.categoryPath[depth - 1],
        path: book.categoryPath.slice(0, depth),
        depth: depth - 1,
        count: 0,
      };
      entry.count++;
      categoryMap.set(key, entry);
    }
  }

  return {
    books: merged,
    categories: [...categoryMap.values()].sort((a, b) => a.key.localeCompare(b.key)),
  };
}
