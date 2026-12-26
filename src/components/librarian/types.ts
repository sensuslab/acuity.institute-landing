export type LibrarianMode = 'chat' | 'voice';

export type LibrarianRecordSummary = {
  id: string;
  title: string;
  author?: string;
  translator?: string;
  period?: string;
  collection?: string;
  shortDescription?: string;
  ttsUrl?: string;
  hasAudio?: boolean;
  pageUrl?: string;
  readerUrl?: string;
  formats?: string[];
};

export type LibrarianContext = {
  route: 'library-browse' | 'library-timeline' | 'library-record' | 'library-collection' | 'library-mcp';
  url: string;
  view?: 'grid' | 'list' | 'saved' | 'classic' | 'atlas' | 'journey' | 'covers';
  timelineMode?: 'content' | 'publication';
  period?: string;
  collection?: string;
  format?: string;
  searchQuery?: string;
  record?: LibrarianRecordSummary;
};

export type LibrarianMessage = {
  id: string;
  role: 'user' | 'assistant' | 'system';
  text: string;
  recordTitle?: string;
  cards?: LibrarianRecordSummary[];
  status?: string;
  createdAt: number;
};

export type VoiceCallState =
  | 'idle'
  | 'connecting'
  | 'listening'
  | 'thinking'
  | 'speaking'
  | 'error'
  | 'ended';
