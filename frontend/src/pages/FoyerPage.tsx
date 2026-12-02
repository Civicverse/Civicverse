import React, { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useGameStore } from '../store/gameStore';
import { GodotFoyer, CivicMediaPlayer } from '../components';
import { CIVICVERSE_LOGO } from '../assets/logo';
import { ChevronDown, HelpCircle, Images, Maximize2, Minimize2, X } from 'lucide-react';
import { useMultiplayerStore } from '../services/multiplayer';

const GalleryPanel = React.lazy(() => import('./GalleryPage'));

export default function FoyerPage() {
  const nav = useNavigate();
  const { user } = useGameStore();

  const handleReturnToVault = () => {
    if (document.pointerLockElement) {
      try { document.exitPointerLock(); } catch {}
    }
    nav('/vault');
  };
  const [isControlsOpen, setIsControlsOpen] = useState(false);
  const [isGameFullscreen, setIsGameFullscreen] = useState(false);
  const [isGalleryOpen, setIsGalleryOpen] = useState(false);
  const gameViewportRef = useRef<HTMLDivElement>(null);
  const peerCount = useMultiplayerStore(state => state.peerCount);

  useEffect(() => {
    const syncFullscreenState = () => setIsGameFullscreen(document.fullscreenElement === gameViewportRef.current);
    document.addEventListener('fullscreenchange', syncFullscreenState);
    return () => document.removeEventListener('fullscreenchange', syncFullscreenState);
  }, []);

  useEffect(() => {
    const toggleControls = () => setIsControlsOpen(open => !open);
    window.addEventListener('civicverse:toggle-controls', toggleControls);
    return () => window.removeEventListener('civicverse:toggle-controls', toggleControls);
  }, []);

  useEffect(() => {
    const openGallery = () => setIsGalleryOpen(true);
    window.addEventListener('civicverse:open-gallery-channel', openGallery);
    return () => window.removeEventListener('civicverse:open-gallery-channel', openGallery);
  }, []);

  const toggleGameFullscreen = async () => {
    const viewport = gameViewportRef.current;
    if (!viewport) return;
    try {
      if (document.fullscreenElement === viewport) await document.exitFullscreen();
      else {
        if (document.pointerLockElement) document.exitPointerLock();
        await viewport.requestFullscreen();
      }
    } catch (error) {
      console.warn('[Foyer] Full screen is unavailable.', error);
    }
  };

  return (
    <div className="w-screen h-screen bg-stainless-steel-dark text-white flex flex-col overflow-hidden select-none font-sans">
      
      {/* ======================================================== */}
      {/* 1. TOP BAR HEADER: OFFICIAL BRAND, CITIZENS & CONTROLS    */}
      {/* ======================================================== */}
      <header className="h-12 bg-stainless-steel border-b border-stainless-steel px-4 flex items-center justify-between shrink-0 z-30 shadow-[0_12px_32px_rgba(0,0,0,0.6)]">
        <div className="flex items-center gap-4">
          <button 
            type="button"
            onClick={handleReturnToVault}
            className="flex items-center gap-3 cursor-pointer group bg-transparent border-none p-0 text-left outline-none"
            title="Return to Civic Vault"
          >
            <img 
              src={CIVICVERSE_LOGO} 
              alt="Civicverse Logo" 
              className="w-8 h-8 rounded-full object-cover shadow-[0_0_15px_rgba(255,107,0,0.6)] border border-orange-500/50 group-hover:scale-105 transition-transform" 
              onError={(e) => { (e.currentTarget as HTMLImageElement).src = './Civicverselogo.png'; }}
            />
            <span className="font-display font-black text-sm tracking-widest text-white drop-shadow-[0_0_8px_rgba(255,255,255,0.3)]">CIVICVERSE</span>
          </button>

          {/* Elevated Citizens in Instance Pill (Top Bar, out of the way) */}
          <div className="flex items-center gap-2 bg-[#141b27]/90 border border-cyan-500/40 rounded-full px-3 py-1 shadow-[0_0_12px_rgba(6,182,212,0.25)]">
            <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse shadow-[0_0_6px_#10b981]" />
            <span className="text-gray-300 text-xs font-semibold">Citizens in Instance:</span>
            <span className="text-cyan-400 font-black text-xs">{1 + peerCount}</span>
            <span className="text-gray-400 text-[10px] font-mono">/ 20</span>
          </div>
          <button
            type="button"
            onClick={() => setIsGalleryOpen(true)}
            className="flex items-center gap-1.5 rounded-full border border-fuchsia-300/30 bg-[#141b27]/85 px-3 py-1.5 text-xs font-bold text-fuchsia-100 transition hover:border-fuchsia-200/70 hover:bg-fuchsia-300/10"
            title="Open the Civic Gallery channel"
          >
            <Images className="h-3.5 w-3.5" />
            Gallery
          </button>
        </div>

        <div className="flex items-center gap-3">
          {/* Clickable How to Play Header (Expands with controls) */}
          <div className="relative">
            <button
              type="button"
              onClick={() => setIsControlsOpen(prev => !prev)}
              aria-expanded={isControlsOpen}
              className={`flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold border transition-all cursor-pointer outline-none ${
                isControlsOpen
                  ? 'bg-cyan-500/20 text-cyan-300 border-cyan-400 shadow-[0_0_14px_rgba(6,182,212,0.4)]'
                  : 'bg-[#141b27]/85 text-gray-300 border-[#323d4e] hover:border-cyan-500/50 hover:text-white'
              }`}
              title="Click to toggle controls guide"
            >
              <HelpCircle className="w-3.5 h-3.5 text-cyan-400" />
              <span>HOW TO PLAY</span>
              <ChevronDown className={`w-3.5 h-3.5 transition-transform duration-200 ${isControlsOpen ? 'rotate-180 text-cyan-400' : 'text-gray-400'}`} />
            </button>

            {isControlsOpen && (
              <div className="absolute right-0 top-full mt-2 w-96 bg-[#090d16]/95 border border-cyan-500/50 backdrop-blur-xl rounded-xl p-4 shadow-[0_12px_36px_rgba(0,0,0,0.9)] z-50 animate-in fade-in duration-150">
                <div className="flex items-center justify-between pb-2 mb-2.5 border-b border-[#323d4e]">
                  <div className="flex items-center gap-1.5 text-cyan-400 font-bold text-xs uppercase tracking-wider">
                    <HelpCircle className="w-3.5 h-3.5" />
                    <span>HOW TO PLAY / CONTROLS</span>
                  </div>
                  <button 
                    type="button" 
                    onClick={() => setIsControlsOpen(false)}
                    className="text-gray-400 hover:text-white text-xs p-1 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>

                <div className="space-y-2 text-xs">
                  <div className="flex items-center justify-between py-1 border-b border-[#1f2937]/50">
                    <span className="text-gray-300 font-medium">Movement</span>
                    <div className="flex items-center gap-1">
                      <span className="text-cyan-400 font-mono font-bold bg-[#141b27] px-1.5 py-0.5 rounded border border-[#323d4e]">Right-Click</span>
                      <span className="text-gray-500 text-[10px]">or</span>
                      {['W', 'A', 'S', 'D'].map(k => (
                        <kbd key={k} className="px-1.5 py-0.5 rounded bg-white/10 border border-white/20 font-mono text-[10px] text-white">
                          {k}
                        </kbd>
                      ))}
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-3 py-1 border-b border-[#1f2937]/50">
                    <span className="text-gray-300 font-medium">Gamepad</span>
                    <span className="text-right text-gray-300">Xbox 360, Xbox, PlayStation, Switch & Backbone · left stick move · right stick look · LT/RT aim/fire · A jump · X use · Y view · LB/RB or D-pad weapons · L3 run · R3 recenter · Start controls</span>
                  </div>

                  <div className="flex items-center justify-between gap-3 py-1 border-b border-[#1f2937]/50">
                    <span className="text-gray-300 font-medium">Touchscreen</span>
                    <span className="text-right text-gray-300">
                      Landscape recommended · toggle in Vault Settings<br />
                      Left stick move · drag right side to look · AIM / FIRE / JUMP / RUN / BRAKE / USE / VIEW
                    </span>
                  </div>

                  <div className="flex items-center justify-between py-1 border-b border-[#1f2937]/50">
                    <span className="text-gray-300 font-medium">Interact / Link</span>
                    <span className="text-gray-300">Click building or aim + <kbd className="px-1.5 py-0.5 rounded bg-white/10 border border-white/20 font-mono text-[10px] text-white">E</kbd></span>
                  </div>

                  <div className="flex items-center justify-between py-1 border-b border-[#1f2937]/50">
                    <span className="text-gray-300 font-medium">Nearby Chat Bubbles</span>
                    <div className="flex items-center gap-1">
                      <kbd className="px-1.5 py-0.5 rounded bg-white/10 border border-white/20 font-mono text-[10px] text-white">T</kbd>
                      <span className="text-gray-500 text-[10px]">or</span>
                      <kbd className="px-1.5 py-0.5 rounded bg-white/10 border border-white/20 font-mono text-[10px] text-white">Enter</kbd>
                    </div>
                  </div>

                  <div className="flex items-center justify-between py-1 border-b border-[#1f2937]/50">
                    <span className="text-gray-300 font-medium">Toggle Camera Perspective</span>
                    <div className="flex items-center gap-1">
                      <kbd className="px-1.5 py-0.5 rounded bg-white/10 border border-white/20 font-mono text-[10px] text-white">V</kbd>
                      <span className="text-gray-400 text-[10px]">First / Third Person</span>
                    </div>
                  </div>

                  <div className="flex items-center justify-between py-1 border-b border-[#1f2937]/50">
                    <span className="text-gray-300 font-medium">Weapon Select</span>
                    <span className="text-cyan-400 font-mono font-bold bg-[#141b27] px-1.5 py-0.5 rounded border border-[#323d4e]">Scroll Wheel</span>
                  </div>

                  <div className="flex items-center justify-between py-1 border-b border-[#1f2937]/50">
                    <span className="text-gray-300 font-medium">Jump</span>
                    <kbd className="px-2 py-0.5 rounded bg-white/10 border border-white/20 font-mono text-[10px] text-white">Space</kbd>
                  </div>

                  <div className="flex items-center justify-between py-1 border-b border-[#1f2937]/50">
                    <span className="text-gray-300 font-medium">Drive / Exit Vehicle</span>
                    <span className="text-gray-300">
                      <kbd className="px-1.5 py-0.5 rounded bg-white/10 border border-white/20 font-mono text-[10px] text-white">E</kbd>
                      {' or '}
                      <kbd className="px-1.5 py-0.5 rounded bg-white/10 border border-white/20 font-mono text-[10px] text-white">Z</kbd>
                      {' near a car · WASD / left stick drive · Shift / L3 boost · Space / B brake'}
                    </span>
                  </div>

                  <div className="pt-1.5 text-[11px] text-gray-400 border-t border-[#1f2937]/50 leading-relaxed">
                    <strong className="text-cyan-400 font-semibold">Foyer FM Console:</strong> Bottom media console manages music, trending, news, proximity chat and emojis all in one place!
                  </div>
                </div>
              </div>
            )}
          </div>

          <button 
            type="button"
            onClick={handleReturnToVault}
            data-foyer-vault-pill
            className="flex items-center gap-2 bg-[#141b27]/85 hover:bg-[#1a2334] border border-[#323d4e] rounded-full pl-1.5 pr-3 py-1 cursor-pointer hover:border-cyan-500/50 transition-all shadow-[0_0_12px_rgba(0,0,0,0.4)] outline-none"
            title="Return to Civic Vault"
          >
            <img
              src={user?.avatar || './images/streamer_metamike.jpg'}
              alt="Avatar"
              className="w-6 h-6 rounded-full object-cover border border-cyan-400"
            />
            <span className="text-xs font-bold text-white">{user?.username || 'XJAY420X'}</span>
            <span className="text-[9px] bg-cyan-500/20 text-cyan-400 font-extrabold px-1.5 py-0.5 rounded-full uppercase">
              VAULT ⮌
            </span>
          </button>
        </div>
      </header>

      {/* ======================================================== */}
      {/* 2. FULL-SCREEN 3D GAME VIEWPORT + CONSOLIDATED MEDIA HUB */}
      {/* ======================================================== */}
      <div ref={gameViewportRef} className="flex-1 relative bg-stainless-steel-dark overflow-hidden w-full h-full">
        {/* Full-Screen 3D Godot Three.js Metaverse Viewport */}
        <GodotFoyer onExit={() => nav('/vault')} />

        {/* 1:1 Godot Mixmaster Media Player (Foyer FM) Asset at Bottom */}
        <CivicMediaPlayer />

        <button
          type="button"
          onClick={() => void toggleGameFullscreen()}
          aria-label={isGameFullscreen ? 'Exit game full screen' : 'Enter game full screen'}
          title={isGameFullscreen ? 'Exit full screen (Esc)' : 'Game full screen'}
          className="absolute bottom-2 right-12 z-[41] flex h-8 w-8 items-center justify-center rounded-lg border border-cyan-300/40 bg-[#07101c]/90 text-cyan-200 shadow-[0_0_12px_rgba(34,211,238,.25)] transition hover:border-cyan-200 hover:bg-cyan-400/20 focus-visible:outline focus-visible:outline-2 focus-visible:outline-white"
        >
          {isGameFullscreen ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
        </button>
      </div>

      {isGalleryOpen && (
        <React.Suspense fallback={<div role="status" className="fixed inset-0 z-[70] flex items-center justify-center bg-[#070b14] text-sm text-cyan-100">Opening the Civic Gallery…</div>}>
          <GalleryPanel onClose={() => setIsGalleryOpen(false)} />
        </React.Suspense>
      )}
    </div>
  );
}
