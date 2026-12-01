import React, { lazy, Suspense, useEffect } from 'react'
import { Routes, Route, Navigate } from 'react-router-dom'
import { MainLayout } from './layouts/MainLayout'
import { useGameStore } from './store/gameStore'

const TOSPage = lazy(() => import('./pages/TOSPage'))
const WelcomePage = lazy(() => import('./pages/WelcomePage'))
const SignupPage = lazy(() => import('./pages/SignupPage'))
const CivicVaultPage = lazy(() => import('./pages/CivicVaultPage'))
const GalleryPage = lazy(() => import('./pages/GalleryPage'))
const TreasuryPage = lazy(() => import('./pages/TreasuryPage'))
const FoyerPage = lazy(() => import('./pages/FoyerPage'))
const SignInPage = lazy(() => import('./pages/SignInPage'))
const CharacterCreatorPage = lazy(() =>
  import('./pages/CharacterCreatorPage').then(module => ({ default: module.CharacterCreatorPage }))
)
const MissionsPage = lazy(() =>
  import('./pages/MissionsPage').then(module => ({ default: module.MissionsPage }))
)
const CivicWatchPage = lazy(() => import('./pages/CivicWatchPage'))
const GovernancePage = lazy(() =>
  import('./pages/GovernancePage').then(module => ({ default: module.GovernancePage }))
)
const MiningPoolPage = lazy(() => import('./pages/MiningPoolPage'))
const PublicProfilePage = lazy(() => import('./pages/PublicProfilePage'))

function PageLoader() {
  return (
    <div
      className="min-h-screen bg-[#0a0c10] flex flex-col items-center justify-center"
      role="status"
      aria-live="polite"
    >
      <div className="w-12 h-12 border-4 border-blue-600 border-t-transparent rounded-full animate-spin mb-4"></div>
      <p className="text-blue-500 font-mono text-xs animate-pulse">LOADING_PROTOCOL...</p>
    </div>
  )
}

export default function App() {
  const isInitialized = useGameStore(state => state.isInitialized);
  const initialize = useGameStore(state => state.initialize);
  const tosAccepted = useGameStore(state => state.tosAccepted);
  const isAuthenticated = useGameStore(state => state.isAuthenticated);
  const hasIdentity = useGameStore(state => state.hasIdentity);
  const user = useGameStore(state => state.user);

  useEffect(() => {
    initialize();
  }, [initialize]);

  useEffect(() => {
    if (!isAuthenticated || !user?.civicId) return;

    let active = true;
    let closeMesh: (() => Promise<void>) | undefined;
    void import('./services/vaultMediaMesh')
      .then(({ connectVaultMediaMesh }) => connectVaultMediaMesh(
        user.civicId,
        user.username,
        (record, heartbeat) => {
          window.dispatchEvent(new CustomEvent('civicverse:vault-media-available', {
            detail: { record, heartbeat }
          }));
        },
        error => console.warn('[VaultMediaMesh] P2P media transport error:', error)
      ))
      .then(mesh => {
        if (active) closeMesh = mesh.close;
        else void mesh.close().catch(error => console.error('[VaultMediaMesh] Could not close a stale mesh session.', error));
      })
      .catch(error => {
        if (active) console.error('[VaultMediaMesh] Could not start P2P media seeding.', error);
      });

    return () => {
      active = false;
      if (closeMesh) {
        void closeMesh().catch(error => console.error('[VaultMediaMesh] Could not stop P2P media seeding.', error));
      }
    };
  }, [isAuthenticated, user?.civicId, user?.username]);

  if (!isInitialized) {
    return (
      <div className="min-h-screen bg-[#0a0c10] flex flex-col items-center justify-center">
        <div className="w-12 h-12 border-4 border-blue-600 border-t-transparent rounded-full animate-spin mb-4"></div>
        <p className="text-blue-500 font-mono text-xs animate-pulse">SYNCHRONIZING_PROTOCOLS...</p>
      </div>
    );
  }

  // 1. Handle Unauthenticated (Auth Flow & Direct Foyer/Vault/Wardrobe Access)
  if (!isAuthenticated) {
    return (
      <Suspense fallback={<PageLoader />}>
        <Routes>
          <Route path="/foyer" element={<FoyerPage />} />
          <Route path="/profile/:civicId" element={<MainLayout><PublicProfilePage /></MainLayout>} />
          <Route path="/vault" element={
            <MainLayout>
              <CivicVaultPage />
            </MainLayout>
          } />
          <Route path="/gallery" element={<MainLayout><GalleryPage /></MainLayout>} />
          <Route path="/treasury" element={
            <MainLayout>
              <TreasuryPage />
            </MainLayout>
          } />
          <Route path="/community-treasury" element={<Navigate to="/treasury" replace />} />
          <Route path="/mining-pool" element={
            <MainLayout>
              <MiningPoolPage />
            </MainLayout>
          } />
          <Route path="/wardrobe" element={
            <MainLayout>
              <CharacterCreatorPage />
            </MainLayout>
          } />
          <Route path="/welcome" element={<WelcomePage />} />
          <Route path="/signup" element={<SignupPage />} />
          <Route path="/signin" element={<SignInPage />} />
          <Route path="/tos" element={<TOSPage />} />
          <Route path="*" element={<Navigate to="/foyer" replace />} />
        </Routes>
      </Suspense>
    );
  }

  // 3. Authenticated Layout
  return (
    <MainLayout>
      <Suspense fallback={<PageLoader />}>
        <Routes>
          <Route path="/vault" element={<CivicVaultPage />} />
          <Route path="/gallery" element={<GalleryPage />} />
          <Route path="/treasury" element={<TreasuryPage />} />
          <Route path="/community-treasury" element={<Navigate to="/treasury" replace />} />
          <Route path="/wardrobe" element={<CharacterCreatorPage />} />
          <Route path="/missions" element={<MissionsPage />} />
          <Route path="/civicwatch" element={<CivicWatchPage />} />
          <Route path="/governance" element={<GovernancePage />} />
          <Route path="/mining-pool" element={<MiningPoolPage />} />
          <Route path="/foyer" element={<FoyerPage />} />
          <Route path="/profile/:civicId" element={<PublicProfilePage />} />
          <Route path="/" element={<CivicVaultPage />} />
          <Route path="*" element={<Navigate to="/vault" replace />} />
        </Routes>
      </Suspense>
    </MainLayout>
  );
}
