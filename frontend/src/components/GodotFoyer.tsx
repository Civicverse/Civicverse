import React, { useEffect, useRef, useState } from 'react';
import { useGameStore, type CharacterConfig } from '../store/gameStore';
import { useNavigate } from 'react-router-dom';
import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { FXAAShader } from 'three/examples/jsm/shaders/FXAAShader.js';
import { SMAAPass } from 'three/examples/jsm/postprocessing/SMAAPass.js';
import { 
  Shield, 
  ChevronDown, 
  X, 
  MapPin, 
  Zap, 
  Crosshair,
  Volume2,
  Coins,
} from 'lucide-react';
import { useMultiplayerStore } from '../services/multiplayer';
import { createPlayerNametag } from '../lib/characterFactory';
import {
  createFoyerCharacterInstance,
  loadFoyerCharacterAsset,
  type FoyerCharacterInstance
} from '../lib/foyerCharacter';
import { getRestoredUserBroadcastVideos } from '../services/mediaService';
import { fetchGalleryArtworks } from '../services/gallery';
import { GRAPHICS_PRESETS, getGraphicsQuality, type GraphicsQuality } from '../lib/gameGraphics';
import { getMidwestEnvironment, type MidwestEnvironment } from '../lib/midwestEnvironment';
import { areCharacterConfigsEqual } from '../lib/characterSpecies';
import {
  mergeGamepadInputs,
  getGamepadMoveStick,
  getKeyboardMoveStick,
  normalizeGamepadStick,
  readConnectedGamepads,
  selectActiveGamepad,
  getTouchControlsEnabled,
  isPhoneOrTabletWithTouch,
  TOUCH_CONTROLS_CHANGE_EVENT
} from '../lib/gameControls';
import { createFirstPersonArms, loadFoyerWeaponModels, type FoyerWeaponModel } from '../lib/foyerWeapons';
import {
  buildDetailedCity,
  applyCityGraphicsQuality,
  updateCityAnimation,
  updateCityBillboardStories,
  updateCityGalleryArtworks,
  type BillboardStory
} from './CivicCityModel';

interface GodotFoyerProps {
  onExit?: () => void;
}

interface ChatBubble {
  sprite: THREE.Sprite;
  messageId: string;
}

interface TouchInputState {
  moveX: number;
  moveY: number;
  lookDeltaX: number;
  lookDeltaY: number;
  aiming: boolean;
  firing: boolean;
  sprinting: boolean;
  braking: boolean;
  jumpQueued: boolean;
}

type LobbyLoadout = { cameraMode: '3RD' | '1ST'; weaponSlot: number; hudVisible: true };

function readLobbyLoadout(storageKey: string): LobbyLoadout {
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey) || 'null') as Partial<LobbyLoadout> | null;
    return {
      cameraMode: saved?.cameraMode === '1ST' ? '1ST' : '3RD',
      weaponSlot: typeof saved?.weaponSlot === 'number' && saved.weaponSlot >= 1 && saved.weaponSlot <= 8
        ? Math.floor(saved.weaponSlot)
        : 4,
      hudVisible: true
    };
  } catch {
    return { cameraMode: '3RD', weaponSlot: 4, hudVisible: true };
  }
}

function getConnectedGamepadName(): string {
  const gamepads = readConnectedGamepads();
  return gamepads ? selectActiveGamepad(gamepads)?.id || '' : '';
}

