export interface GalleryArtwork {
  id: string;
  title: string;
  author: string;
  authorId?: string;
  imageUrl: string;
  sourceUrl: string;
  createdAt: number;
}

export interface GalleryFeed {
  artworks: GalleryArtwork[];
  errors: string[];
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function isSocialImageUrl(value: unknown): value is string {
  return typeof value === 'string' && /^\/api\/social\/media\/[0-9a-f-]{36}$/i.test(value);
}

function isCivicWatchImage(value: unknown): value is string {
  return typeof value === 'string' && /^data:image\/(?:jpeg|png|webp);base64,[a-z0-9+/]+=*$/i.test(value);
}

async function loadCommunityGallery(): Promise<unknown> {
  const response = await fetch('/api/social/gallery');
  if (response.status === 404) {
    const fallback = await fetch('/api/social/explore?limit=50');
    if (!fallback.ok) throw new Error(`Community artwork returned HTTP ${fallback.status}.`);
    const payload: unknown = await fallback.json();
    if (!isRecord(payload) || !Array.isArray(payload.posts)) return { artworks: [] };
    return {
      artworks: payload.posts.flatMap((post: unknown) => {
        if (!isRecord(post) || !isRecord(post.media) || !isSocialImageUrl(post.media.url)) return [];
        return [{
          id: post.id,
          authorId: post.authorId,
          authorName: post.authorName,
          title: post.media.name,
          imageUrl: post.media.url,
          createdAt: post.createdAt
        }];
      })
    };
  }
  if (!response.ok) throw new Error(`Community gallery returned HTTP ${response.status}.`);
  return response.json() as Promise<unknown>;
}

export async function fetchGalleryArtworks(): Promise<GalleryFeed> {
  const sources = [
    { name: 'Community gallery', load: loadCommunityGallery },
    {
      name: 'CivicWatch submissions',
      load: async () => {
        const response = await fetch('/api/civicwatch/media?limit=12');
        if (!response.ok) throw new Error(`CivicWatch submissions returned HTTP ${response.status}.`);
        return response.json() as Promise<unknown>;
      }
    }
  ];
  const responses = await Promise.allSettled(sources.map(source => source.load()));
  const artworks: GalleryArtwork[] = [];
  const errors: string[] = [];

  responses.forEach((result, index) => {
    if (result.status === 'rejected') {
      errors.push(result.reason instanceof Error ? result.reason.message : `${sources[index].name} could not be loaded.`);
      return;
    }

    if (!isRecord(result.value)) {
      errors.push(`${sources[index].name} returned invalid data.`);
      return;
    }

    const entries = sources[index].name === 'Community gallery'
      ? result.value.artworks
      : result.value.items;
    if (!Array.isArray(entries)) {
      errors.push(`${sources[index].name} returned invalid artwork data.`);
      return;
    }

    entries.forEach((entry: unknown, entryIndex: number) => {
      if (!isRecord(entry)) return;
      const community = sources[index].name === 'Community gallery';
      const imageUrl = community
        ? isSocialImageUrl(entry.imageUrl) ? entry.imageUrl : undefined
        : isCivicWatchImage(entry.image) ? entry.image : undefined;
      if (!imageUrl) return;
      const authorId = typeof entry.authorId === 'string' ? entry.authorId : undefined;

      artworks.push({
        id: `${community ? 'community' : 'civicwatch'}-${typeof entry.id === 'string' ? entry.id : entryIndex}`,
        title: typeof entry.title === 'string' && entry.title.trim() ? entry.title.trim() : 'Untitled artwork',
        author: typeof entry.authorName === 'string' && entry.authorName.trim()
          ? entry.authorName.trim()
          : typeof entry.author === 'string' && entry.author.trim()
            ? entry.author.trim()
            : 'Civicverse artist',
        authorId,
        imageUrl,
        sourceUrl: community && authorId ? `/profile/${encodeURIComponent(authorId)}` : community ? '/gallery' : '/civicwatch',
        createdAt: typeof entry.createdAt === 'number' && Number.isFinite(entry.createdAt) ? entry.createdAt : 0
      });
    });
  });

  artworks.sort((left, right) => right.createdAt - left.createdAt);
  return { artworks, errors };
}
