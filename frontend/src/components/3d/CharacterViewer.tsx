import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { CharacterConfig } from '../../store/gameStore';
import {
  AVATAR_BACKDROP_CHANGE_EVENT,
  getLocalAvatarBackdrop
} from '../../lib/localAvatarBackdrop';
import {
  createFoyerCharacterInstance,
  loadFoyerCharacterAsset,
  type FoyerCharacterInstance
} from '../../lib/foyerCharacter';

const DEFAULT_AVATAR_BACKDROP_URL = `${import.meta.env.BASE_URL}avatar-background.webm`;

interface CharacterViewerProps {
  config: CharacterConfig;
  className?: string;
  animate?: boolean;
  scale?: number;
  withLocalBackdrop?: boolean;
  backdropStorageKey?: string;
  onLocalBackdropError?: (message: string) => void;
}

export function CharacterViewer({
  config,
  className = '',
  animate = true,
  scale = 1,
  withLocalBackdrop = false,
  backdropStorageKey,
  onLocalBackdropError
}: CharacterViewerProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
  const characterGroupRef = useRef<THREE.Group | null>(null);
  const contactShadowRef = useRef<THREE.Mesh | null>(null);
  const backdropXPositionRef = useRef(0);
  const animationFrameRef = useRef<number | null>(null);
  const characterInstanceRef = useRef<FoyerCharacterInstance | null>(null);
  const [backdropUrl, setBackdropUrl] = useState<string | null>(null);
  const [backdropMimeType, setBackdropMimeType] = useState<string | null>(null);
  const [usingDefaultBackdrop, setUsingDefaultBackdrop] = useState(false);
  const standingBackdrop = withLocalBackdrop && Boolean(backdropUrl);

  useEffect(() => {
    if (!withLocalBackdrop) return;

    let active = true;
    let objectUrl: string | null = null;
    let loadVersion = 0;
    const loadBackdrop = async () => {
      const currentVersion = ++loadVersion;
      try {
        const backdrop = await getLocalAvatarBackdrop(backdropStorageKey);
        if (!active || currentVersion !== loadVersion) return;
        if (objectUrl) URL.revokeObjectURL(objectUrl);
        objectUrl = backdrop ? URL.createObjectURL(backdrop) : null;
        setUsingDefaultBackdrop(!backdrop);
        setBackdropMimeType(backdrop?.type || 'video/webm');
        setBackdropUrl(objectUrl || DEFAULT_AVATAR_BACKDROP_URL);
      } catch (error) {
        console.error('[CharacterViewer] Could not load the local backdrop.', error);
        if (active && currentVersion === loadVersion) {
          setUsingDefaultBackdrop(true);
          setBackdropMimeType('video/webm');
          setBackdropUrl(DEFAULT_AVATAR_BACKDROP_URL);
        }
      }
    };

    void loadBackdrop();
    window.addEventListener(AVATAR_BACKDROP_CHANGE_EVENT, loadBackdrop);
    return () => {
      active = false;
      window.removeEventListener(AVATAR_BACKDROP_CHANGE_EVENT, loadBackdrop);
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [backdropStorageKey, withLocalBackdrop]);

  useEffect(() => {
    const backdropX = standingBackdrop ? backdropXPositionRef.current : 0;
    if (characterGroupRef.current) {
      characterGroupRef.current.position.x = backdropX;
      characterGroupRef.current.position.y = 0;
      characterGroupRef.current.rotation.y = 0;
    }
    if (contactShadowRef.current) {
      contactShadowRef.current.position.x = backdropX;
      contactShadowRef.current.visible = standingBackdrop;
    }
  }, [standingBackdrop]);

  useEffect(() => {
    if (!containerRef.current) return;
    try {
      // --- Scene Setup ---
      const scene = new THREE.Scene();
    // Transparent background for overlay
    // scene.background = null; 

    const camera = new THREE.PerspectiveCamera(withLocalBackdrop ? 66 : 45, containerRef.current.clientWidth / containerRef.current.clientHeight, 0.1, 100);
    camera.position.set(1.35, withLocalBackdrop ? 2.21 : 1.2, 3.5);
    camera.lookAt(0, withLocalBackdrop ? 2.11 : 0.9, 0);
    const getBackdropXPosition = () => {
      camera.updateMatrixWorld(true);
      const targetNdcX = -0.06;
      const probeY = scale * 0.9;
      const centerX = new THREE.Vector3(0, probeY, 0).project(camera).x;
      const unitX = new THREE.Vector3(1, probeY, 0).project(camera).x;
      return (targetNdcX - centerX) / (unitX - centerX);
    };

      const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
      renderer.setSize(containerRef.current.clientWidth, containerRef.current.clientHeight);
      renderer.shadowMap.enabled = false;
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.05;
      containerRef.current.appendChild(renderer.domElement);
      rendererRef.current = renderer;

    const roomEnvironment = new RoomEnvironment();
    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const environmentTarget = pmremGenerator.fromScene(roomEnvironment, 0.04);
    roomEnvironment.dispose();
    pmremGenerator.dispose();
    scene.environment = environmentTarget.texture;

    const ambientLight = new THREE.HemisphereLight(0xc9e7ff, 0x21182b, withLocalBackdrop ? 0.75 : 0.85);
    scene.add(ambientLight);

    const mainLight = new THREE.DirectionalLight(
      withLocalBackdrop ? 0xcbe8ff : 0xffead8,
      withLocalBackdrop ? 1.55 : 2.2
    );
    mainLight.position.set(3, 5, 4);
    scene.add(mainLight);

    const rimLight = new THREE.DirectionalLight(0x36dfff, withLocalBackdrop ? 1.35 : 1.7);
    rimLight.position.set(-4, 3, -3);
    scene.add(rimLight);

    const fillLight = new THREE.DirectionalLight(0xff4f93, withLocalBackdrop ? 0.45 : 0.7);
    fillLight.position.set(4, 1, 2);
    scene.add(fillLight);

    const shadowCanvas = document.createElement('canvas');
    shadowCanvas.width = 128;
    shadowCanvas.height = 128;
    const shadowContext = shadowCanvas.getContext('2d');
    if (shadowContext) {
      const gradient = shadowContext.createRadialGradient(64, 64, 4, 64, 64, 60);
      gradient.addColorStop(0, 'rgba(2, 8, 15, 0.88)');
      gradient.addColorStop(0.48, 'rgba(2, 8, 15, 0.5)');
      gradient.addColorStop(1, 'rgba(2, 8, 15, 0)');
      shadowContext.fillStyle = gradient;
      shadowContext.fillRect(0, 0, 128, 128);
    }
    const shadowTexture = new THREE.CanvasTexture(shadowCanvas);
    const shadowMaterial = new THREE.MeshBasicMaterial({
      map: shadowTexture,
      transparent: true,
      depthWrite: false,
      depthTest: false,
      opacity: 0.95,
      toneMapped: false
    });
    const contactShadow = new THREE.Mesh(new THREE.PlaneGeometry(0.8, 0.36), shadowMaterial);
    contactShadow.scale.setScalar(scale);
    contactShadow.rotation.x = -Math.PI / 2;
    contactShadow.position.set(0, 0.006, 0.12);
    contactShadow.visible = false;
    contactShadow.renderOrder = -1;
    scene.add(contactShadow);
    contactShadowRef.current = contactShadow;

    // --- Character Group ---
    const characterGroup = new THREE.Group();
    characterGroup.scale.set(scale, scale, scale);
    scene.add(characterGroup);
    characterGroupRef.current = characterGroup;
    const updateBackdropPlacement = () => {
      const backdropX = standingBackdrop ? getBackdropXPosition() : 0;
      backdropXPositionRef.current = backdropX;
      characterGroup.position.x = backdropX;
      characterGroup.position.y = 0;
      characterGroup.rotation.y = 0;
      contactShadow.position.x = backdropX;
      contactShadow.visible = Boolean(withLocalBackdrop && backdropUrl);
    };
    updateBackdropPlacement();

      // --- Animation Loop ---
    let time = 0;
    const clock = new THREE.Clock();
    let lastRenderedAt = 0;
    const loop = (timestamp = performance.now()) => {
      animationFrameRef.current = requestAnimationFrame(loop);
      if (document.hidden || timestamp - lastRenderedAt < 1000 / 30) return;
      lastRenderedAt = timestamp;
      const delta = clock.getDelta();
      time += delta;

      if (characterGroupRef.current) {
        if (animate) {
          characterGroupRef.current.position.y = standingBackdrop ? 0 : Math.sin(time * 0.5) * 0.02;
          characterGroupRef.current.rotation.y = standingBackdrop ? 0 : Math.sin(time * 0.2) * 0.1;
          characterInstanceRef.current?.update(delta);
        }
      }

      renderer.render(scene, camera);
    };
    loop();

      // --- Resize ---
    const handleResize = () => {
      if (!containerRef.current) return;
      camera.aspect = containerRef.current.clientWidth / containerRef.current.clientHeight;
      camera.updateProjectionMatrix();
      renderer.setSize(containerRef.current.clientWidth, containerRef.current.clientHeight);
      updateBackdropPlacement();
    };
    const resizeObserver = new ResizeObserver(handleResize);
    resizeObserver.observe(containerRef.current);
    window.addEventListener('resize', handleResize);

      return () => {
        try {
          if (animationFrameRef.current) cancelAnimationFrame(animationFrameRef.current);
          environmentTarget.dispose();
          scene.remove(contactShadow);
          contactShadow.geometry.dispose();
          shadowMaterial.dispose();
          shadowTexture.dispose();
          contactShadowRef.current = null;
          if (rendererRef.current) {
            rendererRef.current.dispose();
            if (containerRef.current && rendererRef.current.domElement.parentNode === containerRef.current) {
              containerRef.current.removeChild(rendererRef.current.domElement);
            }
            rendererRef.current = null;
          }
          resizeObserver.disconnect();
        } catch (e) {
          // eslint-disable-next-line no-console
          console.error('[CharacterViewer] cleanup error', e);
        }
        window.removeEventListener('resize', handleResize);
      };
    } catch (err) {
      // eslint-disable-next-line no-console
      console.error('[CharacterViewer] WebGL setup failed', err);
      // Fail gracefully by ensuring no lingering renderer remains
      if (rendererRef.current && containerRef.current) {
        try { rendererRef.current.dispose(); containerRef.current.removeChild(rendererRef.current.domElement); } catch(_) {}
        rendererRef.current = null;
      }
      return undefined;
    }
  }, [animate, scale, standingBackdrop, withLocalBackdrop]);

  // --- Character Construction ---
  useEffect(() => {
    const characterGroup = characterGroupRef.current;
    if (!characterGroup) return;

    characterInstanceRef.current?.dispose();
    characterInstanceRef.current = null;
    while (characterGroup.children.length > 0) {
      characterGroup.remove(characterGroup.children[0]);
    }

    let cancelled = false;
    void loadFoyerCharacterAsset(config).then(asset => {
      if (cancelled) return;
      const instance = createFoyerCharacterInstance(asset, config, { preview: true });
      characterInstanceRef.current = instance;
      characterGroup.add(instance.root);
      characterGroup.position.x = standingBackdrop ? backdropXPositionRef.current : 0;
      characterGroup.position.y = 0;
      characterGroup.rotation.y = 0;
    }).catch(error => {
      console.error('[CharacterViewer] Could not load the character.', error);
    });

    return () => {
      cancelled = true;
      characterInstanceRef.current?.dispose();
      characterInstanceRef.current = null;
    };
  }, [config, standingBackdrop]);

  return (
    <div className={`relative h-full w-full overflow-hidden ${className}`}>
      {withLocalBackdrop && backdropUrl && (
        <div className="absolute inset-0" aria-hidden="true">
          <div
            className="absolute left-1/2 top-0 h-full max-w-full -translate-x-1/2 overflow-hidden"
            style={{ aspectRatio: '608 / 1080' }}
          >
            {backdropMimeType === 'image/gif' ? (
              <img
                key={backdropUrl}
                src={backdropUrl}
                alt=""
                className="absolute inset-0 h-full w-full object-cover"
                style={{ objectPosition: 'center 55%', transform: 'scale(1.05)' }}
                onError={() => {
                  console.error('[CharacterViewer] Avatar backdrop GIF failed to load.');
                  setUsingDefaultBackdrop(true);
                  setBackdropMimeType('video/webm');
                  setBackdropUrl(DEFAULT_AVATAR_BACKDROP_URL);
                  onLocalBackdropError?.('The saved GIF could not be displayed. Your file is still saved; using the built-in background.');
                }}
              />
            ) : (
              <video
                key={backdropUrl}
                src={backdropUrl}
                autoPlay
                loop
                muted
                playsInline
                preload="metadata"
                className="absolute inset-0 h-full w-full object-cover"
                style={{ objectPosition: 'center 55%', transform: 'scale(1.05)' }}
                onError={event => {
                  console.error('[CharacterViewer] Avatar backdrop video failed to load.', event.currentTarget.error);
                  if (!usingDefaultBackdrop) {
                    setUsingDefaultBackdrop(true);
                    setBackdropMimeType('video/webm');
                    setBackdropUrl(DEFAULT_AVATAR_BACKDROP_URL);
                    onLocalBackdropError?.('The saved video could not be played. Your file is still saved; using the built-in background.');
                    return;
                  }
                  onLocalBackdropError?.('The built-in background could not be played in this browser.');
                }}
              />
            )}
          </div>
        </div>
      )}
      <div ref={containerRef} className="absolute inset-0 z-[1]" />
    </div>
  );
}
