import { useEffect, useMemo, useRef, useState } from 'react';
import { BookOpen, ExternalLink, Headphones, ListMusic, PlayCircle, Search, X } from 'lucide-react';
import {
  isExplainerVideo,
  youtubeEmbedUrl,
  youtubeWatchUrl,
  type LibraryAudioChapter,
  type LibraryBook,
} from '../data/library';
import './audioPlayer.css';

type AudioPlayerModalProps = {
  book: LibraryBook | undefined;
  onClose: () => void;
  onOpenBook?: (book: LibraryBook) => void;
  openBookLabel?: string;
};

export default function AudioPlayerModal({
  book,
  onClose,
  onOpenBook,
  openBookLabel = 'View edition details',
}: AudioPlayerModalProps) {
  const audio = book?.audio;
  const dialogRef = useRef<HTMLDialogElement>(null);
  const pointerStartedOutside = useRef(false);
  const [chapterSelection, setChapterSelection] = useState<{ bookId: string; chapter?: LibraryAudioChapter }>({
    bookId: '',
  });
  const [chapterQuery, setChapterQuery] = useState<{ bookId: string; text: string }>({
    bookId: '',
    text: '',
  });

  useEffect(() => {
    const node = dialogRef.current;
    if (!node) return;
    if (book && audio) {
      if (!node.open) node.showModal();
    } else if (node.open) {
      node.close();
    }
    return () => {
      if (node.open) node.close();
    };
  }, [book, audio]);

  const activeChapter = book && chapterSelection.bookId === book.id ? chapterSelection.chapter : undefined;
  const searchText = book && chapterQuery.bookId === book.id ? chapterQuery.text : '';
  const chapters = audio?.chapters;

  const filteredChapters = useMemo(() => {
    if (!chapters?.length) return [];
    const needle = searchText.trim().toLocaleLowerCase();
    if (!needle) return chapters;
    return chapters.filter(
      ch => ch.title.toLocaleLowerCase().includes(needle) || String(ch.index).includes(needle),
    );
  }, [chapters, searchText]);

  if (!book || !audio) return null;

  const explainer = isExplainerVideo(audio);
  const isPlaylist = audio.mediaType === 'audiobook_playlist' && !!audio.playlistId;
  const embedUrl = youtubeEmbedUrl(audio, activeChapter);
  const watchUrl = youtubeWatchUrl(audio, activeChapter);
  const kindLabel = explainer
    ? 'Explainer video'
    : isPlaylist
      ? `Audiobook playlist${audio.playlistCount ? ` · ${audio.playlistCount} parts` : ''}`
      : 'Audiobook';

  return (
    <dialog
      ref={dialogRef}
      className="audio-player-dialog"
      aria-labelledby="audio-player-title"
      onCancel={event => {
        event.preventDefault();
        onClose();
      }}
      onPointerDown={event => {
        pointerStartedOutside.current = event.target === event.currentTarget;
      }}
      onClick={event => {
        if (event.target === event.currentTarget && pointerStartedOutside.current) onClose();
      }}
    >
      <div className="audio-player-inner">
        <header className="audio-player-header">
          <div className="audio-player-heading">
            <span className={explainer ? 'audio-player-kind audio-player-kind-explainer' : 'audio-player-kind'}>
              {explainer ? <PlayCircle size={14} aria-hidden="true" /> : <Headphones size={14} aria-hidden="true" />}
              {kindLabel}
            </span>
            <h2 id="audio-player-title" dir="auto">{book.title}</h2>
            {(book.author && book.author !== 'Unknown') || book.translator ? (
              <p className="audio-player-byline">
                {book.author && book.author !== 'Unknown' ? book.author : ''}
                {book.author && book.author !== 'Unknown' && book.translator ? ' · ' : ''}
                {book.translator ? `Translated by ${book.translator}` : ''}
              </p>
            ) : null}
          </div>
          <button
            type="button"
            className="audio-player-close"
            onClick={onClose}
            aria-label="Close audio player"
            autoFocus
          >
            <X size={21} />
          </button>
        </header>

        <div className="audio-player-stage">
          <iframe
            key={embedUrl}
            src={embedUrl}
            title={`${book.title} — ${audio.title}`}
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
            referrerPolicy="strict-origin-when-cross-origin"
            allowFullScreen
          />
        </div>

        {isPlaylist && chapters && chapters.length > 0 && (
          <details className="audio-player-chapters">
            <summary>
              <ListMusic size={15} aria-hidden="true" />
              <span>
                Browse playlist chapters ({chapters.length})
                {activeChapter ? ` · Playing ${activeChapter.index}. ${activeChapter.title}` : ''}
              </span>
            </summary>
            <div className="audio-player-chapter-panel">
              <div className="audio-player-chapter-controls">
                {chapters.length > 12 && (
                  <label className="audio-player-chapter-search">
                    <Search size={14} aria-hidden="true" />
                    <span className="sr-only">Filter playlist chapters</span>
                    <input
                      type="search"
                      placeholder="Find a book or chapter…"
                      value={searchText}
                      onChange={event => setChapterQuery({ bookId: book.id, text: event.target.value })}
                    />
                  </label>
                )}
                {activeChapter && (
                  <button
                    type="button"
                    className="audio-player-reset-playlist"
                    onClick={() => setChapterSelection({ bookId: book.id })}
                  >
                    Play full playlist from start
                  </button>
                )}
              </div>
              <ol className="audio-player-chapter-list">
                {filteredChapters.map(chapter => {
                  const active = activeChapter?.videoId === chapter.videoId && activeChapter?.index === chapter.index;
                  return (
                    <li key={`${chapter.index}-${chapter.videoId}`}>
                      <button
                        type="button"
                        aria-current={active ? 'true' : undefined}
                        onClick={() => setChapterSelection({ bookId: book.id, chapter })}
                      >
                        <span className="audio-chapter-num">{chapter.index}.</span>
                        <span className="audio-chapter-title">{chapter.title}</span>
                      </button>
                    </li>
                  );
                })}
                {filteredChapters.length === 0 && (
                  <li className="audio-player-chapter-empty">No chapters match “{searchText}”.</li>
                )}
              </ol>
            </div>
          </details>
        )}

        <footer className="audio-player-footer">
          <div className="audio-player-meta">
            <strong dir="auto">{activeChapter ? `${activeChapter.index}. ${activeChapter.title}` : audio.title}</strong>
            <p className="audio-player-channel">
              {[audio.channel, audio.duration].filter(Boolean).join(' · ')}
            </p>
            <p className="audio-player-note">
              {explainer
                ? 'Commentary and explainer video. No full audiobook recording is currently available for this text.'
                : 'Curated YouTube audiobook paired with the Acuity reading edition.'}
            </p>
          </div>
          <div className="audio-player-actions">
            {onOpenBook && (
              <button
                type="button"
                className="audio-player-secondary"
                onClick={() => onOpenBook(book)}
              >
                <BookOpen size={15} aria-hidden="true" />
                {openBookLabel}
              </button>
            )}
            <a
              className="audio-player-youtube"
              href={watchUrl}
              target="_blank"
              rel="noopener noreferrer"
            >
              <ExternalLink size={15} aria-hidden="true" />
              Open on YouTube
            </a>
          </div>
        </footer>
      </div>
    </dialog>
  );
}
