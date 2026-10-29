import type { MediaKind } from '~~/lib/domain/media';
import type { StoryEventMediaItem } from '~~/lib/domain/story';

export type UploadSessionDayMediaItem = {
  id: string;
  mediaKind: MediaKind;
  source: 'desktop' | 'phone';
  createdAt: string;
  originalContentType: string;
  originalUrl: string;
  thumbUrl: string;
  width: number | null;
  height: number | null;
  aspectRatio: number | null;
  durationMs: number | null;
  posterTimeMs: number | null;
};

export type JournalUploadSessionStatus = {
  scope: 'journal';
  dayDate: string;
  mediaDayDate: string;
  items: UploadSessionDayMediaItem[];
  maxItems: number;
  remainingItems: number;
  maxDayDate: string;
  expiresAt: number;
  uploadPrefix: string;
};

export type StoryUploadSessionStatus = {
  scope: 'story-event-draft';
  draftId: string;
  targetKind: 'memory' | 'phase';
  targetTitle: string | null;
  targetId: string | null;
  draftItems: StoryEventMediaItem[];
  targetItems: StoryEventMediaItem[] | null;
  maxItems: number;
  remainingItems: number;
  expiresAt: number;
  uploadPrefix: string;
};

export type MediaUploadSessionStatus = JournalUploadSessionStatus | StoryUploadSessionStatus;

export function useMediaUploadSessionStatus() {
  const appApi = useAppApi();
  const fetchMediaUploadSessionStatus = (token: string) => (
    appApi.fetchApi<MediaUploadSessionStatus>(`/api/media/upload-session/${encodeURIComponent(token)}`)
  );

  return { fetchMediaUploadSessionStatus };
}
