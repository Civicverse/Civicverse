import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { CharacterConfig } from '../../store/gameStore';
import {
  createFoyerCharacterInstance,
  loadFoyerCharacterAsset,
  type FoyerCharacterInstance
} from '../../lib/foyerCharacter';
import { loadFoyerWeaponModel } from '../../lib/foyerWeapons';

interface CharacterViewerProps {
  config: CharacterConfig;
  className?: string;
  animate?: boolean;
  scale?: number;
}

export function CharacterViewer({ config, className = '', animate = true, scale = 1 }: CharacterViewerProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
  const characterGroupRef = useRef<THREE.Group | null>(null);
  const animationFrameRef = useRef<number | null>(null);
  const characterInstanceRef = useRef<FoyerCharacterInstance | null>(null);
  const previewWeaponRef = useRef<{ group: THREE.Group; grip: THREE.Vector3 } | null>(null);
  const previewHandPositionRef = useRef(new THREE.Vector3());

  useEffect(() => {
    if (!containerRef.current) return;
    try {
      // --- Scene Setup ---
      const scene = new THREE.Scene();
    // Transparent background for overlay
    // scene.background = null; 

    const camera = new THREE.PerspectiveCamera(45, containerRef.current.clientWidth / containerRef.current.clientHeight, 0.1, 100);
    camera.position.set(1.35, 1.2, 3.5);
    camera.lookAt(0, 0.9, 0);

      const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
      renderer.setSize(containerRef.current.clientWidth, containerRef.current.clientHeight);
      renderer.shadowMap.enabled = true;
      renderer.shadowMap.type = THREE.PCFSoftShadowMap;
      containerRef.current.appendChild(renderer.domElement);
      rendererRef.current = renderer;

    // --- Lighting (Cinematic) ---
    const ambientLight = new THREE.AmbientLight(0xffffff, 0.4);
    scene.add(ambientLight);

    const mainLight = new THREE.DirectionalLight(0xffffff, 1.2);
    mainLight.position.set(2, 5, 5);
    mainLight.castShadow = true;
    mainLight.shadow.mapSize.width = 1024;
    mainLight.shadow.mapSize.height = 1024;
    scene.add(mainLight);

    const rimLight = new THREE.SpotLight(0x00d9ff, 2);
    rimLight.position.set(-5, 5, -5);
    rimLight.lookAt(0, 0, 0);
    scene.add(rimLight);

    const fillLight = new THREE.SpotLight(0xff006e, 1.5);
    fillLight.position.set(5, 0, 2);
    fillLight.lookAt(0, 0, 0);
    scene.add(fillLight);

    // --- Character Group ---
    const characterGroup = new THREE.Group();
    characterGroup.scale.set(scale, scale, scale);
    scene.add(characterGroup);
    characterGroupRef.current = characterGroup;

      // --- Animation Loop ---
    let time = 0;
    const clock = new THREE.Clock();
    const loop = () => {
      animationFrameRef.current = requestAnimationFrame(loop);
      const delta = clock.getDelta();
      time += delta;

      if (characterGroupRef.current) {
        if (animate) {
          characterGroupRef.current.position.y = Math.sin(time * 0.5) * 0.02;
          characterGroupRef.current.rotation.y = Math.sin(time * 0.2) * 0.1;
        }
        characterInstanceRef.current?.update(delta);
        const character = characterInstanceRef.current;
        const previewWeapon = previewWeaponRef.current;
        if (character && previewWeapon) {
          const handPosition = character.weaponAnchor.getWorldPosition(previewHandPositionRef.current);
          characterGroupRef.current.worldToLocal(handPosition);
          previewWeapon.group.position.copy(handPosition).sub(previewWeapon.grip);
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
    };
    window.addEventListener('resize', handleResize);

      return () => {
        try {
          if (animationFrameRef.current) cancelAnimationFrame(animationFrameRef.current);
          if (rendererRef.current) {
            rendererRef.current.dispose();
            if (containerRef.current && rendererRef.current.domElement.parentNode === containerRef.current) {
              containerRef.current.removeChild(rendererRef.current.domElement);
            }
          }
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
      return undefined as any;
    }
  }, []);

  // --- Character Construction ---
  useEffect(() => {
    const characterGroup = characterGroupRef.current;
    if (!characterGroup) return;

    characterInstanceRef.current?.dispose();
    characterInstanceRef.current = null;
    previewWeaponRef.current = null;
    while (characterGroup.children.length > 0) {
      characterGroup.remove(characterGroup.children[0]);
    }

    let cancelled = false;
    void Promise.all([
      loadFoyerCharacterAsset(config.outfit),
      loadFoyerWeaponModel(3)
    ]).then(([asset, weaponModel]) => {
      if (cancelled) return;
      const instance = createFoyerCharacterInstance(asset, config);
      characterInstanceRef.current = instance;
      const weapon = new THREE.Group();
      weapon.add(weaponModel.model.clone(true));
      previewWeaponRef.current = { group: weapon, grip: weaponModel.primaryGrip };
      characterGroup.add(instance.root);
      characterGroup.add(weapon);
    }).catch(error => {
      console.error('[CharacterViewer] Could not load the character or preview weapon.', error);
    });

    return () => {
      cancelled = true;
      characterInstanceRef.current?.dispose();
      characterInstanceRef.current = null;
      previewWeaponRef.current = null;
    };
  }, [config]);

  return <div ref={containerRef} className={`w-full h-full ${className}`} />;
}
