import { ArrowDownToLine, BookOpen, Headphones, PlayCircle, Presentation } from 'lucide-react';
import { canReadEbook, isExplainerVideo, type LibraryBook } from '../data/library';
export type ReaderMode='pdf'|'ebook'|'present';
export default function BookActions({book,onRead,onAudio}:{book:LibraryBook;onRead:(mode:ReaderMode)=>void;onAudio?:()=>void}){
  const audio = book.audio;
  const explainer = isExplainerVideo(audio);
  return <div className="library-downloads">
    {book.pdf&&<button className="library-primary" onClick={()=>onRead('pdf')}><BookOpen size={17}/> Read PDF</button>}
    {canReadEbook(book)&&<button className="library-primary" onClick={()=>onRead('ebook')}><BookOpen size={17}/> Read E-Book</button>}
    {audio&&onAudio&&<button type="button" className="library-secondary library-audio-button" onClick={onAudio}>{explainer?<PlayCircle size={17} aria-hidden="true"/>:<Headphones size={17} aria-hidden="true"/>}{explainer?'Watch explainer':'Listen to audio'}{audio.duration?` · ${audio.duration}`:''}</button>}
    {book.pdf&&<button className="library-secondary" onClick={()=>onRead('present')}><Presentation size={17}/> Present</button>}
    {book.pdf&&<a className="library-secondary" href={book.pdf} download><ArrowDownToLine size={16}/> PDF{book.pdfBytes?` · ${(book.pdfBytes/1024/1024).toFixed(1)} MB`:''}</a>}
    {book.epub&&<a className="library-secondary" href={book.epub} download><ArrowDownToLine size={16}/> EPUB</a>}
    {book.pptx&&<a className="library-secondary" href={book.pptx} download><ArrowDownToLine size={16}/> PPTX</a>}
  </div>;
}