const GodotFoyerImpl: React.FC<GodotFoyerProps> = ({ onExit }) => {
  const user = useGameStore(state => state.user);
  const loadoutStorageKey = `civicverse:lobby-loadout:v1:${user?.civicId || user?.username || 'guest'}`;
  const savedLoadout = readLobbyLoadout(loadoutStorageKey);
  const navigate = useNavigate();
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
  const composerRef = useRef<any>(null);
  const smaaRef = useRef<any>(null);
  
  // React HUD states
  const [cameraMode, setCameraMode] = useState<'3RD' | '1ST'>(savedLoadout.cameraMode);
  const [sceneErrorMessage, setSceneErrorMessage] = useState('');
  const [isPointerLocked, setIsPointerLocked] = useState(false);
  const [isAimingHud, setIsAimingHud] = useState(false);
  const [activeWeaponSlot, setActiveWeaponSlot] = useState(savedLoadout.weaponSlot);
  const [isScopedWeapon, setIsScopedWeapon] = useState(savedLoadout.weaponSlot === 4 || savedLoadout.weaponSlot === 8);
  const [gamepadName, setGamepadName] = useState(getConnectedGamepadName);
  const [isTouchDevice] = useState(isPhoneOrTabletWithTouch);
  const [touchControlsEnabled, setTouchControlsEnabled] = useState(getTouchControlsEnabled);
  const [performanceFps, setPerformanceFps] = useState(0);
  const [renderScale, setRenderScale] = useState(1);
  const [environmentDisplay, setEnvironmentDisplay] = useState<MidwestEnvironment>(() => getMidwestEnvironment());
  const [aaMode, setAaMode] = useState<'off' | 'smaa'>(() => GRAPHICS_PRESETS[getGraphicsQuality()].antiAliasing ? 'smaa' : 'off');
  const [pixelCap, setPixelCap] = useState<number>(() => GRAPHICS_PRESETS[getGraphicsQuality()].maxPixelRatio);
  const pixelCapRef = useRef(pixelCap);
  const minPixelRatioRef = useRef(GRAPHICS_PRESETS[getGraphicsQuality()].minPixelRatio);
  const renderScaleRef = useRef(1);
  const touchInputRef = useRef<TouchInputState>({
    moveX: 0,
    moveY: 0,
    lookDeltaX: 0,
    lookDeltaY: 0,
    aiming: false,
    firing: false,
    sprinting: false,
    braking: false,
    jumpQueued: false
  });
  const touchStickPointerRef = useRef<{ pointerId: number; x: number; y: number; radius: number } | null>(null);
  const touchLookPointerRef = useRef<{ pointerId: number; x: number; y: number } | null>(null);

  useEffect(() => {
    const syncTouchControlsSetting = () => setTouchControlsEnabled(getTouchControlsEnabled());
    window.addEventListener(TOUCH_CONTROLS_CHANGE_EVENT, syncTouchControlsSetting);
    return () => window.removeEventListener(TOUCH_CONTROLS_CHANGE_EVENT, syncTouchControlsSetting);
  }, []);

  useEffect(() => {
    const syncGamepad = () => setGamepadName(getConnectedGamepadName());
    window.addEventListener('gamepadconnected', syncGamepad);
    window.addEventListener('gamepaddisconnected', syncGamepad);
    const timer = window.setInterval(syncGamepad, 1000);
    return () => {
      window.removeEventListener('gamepadconnected', syncGamepad);
      window.removeEventListener('gamepaddisconnected', syncGamepad);
      window.clearInterval(timer);
    };
  }, []);
  const [touchStickOffset, setTouchStickOffset] = useState({ x: 0, y: 0 });

  // Multiplayer state (20 per Lobby Instance)
  const [showTipModal, setShowTipModal] = useState(false);
  const [tipAmount, setTipAmount] = useState('5.0');
  const [tipSuccess, setTipSuccess] = useState('');
  const [selectedBillboardStory, setSelectedBillboardStory] = useState<BillboardStory | null>(null);
  const activeSlotRef = useRef<number>(savedLoadout.weaponSlot);
  const updateWeaponSlotRef = useRef<((slot: number) => void) | null>(null);
  const cameraModeRef = useRef<'3RD' | '1ST'>(savedLoadout.cameraMode);
  const requestWeaponSlotChange = (slot: number) => {
    const updateWeaponSlot = updateWeaponSlotRef.current;
    if (!updateWeaponSlot) {
      console.error('[GodotFoyer] Weapon controls are not ready.');
      return;
    }
    updateWeaponSlot(slot);
  };

  useEffect(() => {
    try {
      localStorage.setItem(loadoutStorageKey, JSON.stringify({
        cameraMode: cameraModeRef.current,
        weaponSlot: activeSlotRef.current,
        hudVisible: true
      } satisfies LobbyLoadout));
    } catch {}
  }, [cameraMode, loadoutStorageKey]);

  useEffect(() => {
    let lastDeathEventId = '';
    let respawnTimer: number | undefined;
    const unsubscribe = useMultiplayerStore.subscribe(state => {
      const event = state.combatEvent;
      if (!event || event.kind !== 'death' || event.id === lastDeathEventId) return;
      lastDeathEventId = event.id;
      const current = useGameStore.getState().user;
      if (current) {
        useGameStore.getState().updateUser({ stats: { deaths: (current.stats?.deaths || 0) + 1 } });
      }
      if (respawnTimer !== undefined) window.clearTimeout(respawnTimer);
      respawnTimer = window.setTimeout(() => useMultiplayerStore.getState().respawn(), 2800);
    });
    return () => {
      unsubscribe();
      if (respawnTimer !== undefined) window.clearTimeout(respawnTimer);
    };
  }, []);

  // Audio context ref (must be a hook at component top-level)
  const audioCtxRef = useRef<AudioContext | null>(null);

  // Initialize and synchronize multiplayer connection
  useEffect(() => {
    let active = true;
    let uninit: (() => void) | undefined;

    // Let StrictMode discard its first development-only mount before opening connections.
    void Promise.resolve().then(() => {
      if (active) {
        uninit = useMultiplayerStore.getState().initialize(user?.username || 'Citizen', user?.character, user?.civicId);
      }
    });

    return () => {
      active = false;
      uninit?.();
    };
  }, [user?.username, user?.character, user?.civicId]);

  useEffect(() => {
    useMultiplayerStore.getState().setIdentity(user?.username || 'Citizen', user?.character, user?.civicId);
  }, [user?.username, user?.character, user?.civicId]);

  useEffect(() => {
    const openTip = () => setShowTipModal(true);
    window.addEventListener('civicverse:open-ubi-tip', openTip);
    return () => window.removeEventListener('civicverse:open-ubi-tip', openTip);
  }, []);

  const openBillboardSource = () => {
    if (!selectedBillboardStory) return;
    try {
      const source = new URL(selectedBillboardStory.sourceUrl, window.location.origin);
      if (!['http:', 'https:'].includes(source.protocol)) return;
      if (source.origin === window.location.origin) {
        navigate(`${source.pathname}${source.search}${source.hash}`);
      } else {
        window.open(source.href, '_blank', 'noopener,noreferrer');
      }
      setSelectedBillboardStory(null);
    } catch (error) {
      console.error('[GodotFoyer] Billboard source URL is invalid.', error);
    }
  };

  const applyAAMode = (mode: 'off' | 'smaa') => {
    setAaMode(mode);
    try {
      if (smaaRef.current) smaaRef.current.enabled = mode === 'smaa';
    } catch (e) {}
  };

  const applyPixelCap = (cap: number) => {
    pixelCapRef.current = cap;
    setPixelCap(cap);
    try {
      const pr = Math.min(window.devicePixelRatio, cap);
      renderScaleRef.current = pr;
      if (rendererRef.current) {
        rendererRef.current.setPixelRatio(pr);
        rendererRef.current.setSize(containerRef.current!.clientWidth, containerRef.current!.clientHeight);
      }
      if (composerRef.current) {
        composerRef.current.setPixelRatio(pr);
        composerRef.current.setSize(containerRef.current!.clientWidth, containerRef.current!.clientHeight);
      }
      if (smaaRef.current) {
        smaaRef.current.setSize(containerRef.current!.clientWidth * pr, containerRef.current!.clientHeight * pr);
      }
    } catch (e) {}
  };

  useEffect(() => {
    if (!containerRef.current) return;

    let setupError = false
    let sceneDisposed = false
    let civicWatchMediaTimer: number | undefined
    let galleryArtworkRefreshTimer: number | undefined
    let galleryArtworksLoaded = false
    let galleryArtworksLoading = false
    let lastGalleryProximityCheck = Number.NEGATIVE_INFINITY
    let billboardRotationTimer: number | undefined

    const showFallback = (msg: string) => {
      setSceneErrorMessage(msg);
    }

    try {

    // ========================================================
    // AAA THREE.JS GAME ENGINE & SYNTHWAVE ISLAND CITY
    // ========================================================

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x0b1024);
    const initialQuality = getGraphicsQuality();
    const initialPreset = GRAPHICS_PRESETS[initialQuality];
    const sceneFog = new THREE.FogExp2(0x252c43, initialPreset.fogDensity);
    scene.fog = sceneFog;

    const camera = new THREE.PerspectiveCamera(
      70, 
      containerRef.current.clientWidth / containerRef.current.clientHeight, 
      0.2, 
      60000
    );

    // Renderer setup with high tone mapping exposure for bright visuals
    const canvasElement = canvasRef.current;
    if (!canvasElement) throw new Error('Foyer canvas was not mounted.');
    canvasElement.id = 'cv-3d-engine-canvas';
    canvasElement.tabIndex = 0;
    const renderer = new THREE.WebGLRenderer({ canvas: canvasElement, antialias: false, powerPreference: 'high-performance' });
    renderer.setSize(containerRef.current.clientWidth, containerRef.current.clientHeight);
    // Set pixel ratio high enough for crisp visuals but capped for performance
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, initialPreset.maxPixelRatio));
    renderer.shadowMap.enabled = initialPreset.shadows;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    // Reduce exposure to avoid HDR clipping and shimmering
    renderer.toneMappingExposure = 1.05;
    renderer.outputColorSpace = THREE.SRGBColorSpace;

    rendererRef.current = renderer;
    setSceneErrorMessage('');

    // Post-processing: composer + bloom + FXAA
    const composer = new EffectComposer(renderer);
    const renderPass = new RenderPass(scene, camera);
    composer.addPass(renderPass);
    const bloomPass = new UnrealBloomPass(new THREE.Vector2(containerRef.current.clientWidth, containerRef.current.clientHeight), 0.9, 0.4, 0.1);
    bloomPass.threshold = 0.9;
    bloomPass.enabled = initialPreset.bloom;
    bloomPass.strength = 0.08;
    bloomPass.radius = 0.28;
    composer.addPass(bloomPass);
    // Use SMAA for superior AA with less blurring than FXAA
    const smaaPass = new SMAAPass(containerRef.current.clientWidth * renderer.getPixelRatio(), containerRef.current.clientHeight * renderer.getPixelRatio());
    composer.addPass(smaaPass);
    composer.setPixelRatio(renderer.getPixelRatio());
    composerRef.current = composer;
    smaaRef.current = smaaPass;

    // Improve texture filtering and encoding for all generated textures
    const applyTextureHints = () => {
      const maxAniso = renderer.capabilities.getMaxAnisotropy();
      scene.traverse((o: any) => {
        if (o.isMesh) {
          const mats = Array.isArray(o.material) ? o.material : [o.material];
          mats.forEach((m: any) => {
            ['map','emissiveMap'].forEach((k) => {
              if (m && m[k]) {
                m[k].colorSpace = THREE.SRGBColorSpace;
                m[k].anisotropy = maxAniso;
                m[k].minFilter = THREE.LinearMipmapLinearFilter;
                m[k].magFilter = THREE.LinearFilter;
                m[k].generateMipmaps = true;
                m[k].needsUpdate = true;
              }
            });
            ['normalMap','roughnessMap','metalnessMap','aoMap'].forEach((k) => {
              if (m && m[k]) {
                m[k].colorSpace = THREE.NoColorSpace;
                m[k].anisotropy = maxAniso;
                m[k].minFilter = THREE.LinearMipmapLinearFilter;
                m[k].magFilter = THREE.LinearFilter;
                m[k].generateMipmaps = true;
                m[k].needsUpdate = true;
              }
            });
          });
        }
      });
    };
    // run once now (procedural textures exist) and after PBR swap
    applyTextureHints();

    // initialize AA and pixel ratio according to state
    try {
      const pr = Math.min(window.devicePixelRatio, pixelCap);
      renderScaleRef.current = pr;
      renderer.setPixelRatio(pr);
      composer.setPixelRatio(pr);
      smaaPass.setSize(containerRef.current.clientWidth * pr, containerRef.current.clientHeight * pr);
    smaaPass.enabled = initialPreset.antiAliasing;
    } catch (e) {}

    const dayNightLight = new THREE.DirectionalLight(0xffdfbb, 1.8);
    dayNightLight.position.set(-120, 240, 180);
    dayNightLight.castShadow = initialPreset.shadows;
    dayNightLight.shadow.mapSize.width = initialPreset.shadowMapSize;
    dayNightLight.shadow.mapSize.height = initialPreset.shadowMapSize;
    // Small bias to reduce shadow acne and shimmering when moving
    dayNightLight.shadow.bias = -0.00015;
    dayNightLight.shadow.normalBias = 0.04;
    dayNightLight.shadow.camera.left = -230;
    dayNightLight.shadow.camera.right = 230;
    dayNightLight.shadow.camera.top = 230;
    dayNightLight.shadow.camera.bottom = -230;
    dayNightLight.shadow.camera.near = 0.5;
    dayNightLight.shadow.camera.far = 900;
    dayNightLight.shadow.camera.updateProjectionMatrix();
    scene.add(dayNightLight);
    const cyanAmbient = new THREE.DirectionalLight(0x8dbaff, 0.4);
    cyanAmbient.position.set(180, 110, -120);
    scene.add(cyanAmbient);
    const hemisphereLight = new THREE.HemisphereLight(0x8796d8, 0x28213c, 1.1);
    scene.add(hemisphereLight);
    const ambientLight = new THREE.AmbientLight(0x53648f, 0.5);
    scene.add(ambientLight);

    // ========================================================
    // HIGH-FIDELITY DETAILED HUMAN CHARACTER & 3D WEAPON
    // ========================================================

    const cityAnimationHandles = buildDetailedCity(scene, initialQuality);
    const onGraphicsQualityChange = (event: Event) => {
      const quality = (event as CustomEvent<GraphicsQuality>).detail;
      if (!quality || !GRAPHICS_PRESETS[quality]) return;
      const preset = GRAPHICS_PRESETS[quality];
      activeQuality = quality;
      minPixelRatioRef.current = preset.minPixelRatio;
      applyPixelCap(preset.maxPixelRatio);
      applyAAMode(preset.antiAliasing ? 'smaa' : 'off');
      bloomPass.enabled = preset.bloom;
      sceneFog.density = preset.fogDensity;
      renderer.shadowMap.enabled = preset.shadows;
      dayNightLight.castShadow = preset.shadows;
      if (dayNightLight.shadow.map) {
        dayNightLight.shadow.map.dispose();
        dayNightLight.shadow.map = null;
      }
      dayNightLight.shadow.mapSize.set(preset.shadowMapSize, preset.shadowMapSize);
      dayNightLight.shadow.camera.updateProjectionMatrix();
      applyCityGraphicsQuality(cityAnimationHandles, quality);
      applyEnvironmentLighting(activeEnvironment);
    };
    window.addEventListener('civicverse:graphics-quality-change', onGraphicsQualityChange);
    const refreshCivicWatchMedia = async () => {
      const endpoints = ['/api/social/explore?limit=50', '/api/civicwatch/media?limit=20'];
      const responses = await Promise.allSettled(endpoints.map(endpoint => fetch(endpoint)));
      const stories: BillboardStory[] = [];
      const colors = ['#00f3ff', '#ff4fd8', '#8bff6b', '#ffd166'];

      for (let endpointIndex = 0; endpointIndex < responses.length; endpointIndex += 1) {
        const result = responses[endpointIndex];
        if (result.status === 'rejected') {
          console.warn(`[CivicWatch] Could not load ${endpoints[endpointIndex]}.`, result.reason);
          continue;
        }
        if (!result.value.ok) {
          console.warn(`[CivicWatch] ${endpoints[endpointIndex]} returned HTTP ${result.value.status}.`);
          continue;
        }

        try {
          const payload: unknown = await result.value.json();
          if (!payload || typeof payload !== 'object') continue;
          const data = payload as Record<string, unknown>;
          const entries = endpointIndex === 0 ? data.posts : data.items;
          if (!Array.isArray(entries)) continue;

          entries.forEach((entry: unknown, entryIndex: number) => {
            if (!entry || typeof entry !== 'object') return;
            const item = entry as Record<string, unknown>;
            const id = typeof item.id === 'string' || typeof item.id === 'number' ? String(item.id) : `${endpointIndex}-${entryIndex}`;
            const title = typeof item.content === 'string'
              ? item.content
              : typeof item.title === 'string'
                ? item.title
                : typeof item.description === 'string'
                  ? item.description
                  : 'CivicWatch community report';
            const author = typeof item.authorName === 'string' ? item.authorName : 'Civicverse contributor';
            const authorId = typeof item.authorId === 'string' ? item.authorId : undefined;
            const profileUrl = authorId ? `/profile/${encodeURIComponent(authorId)}` : undefined;
            const color = colors[(stories.length + entryIndex) % colors.length];

            if (endpointIndex === 0) {
              const media = item.media && typeof item.media === 'object'
                ? item.media as Record<string, unknown>
                : undefined;
              const mimeType = typeof media?.mimeType === 'string' ? media.mimeType : '';
              const url = typeof media?.url === 'string'
                ? media.url
                : typeof media?.dataUrl === 'string'
                  ? media.dataUrl
                  : undefined;
              if (!url || !/^(video|image)\//.test(mimeType)) return;
              const isVideo = mimeType.startsWith('video/');
              stories.push({
                id: `post-${id}`,
                title,
                author,
                authorId,
                category: isVideo ? 'VIDEO REPORT' : 'PHOTO REPORT',
                tag: 'COMMUNITY',
                color,
                sourceUrl: profileUrl || '/civicwatch',
                profileUrl,
                imageUrl: !isVideo ? url : undefined,
                videoUrl: isVideo ? url : undefined,
                mimeType
              });
              return;
            }

            if (typeof item.image === 'string') {
              stories.push({
                id: `watch-${id}`,
                title,
                author,
                authorId,
                category: 'FIELD REPORT',
                tag: 'CIVICWATCH',
                color,
                sourceUrl: profileUrl || '/civicwatch',
                profileUrl,
                imageUrl: item.image,
                mimeType: 'image/jpeg'
              });
            }
          });
        } catch (error) {
          console.warn(`[CivicWatch] Could not parse ${endpoints[endpointIndex]}.`, error);
        }
      }

      // Inject Citizen Billboard Broadcasts from the Vault
      try {
        const citizenVideos = (await getRestoredUserBroadcastVideos()).filter(v => v.shareToBillboards && v.url);
        const citizenStories: BillboardStory[] = citizenVideos.map(v => ({
          id: `citizen-billboard-${v.id}`,
          title: v.title || 'Citizen Broadcast',
          author: v.creatorUsername || 'Citizen Creator',
          authorId: v.creatorCivicId,
          category: 'VIDEO REPORT',
          tag: 'CITIZEN BROADCAST',
          color: '#00f3ff',
          sourceUrl: v.creatorCivicId ? `/profile/${encodeURIComponent(v.creatorCivicId)}` : '/vault',
          profileUrl: v.creatorCivicId ? `/profile/${encodeURIComponent(v.creatorCivicId)}` : undefined,
          videoUrl: v.url,
          mimeType: 'video/mp4'
        }));
        stories.unshift(...citizenStories);
      } catch (err) {
        console.warn('[GodotFoyer] Could not load citizen billboard videos:', err);
      }

      if (!sceneDisposed) updateCityBillboardStories(cityAnimationHandles, stories);
    };
    void refreshCivicWatchMedia();

    const handleBillboardBroadcast = () => {
      if (!sceneDisposed) void refreshCivicWatchMedia();
    };
    window.addEventListener('billboard_broadcast_changed', handleBillboardBroadcast);
    window.addEventListener('civicverse_videos_changed', handleBillboardBroadcast);
    window.addEventListener('civicverse_sharing_changed', handleBillboardBroadcast);

    civicWatchMediaTimer = window.setInterval(() => void refreshCivicWatchMedia(), 30000);

    const refreshGalleryArtworks = async () => {
      if (galleryArtworksLoading) return;
      galleryArtworksLoading = true;
      try {
        const feed = await fetchGalleryArtworks();
        if (sceneDisposed) return;
        updateCityGalleryArtworks(cityAnimationHandles, feed.artworks);
        galleryArtworksLoaded = feed.errors.length < 2;
        feed.errors.forEach(error => console.warn('[CivicGallery] Artwork source unavailable:', error));
      } catch (error) {
        console.error('[CivicGallery] Could not refresh wall artwork.', error);
      } finally {
        galleryArtworksLoading = false;
      }
    };
    const handleGalleryArtworksChanged = () => {
      if (!sceneDisposed) void refreshGalleryArtworks();
    };
    window.addEventListener('civicverse:gallery-artworks-updated', handleGalleryArtworksChanged);

    const playerGroup = new THREE.Group();
    playerGroup.position.set(0, 0, 20);
    const playerFillLight = new THREE.PointLight(0xfff2d9, 14, 22, 2);
    playerFillLight.position.set(0, 1.8, 0);
    playerGroup.add(playerFillLight);
    galleryArtworkRefreshTimer = window.setInterval(() => {
      const { x, z } = cityAnimationHandles.galleryInterior;
      if (Math.hypot(playerGroup.position.x - x, playerGroup.position.z - z) < 70) {
        void refreshGalleryArtworks();
      }
    }, 60000);

    const localCharacterMesh = new THREE.Group();
    localCharacterMesh.rotation.y = Math.PI;
    playerGroup.add(localCharacterMesh);
    let localCharacter: FoyerCharacterInstance | null = null;
    void loadFoyerCharacterAsset(user?.character).then(asset => {
      if (sceneDisposed) return;
      localCharacter = createFoyerCharacterInstance(asset, user?.character);
      localCharacterMesh.add(localCharacter.root);
    }).catch(error => {
      console.error('[GodotFoyer] Could not load the CC0 character model.', error);
      showFallback('Could not load the Foyer character model.');
    });

    // Floating nametag above local player
    const localNametag = createPlayerNametag(user?.username ? `${user.username} (You)` : 'Citizen (You)', '#00f3ff');
    playerGroup.add(localNametag);

    scene.add(playerGroup);

    // Remote multiplayer player mesh tracking map
    type RemotePlayerVisual = {
      group: THREE.Group;
      mesh: THREE.Group;
      weapon: THREE.Group;
      weaponModel: THREE.Group;
      muzzle: THREE.PointLight;
      weaponSlot: number;
      weaponGrip: THREE.Vector3;
      character: FoyerCharacterInstance | null;
      lastShotAt: number;
      nametag: THREE.Sprite;
      bubble?: THREE.Sprite;
      bubbleMessageId?: string;
      characterConfig: CharacterConfig | undefined;
      username: string;
      targetPos: THREE.Vector3;
      targetRotY: number;
      isMoving: boolean;
    };
    const remoteMeshes = new Map<string, RemotePlayerVisual>();
    const localChatBubble: ChatBubble = { sprite: new THREE.Sprite(), messageId: '' };
    const remoteChatBubbles = new Map<string, ChatBubble>();
    const latestNearbyMessages = new Map<string, ReturnType<typeof useMultiplayerStore.getState>['chatHistory'][number]>();
    let lastNearbyMessageRefresh = 0;
    const fallbackWeaponGrip = new THREE.Vector3(0.045, -0.13, 0.16);
    const weaponHandPosition = new THREE.Vector3();
    const weaponGripOffset = new THREE.Vector3();

    const makeRemoteWeapon = () => {
      const weapon = new THREE.Group();
      const weaponModel = new THREE.Group();
      weapon.add(weaponModel);
      const muzzle = new THREE.PointLight(0x00d9ff, 0, 4, 2);
      muzzle.position.set(0, 0, -0.45);
      weapon.add(muzzle);
      weapon.position.set(0.4, 1.3, -0.4);
      return { weapon, weaponModel, muzzle };
    };
    const attachRemoteCharacter = (
      playerId: string,
      remote: RemotePlayerVisual,
      characterConfig?: CharacterConfig
    ) => {
      void loadFoyerCharacterAsset(characterConfig).then(asset => {
        if (sceneDisposed || remoteMeshes.get(playerId) !== remote) return;
        const character = createFoyerCharacterInstance(asset, characterConfig);
        remote.character = character;
        remote.mesh.add(character.root);
      }).catch(error => {
        console.error(`[GodotFoyer] Could not load character for player ${playerId}.`, error);
      });
    };
    const syncWeaponToCharacter = (
      weapon: THREE.Group,
      character: FoyerCharacterInstance | null,
      playerRoot: THREE.Group,
      aimPitch = 0,
      gripOffset = fallbackWeaponGrip
    ) => {
      if (!character) return;
      const handPosition = character.weaponAnchor.getWorldPosition(weaponHandPosition);
      playerRoot.worldToLocal(handPosition);
      weapon.rotation.set(aimPitch, 0, 0);
      weaponGripOffset.copy(gripOffset)
        .multiply(weapon.scale)
        .applyQuaternion(weapon.quaternion);
      weapon.position.copy(handPosition).sub(weaponGripOffset);
    };

    const createChatBubble = (text: string) => {
      const canvas = document.createElement('canvas');
      canvas.width = 512;
      canvas.height = 192;
      const context = canvas.getContext('2d');
      if (context) {
        context.fillStyle = 'rgba(9, 13, 22, 0.94)';
        context.strokeStyle = '#22d3ee';
        context.lineWidth = 6;
        context.fillRect(10, 10, 492, 150);
        context.strokeRect(10, 10, 492, 150);
        context.fillStyle = '#ffffff';
        context.font = 'bold 34px sans-serif';
        context.textAlign = 'center';
        context.textBaseline = 'middle';
        const content = text.length > 72 ? `${text.slice(0, 69)}…` : text;
        const words = content.split(/\s+/);
        const lines: string[] = [];
        let line = '';
        for (const word of words) {
          const nextLine = line ? `${line} ${word}` : word;
          if (context.measureText(nextLine).width > 452 && line) {
            lines.push(line);
            line = word;
          } else {
            line = nextLine;
          }
        }
        if (line) lines.push(line);
        lines.slice(0, 3).forEach((value, index) => {
          context.fillText(value, 256, 48 + index * 42, 452);
        });
        context.fillStyle = 'rgba(9, 13, 22, 0.94)';
        context.beginPath();
        context.moveTo(224, 158);
        context.lineTo(256, 188);
        context.lineTo(288, 158);
        context.closePath();
        context.fill();
      }
      const texture = new THREE.CanvasTexture(canvas);
      texture.minFilter = THREE.LinearFilter;
      const sprite = new THREE.Sprite(new THREE.SpriteMaterial({
        map: texture,
        transparent: true,
        depthTest: false
      }));
      sprite.scale.set(3.2, 1.2, 1);
      sprite.position.set(0, 3.35, 0);
      return sprite;
    };

    const disposeChatBubble = (bubble: ChatBubble | undefined) => {
      if (!bubble) return;
      bubble.sprite.parent?.remove(bubble.sprite);
      bubble.sprite.material.map?.dispose();
      bubble.sprite.material.dispose();
    };

    // 3. DETAILED 3D WEAPON RIFLE MODEL
    const weaponGroup = new THREE.Group();
    const fallbackWeapon = new THREE.Group();

    // Rifle Stock & Body
    const rifleBody = new THREE.Mesh(
      new THREE.BoxGeometry(0.14, 0.28, 1.2),
      new THREE.MeshStandardMaterial({ color: 0x252a30, metalness: 0.42, roughness: 0.62 })
    );
    fallbackWeapon.add(rifleBody);

    // Glowing Plasma Magazine Core
    const magCore = new THREE.Mesh(
      new THREE.BoxGeometry(0.16, 0.35, 0.25),
      new THREE.MeshStandardMaterial({ color: 0x343b40, roughness: 0.72, metalness: 0.18 })
    );
    magCore.position.set(0, -0.2, 0.1);
    fallbackWeapon.add(magCore);

    // Scope Sight
    const scopeLens = new THREE.Mesh(
      new THREE.CylinderGeometry(0.07, 0.07, 0.35),
      new THREE.MeshStandardMaterial({ color: 0x202a33, metalness: 0.32, roughness: 0.28 })
    );
    scopeLens.rotation.x = Math.PI / 2;
    scopeLens.position.set(0, 0.2, -0.1);
    fallbackWeapon.add(scopeLens);
    weaponGroup.add(fallbackWeapon);

    // Muzzle Flash Light
    const muzzleLight = new THREE.PointLight(0x00f3ff, 0, 15);
    muzzleLight.position.set(0, 0, -0.9);
    weaponGroup.add(muzzleLight);
    const slotWeaponParts = new THREE.Group();
    weaponGroup.add(slotWeaponParts);
    const weaponModelsBySlot = new Map<number, FoyerWeaponModel>();
    let weaponMuzzleOffset = 0.9;
    const setRemoteWeaponSlot = (remote: RemotePlayerVisual, slot: number) => {
      const safeSlot = Math.min(8, Math.max(1, Math.round(slot)));
      const weaponModel = weaponModelsBySlot.get(safeSlot);
      remote.weaponSlot = safeSlot;
      remote.weaponModel.clear();
      remote.weaponGrip.copy(weaponModel?.primaryGrip ?? fallbackWeaponGrip);
      if (!weaponModel) return;
      remote.weaponModel.add(weaponModel.model.clone(true));
      remote.muzzle.position.z = -weaponModel.muzzleOffset;
    };
    const firstPersonArms = createFirstPersonArms();
    firstPersonArms.root.visible = false;
    weaponGroup.add(firstPersonArms.root);

    // Attach weapon to player hands
    weaponGroup.position.set(0.4, 1.3, -0.4);
    playerGroup.add(weaponGroup);
    // The rifle barrel points down local -Z, matching the player and aim ray.
    weaponGroup.rotation.y = 0;

    // ========================================================
    // FULL 360° PITCH & YAW MOUSE LOOK CONTROLS & CAMERA SYSTEM
    // ========================================================

    const keys: Record<string, boolean> = {};
    let pitch = 0;
    let yaw = -Math.PI / 4;
    let isJumping = false;
    let jumpVelocity = 0;
    // Movement velocity vector (units per second)
    const velocity = new THREE.Vector3(0, 0, 0);
    const accel = 80; // acceleration units/sec^2
    const damping = 10; // damping factor
    let activeVehicle: (typeof cityAnimationHandles.vehicles)[number] | undefined;
    let vehicleSpeed = 0;
    let lastVehicleImpactAt = -Infinity;
    const roadSurfaceHeight = 0.08;
    const getGroundHeight = (x: number, z: number) => {
      const { bridge, galleryInterior } = cityAnimationHandles;
      if (
        Math.abs(x - galleryInterior.x) <= galleryInterior.halfWidth &&
        Math.abs(z - galleryInterior.z) <= galleryInterior.halfDepth
      ) return galleryInterior.floorHeight;
      const distance = x * bridge.axisX + z * bridge.axisZ;
      const lateral = x * bridge.sideX + z * bridge.sideZ;
      return distance >= bridge.startDistance && distance <= bridge.endDistance &&
        Math.abs(lateral) <= bridge.halfWidth - 1
        ? bridge.heightAt(distance)
        : roadSurfaceHeight;
    };
    const intersectsRotatedRect = (
      x: number,
      z: number,
      radius: number,
      centerX: number,
      centerZ: number,
      halfWidth: number,
      halfDepth: number,
      rotationY: number
    ) => {
      const dx = x - centerX;
      const dz = z - centerZ;
      const cosine = Math.cos(rotationY);
      const sine = Math.sin(rotationY);
      const localX = cosine * dx - sine * dz;
      const localZ = sine * dx + cosine * dz;
      const outsideX = Math.max(Math.abs(localX) - halfWidth, 0);
      const outsideZ = Math.max(Math.abs(localZ) - halfDepth, 0);
      return Math.hypot(outsideX, outsideZ) < radius;
    };
    const canOccupy = (x: number, z: number, radius: number, ignoredVehicle?: typeof activeVehicle) => {
      const { bridge, collisionObstacles } = cityAnimationHandles;
      const distance = x * bridge.axisX + z * bridge.axisZ;
      const lateral = x * bridge.sideX + z * bridge.sideZ;
      if (
        distance >= bridge.startDistance && distance <= bridge.endDistance &&
        Math.abs(lateral) > bridge.halfWidth - radius
      ) return false;
      if (collisionObstacles.some(obstacle =>
        intersectsRotatedRect(
          x,
          z,
          radius,
          obstacle.x,
          obstacle.z,
          obstacle.halfWidth,
          obstacle.halfDepth,
          obstacle.rotationY
        )
      )) return false;
      return cityAnimationHandles.vehicles.every(vehicle =>
        vehicle === ignoredVehicle ||
        !intersectsRotatedRect(
          x,
          z,
          radius,
          vehicle.group.position.x,
          vehicle.group.position.z,
          vehicle.width / 2,
          vehicle.length / 2,
          vehicle.group.rotation.y
        )
      );
    };
    const pedestrianCollisionRadius = 0.42;
    const findNearestWalkablePosition = (originX: number, originZ: number) => {
      if (canOccupy(originX, originZ, pedestrianCollisionRadius)) return { x: originX, z: originZ };
      for (let ring = 0.5; ring <= 12; ring += 0.5) {
        const samples = Math.max(16, Math.ceil((Math.PI * 2 * ring) / 0.5));
        for (let sample = 0; sample < samples; sample += 1) {
          const angle = (sample / samples) * Math.PI * 2;
          const x = originX + Math.cos(angle) * ring;
          const z = originZ + Math.sin(angle) * ring;
          if (canOccupy(x, z, pedestrianCollisionRadius)) return { x, z };
        }
      }
      return undefined;
    };
    const safeSpawn = findNearestWalkablePosition(playerGroup.position.x, playerGroup.position.z);
    if (safeSpawn) {
      if (safeSpawn.x !== playerGroup.position.x || safeSpawn.z !== playerGroup.position.z) {
        playerGroup.position.set(safeSpawn.x, getGroundHeight(safeSpawn.x, safeSpawn.z), safeSpawn.z);
        console.warn('[GodotFoyer] Player spawn was obstructed; moved to the nearest walkable point.');
      }
    } else {
      console.error('[GodotFoyer] No walkable pedestrian spawn was found near the lobby entrance.');
    }

    const onMouseMove = (e: MouseEvent) => {
      if (document.pointerLockElement === canvasElement) {
        // Horizontal look: use natural movement (positive movementX -> look right)
        yaw -= e.movementX * 0.0022;
        const pitchDirection = cameraModeRef.current === '3RD' ? 1 : -1;
        pitch += e.movementY * 0.0022 * pitchDirection;
        // Clamp pitch to avoid flipping
        pitch = Math.max(-1.48, Math.min(1.48, pitch));
      }
    };

    const onKeyDown = (e: KeyboardEvent) => {
      // If typing in chat or any form input, do not trigger game controls
      const activeEl = document.activeElement as HTMLElement | null;
      if (
        activeEl?.tagName === 'INPUT' || 
        activeEl?.tagName === 'TEXTAREA' || 
        activeEl?.isContentEditable
      ) {
        if (e.code === 'Escape') {
          (document.activeElement as HTMLElement | null)?.blur();
        }
        return;
      }

      // Quick chat key: T or Enter to focus in-game chat input
      if (e.code === 'KeyT' || e.code === 'Enter') {
        e.preventDefault();
        if (document.pointerLockElement) {
          document.exitPointerLock();
        }
        window.dispatchEvent(new CustomEvent('civicverse:open-hud-chat'));
        return;
      }

      if (['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowLeft', 'ArrowDown', 'ArrowRight'].includes(e.code)) {
        e.preventDefault();
        canvasElement.focus({ preventScroll: true });
      }

      if (e.code === 'KeyE' || e.code === 'KeyZ') {
        e.preventDefault();
        if (e.repeat) return;
        if (activeVehicle) {
          const vehicleToExit = activeVehicle;
          const exitOffset = new THREE.Vector3(vehicleToExit.width / 2 + 1.2, 0, 0)
            .applyAxisAngle(new THREE.Vector3(0, 1, 0), vehicleToExit.group.rotation.y);
          const nearbyExit = {
            x: vehicleToExit.group.position.x + exitOffset.x,
            z: vehicleToExit.group.position.z + exitOffset.z
          };
          const exitPosition = canOccupy(nearbyExit.x, nearbyExit.z, 0.8, vehicleToExit)
            ? nearbyExit
            : { x: 0, z: 20 };
          playerGroup.position.set(
            exitPosition.x,
            getGroundHeight(exitPosition.x, exitPosition.z),
            exitPosition.z
          );
          playerGroup.rotation.y = vehicleToExit.group.rotation.y;
          yaw = vehicleToExit.group.rotation.y;
          playerGroup.visible = true;
          activeVehicle = undefined;
          vehicleSpeed = 0;
          velocity.set(0, 0, 0);
          return;
        }

        const nearbyVehicle = cityAnimationHandles.vehicles.find(vehicle =>
          Math.hypot(
            playerGroup.position.x - vehicle.group.position.x,
            playerGroup.position.z - vehicle.group.position.z
          ) < 6
        );
        if (nearbyVehicle) {
          activeVehicle = nearbyVehicle;
          vehicleSpeed = 0;
          playerGroup.position.copy(nearbyVehicle.group.position);
          playerGroup.rotation.y = nearbyVehicle.group.rotation.y;
          yaw = nearbyVehicle.group.rotation.y;
          velocity.set(0, 0, 0);
          playerGroup.visible = false;
          cameraModeRef.current = '3RD';
          setCameraMode('3RD');
          if (document.pointerLockElement) document.exitPointerLock();
          return;
        }

        if (
          Math.hypot(
            playerGroup.position.x - cityAnimationHandles.galleryInterior.x,
            playerGroup.position.z - cityAnimationHandles.galleryInterior.entranceZ
          ) < 5
        ) {
          if (document.pointerLockElement) document.exitPointerLock();
          window.dispatchEvent(new Event('civicverse:open-gallery-channel'));
          return;
        }

        const billboardStory = findBillboardStory(new THREE.Vector2(0, 0));
        if (billboardStory) {
          if (document.pointerLockElement) document.exitPointerLock();
          setSelectedBillboardStory(billboardStory);
        }
        return;
      }

      keys[e.code] = true;

      // Toggle 1ST / 3RD Person with V
      if (e.code === 'KeyV') {
        try {
          const next = cameraModeRef.current === '3RD' ? '1ST' : '3RD';
          cameraModeRef.current = next;
          setCameraMode(next);
        } catch (err) {
          console.error('[GodotFoyer] camera toggle failed', err);
        }
      }

      // Jump with Space
      if (e.code === 'Space') {
        e.preventDefault();
        if (!activeVehicle && !isJumping) {
          isJumping = true;
          jumpVelocity = 8.5;
        }
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      keys[e.code] = false;
    };

    const onCanvasPointerDown = () => {
      canvasElement.focus({ preventScroll: true });
      setGamepadName(getConnectedGamepadName());
      readConnectedGamepads();
    };

    // ========================================================
    // GAME CONTROLS: FREE AIM, RIGHT-CLICK WALK, WEAPON SWAP
    // ========================================================

    let isRightMouseDown = false;

    const playLaserSound = (slot = activeSlotRef.current) => {
      try {
        if (!audioCtxRef.current) {
          audioCtxRef.current = new (window.AudioContext || (window as any).webkitAudioContext)();
        }
        const ctx = audioCtxRef.current;
        if (ctx.state === 'suspended') ctx.resume();

        const sounds: Record<number, [OscillatorType, number, number, number]> = {
          1: ['sawtooth', 920, 120, 0.18], 2: ['square', 210, 48, 0.32], 3: ['sawtooth', 120, 32, 0.48], 4: ['triangle', 1700, 110, 0.24],
          5: ['sine', 390, 45, 0.38], 6: ['square', 1250, 260, 0.16], 7: ['sawtooth', 760, 180, 0.11], 8: ['triangle', 240, 38, 0.42]
        };
        const [wave, startHz, endHz, duration] = sounds[slot] || sounds[1];
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = wave;
        osc.frequency.setValueAtTime(startHz, ctx.currentTime);
        osc.frequency.exponentialRampToValueAtTime(endHz, ctx.currentTime + duration);
        gain.gain.setValueAtTime(slot === 3 || slot === 8 ? 0.46 : slot === 2 || slot === 5 ? 0.34 : 0.28, ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + duration);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start();
        osc.stop(ctx.currentTime + duration);

        // Layer a low impact and a short filtered energy burst over each weapon's tone.
        if ([2, 3, 5, 8].includes(slot)) {
          const bass = ctx.createOscillator();
          const bassGain = ctx.createGain();
          bass.type = 'sine';
          bass.frequency.setValueAtTime(slot === 3 || slot === 8 ? 72 : 115, ctx.currentTime);
          bass.frequency.exponentialRampToValueAtTime(28, ctx.currentTime + duration * 0.9);
          bassGain.gain.setValueAtTime(0.3, ctx.currentTime);
          bassGain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + duration);
          bass.connect(bassGain); bassGain.connect(ctx.destination);
          bass.start(); bass.stop(ctx.currentTime + duration);
        }
        const noiseBuffer = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * 0.12), ctx.sampleRate);
        const noiseData = noiseBuffer.getChannelData(0);
        for (let index = 0; index < noiseData.length; index += 1) noiseData[index] = (Math.random() * 2 - 1) * (1 - index / noiseData.length);
        const noise = ctx.createBufferSource();
        const filter = ctx.createBiquadFilter();
        const noiseGain = ctx.createGain();
        noise.buffer = noiseBuffer;
        filter.type = 'lowpass';
        filter.frequency.setValueAtTime(slot === 4 ? 3800 : 1800, ctx.currentTime);
        filter.frequency.exponentialRampToValueAtTime(300, ctx.currentTime + 0.12);
        noiseGain.gain.setValueAtTime([3, 8].includes(slot) ? 0.34 : 0.2, ctx.currentTime);
        noiseGain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.12);
        noise.connect(filter); filter.connect(noiseGain); noiseGain.connect(ctx.destination);
        noise.start(); noise.stop(ctx.currentTime + 0.12);
      } catch (err) {
        // Audio fallback
      }
    };

    const playWeaponSwapSound = () => {
      try {
        if (!audioCtxRef.current) {
          audioCtxRef.current = new (window.AudioContext || (window as any).webkitAudioContext)();
        }
        const ctx = audioCtxRef.current;
        if (ctx.state === 'suspended') ctx.resume();

        const osc = ctx.createOscillator();
        const gain = ctx.createGain();

        osc.type = 'triangle';
        osc.frequency.setValueAtTime(480, ctx.currentTime);
        osc.frequency.exponentialRampToValueAtTime(960, ctx.currentTime + 0.05);

        gain.gain.setValueAtTime(0.18, ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.05);

        osc.connect(gain);
        gain.connect(ctx.destination);

        osc.start();
        osc.stop(ctx.currentTime + 0.05);
      } catch (err) {}
    };

    const slotPlasmaColors: Record<number, number> = {
      1: 0x00f3ff, // Aegis Shield
      2: 0xfacc15, // Golden Node
      3: 0xef4444, // Crimson Blade
      4: 0x06b6d4, // Cyan Rifle Core
      5: 0xa855f7, // Void Orb
      6: 0x10b981, // Emerald Arc
      7: 0xec4899, // Pink Starlight
      8: 0xf97316, // Solar Flare
    };
    const activeShotEffects: Array<{
      group: THREE.Group; distance: number; bornAt: number; flightTime: number; impact: boolean; active: boolean;
      bolt: THREE.Mesh; flash: THREE.Mesh; impactGroup: THREE.Group; beamMaterials: THREE.MeshBasicMaterial[];
      impactMaterials: THREE.MeshBasicMaterial[]; impactLight: THREE.PointLight;
      outerBeam: THREE.Mesh; coreBeam: THREE.Mesh; boltGlow: THREE.Mesh;
    }> = [];
    const beamGeometry = new THREE.CylinderGeometry(1, 1, 1, 8);
    const boltGeometry = new THREE.SphereGeometry(1, 10, 8);
    const impactSphereGeometry = new THREE.SphereGeometry(1, 10, 8);
    const impactRingGeometry = new THREE.TorusGeometry(1, 0.07, 6, 18);
    const shotPoolSize = 18;
    for (let index = 0; index < shotPoolSize; index += 1) {
      const group = new THREE.Group();
      const beamMaterials = [
        new THREE.MeshBasicMaterial({ color: 0x00f3ff, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false }),
        new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false })
      ];
      const outerBeam = new THREE.Mesh(beamGeometry, beamMaterials[0]);
      const coreBeam = new THREE.Mesh(beamGeometry, beamMaterials[1]);
      const bolt = new THREE.Mesh(boltGeometry, new THREE.MeshBasicMaterial({ color: 0xffffff, blending: THREE.AdditiveBlending }));
      const boltGlow = new THREE.Mesh(boltGeometry, new THREE.MeshBasicMaterial({ color: 0x00f3ff, transparent: true, opacity: 0.68, blending: THREE.AdditiveBlending, depthWrite: false }));
      const flash = new THREE.Mesh(boltGeometry, new THREE.MeshBasicMaterial({ color: 0x00f3ff, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false }));
      const impactGroup = new THREE.Group();
      const impactMaterials = [
        new THREE.MeshBasicMaterial({ color: 0x00f3ff, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false }),
        new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false })
      ];
      const impactBall = new THREE.Mesh(impactSphereGeometry, impactMaterials[0]);
      const impactCore = new THREE.Mesh(impactSphereGeometry, impactMaterials[1]);
      const impactRing = new THREE.Mesh(impactRingGeometry, impactMaterials[0]);
      impactRing.rotation.x = Math.PI / 2;
      const impactLight = new THREE.PointLight(0x00f3ff, 0, 12, 2);
      impactGroup.add(impactBall, impactCore, impactRing, impactLight);
      impactGroup.visible = false;
      group.add(outerBeam, coreBeam, bolt, boltGlow, flash, impactGroup);
      group.visible = false;
      scene.add(group);
      activeShotEffects.push({ group, distance: 0, bornAt: 0, flightTime: 0, impact: false, active: false, bolt, flash, impactGroup, beamMaterials, impactMaterials, impactLight, outerBeam, coreBeam, boltGlow });
    }
    const spawnShotEffect = (origin: THREE.Vector3, end: THREE.Vector3, slot: number, impact: boolean) => {
      const color = slotPlasmaColors[slot] || slotPlasmaColors[1];
      const delta = end.clone().sub(origin);
      const distance = THREE.MathUtils.clamp(delta.length(), 1, 180);
      const direction = delta.normalize();
      const effect = activeShotEffects.find(item => !item.active) || activeShotEffects.reduce((oldest, item) => item.bornAt < oldest.bornAt ? item : oldest);
      const group = effect.group;
      effect.active = true;
      group.visible = true;
      group.position.copy(origin);
      group.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), direction);
      const beamRadius = slot === 4 ? 0.042 : slot === 7 ? 0.058 : slot === 3 || slot === 8 ? 0.15 : slot === 2 ? 0.105 : slot === 5 ? 0.12 : 0.08;
      const coreRadius = slot === 4 ? 0.018 : slot === 7 ? 0.026 : slot === 3 || slot === 8 ? 0.052 : 0.03;
      effect.distance = distance;
      effect.bornAt = clock.getElapsedTime();
      effect.impact = impact;
      effect.flightTime = Math.max(0.06, distance / (slot === 4 ? 520 : slot === 3 || slot === 8 ? 78 : slot === 2 || slot === 5 ? 112 : 190));
      effect.beamMaterials[0].color.setHex(color);
      effect.beamMaterials[1].opacity = 1;
      effect.outerBeam.position.y = distance / 2;
      effect.outerBeam.scale.set(beamRadius, distance, beamRadius);
      effect.coreBeam.position.y = distance / 2;
      effect.coreBeam.scale.set(coreRadius, distance, coreRadius);
      effect.bolt.scale.setScalar(slot === 3 || slot === 8 ? 0.18 : 0.11);
      setMaterialColor(effect.boltGlow.material, color);
      effect.boltGlow.scale.setScalar(slot === 3 || slot === 8 ? 0.34 : 0.23);
      setMaterialColor(effect.flash.material, color);
      effect.flash.scale.setScalar(0.2);
      effect.impactGroup.position.y = distance;
      effect.impactGroup.visible = false;
      effect.impactMaterials[0].color.setHex(color);
      effect.impactLight.color.setHex(color);
      effect.impactLight.distance = slot === 3 || slot === 8 ? 20 : 10;
    };
    const fireIntervals: Record<number, number> = { 1: 280, 2: 820, 3: 1100, 4: 1050, 5: 480, 6: 150, 7: 90, 8: 900 };
    let lastShotAt = 0;
    let weaponRecoil = 0;

    const setMaterialColor = (material: THREE.Material | THREE.Material[], color: number) => {
      const materials = Array.isArray(material) ? material : [material];
      materials.forEach(item => {
        if ('color' in item && item.color instanceof THREE.Color) item.color.setHex(color);
      });
    };
    const updateWeaponSlot = (newSlot: number, playSwapSound = true) => {
      activeSlotRef.current = newSlot;
      setActiveWeaponSlot(newSlot);
      setIsScopedWeapon(weaponModelsBySlot.get(newSlot)?.scoped ?? (newSlot === 4 || newSlot === 8));
      try {
        localStorage.setItem(loadoutStorageKey, JSON.stringify({
          cameraMode: cameraModeRef.current,
          weaponSlot: newSlot,
          hudVisible: true
        } satisfies LobbyLoadout));
      } catch {}
      if (playSwapSound) playWeaponSwapSound();

      const col = slotPlasmaColors[newSlot] || 0x00f3ff;
      try {
        slotWeaponParts.clear();
        const weaponModel = weaponModelsBySlot.get(newSlot);
        const isPistol = newSlot === 1 || newSlot === 5;
        const weaponLength = weaponModel?.length ?? (
          newSlot === 4 ? 1.05 :
          newSlot === 8 ? 1.02 :
          newSlot === 3 ? 0.92 :
          newSlot === 7 ? 0.88 :
          newSlot === 2 || newSlot === 6 ? 0.68 : 0.42
        );
        fallbackWeapon.visible = !weaponModel;
        if (weaponModel) {
          slotWeaponParts.add(weaponModel.model.clone(true));
          weaponMuzzleOffset = weaponModel.muzzleOffset;
        } else {
          weaponMuzzleOffset = weaponLength * 0.48;
          fallbackWeapon.scale.setScalar(weaponLength / 1.2);
        }
        firstPersonArms.right.position.copy(
          weaponModel?.primaryGrip ?? new THREE.Vector3(0.045, -0.13, weaponLength * (isPistol ? 0.14 : 0.16))
        );
        firstPersonArms.left.position.copy(
          weaponModel?.supportGrip ?? new THREE.Vector3(
            isPistol ? -0.045 : -0.035,
            -0.13,
            weaponLength * (isPistol ? 0.1 : -0.14)
          )
        );
        const accent = new THREE.MeshStandardMaterial({ color: col, emissive: col, emissiveIntensity: 1.15, metalness: 0.5, roughness: 0.25 });
        const dark = new THREE.MeshStandardMaterial({ color: 0x111923, metalness: 0.75, roughness: 0.32 });
        const addPart = (geometry: THREE.BufferGeometry, material: THREE.Material, x: number, y: number, z: number, rotX = 0) => {
          const part = new THREE.Mesh(geometry, material); part.position.set(x, y, z); part.rotation.x = rotX; slotWeaponParts.add(part); return part;
        };
        if (!weaponModel && newSlot === 2) { [-0.045, 0.045].forEach(x => addPart(new THREE.CylinderGeometry(0.024, 0.032, 0.7, 10), dark, x, 0.02, -0.72, Math.PI / 2)); addPart(new THREE.BoxGeometry(0.24, 0.22, 0.25), accent, 0, -0.18, 0.26); }
        if (!weaponModel && newSlot === 3) { addPart(new THREE.CylinderGeometry(0.11, 0.11, 0.72, 12), dark, 0, 0.11, -0.58, Math.PI / 2); addPart(new THREE.TorusGeometry(0.11, 0.025, 8, 20), accent, 0, 0.11, -0.95, Math.PI / 2); }
        if (!weaponModel && newSlot === 4) { addPart(new THREE.CylinderGeometry(0.018, 0.025, 0.9, 8), dark, 0, 0.01, -0.75, Math.PI / 2); addPart(new THREE.CylinderGeometry(0.035, 0.035, 0.34, 10), accent, 0, 0.21, -0.08, Math.PI / 2); }
        if (!weaponModel && newSlot === 5) { const orb = addPart(new THREE.SphereGeometry(0.16, 16, 12), accent, 0, -0.1, -0.42); orb.scale.set(0.78, 0.78, 1.25); }
        if (!weaponModel && newSlot === 6) { [-1, 1].forEach(side => { const coil = addPart(new THREE.TorusGeometry(0.07, 0.018, 6, 16), accent, side * 0.1, 0, -0.66, Math.PI / 2); coil.scale.set(1, 1, 1.5); }); }
        if (!weaponModel && newSlot === 7) { addPart(new THREE.BoxGeometry(0.09, 0.08, 0.36), accent, 0, 0.11, -0.32); }
        if (!weaponModel && newSlot === 8) { addPart(new THREE.CylinderGeometry(0.15, 0.15, 0.24, 12), dark, 0, -0.17, 0.12, Math.PI / 2); addPart(new THREE.SphereGeometry(0.085, 12, 8), accent, 0, -0.17, 0.12); }
        if (!weaponModel && magCore && magCore.material) {
          (magCore.material as THREE.MeshStandardMaterial).color.setHex(col);
          (magCore.material as THREE.MeshStandardMaterial).emissive.setHex(col);
        }
        if (muzzleLight) {
          muzzleLight.color.setHex(col);
          muzzleLight.position.z = -weaponMuzzleOffset;
        }
        if (!weaponModel) {
          rifleBody.scale.set(newSlot === 2 ? 1.45 : newSlot === 4 ? 0.86 : 1, 1, newSlot === 3 || newSlot === 8 ? 1.32 : 1);
          scopeLens.visible = newSlot === 1 || newSlot === 4 || newSlot === 5;
          magCore.scale.set(newSlot === 2 || newSlot === 8 ? 1.45 : 1, newSlot === 7 ? 0.72 : 1, newSlot === 3 ? 1.65 : 1);
          magCore.material && ((magCore.material as THREE.MeshStandardMaterial).emissiveIntensity = 0.75);
        }
      } catch (e) {}
    };
    updateWeaponSlotRef.current = updateWeaponSlot;
    updateWeaponSlot(activeSlotRef.current, false);
    void loadFoyerWeaponModels().then(models => {
      if (sceneDisposed) return;
      models.forEach(model => weaponModelsBySlot.set(model.slot, model));
      updateWeaponSlot(activeSlotRef.current, false);
      const currentPlayers = useMultiplayerStore.getState().players;
      remoteMeshes.forEach((remote, playerId) => {
        setRemoteWeaponSlot(remote, currentPlayers.get(playerId)?.weaponSlot ?? 1);
      });
    }).catch(error => {
      console.error('[GodotFoyer] Could not load the licensed weapon models; using the local fallback.', error);
    });

    // ========================================================
    // STRICT CANVAS-ONLY INTERACTION & POINTER LOCK ISOLATION
    // ========================================================
    const playerRaycaster = new THREE.Raycaster();
    const findBillboardStory = (pointer: THREE.Vector2) => {
      playerRaycaster.setFromCamera(pointer, camera);
      const interactableHits = playerRaycaster.intersectObjects(
        scene.children.filter(object => object !== playerGroup),
        true
      );
      for (const hit of interactableHits) {
        let target: THREE.Object3D | null = hit.object;
        while (target) {
          const story = target.userData.billboardStory as BillboardStory | undefined;
          if (story) return story;
          target = target.parent;
        }
      }
      return undefined;
    };
    const findGalleryPortal = (pointer: THREE.Vector2) => {
      playerRaycaster.setFromCamera(pointer, camera);
      const hits = playerRaycaster.intersectObjects(scene.children.filter(object => object !== playerGroup), true);
      for (const hit of hits) {
        let target: THREE.Object3D | null = hit.object;
        while (target) {
          if (target.userData.galleryPortal === true) return true;
          target = target.parent;
        }
      }
      return false;
    };
    const fireWeaponAt = (aimPointer: THREE.Vector2) => {
      const now = performance.now();
      const slot = activeSlotRef.current;
      if (now - lastShotAt < (fireIntervals[slot] || 250)) return;
      lastShotAt = now;
      weaponRecoil = Math.max(weaponRecoil, slot === 3 || slot === 8 ? 0.34 : slot === 2 || slot === 5 ? 0.24 : 0.14);
      localCharacter?.playShoot();
      muzzleLight.intensity = 110;
      playLaserSound(slot);

      playerRaycaster.setFromCamera(aimPointer, camera);
      const shotHits = playerRaycaster.intersectObjects(Array.from(remoteMeshes.values(), remote => remote.group), true);
      let hitObject: THREE.Object3D | null = shotHits[0]?.object || null;
      while (hitObject && !hitObject.userData.playerId) hitObject = hitObject.parent;
      const targetId = hitObject?.userData.playerId ? String(hitObject.userData.playerId) : undefined;
      if (targetId) {
        const target = useMultiplayerStore.getState().players.get(targetId);
        if (target?.isAlive && target.health <= ({ 1: 24, 2: 48, 3: 62, 4: 78, 5: 34, 6: 16, 7: 12, 8: 52 }[slot] || 20)) {
          const current = useGameStore.getState().user;
          if (current) useGameStore.getState().updateUser({ stats: { kills: (current.stats?.kills || 0) + 1 } });
        }
      }
      const range = slot === 4 ? 130 : slot === 2 ? 24 : 70;
      const beamEnd = shotHits[0]?.point || camera.position.clone().add(playerRaycaster.ray.direction.clone().multiplyScalar(range));
      weaponGroup.updateMatrixWorld(true);
      const muzzlePosition = weaponGroup.localToWorld(new THREE.Vector3(0, 0, -weaponMuzzleOffset));
      const shotEnd = beamEnd.clone();
      spawnShotEffect(muzzlePosition, shotEnd, slot, shotHits.length > 0);
      useMultiplayerStore.getState().fireWeapon(slot, targetId, {
        origin: { x: muzzlePosition.x, y: muzzlePosition.y, z: muzzlePosition.z },
        end: { x: shotEnd.x, y: shotEnd.y, z: shotEnd.z }, impact: shotHits.length > 0
      });

      window.setTimeout(() => {
        muzzleLight.intensity = 0;
      }, 70);
    };
    const onCanvasMouseDown = (e: MouseEvent) => {
      canvasElement.focus({ preventScroll: true });
      const bounds = canvasElement.getBoundingClientRect();
      const aimPointer = document.pointerLockElement === canvasElement
        ? new THREE.Vector2(0, 0)
        : new THREE.Vector2(((e.clientX - bounds.left) / bounds.width) * 2 - 1, -((e.clientY - bounds.top) / bounds.height) * 2 + 1);
      if (e.button === 0) {
        if (findGalleryPortal(aimPointer)) {
          if (document.pointerLockElement) document.exitPointerLock();
          window.dispatchEvent(new Event('civicverse:open-gallery-channel'));
          return;
        }
        const billboardStory = findBillboardStory(aimPointer);
        if (billboardStory) {
          if (document.pointerLockElement) document.exitPointerLock();
          setSelectedBillboardStory(billboardStory);
          return;
        }
        const hit = playerRaycaster.intersectObjects(
          Array.from(remoteMeshes.values(), remote => remote.group),
          true
        )[0];
        let target: THREE.Object3D | null = hit?.object || null;
        while (target && !target.userData.playerId) target = target.parent;
        const player = target?.userData.playerId
          ? useMultiplayerStore.getState().players.get(String(target.userData.playerId))
          : undefined;
        if (player?.civicId && document.pointerLockElement !== canvasElement) {
          if (document.pointerLockElement) document.exitPointerLock();
          navigate(`/profile/${encodeURIComponent(player.civicId)}`);
          return;
        }
      }

      // Only engage pointer lock if clicking directly on the 3D WebGL Canvas
      if (document.pointerLockElement !== canvasElement) {
        try {
          const pointerLockRequest = canvasElement.requestPointerLock?.();
          void Promise.resolve(pointerLockRequest).catch(error => {
            console.warn('[GodotFoyer] pointer lock request failed', error);
          });
        } catch (error) {
          console.warn('[GodotFoyer] pointer lock request failed', error);
        }
      }

      // Firing on the first canvas click avoids a dead click just to acquire pointer lock.
      if (e.button === 0) fireWeaponAt(aimPointer);

      // Right Click: Hold to Walk Forward
      if (e.button === 2) {
        e.preventDefault();
        isRightMouseDown = true;
      }
    };

    const onWindowMouseUp = (e: MouseEvent) => {
      if (e.button === 2) {
        isRightMouseDown = false;
      }
    };

    const onCanvasContextMenu = (e: MouseEvent) => {
      // Prevent browser context menu only on 3D canvas so right click walks smoothly
      e.preventDefault();
    };

    const onWindowBlur = () => {
      isRightMouseDown = false;
      Object.keys(keys).forEach(k => { keys[k] = false; });
      touchInputRef.current = {
        moveX: 0,
        moveY: 0,
        lookDeltaX: 0,
        lookDeltaY: 0,
        aiming: false,
        firing: false,
        sprinting: false,
        braking: false,
        jumpQueued: false
      };
    };

    // Scroll Wheel: Swap Weapons inside 3D viewport canvas or when locked
    const onCanvasWheel = (e: WheelEvent) => {
      e.preventDefault();
      const dir = e.deltaY > 0 ? 1 : -1;
      const current = activeSlotRef.current;
      let next = current + dir;
      if (next > 8) next = 1;
      if (next < 1) next = 8;
      updateWeaponSlot(next);
    };

    const onPointerLockChange = () => {
      const locked = document.pointerLockElement === canvasElement;
      setIsPointerLocked(locked);
      if (!locked) {
        isRightMouseDown = false;
      }
    };

    canvasElement.addEventListener('mousedown', onCanvasMouseDown);
    canvasElement.addEventListener('pointerdown', onCanvasPointerDown);
    canvasElement.addEventListener('contextmenu', onCanvasContextMenu);
    canvasElement.addEventListener('wheel', onCanvasWheel, { passive: false });

    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('keydown', onKeyDown, true);
    window.addEventListener('keyup', onKeyUp, true);
    window.addEventListener('mouseup', onWindowMouseUp);
    window.addEventListener('blur', onWindowBlur);
    document.addEventListener('pointerlockchange', onPointerLockChange);

    // ========================================================
    // ANIMATION & RENDERING LOOP
    // ========================================================

    const clock = new THREE.Clock();
    let frameId: number;
    let lastMoveBroadcast = 0;
    let fpsSampleStart = 0;
    let fpsSampleFrames = 0;
    let lastResolutionChange = 0;
    let lastFrameTime = 0;
    let lastAimingHud = false;
    let aimBlend = 0;
    let previousGamepadButtons: boolean[] = [];
    const targetFrameDuration = 1000 / 60;
    const moveDir = new THREE.Vector3();
    const desiredVelocity = new THREE.Vector3();
    const vehicleForward = new THREE.Vector3(0, 0, -1);
    const cockpitOffset = new THREE.Vector3();
    const worldUp = new THREE.Vector3(0, 1, 0);
    const movementRotation = new THREE.Quaternion();
    const cameraEuler = new THREE.Euler(0, 0, 0, 'YXZ');
    const centerAim = new THREE.Vector2(0, 0);
    let activeQuality = initialQuality;
    let activeEnvironment = getMidwestEnvironment();
    let lastEnvironmentUpdate = Number.NEGATIVE_INFINITY;
    const nightSkyColor = new THREE.Color(0x07111f);
    const daySkyColor = new THREE.Color(0x91bbd8);
    const twilightSkyColor = new THREE.Color(0xe2b58b);
    const overcastSkyColor = new THREE.Color(0x727d89);
    const nightLightColor = new THREE.Color(0x8eaedc);
    const dayLightColor = new THREE.Color(0xfff0d7);
    const nightAmbientColor = new THREE.Color(0x29384a);
    const dayAmbientColor = new THREE.Color(0x7d8790);
    const skyColor = new THREE.Color();
    const applyEnvironmentLighting = (environment: MidwestEnvironment) => {
      const sunAngle = ((environment.hour - 12) / 12) * Math.PI;
      const sunHeight = Math.max(0, Math.sin(((environment.hour - 6) / 12) * Math.PI));
      dayNightLight.position.set(
        Math.cos(sunAngle) * 230,
        18 + sunHeight * 220,
        Math.sin(sunAngle) * 230
      );
      dayNightLight.color.lerpColors(nightLightColor, dayLightColor, environment.daylight);
      dayNightLight.intensity =
        (0.25 + environment.daylight * 3.6) * (1 - environment.cloudCover * 0.2);
      dayNightLight.castShadow = activeQuality !== 'low' && environment.daylight > 0.14;

      hemisphereLight.color.lerpColors(nightLightColor, daySkyColor, environment.daylight);
      hemisphereLight.groundColor.lerpColors(nightAmbientColor, dayAmbientColor, environment.daylight);
      hemisphereLight.intensity = 1.05 + environment.daylight * 0.95;
      ambientLight.color.lerpColors(nightAmbientColor, dayAmbientColor, environment.daylight);
      ambientLight.intensity = 0.72 + environment.daylight * 0.72;
      cyanAmbient.intensity = 0.08 + (1 - environment.daylight) * 0.24;
      playerFillLight.intensity = 2.0 + (1 - environment.daylight) * 12;

      skyColor.copy(nightSkyColor).lerp(daySkyColor, environment.daylight);
      skyColor.lerp(twilightSkyColor, environment.twilight * 0.52);
      skyColor.lerp(overcastSkyColor, environment.cloudCover * 0.42);
      if (environment.weather === 'thunderstorm') skyColor.multiplyScalar(0.78);
      if (scene.background instanceof THREE.Color) scene.background.copy(skyColor);
      sceneFog.color.copy(skyColor).lerp(overcastSkyColor, 0.12);

      const fogMultiplier =
        environment.weather === 'fog' ? 3.2 :
        environment.weather === 'thunderstorm' ? 2.0 :
        environment.weather === 'rain' || environment.weather === 'snow' ? 1.55 :
        environment.weather === 'overcast' ? 1.25 : 1;
      sceneFog.density = GRAPHICS_PRESETS[activeQuality].fogDensity * fogMultiplier;
      renderer.toneMappingExposure = 1.04 + environment.daylight * 0.16;
    };
    applyEnvironmentLighting(activeEnvironment);
    renderScaleRef.current = renderer.getPixelRatio();

    let animate: (timestamp?: number) => void;
    let isRenderLoopActive = !document.hidden;
    const onVisibilityChange = () => {
      isRenderLoopActive = !document.hidden;
      if (isRenderLoopActive) {
        clock.getDelta();
        lastFrameTime = performance.now();
        frameId = requestAnimationFrame(animate);
      } else {
        cancelAnimationFrame(frameId);
      }
    };
    document.addEventListener('visibilitychange', onVisibilityChange);

    animate = (timestamp = performance.now()) => {
      if (!isRenderLoopActive) return;
      frameId = requestAnimationFrame(animate);
      if (timestamp - lastFrameTime < targetFrameDuration - 0.25) return;
      lastFrameTime = timestamp;
      try {
        const delta = clock.getDelta();
        const elapsed = clock.getElapsedTime();
        if (elapsed - lastEnvironmentUpdate >= 0.5) {
          activeEnvironment = getMidwestEnvironment();
          applyEnvironmentLighting(activeEnvironment);
          setEnvironmentDisplay(previous =>
            previous.timeLabel === activeEnvironment.timeLabel &&
            previous.weather === activeEnvironment.weather &&
            previous.temperatureC === activeEnvironment.temperatureC &&
            previous.season === activeEnvironment.season
              ? previous
              : activeEnvironment
          );
          lastEnvironmentUpdate = elapsed;
        }
        if (!galleryArtworksLoaded && elapsed - lastGalleryProximityCheck > 1) {
          lastGalleryProximityCheck = elapsed;
          const { x, z } = cityAnimationHandles.galleryInterior;
          if (Math.hypot(playerGroup.position.x - x, playerGroup.position.z - z) < 70) {
            void refreshGalleryArtworks();
          }
        }
        const connectedGamepads = readConnectedGamepads();
        const gamepad = connectedGamepads ? mergeGamepadInputs(connectedGamepads) : undefined;
        const leftStick = getGamepadMoveStick(gamepad);
        const rightStick = normalizeGamepadStick(gamepad?.axes[2], gamepad?.axes[3], 0.12);
        const gamepadButton = (index: number) => gamepad?.buttons[index];
        const isGamepadButtonDown = (index: number) => {
          const button = gamepadButton(index);
          return Boolean(button?.pressed || (button?.value || 0) > 0.45);
        };
        const gamepadButtonJustPressed = (index: number) =>
          isGamepadButtonDown(index) && !previousGamepadButtons[index];
        const touchInput = touchInputRef.current;
        const gamepadAim = (gamepadButton(6)?.value || 0) > 0.25;
        const gamepadFire = (gamepadButton(7)?.value || 0) > 0.25;
        const isAiming = touchInput.aiming || gamepadAim;
        const isFiring = touchInput.firing || gamepadFire;
        const isScopedAiming = cameraModeRef.current === '1ST' &&
          isAiming && (activeSlotRef.current === 4 || activeSlotRef.current === 8);
        aimBlend = THREE.MathUtils.lerp(aimBlend, isAiming ? 1 : 0, Math.min(1, 12 * delta));

        if (touchInput.lookDeltaX !== 0 || touchInput.lookDeltaY !== 0) {
          yaw -= touchInput.lookDeltaX * 0.0022;
          const pitchDirection = cameraModeRef.current === '3RD' ? 1 : -1;
          pitch += touchInput.lookDeltaY * 0.0022 * pitchDirection;
          pitch = Math.max(-1.48, Math.min(1.48, pitch));
          touchInput.lookDeltaX = 0;
          touchInput.lookDeltaY = 0;
        }
        if (rightStick.x !== 0 || rightStick.y !== 0) {
          yaw -= rightStick.x * 2.6 * delta;
          const pitchDirection = cameraModeRef.current === '3RD' ? 1 : -1;
          pitch += rightStick.y * 2.2 * delta * pitchDirection;
          pitch = Math.max(-1.48, Math.min(1.48, pitch));
        }

        if (isAiming !== lastAimingHud) {
          lastAimingHud = isAiming;
          setIsAimingHud(isAiming);
        }
        const targetFov = isAiming
          ? cameraModeRef.current === '1ST' && (activeSlotRef.current === 4 || activeSlotRef.current === 8) ? 14 : 44
          : 70;
        const nextFov = THREE.MathUtils.lerp(camera.fov, targetFov, Math.min(1, 9 * delta));
        if (Math.abs(nextFov - camera.fov) > 0.01) {
          camera.fov = nextFov;
          camera.updateProjectionMatrix();
        }

        if (touchInput.jumpQueued || gamepadButtonJustPressed(0)) {
          if (!activeVehicle && !isJumping) {
            isJumping = true;
            jumpVelocity = 8.5;
          }
          touchInput.jumpQueued = false;
        }
        if (gamepadButtonJustPressed(2)) {
          window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyE' }));
        }
        if (gamepadButtonJustPressed(3)) {
          const next = cameraModeRef.current === '3RD' ? '1ST' : '3RD';
          cameraModeRef.current = next;
          setCameraMode(next);
        }
        if (gamepadButtonJustPressed(4)) {
          updateWeaponSlot(activeSlotRef.current === 1 ? 8 : activeSlotRef.current - 1);
        } else if (gamepadButtonJustPressed(5)) {
          updateWeaponSlot(activeSlotRef.current === 8 ? 1 : activeSlotRef.current + 1);
        }
        if (gamepadButtonJustPressed(11)) {
          pitch = 0;
        }
        if (gamepadButtonJustPressed(9)) {
          window.dispatchEvent(new CustomEvent('civicverse:toggle-controls'));
        }
        previousGamepadButtons = gamepad?.buttons.map(button => Boolean(button.pressed || button.value > 0.45)) || [];

        for (let index = activeShotEffects.length - 1; index >= 0; index -= 1) {
          const effect = activeShotEffects[index];
          if (!effect.active) continue;
          const age = elapsed - effect.bornAt;
          const travel = THREE.MathUtils.clamp(age / effect.flightTime, 0, 1);
          effect.bolt.position.y = effect.distance * travel;
          effect.flash.scale.setScalar(1 + Math.max(0, 1 - age / 0.1) * 2.2);
          const beamFade = age <= effect.flightTime ? 1 : Math.max(0, 1 - (age - effect.flightTime) / 0.22);
          effect.beamMaterials[0].opacity = beamFade * 0.92;
          effect.beamMaterials[1].opacity = beamFade;
          if (travel >= 1 && effect.impact) {
            const impactAge = age - effect.flightTime;
            effect.impactGroup.visible = true;
            const burst = Math.min(1, impactAge / 0.28);
            const ball = effect.impactGroup.children[0] as THREE.Mesh;
            const core = effect.impactGroup.children[1] as THREE.Mesh;
            const ring = effect.impactGroup.children[2] as THREE.Mesh;
            ball.scale.setScalar(0.25 + burst * 2.1);
            core.scale.setScalar(1 + burst * 2.4);
            ring.scale.setScalar(0.45 + burst * 1.8);
            effect.impactMaterials[0].opacity = Math.max(0, 0.78 * (1 - burst));
            effect.impactMaterials[1].opacity = Math.max(0, 1 - burst);
            effect.impactLight.intensity = Math.max(0, 10 * (1 - burst));
          }
          if (age > effect.flightTime + 0.32) {
            effect.active = false;
            effect.group.visible = false;
            effect.impactGroup.visible = false;
          }
        }
        fpsSampleFrames += 1;
        if (elapsed - fpsSampleStart >= 1) {
          const sampleDuration = elapsed - fpsSampleStart;
          const measuredFps = fpsSampleFrames / sampleDuration;
          const maximumScale = Math.min(window.devicePixelRatio, pixelCapRef.current);
          const minimumScale = Math.min(maximumScale, minPixelRatioRef.current);
          const currentScale = renderScaleRef.current;
          let nextScale = currentScale;
          setPerformanceFps(Math.round(measuredFps));
          if (measuredFps < 57 && currentScale > minimumScale) {
            nextScale = Math.max(minimumScale, currentScale - 0.1);
          } else if (measuredFps >= 59 && elapsed - lastResolutionChange >= 8) {
            nextScale = Math.min(maximumScale, currentScale + 0.05);
          }

          if (nextScale !== currentScale) {
            renderScaleRef.current = nextScale;
            setRenderScale(nextScale);
            lastResolutionChange = elapsed;
            const width = containerRef.current!.clientWidth;
            const height = containerRef.current!.clientHeight;
            renderer.setPixelRatio(nextScale);
            renderer.setSize(width, height);
            composer.setPixelRatio(nextScale);
            composer.setSize(width, height);
            smaaPass.setSize(width * nextScale, height * nextScale);
          }

          fpsSampleStart = elapsed;
          fpsSampleFrames = 0;
        }
        updateCityAnimation(cityAnimationHandles, elapsed, playerGroup.position, delta, activeEnvironment);
        // 2. Pedestrian movement and vehicle controls
        const keyboardMove = getKeyboardMoveStick(keys);
        const moveX = THREE.MathUtils.clamp(
          keyboardMove.x + touchInput.moveX + leftStick.x,
          -1,
          1
        );
        const moveY = THREE.MathUtils.clamp(
          keyboardMove.y + touchInput.moveY + leftStick.y,
          -1,
          1
        );
        moveDir.set(moveX, 0, THREE.MathUtils.clamp(moveY - Number(isRightMouseDown && !activeVehicle), -1, 1));
        const forwardPressed = moveY < -0.15;
        const reversePressed = moveY > 0.15;
        let isMoving = moveDir.length() > 0;

        if (activeVehicle) {
          const steering = -moveX;
          const handbrake = keys['Space'] || touchInput.braking || isGamepadButtonDown(1);
          const boosting = keys['ShiftLeft'] || keys['ShiftRight'] || touchInput.sprinting || isGamepadButtonDown(10);
          const damagedSpeedFactor = 1 - activeVehicle.damage * 0.0035;
          const maxSpeed = activeVehicle.maxSpeed * damagedSpeedFactor * (boosting ? 1.18 : 1);
          if (steering !== 0 && Math.abs(vehicleSpeed) > 0.05) {
            const speedFactor = THREE.MathUtils.clamp(
              Math.abs(vehicleSpeed) / Math.max(activeVehicle.maxSpeed, 1),
              0.18,
              1
            );
            activeVehicle.group.rotation.y += steering * activeVehicle.steeringRate *
              speedFactor * delta * Math.sign(vehicleSpeed);
          }
          if (forwardPressed) {
            if (vehicleSpeed < 0) {
              vehicleSpeed = Math.min(0, vehicleSpeed + activeVehicle.brakeForce * delta);
            } else {
              vehicleSpeed = Math.min(maxSpeed, vehicleSpeed + activeVehicle.acceleration * (boosting ? 1.35 : 1) * delta);
            }
          } else if (reversePressed) {
            if (vehicleSpeed > 0) {
              vehicleSpeed = Math.max(0, vehicleSpeed - activeVehicle.brakeForce * delta);
            } else {
              vehicleSpeed = Math.max(-activeVehicle.maxReverseSpeed, vehicleSpeed - activeVehicle.acceleration * 0.65 * delta);
            }
          } else {
            vehicleSpeed *= Math.exp(-activeVehicle.coastDrag * delta);
          }
          if (handbrake) vehicleSpeed *= Math.exp(-8 * delta);

          vehicleForward.set(0, 0, -1).applyAxisAngle(worldUp, activeVehicle.group.rotation.y);
          const nextX = activeVehicle.group.position.x + vehicleForward.x * vehicleSpeed * delta;
          const nextZ = activeVehicle.group.position.z + vehicleForward.z * vehicleSpeed * delta;
          if (canOccupy(nextX, nextZ, activeVehicle.collisionRadius, activeVehicle)) {
            const wheelRadius = activeVehicle.wheelRadius;
            activeVehicle.group.position.set(
              nextX,
              Math.max(roadSurfaceHeight, getGroundHeight(nextX, nextZ)),
              nextZ
            );
            activeVehicle.wheels.forEach(wheel => {
              wheel.rotation.x += vehicleSpeed * delta / wheelRadius;
            });
          } else {
            const impactSpeed = Math.abs(vehicleSpeed);
            if (impactSpeed > 3 && elapsed - lastVehicleImpactAt > 0.35) {
              activeVehicle.applyDamage(Math.min(25, (impactSpeed - 2) * 0.8));
              lastVehicleImpactAt = elapsed;
            }
            vehicleSpeed = impactSpeed > 6 ? -Math.sign(vehicleSpeed) * impactSpeed * 0.12 : 0;
          }
          playerGroup.position.copy(activeVehicle.group.position);
          playerGroup.rotation.y = activeVehicle.group.rotation.y;
          yaw = activeVehicle.group.rotation.y;
          velocity.set(0, 0, 0);
          isMoving = Math.abs(vehicleSpeed) > 0.2;
        } else {
          const isRunning = keys['ShiftLeft'] || keys['ShiftRight'] || touchInput.sprinting || isGamepadButtonDown(10);
          const targetSpeed = isRunning ? 14 : 8;
          desiredVelocity.set(0, 0, 0);
          if (moveDir.length() > 0) {
            moveDir.normalize();
            movementRotation.setFromAxisAngle(worldUp, yaw);
            moveDir.applyQuaternion(movementRotation);
            desiredVelocity.copy(moveDir).multiplyScalar(targetSpeed);
          }
          velocity.lerp(desiredVelocity, Math.min(1, 10 * delta));

          if (isJumping) {
            playerGroup.position.y += jumpVelocity * delta;
            jumpVelocity -= 22 * delta;
          }

          const currentX = playerGroup.position.x;
          const currentZ = playerGroup.position.z;
          const intendedX = desiredVelocity.x * delta;
          const intendedZ = desiredVelocity.z * delta;
          const nextX = playerGroup.position.x + velocity.x * delta;
          const nextZ = playerGroup.position.z + velocity.z * delta;
          if (canOccupy(nextX, nextZ, pedestrianCollisionRadius)) {
            playerGroup.position.x = nextX;
            playerGroup.position.z = nextZ;
          } else {
            if (canOccupy(nextX, playerGroup.position.z, pedestrianCollisionRadius)) {
              playerGroup.position.x = nextX;
            } else {
              velocity.x = 0;
            }
            if (canOccupy(playerGroup.position.x, nextZ, pedestrianCollisionRadius)) {
              playerGroup.position.z = nextZ;
            } else {
              velocity.z = 0;
            }
            if (
              Math.abs(playerGroup.position.x - currentX) < 0.0001 &&
              Math.abs(playerGroup.position.z - currentZ) < 0.0001 &&
              Math.hypot(intendedX, intendedZ) > 0
            ) {
              const heading = Math.atan2(intendedZ, intendedX);
              const stepLength = Math.hypot(intendedX, intendedZ);
              for (const offset of [-Math.PI / 4, Math.PI / 4, -Math.PI / 2, Math.PI / 2]) {
                const candidateX = currentX + Math.cos(heading + offset) * stepLength;
                const candidateZ = currentZ + Math.sin(heading + offset) * stepLength;
                if (canOccupy(candidateX, candidateZ, pedestrianCollisionRadius)) {
                  playerGroup.position.x = candidateX;
                  playerGroup.position.z = candidateZ;
                  velocity.set((candidateX - currentX) / delta, 0, (candidateZ - currentZ) / delta);
                  break;
                }
              }
            }
            if (!canOccupy(playerGroup.position.x, playerGroup.position.z, pedestrianCollisionRadius)) {
              const recovery = findNearestWalkablePosition(playerGroup.position.x, playerGroup.position.z);
              if (recovery) {
                playerGroup.position.x = recovery.x;
                playerGroup.position.z = recovery.z;
                velocity.set(0, 0, 0);
              }
            }
          }

          const groundHeight = getGroundHeight(playerGroup.position.x, playerGroup.position.z);
          if (playerGroup.position.y <= groundHeight) {
            playerGroup.position.y = groundHeight;
            isJumping = false;
            jumpVelocity = 0;
          }
          isMoving = velocity.lengthSq() > 0.16;
        }
        localCharacter?.setMoving(isMoving);
        localCharacter?.update(delta);

        // Hide local character mesh & nametag in 1st person mode so it doesn't block camera
        const isFirstPerson = cameraModeRef.current === '1ST';
        localCharacterMesh.visible = !isFirstPerson;
        localNametag.visible = !isFirstPerson;

        // Broadcast local position to peers (~25Hz)
        const nowMs = performance.now();
        if (nowMs - lastMoveBroadcast > 40) {
          useMultiplayerStore.getState().updatePosition(
            { x: playerGroup.position.x, y: playerGroup.position.y, z: playerGroup.position.z },
            { x: 0, y: playerGroup.rotation.y, z: 0 },
            isMoving,
            activeSlotRef.current
          );
          lastMoveBroadcast = nowMs;
        }

        // Synchronize remote multiplayer players in 3D scene
        const remotePlayers = useMultiplayerStore.getState().players;
        const now = Date.now();
        if (now - lastNearbyMessageRefresh >= 250) {
          latestNearbyMessages.clear();
          useMultiplayerStore.getState().chatHistory.forEach(message => {
            if (!message.proximity || !message.sentAt || now - message.sentAt > 4500 || now < message.sentAt) return;
            const previous = latestNearbyMessages.get(message.playerId);
            if (!previous || (previous.sentAt || 0) < message.sentAt) {
              latestNearbyMessages.set(message.playerId, message);
            }
          });
          lastNearbyMessageRefresh = now;
        }
        const localPlayerId = useMultiplayerStore.getState().localPlayerId;
        const localMessage = latestNearbyMessages.get(localPlayerId);
        if (localMessage) {
          if (localChatBubble.messageId !== localMessage.id) {
            disposeChatBubble(localChatBubble);
            localChatBubble.sprite = createChatBubble(localMessage.text);
            localChatBubble.messageId = localMessage.id;
            playerGroup.add(localChatBubble.sprite);
          }
          localChatBubble.sprite.visible = cameraModeRef.current !== '1ST';
        } else if (localChatBubble.messageId) {
          disposeChatBubble(localChatBubble);
          localChatBubble.messageId = '';
        }
        const activeRemoteIds = new Set<string>();

        remotePlayers.forEach((p, pId) => {
          activeRemoteIds.add(pId);
          let remoteObj = remoteMeshes.get(pId);

          if (!remoteObj) {
            const grp = new THREE.Group();
            grp.userData.playerId = pId;
            const m = new THREE.Group();
            m.rotation.y = Math.PI;
            grp.add(m);
            const remoteWeaponParts = makeRemoteWeapon();
            grp.add(remoteWeaponParts.weapon);

            const tag = createPlayerNametag(p.username || `Citizen_${pId.slice(0, 6)}`, '#a855f7');
            grp.add(tag);

            grp.position.set(p.position.x, p.position.y, p.position.z);
            grp.rotation.y = p.rotation.y;
            scene.add(grp);

            remoteObj = {
              group: grp,
              mesh: m,
              weapon: remoteWeaponParts.weapon,
              weaponModel: remoteWeaponParts.weaponModel,
              muzzle: remoteWeaponParts.muzzle,
              weaponSlot: 0,
              weaponGrip: fallbackWeaponGrip.clone(),
              character: null,
              lastShotAt: 0,
              nametag: tag,
              characterConfig: p.character,
              username: p.username,
              targetPos: new THREE.Vector3(p.position.x, p.position.y, p.position.z),
              targetRotY: p.rotation.y,
              isMoving: !!p.isMoving
            };
            remoteMeshes.set(pId, remoteObj);
            setRemoteWeaponSlot(remoteObj, p.weaponSlot ?? 1);
            attachRemoteCharacter(pId, remoteObj, p.character);
          } else {
            if (!areCharacterConfigsEqual(remoteObj.characterConfig, p.character)) {
              remoteObj.character?.dispose();
              remoteObj.character = null;
              remoteObj.characterConfig = p.character;
              attachRemoteCharacter(pId, remoteObj, p.character);
            }

            if (remoteObj.username !== p.username) {
              remoteObj.group.remove(remoteObj.nametag);
              const newTag = createPlayerNametag(p.username || `Citizen_${pId.slice(0, 6)}`, '#a855f7');
              remoteObj.group.add(newTag);
              remoteObj.nametag = newTag;
              remoteObj.username = p.username;
            }

            remoteObj.targetPos.set(p.position.x, p.position.y, p.position.z);
            remoteObj.targetRotY = p.rotation.y;
            remoteObj.isMoving = !!p.isMoving;

            const selectedWeaponSlot = p.weaponSlot ?? 1;
            if (remoteObj.weaponSlot !== selectedWeaponSlot) {
              setRemoteWeaponSlot(remoteObj, selectedWeaponSlot);
            }
            const slotColor = slotPlasmaColors[selectedWeaponSlot] || slotPlasmaColors[1];
            remoteObj.muzzle.color.setHex(slotColor);
            if (p.weaponShot && p.weaponShot.firedAt !== remoteObj.lastShotAt && Date.now() - p.weaponShot.firedAt < 1000) {
              remoteObj.lastShotAt = p.weaponShot.firedAt;
              remoteObj.character?.playShoot();
              remoteObj.muzzle.intensity = 16;
              const firingMuzzle = remoteObj.muzzle;
              const shotOrigin = new THREE.Vector3(p.weaponShot.origin.x, p.weaponShot.origin.y, p.weaponShot.origin.z);
              const shotEnd = new THREE.Vector3(p.weaponShot.end.x, p.weaponShot.end.y, p.weaponShot.end.z);
              spawnShotEffect(shotOrigin, shotEnd, p.weaponShot.slot, p.weaponShot.impact);
              playLaserSound(p.weaponShot.slot);
              window.setTimeout(() => { firingMuzzle.intensity = 0; }, 110);
            } else if (p.weaponFiredAt && p.weaponFiredAt !== remoteObj.lastShotAt && Date.now() - p.weaponFiredAt < 500) {
              remoteObj.lastShotAt = p.weaponFiredAt;
              remoteObj.character?.playShoot();
              remoteObj.muzzle.intensity = 12;
              const firingMuzzle = remoteObj.muzzle;
              window.setTimeout(() => { firingMuzzle.intensity = 0; }, 100);
            }

            remoteObj.group.position.lerp(remoteObj.targetPos, Math.min(1, 20 * delta));
            remoteObj.group.rotation.y = THREE.MathUtils.lerp(remoteObj.group.rotation.y, remoteObj.targetRotY, Math.min(1, 18 * delta));
            remoteObj.group.position.y = THREE.MathUtils.lerp(remoteObj.group.position.y, remoteObj.targetPos.y, 0.1);
            remoteObj.character?.setMoving(remoteObj.isMoving);
            remoteObj.character?.update(delta);
            if (remoteObj.character) {
              syncWeaponToCharacter(
                remoteObj.weapon,
                remoteObj.character,
                remoteObj.group,
                0,
                remoteObj.weaponGrip
              );
            } else {
              remoteObj.weapon.position.set(0.4, 1.3, -0.4);
              remoteObj.weapon.rotation.set(0, 0, 0);
            }
          }
        });

        latestNearbyMessages.forEach((message, playerId) => {
          if (playerId === localPlayerId) return;
          const remoteObj = remoteMeshes.get(playerId);
          if (!remoteObj) return;
          if (remoteObj.bubbleMessageId !== message.id) {
            disposeChatBubble(remoteObj.bubble ? { sprite: remoteObj.bubble, messageId: remoteObj.bubbleMessageId || '' } : undefined);
            remoteObj.bubble = createChatBubble(message.text);
            remoteObj.bubbleMessageId = message.id;
            remoteObj.group.add(remoteObj.bubble);
            remoteChatBubbles.set(playerId, { sprite: remoteObj.bubble, messageId: message.id });
          }
        });

        // Clean up disconnected players
        remoteMeshes.forEach((remoteObj, pId) => {
          if (!activeRemoteIds.has(pId)) {
            disposeChatBubble(remoteChatBubbles.get(pId));
            remoteChatBubbles.delete(pId);
            remoteObj.character?.dispose();
            scene.remove(remoteObj.group);
            remoteMeshes.delete(pId);
          }
        });
        remoteChatBubbles.forEach((bubble, playerId) => {
          if (!latestNearbyMessages.has(playerId)) {
            disposeChatBubble(bubble);
            remoteChatBubbles.delete(playerId);
            const remoteObj = remoteMeshes.get(playerId);
            if (remoteObj) {
              remoteObj.bubble = undefined;
              remoteObj.bubbleMessageId = undefined;
            }
          }
        });

        // Weapon recoil smoothing
        weaponGroup.position.z = THREE.MathUtils.lerp(weaponGroup.position.z, -0.4, 0.08);
        weaponGroup.rotation.x = THREE.MathUtils.lerp(weaponGroup.rotation.x, 0, 0.08);

        // The character model faces local -Z; keep it aligned with camera-forward movement.
        const desiredYaw = yaw;
        playerGroup.rotation.y = THREE.MathUtils.lerp(playerGroup.rotation.y, desiredYaw, 0.14);

        // 3. CAMERA MODES & 360° PITCH/YAW POSITIONING
        if (cameraModeRef.current === '1ST') {
          if (activeVehicle) {
            cockpitOffset.set(0, 0, activeVehicle.cockpitOffsetZ)
              .applyAxisAngle(worldUp, activeVehicle.group.rotation.y);
          } else {
            cockpitOffset.set(0, 0, 0);
          }
          camera.position.set(
            playerGroup.position.x + cockpitOffset.x,
            playerGroup.position.y + (activeVehicle ? activeVehicle.cockpitHeight : 2.45),
            playerGroup.position.z + cockpitOffset.z
          );
          // Use quaternion from Euler to avoid gimbal issues
          camera.quaternion.setFromEuler(cameraEuler.set(pitch, yaw, 0, 'YXZ'));

          // Position weapon in front of 1ST person view (follow camera)
          weaponGroup.visible = !activeVehicle && !isScopedAiming;
          firstPersonArms.root.visible = !activeVehicle && !isScopedAiming;
          if (!activeVehicle) {
            weaponRecoil = THREE.MathUtils.lerp(weaponRecoil, 0, Math.min(1, 12 * delta));
            const weaponBob = isMoving && !isAiming ? Math.sin(elapsed * 10) * 0.012 : 0;
            const weaponSway = isMoving && !isAiming ? Math.sin(elapsed * 5) * 0.012 : 0;
            weaponGroup.position.set(
              THREE.MathUtils.lerp(0.22, 0, aimBlend) + weaponSway,
              THREE.MathUtils.lerp(1.93, 2.18, aimBlend) + weaponBob,
              THREE.MathUtils.lerp(-0.76, -0.78, aimBlend) + weaponRecoil
            );
            weaponGroup.rotation.set(
              pitch - weaponRecoil * 0.4,
              0,
              isMoving && !isAiming ? Math.cos(elapsed * 5) * 0.008 : 0
            );
            const armSway = isMoving && !isAiming ? Math.sin(elapsed * 10) * 0.025 : 0;
            firstPersonArms.left.rotation.x = armSway;
            firstPersonArms.right.rotation.x = armSway * 0.45;
          }
        } else {
          weaponGroup.visible = true;
          firstPersonArms.root.visible = false;
          const camDistance = activeVehicle ? 9 : 3.8;
          const camX = playerGroup.position.x + Math.sin(yaw) * Math.cos(pitch) * camDistance;
          const camY = playerGroup.position.y + (activeVehicle ? 3.4 : 2.15) + Math.sin(pitch) * camDistance;
          const camZ = playerGroup.position.z + Math.cos(yaw) * Math.cos(pitch) * camDistance;

          camera.position.set(camX, Math.max(0.5, camY), camZ);
          camera.lookAt(
            playerGroup.position.x,
            playerGroup.position.y + (activeVehicle ? 1.2 : 1.35),
            playerGroup.position.z
          );

          // Use the character rig's authored weapon socket for a natural two-handed pose.
          weaponRecoil = THREE.MathUtils.lerp(weaponRecoil, 0, Math.min(1, 12 * delta));
          if (localCharacter) {
            const weaponModel = weaponModelsBySlot.get(activeSlotRef.current);
            syncWeaponToCharacter(
              weaponGroup,
              localCharacter,
              playerGroup,
              pitch,
              weaponModel?.primaryGrip ?? fallbackWeaponGrip
            );
            weaponGroup.position.add(
              new THREE.Vector3(0, 0, weaponRecoil).applyQuaternion(weaponGroup.quaternion)
            );
          } else {
            weaponGroup.position.set(0.4, 1.3, -0.4 + weaponRecoil);
            weaponGroup.rotation.set(pitch, 0, 0);
          }
        }

        if (isFiring) fireWeaponAt(centerAim);

        if (bloomPass.enabled || smaaPass.enabled) composer.render();
        else renderer.render(scene, camera);
      } catch (err) {
        console.error('[GodotFoyer] render loop error', err)
        showFallback('Renderer failed — see console for details')
        setupError = true
        cancelAnimationFrame(frameId)
      }
    };

    animate();

    // WebGL context lost handling
    const onContextLost = (e: Event) => {
      e.preventDefault()
      console.error('[GodotFoyer] WebGL context lost')
      showFallback('WebGL context lost — reload the page')
      setupError = true
    }
    renderer.domElement.addEventListener('webglcontextlost', onContextLost as EventListener)

    const handleResize = () => {
      if (!containerRef.current) return;
      camera.aspect = containerRef.current.clientWidth / containerRef.current.clientHeight;
      camera.updateProjectionMatrix();
      renderer.setSize(containerRef.current.clientWidth, containerRef.current.clientHeight);
      try { composer.setSize(containerRef.current.clientWidth, containerRef.current.clientHeight); } catch {}
      try { composer.setPixelRatio(renderer.getPixelRatio()); } catch {}
      try {
        const pr2 = renderer.getPixelRatio();
        (smaaPass as any).setSize(containerRef.current.clientWidth * pr2, containerRef.current.clientHeight * pr2);
      } catch {}
    };
    window.addEventListener('resize', handleResize);

    return () => {
      sceneDisposed = true;
      if (updateWeaponSlotRef.current === updateWeaponSlot) updateWeaponSlotRef.current = null;
      window.removeEventListener('civicverse:graphics-quality-change', onGraphicsQualityChange);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('billboard_broadcast_changed', handleBillboardBroadcast);
      window.removeEventListener('civicverse_videos_changed', handleBillboardBroadcast);
      window.removeEventListener('civicverse:gallery-artworks-updated', handleGalleryArtworksChanged);
      if (civicWatchMediaTimer !== undefined) window.clearInterval(civicWatchMediaTimer);
      if (galleryArtworkRefreshTimer !== undefined) window.clearInterval(galleryArtworkRefreshTimer);
      if (billboardRotationTimer !== undefined) window.clearInterval(billboardRotationTimer);
      cancelAnimationFrame(frameId);
      canvasElement.removeEventListener('mousedown', onCanvasMouseDown);
      canvasElement.removeEventListener('pointerdown', onCanvasPointerDown);
      canvasElement.removeEventListener('contextmenu', onCanvasContextMenu);
      canvasElement.removeEventListener('wheel', onCanvasWheel);

      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('keydown', onKeyDown, true);
      window.removeEventListener('keyup', onKeyUp, true);
      window.removeEventListener('mouseup', onWindowMouseUp);
      window.removeEventListener('blur', onWindowBlur);
      window.removeEventListener('resize', handleResize);
      document.removeEventListener('pointerlockchange', onPointerLockChange);
      touchInputRef.current.aiming = false;
      touchInputRef.current.firing = false;
      touchInputRef.current.sprinting = false;
      touchInputRef.current.braking = false;
      touchInputRef.current.moveX = 0;
      touchInputRef.current.moveY = 0;
      if (document.pointerLockElement === canvasElement) {
        try { document.exitPointerLock(); } catch {}
      }
      try {
        renderer.domElement.removeEventListener('webglcontextlost', onContextLost as EventListener)
      } catch {}
      disposeChatBubble(localChatBubble);
      remoteChatBubbles.forEach(disposeChatBubble);
      remoteChatBubbles.clear();
      localCharacter?.dispose();
      remoteMeshes.forEach(remote => remote.character?.dispose());
      [beamGeometry, boltGeometry, impactSphereGeometry, impactRingGeometry].forEach(geometry => geometry.dispose());
      activeShotEffects.forEach(effect => {
        effect.beamMaterials.forEach(material => material.dispose());
        effect.impactMaterials.forEach(material => material.dispose());
        [effect.bolt.material, effect.boltGlow.material, effect.flash.material].forEach(material => (material as THREE.Material).dispose());
      });
      try { renderer.dispose(); } catch (e) {}
    };

    } catch (err) {
      console.error('[GodotFoyer] setup error', err)
      showFallback('Failed to initialize 3D scene — see console')
      setupError = true
    }

  }, []); // Scene built once, camera mode toggles via cameraModeRef without crash!

  const updateTouchStick = (event: React.PointerEvent<HTMLDivElement>) => {
    const pointer = touchStickPointerRef.current;
    if (!pointer || pointer.pointerId !== event.pointerId) return;
    const deltaX = event.clientX - pointer.x;
    const deltaY = event.clientY - pointer.y;
    const length = Math.hypot(deltaX, deltaY);
    const scale = length > pointer.radius ? pointer.radius / length : 1;
    const x = deltaX * scale;
    const y = deltaY * scale;
    touchInputRef.current.moveX = x / pointer.radius;
    touchInputRef.current.moveY = y / pointer.radius;
    setTouchStickOffset({ x, y });
  };

  const stopTouchStick = (event: React.PointerEvent<HTMLDivElement>) => {
    if (touchStickPointerRef.current?.pointerId !== event.pointerId) return;
    touchStickPointerRef.current = null;
    touchInputRef.current.moveX = 0;
    touchInputRef.current.moveY = 0;
    setTouchStickOffset({ x: 0, y: 0 });
  };

  const startTouchLook = (event: React.PointerEvent<HTMLDivElement>) => {
    if (event.pointerType === 'mouse') return;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    touchLookPointerRef.current = { pointerId: event.pointerId, x: event.clientX, y: event.clientY };
  };

  const updateTouchLook = (event: React.PointerEvent<HTMLDivElement>) => {
    const pointer = touchLookPointerRef.current;
    if (!pointer || pointer.pointerId !== event.pointerId) return;
    touchInputRef.current.lookDeltaX += event.clientX - pointer.x;
    touchInputRef.current.lookDeltaY += event.clientY - pointer.y;
    pointer.x = event.clientX;
    pointer.y = event.clientY;
  };

  const stopTouchLook = (event: React.PointerEvent<HTMLDivElement>) => {
    if (touchLookPointerRef.current?.pointerId === event.pointerId) {
      touchLookPointerRef.current = null;
    }
  };

  const setTouchButton = (
    action: 'aiming' | 'firing' | 'sprinting' | 'braking' | 'jumpQueued',
    pressed: boolean,
    event: React.PointerEvent<HTMLButtonElement>
  ) => {
    event.preventDefault();
    event.stopPropagation();
    if (pressed) event.currentTarget.setPointerCapture(event.pointerId);
    if (action === 'jumpQueued') {
      if (pressed) touchInputRef.current.jumpQueued = true;
    } else {
      touchInputRef.current[action] = pressed;
    }
  };

  return (
    <div 
      ref={containerRef} 
      className="relative w-full h-full bg-[#1a0628] overflow-hidden select-none cursor-crosshair"
    >
      {/* 3D Canvas target */}
      <canvas ref={canvasRef} id="canvas" className="absolute inset-0 w-full h-full block" />
      {sceneErrorMessage && (
        <div role="alert" className="absolute inset-0 z-50 flex items-center justify-center bg-[#080b14]/95 p-6 text-center font-mono text-sm text-rose-200">
          {sceneErrorMessage}
        </div>
      )}

      {/* ======================================================== */}
      {/* FPS CROSSHAIR (WHEN IN 1ST PERSON MODE)                  */}
      {/* ======================================================== */}
      {(cameraMode === '1ST' || isAimingHud) && !(cameraMode === '1ST' && isAimingHud && isScopedWeapon) && (
        <div className="absolute inset-0 flex items-center justify-center pointer-events-none z-30">
          <div className="relative flex items-center justify-center">
            <div className="w-5 h-5 rounded-full border-2 border-cyan-400/90 flex items-center justify-center shadow-[0_0_8px_#00f3ff]">
              <div className="w-1.5 h-1.5 bg-cyan-400 rounded-full" />
            </div>
            <div className="absolute -top-3 w-0.5 h-2 bg-cyan-400" />
            <div className="absolute -bottom-3 w-0.5 h-2 bg-cyan-400" />
            <div className="absolute -left-3 h-0.5 w-2 bg-cyan-400" />
            <div className="absolute -right-3 h-0.5 w-2 bg-cyan-400" />
          </div>
        </div>
      )}

      {cameraMode === '1ST' && isAimingHud && isScopedWeapon && (
        <div
          aria-label="Aiming through weapon sight"
          className="absolute inset-0 z-30 flex items-center justify-center pointer-events-none"
          style={{ background: 'radial-gradient(circle at center, transparent 0 30vmin, rgba(2,5,9,.98) 31.5vmin 100%)' }}
        >
          <div className="relative aspect-square w-[min(70vmin,700px)] overflow-hidden rounded-full border-[12px] border-[#111923] bg-[radial-gradient(circle,rgba(8,18,24,.12)_0%,rgba(4,10,15,.2)_72%,rgba(0,0,0,.72)_100%)] shadow-[0_0_0_2px_rgba(91,207,225,.62),0_0_0_10px_rgba(3,8,13,.96),0_0_55px_rgba(0,0,0,.95)]">
            <div className="absolute inset-[5px] rounded-full border border-cyan-100/20" />
            <svg viewBox="0 0 600 600" className="absolute inset-0 h-full w-full" role="presentation">
              <circle cx="300" cy="300" r="281" fill="none" stroke="#90d5db" strokeOpacity=".36" strokeWidth="2" />
              <circle cx="300" cy="300" r="269" fill="none" stroke="#d7a958" strokeOpacity=".72" strokeWidth="1.5" />
              <path d="M300 28V240 M300 360V572 M28 300H240 M360 300H572" stroke="#ff5d53" strokeOpacity=".9" strokeWidth="2" />
              <path d="M292 74h16 M292 112h16 M292 150h16 M292 188h16 M292 412h16 M292 450h16 M292 488h16 M292 526h16 M74 292v16 M112 292v16 M150 292v16 M188 292v16 M412 292v16 M450 292v16 M488 292v16 M526 292v16" stroke="#e9b86c" strokeOpacity=".9" strokeWidth="2" />
              <path d="M300 284l-10 16 10 16 10-16z" fill="none" stroke="#ff6a5d" strokeWidth="2" />
              <circle cx="300" cy="300" r="3" fill="#fff0d0" />
              <circle cx="300" cy="344" r="2.5" fill="#ff7368" />
              <circle cx="300" cy="370" r="2.5" fill="#ff7368" />
              <circle cx="300" cy="396" r="2.5" fill="#ff7368" />
              <path d="M265 300h-35 M335 300h35 M300 265v-35 M300 335v35" stroke="#ffb267" strokeOpacity=".92" strokeWidth="1.5" />
              <circle cx="46" cy="300" r="5" fill="#d7a958" />
              <circle cx="554" cy="300" r="5" fill="#d7a958" />
            </svg>
            <div className="absolute left-1/2 top-[11%] -translate-x-1/2 rounded-full border border-cyan-100/25 bg-[#081119]/75 px-3 py-1 font-mono text-[9px] tracking-[0.28em] text-cyan-100/90">
              CV // 6X OPTIC
            </div>
            <div className="absolute bottom-[10%] left-1/2 -translate-x-1/2 font-mono text-[8px] tracking-[0.25em] text-amber-100/80">
              100M&nbsp;&nbsp;&nbsp;200M&nbsp;&nbsp;&nbsp;300M
            </div>
          </div>
        </div>
      )}

      <div
        aria-label="Rendering performance"
        className="absolute left-3 top-3 z-20 rounded-lg border border-cyan-300/20 bg-[#08111e]/75 px-2.5 py-1.5 font-mono text-[10px] text-cyan-100 shadow-lg pointer-events-none"
      >
        <span className={performanceFps >= 58 ? 'text-emerald-300' : 'text-amber-300'}>
          {performanceFps || '--'} FPS
        </span>
        <span className="mx-1.5 text-white/40">/</span>
        <span>60 target</span>
        <span className="mx-1.5 text-white/40">·</span>
        <span>{renderScale.toFixed(2)}x</span>
      </div>

      <div
        aria-live="polite"
        aria-label={gamepadName ? `Controller connected: ${gamepadName}` : 'No controller detected'}
        className="absolute left-3 top-11 z-20 max-w-[min(24rem,calc(100%-1.5rem))] truncate rounded-lg border border-cyan-300/20 bg-[#08111e]/75 px-2.5 py-1.5 font-mono text-[10px] text-cyan-100 shadow-lg pointer-events-none"
      >
        {gamepadName ? `CONTROLLER · ${gamepadName}` : 'CONTROLLER NOT DETECTED'}
      </div>

      <div
        aria-label={`Simulated Midwest weather: ${environmentDisplay.weatherLabel}, ${Math.round(environmentDisplay.temperatureC * 9 / 5 + 32)} degrees Fahrenheit. Game time ${environmentDisplay.timeLabel}.`}
        className="absolute left-3 top-[4.75rem] z-20 rounded-lg border border-sky-200/20 bg-[#08111e]/80 px-2.5 py-1.5 font-mono text-[10px] text-sky-100 shadow-lg pointer-events-none"
      >
        <div className="flex items-center gap-1.5">
          <span aria-hidden="true">
            {({
              clear: '☀',
              'partly-cloudy': '⛅',
              overcast: '☁',
              rain: '🌧',
              thunderstorm: '⚡',
              snow: '❄',
              fog: '≋'
            })[environmentDisplay.weather]}
          </span>
          <span>MIDWEST CYCLE · {environmentDisplay.timeLabel}</span>
        </div>
        <div className="mt-0.5 text-[9px] uppercase tracking-wider text-sky-100/70">
          {environmentDisplay.season} · {environmentDisplay.weatherLabel} · {Math.round(environmentDisplay.temperatureC * 9 / 5 + 32)}°F
        </div>
      </div>

      {isTouchDevice && touchControlsEnabled && !selectedBillboardStory && !showTipModal && !sceneErrorMessage && (
        <div className="absolute inset-0 z-[60] pointer-events-none">
          <div className="landscape:hidden absolute left-1/2 top-16 -translate-x-1/2 rounded-full border border-cyan-200/30 bg-slate-950/75 px-3 py-1.5 text-[10px] font-black uppercase tracking-wider text-cyan-100 shadow-lg">
            Rotate to landscape for best play
          </div>

          <div
            aria-label="Touch camera look area"
            className="absolute right-0 top-16 bottom-24 w-[54%] touch-none pointer-events-auto landscape:top-24 landscape:bottom-16"
            onPointerDown={startTouchLook}
            onPointerMove={updateTouchLook}
            onPointerUp={stopTouchLook}
            onPointerCancel={stopTouchLook}
          />

          <div
            aria-label="Movement joystick"
            className="absolute bottom-20 left-5 h-32 w-32 rounded-full border border-cyan-200/35 bg-slate-950/45 shadow-[0_0_24px_rgba(34,211,238,.12)] touch-none pointer-events-auto landscape:bottom-4 landscape:left-4 landscape:h-24 landscape:w-24"
            onPointerDown={event => {
              event.preventDefault();
              event.currentTarget.setPointerCapture(event.pointerId);
              const bounds = event.currentTarget.getBoundingClientRect();
              const radius = bounds.width * 0.34;
              touchStickPointerRef.current = {
                pointerId: event.pointerId,
                x: bounds.left + bounds.width / 2,
                y: bounds.top + bounds.height / 2,
                radius
              };
              updateTouchStick(event);
            }}
            onPointerMove={updateTouchStick}
            onPointerUp={stopTouchStick}
            onPointerCancel={stopTouchStick}
          >
            <div className="absolute inset-3 rounded-full border border-white/10 landscape:inset-2" />
            <div
              className="absolute left-1/2 top-1/2 h-14 w-14 -translate-x-1/2 -translate-y-1/2 rounded-full border border-cyan-200/70 bg-cyan-400/25 shadow-[0_0_16px_rgba(34,211,238,.25)] landscape:h-11 landscape:w-11"
              style={{ transform: `translate(calc(-50% + ${touchStickOffset.x}px), calc(-50% + ${touchStickOffset.y}px))` }}
            />
          </div>

          <div className="absolute bottom-20 right-4 flex items-end gap-2 pointer-events-none landscape:bottom-4 landscape:right-3 landscape:gap-1.5">
            <div className="flex flex-col items-center gap-2">
              <button
                type="button"
                aria-label="Aim"
                className="h-14 w-14 rounded-full border border-cyan-200/55 bg-slate-950/75 text-[10px] font-black tracking-wide text-cyan-100 shadow-lg touch-none pointer-events-auto landscape:h-11 landscape:w-11"
                onPointerDown={event => setTouchButton('aiming', true, event)}
                onPointerUp={event => setTouchButton('aiming', false, event)}
                onPointerCancel={event => setTouchButton('aiming', false, event)}
                onPointerLeave={event => setTouchButton('aiming', false, event)}
              >
                AIM
              </button>
              <button
                type="button"
                aria-label="Fire weapon"
                className="h-[4.5rem] w-[4.5rem] rounded-full border-2 border-rose-300/80 bg-rose-500/25 text-xs font-black tracking-wide text-white shadow-[0_0_18px_rgba(244,63,94,.32)] touch-none pointer-events-auto landscape:h-12 landscape:w-12"
                onPointerDown={event => setTouchButton('firing', true, event)}
                onPointerUp={event => setTouchButton('firing', false, event)}
                onPointerCancel={event => setTouchButton('firing', false, event)}
                onPointerLeave={event => setTouchButton('firing', false, event)}
              >
                FIRE
              </button>
            </div>
            <div className="flex flex-col items-center gap-2 pb-1">
              <button
                type="button"
                aria-label="Jump"
                className="h-12 w-12 rounded-full border border-violet-200/60 bg-slate-950/75 text-[10px] font-black text-violet-100 shadow-lg touch-none pointer-events-auto landscape:h-10 landscape:w-10"
                onPointerDown={event => setTouchButton('jumpQueued', true, event)}
                onPointerUp={event => setTouchButton('jumpQueued', false, event)}
                onPointerCancel={event => setTouchButton('jumpQueued', false, event)}
              >
                JUMP
              </button>
              <button
                type="button"
                aria-label="Sprint"
                className="h-10 w-10 rounded-full border border-emerald-200/45 bg-slate-950/75 text-[9px] font-black text-emerald-100 shadow-lg touch-none pointer-events-auto landscape:h-9 landscape:w-9"
                onPointerDown={event => setTouchButton('sprinting', true, event)}
                onPointerUp={event => setTouchButton('sprinting', false, event)}
                onPointerCancel={event => setTouchButton('sprinting', false, event)}
                onPointerLeave={event => setTouchButton('sprinting', false, event)}
              >
                RUN
              </button>
            </div>
          </div>

          <div className="absolute bottom-4 left-1/2 flex -translate-x-1/2 gap-2 pointer-events-none landscape:gap-1">
            <button
              type="button"
              aria-label="Previous weapon"
              className="h-9 w-9 rounded-lg border border-white/20 bg-slate-950/75 text-sm font-bold text-white touch-none pointer-events-auto landscape:h-8 landscape:w-8"
              onPointerDown={() => requestWeaponSlotChange(activeSlotRef.current === 1 ? 8 : activeSlotRef.current - 1)}
            >
              ‹
            </button>
            <button
              type="button"
              aria-label="Interact"
              className="h-9 rounded-lg border border-cyan-200/40 bg-slate-950/75 px-3 text-[10px] font-black text-cyan-100 touch-none pointer-events-auto landscape:h-8 landscape:px-2"
              onPointerDown={event => {
                event.preventDefault();
                window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyE' }));
              }}
            >
              USE
            </button>
            <button
              type="button"
              aria-label="Toggle camera view"
              className="h-9 rounded-lg border border-violet-200/30 bg-slate-950/75 px-2 text-[10px] font-black text-violet-100 touch-none pointer-events-auto landscape:h-8 landscape:px-1.5"
              onPointerDown={event => {
                event.preventDefault();
                window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyV' }));
              }}
            >
              VIEW
            </button>
            <button
              type="button"
              aria-label="Next weapon"
              className="h-9 w-9 rounded-lg border border-white/20 bg-slate-950/75 text-sm font-bold text-white touch-none pointer-events-auto landscape:h-8 landscape:w-8"
              onPointerDown={() => requestWeaponSlotChange(activeSlotRef.current === 8 ? 1 : activeSlotRef.current + 1)}
            >
              ›
            </button>
            <button
              type="button"
              aria-label="Brake"
              className="h-9 rounded-lg border border-amber-200/35 bg-slate-950/75 px-2 text-[10px] font-black text-amber-100 touch-none pointer-events-auto landscape:h-8 landscape:px-1.5"
              onPointerDown={event => setTouchButton('braking', true, event)}
              onPointerUp={event => setTouchButton('braking', false, event)}
              onPointerCancel={event => setTouchButton('braking', false, event)}
              onPointerLeave={event => setTouchButton('braking', false, event)}
            >
              BRAKE
            </button>
          </div>
        </div>
      )}

      {selectedBillboardStory && (
        <div
          className="absolute inset-0 z-50 flex items-center justify-center bg-black/65 p-4 pointer-events-auto"
          onMouseDown={event => {
            if (event.target === event.currentTarget) setSelectedBillboardStory(null);
          }}
        >
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="billboard-story-title"
            className="w-full max-w-lg rounded-2xl border border-cyan-400/40 bg-[#08111e] p-5 text-white shadow-[0_0_40px_rgba(6,182,212,0.2)]"
          >
            <div className="mb-3 flex items-start justify-between gap-3">
              <div>
                <p className="text-[10px] font-black uppercase tracking-widest text-cyan-300">{selectedBillboardStory.category}</p>
                <h2 id="billboard-story-title" className="mt-1 text-lg font-bold leading-snug">{selectedBillboardStory.title}</h2>
                <p className="mt-1 text-xs text-gray-400">Shared by {selectedBillboardStory.author}</p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedBillboardStory(null)}
                className="rounded-lg p-2 text-gray-300 hover:bg-white/10 focus:outline-none focus:ring-2 focus:ring-cyan-400"
                aria-label="Close billboard story"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            {selectedBillboardStory.videoUrl && (
              <video
                src={selectedBillboardStory.videoUrl}
                className="mb-4 max-h-56 w-full rounded-lg bg-black/30 object-contain"
                controls
                muted
                playsInline
              />
            )}
            {!selectedBillboardStory.videoUrl && selectedBillboardStory.imageUrl && (
              <img src={selectedBillboardStory.imageUrl} alt="" className="mb-4 max-h-56 w-full rounded-lg bg-black/30 object-contain" />
            )}
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={openBillboardSource}
                className="rounded-lg bg-cyan-500 px-4 py-2 text-sm font-bold text-slate-950 hover:bg-cyan-300 focus:outline-none focus:ring-2 focus:ring-white"
              >
                {selectedBillboardStory.sourceUrl === selectedBillboardStory.profileUrl
                  ? 'Open contributor profile'
                  : 'Open source'}
              </button>
              {selectedBillboardStory.profileUrl && selectedBillboardStory.sourceUrl !== selectedBillboardStory.profileUrl && (
                <button
                  type="button"
                  onClick={() => {
                    const profileUrl = selectedBillboardStory.profileUrl;
                    if (!profileUrl) return;
                    navigate(profileUrl);
                    setSelectedBillboardStory(null);
                  }}
                  className="rounded-lg border border-cyan-400/40 px-4 py-2 text-sm font-bold text-cyan-100 hover:bg-cyan-400/10 focus:outline-none focus:ring-2 focus:ring-cyan-400"
                >
                  View contributor profile
                </button>
              )}
              {selectedBillboardStory.authorId && selectedBillboardStory.authorId === user?.civicId && (
                <button
                  type="button"
                  onClick={() => {
                    navigate('/vault');
                    setSelectedBillboardStory(null);
                  }}
                  className="rounded-lg border border-fuchsia-400/40 px-4 py-2 text-sm font-bold text-fuchsia-100 hover:bg-fuchsia-400/10 focus:outline-none focus:ring-2 focus:ring-fuchsia-400"
                >
                  Open my Vault
                </button>
              )}
            </div>
          </section>
        </div>
      )}

      {/* Controls HUD Badge */}
      <div className="hidden absolute top-12 left-1/2 -translate-x-1/2 z-30 max-w-[min(760px,85vw)] rounded-xl border border-cyan-500/40 bg-[#090d16]/90 px-4 py-2 text-center font-mono text-[10px] leading-relaxed text-gray-200 shadow-[0_0_15px_rgba(0,0,0,0.6)] pointer-events-none">
        <div><span className="font-bold text-cyan-300">HOW TO USE</span><span className="text-white"> · Right-click walks · E near a car to drive or exit · Click a billboard/building or aim + E for links · V camera · Scroll hotbar</span></div>
        <div className="text-gray-300">Open the HUD Chat tab to message nearby citizens, friends, or the lobby.</div>
      </div>

      {/* Quality Controls */}
      <div className="hidden absolute top-4 right-4 z-30 flex items-center gap-2 bg-[#090d16]/80 border border-cyan-500/40 backdrop-blur-md px-3 py-2 rounded-xl text-xs text-white">
        <div className="flex flex-col mr-2">
          <div className="font-bold text-[11px] mb-1">AA</div>
          <div className="flex gap-1">
            <button onClick={() => applyAAMode('off')} className={`px-2 py-0.5 rounded ${aaMode==='off' ? 'bg-gray-600' : 'bg-transparent'}`}>Off</button>
            <button onClick={() => applyAAMode('smaa')} className={`px-2 py-0.5 rounded ${aaMode==='smaa' ? 'bg-cyan-600' : 'bg-transparent'}`}>SMAA</button>
          </div>
        </div>
        <div className="flex flex-col">
          <div className="font-bold text-[11px] mb-1">Quality</div>
          <div className="flex gap-1">
            <button onClick={() => applyPixelCap(1)} className={`px-2 py-0.5 rounded ${pixelCap===1 ? 'bg-gray-600' : 'bg-transparent'}`}>1x</button>
            <button onClick={() => applyPixelCap(1.25)} className={`px-2 py-0.5 rounded ${pixelCap===1.25 ? 'bg-cyan-600' : 'bg-transparent'}`}>1.25x</button>
            <button onClick={() => applyPixelCap(2)} className={`px-2 py-0.5 rounded ${pixelCap===2 ? 'bg-transparent border border-cyan-500' : 'bg-transparent'}`}>2x</button>
            <button onClick={() => applyPixelCap(3)} className={`px-2 py-0.5 rounded ${pixelCap===3 ? 'bg-transparent border border-cyan-500' : 'bg-transparent'}`}>3x</button>
          </div>
        </div>
      </div>

      {/* ======================================================== */}
      {/* IN-GAME HUD OVERLAYS (MATCHING FOYER_FORMAT.JPG EXACTLY)  */}
      {/* ======================================================== */}

      {/* 1% UBI PASSIVE CONTRIBUTION MODAL */}
      {showTipModal && (
        <div className="absolute inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md pointer-events-auto">
          <div className="bg-[#0b121f] border border-neon-pink/60 rounded-2xl p-6 max-w-md w-full shadow-[0_0_40px_rgba(255,0,128,0.3)]">
            <div className="flex items-center justify-between border-b border-gray-800 pb-3 mb-4">
              <div className="flex items-center gap-2">
                <Coins className="w-5 h-5 text-neon-pink" />
                <h3 className="text-base font-black text-white uppercase tracking-wider">Passive UBI Microtransaction</h3>
              </div>
              <button onClick={() => { setShowTipModal(false); setTipSuccess(''); }} className="text-gray-400 hover:text-white text-lg">✕</button>
            </div>
            <p className="text-xs text-gray-300 mb-4 leading-relaxed">
              Every micro-payment in the Civicverse automatically deposits a 1% dividend into the Sovereign Community UBI Pool. Capitalism reimagined: citizen-owned micro-dividends.
            </p>

            <div className="space-y-3 mb-6">
              <div>
                <label className="text-[10px] font-bold uppercase text-gray-400 tracking-wider block mb-1">Contribution Amount (CIVIC)</label>
                <div className="grid grid-cols-4 gap-2 mb-2">
                  {['1.0', '5.0', '10.0', '25.0'].map(val => (
                    <button
                      key={val}
                      onClick={() => setTipAmount(val)}
                      className={`py-1.5 rounded-lg text-xs font-bold border transition-all ${
                        tipAmount === val ? 'bg-neon-pink text-black border-neon-pink' : 'bg-[#121927] border-gray-800 text-gray-400'
                      }`}
                    >
                      {val}
                    </button>
                  ))}
                </div>
                <input 
                  type="number"
                  value={tipAmount}
                  onChange={(e) => setTipAmount(e.target.value)}
                  className="w-full bg-[#121927] border border-gray-800 rounded-xl px-3 py-2 text-white font-mono text-sm focus:outline-none focus:border-neon-pink"
                />
              </div>

              <div className="bg-black/50 p-3 rounded-xl border border-white/5 space-y-1 text-xs">
                <div className="flex justify-between text-gray-400">
                  <span>Gross Micro-Payment:</span>
                  <span className="font-mono text-white">{parseFloat(tipAmount) || 0} CIVIC</span>
                </div>
                <div className="flex justify-between text-neon-pink font-bold">
                  <span>1% Sovereign UBI Cut:</span>
                  <span className="font-mono">+{(Number(tipAmount || 0) * 0.01).toFixed(4)} CIVIC</span>
                </div>
              </div>

              {tipSuccess && (
                <div className="p-2.5 bg-emerald-500/20 border border-emerald-500/40 rounded-xl text-emerald-400 font-mono text-xs font-bold text-center animate-bounce">
                  {tipSuccess}
                </div>
              )}
            </div>

            <div className="flex gap-2">
              <button 
                onClick={async () => {
                  try {
                    const amt = parseFloat(tipAmount) || 5.0;
                    await useGameStore.getState().processMicrotransaction?.(amt, 'Gathering Grounds', 'In-Game Foyer Contribution');
                    setTipSuccess(`✓ Microtransaction of ${amt} CIVIC sent! ${(amt * 0.01).toFixed(3)} CIVIC routed to UBI Pool.`);
                    setTimeout(() => {
                      setShowTipModal(false);
                      setTipSuccess('');
                    }, 2500);
                  } catch (e: any) {
                    alert(e.message || 'Transaction failed');
                  }
                }}
                className="flex-1 py-3 bg-neon-pink hover:bg-white text-black font-black uppercase text-xs rounded-xl shadow-lg shadow-neon-pink/30 transition-all"
              >
                Broadcast Micro-Payment
              </button>
              <button 
                onClick={() => { setShowTipModal(false); setTipSuccess(''); }} 
                className="px-4 py-3 bg-white/10 hover:bg-white/20 rounded-xl text-xs font-bold uppercase tracking-wider text-white"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 1. TOP-LEFT OVERLAY: ACTIVE QUEST */}
      <div className="hidden absolute top-16 left-4 z-20 w-64 bg-[#0d131f]/85 backdrop-blur-md border border-[#1e293b] rounded-xl p-3.5 shadow-2xl text-white pointer-events-auto">
        <div className="flex items-center justify-between border-b border-gray-800/60 pb-2 mb-2.5">
          <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-gray-400">
            <span className="text-cyan-400 font-extrabold">ACTIVE QUEST</span>
          </div>
          <div className="flex items-center gap-1">
            <button className="text-gray-400 hover:text-white p-0.5"><ChevronDown className="w-3.5 h-3.5" /></button>
            <button className="text-gray-400 hover:text-white p-0.5"><X className="w-3.5 h-3.5" /></button>
          </div>
        </div>

        <h4 className="text-sm font-bold text-white mb-1">Voices of the People</h4>
        <p className="text-[11px] text-gray-300 mb-2">Speak to citizens in New District</p>

        <div className="w-full bg-gray-900 h-1.5 rounded-full overflow-hidden mb-3 border border-gray-800">
          <div className="bg-cyan-500 h-full w-[66%]" />
        </div>

        <div className="flex items-center justify-between text-[11px]">
          <span className="text-gray-400 font-semibold uppercase text-[10px]">REWARD</span>
          <div className="flex items-center gap-2">
            <span className="flex items-center gap-1 text-cyan-400 font-bold"><Zap className="w-3 h-3 fill-current" /> 250 CVC</span>
            <span className="flex items-center gap-1 text-purple-400 font-bold"><Shield className="w-3 h-3" /> 100 XP</span>
          </div>
        </div>
      </div>

      {/* 2. TOP-RIGHT OVERLAY: CIRCULAR MINIMAP */}
      <div className="hidden absolute top-4 right-4 z-20 flex flex-col items-center pointer-events-auto">
        <div className="relative w-36 h-36 rounded-full bg-[#080d16]/90 border-2 border-cyan-500/40 backdrop-blur-md shadow-[0_0_20px_rgba(6,182,212,0.3)] overflow-hidden flex items-center justify-center">
          <div className="absolute inset-0 border border-cyan-500/10 rounded-full m-3" />
          <div className="absolute inset-0 border border-cyan-500/10 rounded-full m-6" />
          <div className="absolute top-1 text-[10px] font-black text-cyan-400">N</div>
          
          <div className="absolute inset-0 bg-gradient-to-tr from-cyan-500/20 to-transparent rounded-full animate-spin duration-3000" />
          <div className="w-2.5 h-2.5 bg-cyan-400 rounded-full border-2 border-white shadow-[0_0_8px_#00f3ff] z-10" />
          <div className="absolute top-6 left-8 w-2 h-2 bg-pink-500 rounded-full shadow-[0_0_6px_#ff00aa]" />
        </div>

        <div className="mt-1.5 text-center">
          <p className="text-white text-xs font-bold tracking-wide drop-shadow">New District</p>
          <p className="text-[10px] text-gray-400 font-mono">12:45 PM • 21°C</p>
        </div>
      </div>

    </div>
  );
};

// Temporary placeholder to avoid invalid hook calls while debugging duplicate-React issues.
// Re-enable the real implementation now that duplicate-React issues are addressed.
export const GodotFoyer: React.FC<GodotFoyerProps> = GodotFoyerImpl
