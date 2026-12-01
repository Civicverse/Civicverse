import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft, ImagePlus, Images, RefreshCw, X } from 'lucide-react';
import { useGameStore } from '../store/gameStore';
import { fetchGalleryArtworks, type GalleryArtwork } from '../services/gallery';
import { socialService } from '../services/social';

async function compressArtwork(file: File): Promise<string> {
  const imageUrl = URL.createObjectURL(file);
  try {
    const image = new Image();
    await new Promise<void>((resolve, reject) => {
      image.onload = () => resolve();
      image.onerror = () => reject(new Error('The selected artwork could not be decoded.'));
      image.src = imageUrl;
    });

    const scale = Math.min(1, 1600 / Math.max(image.naturalWidth, image.naturalHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Image processing is unavailable in this browser.');
    context.fillStyle = '#ffffff';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(image, 0, 0, canvas.width, canvas.height);

    const dataUrl = canvas.toDataURL('image/jpeg', 0.78);
    const encodedBytes = Math.ceil((dataUrl.length - dataUrl.indexOf(',') - 1) * 0.75);
    if (encodedBytes > 6 * 1024 * 1024) {
      throw new Error('This artwork is still larger than the 6 MB upload limit after compression.');
    }
    return dataUrl;
  } finally {
    URL.revokeObjectURL(imageUrl);
  }
}

interface GalleryPageProps {
  onClose?: () => void;
}

export default function GalleryPage({ onClose }: GalleryPageProps) {
  const navigate = useNavigate();
  const user = useGameStore(state => state.user);
  const [artworks, setArtworks] = useState<GalleryArtwork[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [feedError, setFeedError] = useState('');
  const [uploadError, setUploadError] = useState('');
  const [uploading, setUploading] = useState(false);
  const [selectedArtwork, setSelectedArtwork] = useState<GalleryArtwork | null>(null);

  const loadArtworks = useCallback(async (background = false) => {
    if (background) setRefreshing(true);
    else setLoading(true);
    try {
      const feed = await fetchGalleryArtworks();
      setArtworks(feed.artworks);
      setFeedError(feed.errors.join(' '));
    } catch (error) {
      setFeedError(error instanceof Error ? error.message : 'The gallery could not be loaded.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void loadArtworks();
    const refresh = () => void loadArtworks(true);
    const interval = window.setInterval(refresh, 60000);
    window.addEventListener('civicverse:gallery-artworks-updated', refresh);
    return () => {
      window.clearInterval(interval);
      window.removeEventListener('civicverse:gallery-artworks-updated', refresh);
    };
  }, [loadArtworks]);

  const uploadArtwork = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    setUploadError('');
    if (!file) return;
    if (!user?.civicId) {
      setUploadError('Sign in with a Civic ID to upload artwork.');
      return;
    }
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      setUploadError('Choose a JPG, PNG, or WebP image.');
      return;
    }
    if (file.size > 20 * 1024 * 1024) {
      setUploadError('Choose an image smaller than 20 MB.');
      return;
    }

    setUploading(true);
    try {
      const dataUrl = await compressArtwork(file);
      const title = file.name.replace(/\.[^.]+$/, '').trim() || 'Gallery artwork';
      await socialService.post(`Gallery artwork: ${title}`, {
        name: file.name,
        mimeType: 'image/jpeg',
        dataUrl
      });
      window.dispatchEvent(new Event('civicverse:gallery-artworks-updated'));
      await loadArtworks(true);
    } catch (error) {
      setUploadError(error instanceof Error ? error.message : 'The artwork could not be uploaded.');
    } finally {
      setUploading(false);
    }
  };

  return (
    <main className={`${onClose ? 'fixed inset-0 z-[70] overflow-y-auto' : 'min-h-screen'} bg-[#070b14] text-white`}>
      <header className="border-b border-cyan-300/15 bg-[#0b1220]/90 px-5 py-4">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="rounded-xl border border-fuchsia-300/30 bg-fuchsia-400/10 p-2 text-fuchsia-200">
              <Images className="h-6 w-6" />
            </div>
            <div>
              <p className="text-[10px] font-bold uppercase tracking-[0.3em] text-cyan-200/70">Gathering Grounds</p>
              <h1 className="text-xl font-black tracking-wide">Civic Gallery</h1>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void loadArtworks(true)}
              disabled={refreshing}
              className="flex items-center gap-2 rounded-lg border border-white/15 px-3 py-2 text-xs font-bold text-slate-200 transition hover:border-cyan-200/50 hover:text-white disabled:opacity-50"
            >
              <RefreshCw className={`h-4 w-4 ${refreshing ? 'animate-spin' : ''}`} />
              Refresh
            </button>
            <button
              type="button"
              onClick={() => onClose ? onClose() : navigate('/foyer')}
              className="flex items-center gap-2 rounded-lg bg-cyan-400 px-3 py-2 text-xs font-black text-slate-950 transition hover:bg-cyan-300"
            >
              <ArrowLeft className="h-4 w-4" />
              Gathering Grounds
            </button>
          </div>
        </div>
      </header>

      <section className="mx-auto max-w-7xl px-5 py-8">
        <div className="mb-7 flex flex-wrap items-end justify-between gap-5 rounded-2xl border border-white/10 bg-gradient-to-r from-[#131b2b] to-[#101222] p-6">
          <div>
            <p className="mb-2 text-xs font-black uppercase tracking-[0.24em] text-fuchsia-200">Community art channel</p>
            <h2 className="text-2xl font-black">A living collection from the city</h2>
            <p className="mt-2 max-w-2xl text-sm text-slate-300">
              Shared community images and CivicWatch photos appear here and on the walls inside the Gallery building.
            </p>
          </div>
          <label className={`flex cursor-pointer items-center gap-2 rounded-xl px-4 py-3 text-sm font-black transition ${uploading ? 'cursor-wait bg-slate-700 text-slate-300' : 'bg-fuchsia-400 text-slate-950 hover:bg-fuchsia-300'}`}>
            <ImagePlus className="h-5 w-5" />
            {uploading ? 'Uploading artwork…' : 'Upload artwork'}
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp"
              onChange={event => void uploadArtwork(event)}
              disabled={uploading || !user?.civicId}
              className="sr-only"
              aria-label="Upload artwork"
            />
          </label>
        </div>

        {!user?.civicId && (
          <p className="mb-5 rounded-lg border border-amber-300/20 bg-amber-300/5 px-4 py-3 text-sm text-amber-100">
            Sign in with a Civic ID to upload art. The public gallery remains viewable.
          </p>
        )}
        {uploadError && <p role="alert" className="mb-5 rounded-lg border border-rose-300/25 bg-rose-400/10 px-4 py-3 text-sm text-rose-100">{uploadError}</p>}
        {feedError && <p role="status" className="mb-5 rounded-lg border border-amber-300/20 bg-amber-300/5 px-4 py-3 text-sm text-amber-100">{feedError}</p>}

        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-sm font-black uppercase tracking-[0.2em] text-slate-200">Artwork on display</h2>
          <span className="font-mono text-xs text-cyan-100/70">{artworks.length} works</span>
        </div>
        {loading ? (
          <div role="status" className="rounded-2xl border border-white/10 bg-white/[0.03] p-12 text-center text-sm text-slate-300">Loading the community collection…</div>
        ) : artworks.length ? (
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
            {artworks.map(artwork => (
              <button
                type="button"
                key={artwork.id}
                onClick={() => setSelectedArtwork(artwork)}
                className="group overflow-hidden rounded-xl border border-white/10 bg-[#111827] text-left transition hover:-translate-y-0.5 hover:border-cyan-200/50 hover:shadow-[0_12px_30px_rgba(34,211,238,.12)]"
              >
                <div className="aspect-[4/3] overflow-hidden bg-black/40">
                  <img src={artwork.imageUrl} alt={artwork.title} loading="lazy" className="h-full w-full object-contain transition duration-300 group-hover:scale-[1.03]" />
                </div>
                <div className="p-3">
                  <p className="truncate text-sm font-bold">{artwork.title}</p>
                  <p className="mt-1 truncate text-xs text-slate-400">by {artwork.author}</p>
                </div>
              </button>
            ))}
          </div>
        ) : (
          <div className="rounded-2xl border border-dashed border-white/15 bg-white/[0.025] px-5 py-14 text-center">
            <ImagePlus className="mx-auto h-9 w-9 text-fuchsia-200/70" />
            <h3 className="mt-3 font-bold">The walls are waiting</h3>
            <p className="mt-1 text-sm text-slate-400">Upload an image or share a photo through CivicWatch to add the first piece.</p>
          </div>
        )}
      </section>

      {selectedArtwork && (
        <div
          className="fixed inset-0 z-[80] flex items-center justify-center bg-black/85 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-label={selectedArtwork.title}
          onClick={event => {
            if (event.target === event.currentTarget) setSelectedArtwork(null);
          }}
        >
          <div className="relative max-h-[92vh] w-full max-w-5xl overflow-hidden rounded-2xl border border-white/15 bg-[#0d1421]">
            <button type="button" onClick={() => setSelectedArtwork(null)} aria-label="Close artwork" className="absolute right-3 top-3 z-10 rounded-lg bg-black/70 p-2 text-white hover:bg-black">
              <X className="h-5 w-5" />
            </button>
            <img src={selectedArtwork.imageUrl} alt={selectedArtwork.title} className="max-h-[78vh] w-full bg-black/40 object-contain" />
            <div className="flex items-center justify-between gap-4 p-4">
              <div className="min-w-0">
                <h2 className="truncate font-black">{selectedArtwork.title}</h2>
                <p className="text-sm text-slate-400">by {selectedArtwork.author}</p>
              </div>
              <button type="button" onClick={() => navigate(selectedArtwork.sourceUrl)} className="shrink-0 rounded-lg border border-white/15 px-3 py-2 text-xs font-bold text-slate-200 hover:border-cyan-200/50">Source</button>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
