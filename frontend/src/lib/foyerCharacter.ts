import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { clone as cloneSkeleton } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { getCharacterSpecies, type CharacterSpecies } from './characterSpecies';
import type { CharacterConfig } from '../store/gameStore';

interface FoyerCharacterAsset {
  scene: THREE.Group;
  animations: THREE.AnimationClip[];
  style: 'human' | 'robot';
}

export interface FoyerCharacterInstance {
  root: THREE.Group;
  weaponAnchor: THREE.Object3D;
  style: 'human' | 'robot';
  setMoving: (moving: boolean) => void;
  playShoot: () => void;
  update: (delta: number) => void;
  dispose: () => void;
}

const characterAssetPromises = new Map<CharacterSpecies, Promise<FoyerCharacterAsset>>();

const robotPalette = new Map([
  ['Main', 0x30455e],
  ['Black', 0x101820],
  ['Blade', 0x455b70],
  ['Blade_Edge', 0x9debf0],
  ['Accent', 0x00a9c2],
  ['Accent_Dark', 0x075161],
  ['Material', 0xd4a47b]
]);

const characterAssetPath = (fileName: string) =>
  `${import.meta.env.BASE_URL}assets/foyer/characters/${fileName}`;

const loadGltfAsset = async (fileName: string) => {
  const gltf = await new GLTFLoader().loadAsync(characterAssetPath(fileName));
  return { scene: gltf.scene, animations: gltf.animations };
};

const loadFbxAsset = async (fileName: string) => {
  const { FBXLoader } = await import('three/examples/jsm/loaders/FBXLoader.js');
  const model = await new FBXLoader().loadAsync(characterAssetPath(fileName));
  return { scene: model, animations: model.animations };
};

const loadCharacterAsset = async (species: CharacterSpecies): Promise<FoyerCharacterAsset> => {
  let scene: THREE.Group;
  let animations: THREE.AnimationClip[];

  if (species === 'alien') {
    const model = await loadFbxAsset('Quaternius_Alien.fbx');
    scene = model.scene;
    animations = model.animations;
  } else if (species === 'skeleton') {
    const [character, generalAnimations, movementAnimations] = await Promise.all([
      loadGltfAsset('KayKit_Skeleton_Rogue.glb'),
      loadGltfAsset('KayKit_Rig_Medium_General.glb'),
      loadGltfAsset('KayKit_Rig_Medium_MovementBasic.glb')
    ]);
    scene = character.scene;
    animations = [...generalAnimations.animations, ...movementAnimations.animations];
  } else {
    const fileName = species === 'robot'
      ? 'Cyberpunk_Character.glb'
      : species === 'female'
        ? 'Quaternius_Soldier.glb'
        : 'Quaternius_Punk.gltf';
    const model = await loadGltfAsset(fileName);
    scene = model.scene;
    animations = model.animations;
  }

  const meshes: THREE.Mesh[] = [];

  scene.traverse(object => {
    if (object.name.toLowerCase() === 'sword') {
      object.visible = false;
      return;
    }
    if (object instanceof THREE.Mesh && object.visible) meshes.push(object);
  });

  meshes.forEach(mesh => {
    const createMaterial = (source: THREE.Material) => {
      const sourceColor = 'color' in source && source.color instanceof THREE.Color
        ? source.color
        : new THREE.Color(0xffffff);
      const presetColor = species === 'robot' ? robotPalette.get(source.name) : undefined;
      const baseColor = presetColor === undefined ? sourceColor.clone() : new THREE.Color(presetColor);
      const sourceEmissive = 'emissive' in source && source.emissive instanceof THREE.Color
        ? source.emissive.clone()
        : new THREE.Color(0x000000);
      const map = 'map' in source && source.map instanceof THREE.Texture ? source.map : null;
      const alphaMap = 'alphaMap' in source && source.alphaMap instanceof THREE.Texture
        ? source.alphaMap
        : null;
      const normalMap = 'normalMap' in source && source.normalMap instanceof THREE.Texture
        ? source.normalMap
        : null;
      const emissiveMap = 'emissiveMap' in source && source.emissiveMap instanceof THREE.Texture
        ? source.emissiveMap
        : null;
      const roughnessMap = 'roughnessMap' in source && source.roughnessMap instanceof THREE.Texture
        ? source.roughnessMap
        : null;
      const metalnessMap = 'metalnessMap' in source && source.metalnessMap instanceof THREE.Texture
        ? source.metalnessMap
        : null;
      const alphaTest = 'alphaTest' in source && typeof source.alphaTest === 'number'
        ? source.alphaTest
        : 0;
      const emissiveIntensity = 'emissiveIntensity' in source && typeof source.emissiveIntensity === 'number'
        ? source.emissiveIntensity
        : 0;
      const material = source instanceof THREE.MeshStandardMaterial
        ? source.clone()
        : new THREE.MeshStandardMaterial({
          color: baseColor,
          map,
          alphaMap,
          normalMap,
          roughnessMap,
          metalnessMap,
          alphaTest,
          transparent: source.transparent,
          opacity: source.opacity,
          side: source.side,
          emissive: sourceEmissive,
          emissiveMap,
          emissiveIntensity,
          metalness: 'metalness' in source && typeof source.metalness === 'number'
            ? source.metalness
            : 0,
          roughness: 'roughness' in source && typeof source.roughness === 'number'
            ? source.roughness
            : 0.8
        });

      material.color.copy(baseColor);
      material.emissive.copy(sourceEmissive);

      const materialName = source.name.toLowerCase();
      if (species === 'robot' && /blade|accent|main|material|black/.test(materialName)) {
        material.metalness = materialName.includes('blade') ? 0.82 : 0.68;
        material.roughness = materialName.includes('blade') ? 0.28 : 0.38;
      } else if (/skin|hair|eye|skeleton|brow/.test(materialName)) {
        material.metalness = 0.02;
        material.roughness = 0.78;
      } else if (/swat|black|grey|white|red|cloth|shirt|pants/.test(materialName)) {
        material.metalness = 0.04;
        material.roughness = 0.82;
      }

      if ((species === 'robot' && /accent|blade_edge/.test(materialName)) ||
        (species === 'skeleton' && materialName === 'glow')) {
        material.emissive.copy(baseColor).multiplyScalar(0.2);
        material.emissiveIntensity = Math.max(material.emissiveIntensity, 0.7);
      }
      material.name = source.name;
      return material;
    };

    mesh.material = Array.isArray(mesh.material)
      ? mesh.material.map(createMaterial)
      : createMaterial(mesh.material);
    mesh.castShadow = false;
    mesh.receiveShadow = false;
  });

  return {
    scene,
    animations,
    style: species === 'robot' ? 'robot' : 'human'
  };
};

export const loadFoyerCharacterAsset = (
  character?: CharacterConfig
): Promise<FoyerCharacterAsset> => {
  const species = getCharacterSpecies(character);
  let assetPromise = characterAssetPromises.get(species);
  if (!assetPromise) {
    assetPromise = loadCharacterAsset(species).catch(error => {
      characterAssetPromises.delete(species);
      throw error;
    });
    characterAssetPromises.set(species, assetPromise);
  }
  return assetPromise;
};

export const createFoyerCharacterInstance = (
  asset: FoyerCharacterAsset,
  character?: CharacterConfig,
  options: { preview?: boolean } = {}
): FoyerCharacterInstance => {
  const model = cloneSkeleton(asset.scene);
  const instanceMaterials: THREE.Material[] = [];
  const instanceGeometries: THREE.BufferGeometry[] = [];
  const species = getCharacterSpecies(character);

  if (character) {
    const accentDark = new THREE.Color(character.shirtColor).multiplyScalar(0.32);
    const colorOverrides = new Map<string, THREE.Color>();
    const addOverrides = (entries: [string, THREE.Color][]) => {
      entries.forEach(([name, color]) => colorOverrides.set(name, color));
    };

    if (species === 'robot') {
      addOverrides([
        ['Main', new THREE.Color(character.pantsColor)],
        ['Black', new THREE.Color(character.hairColor)],
        ['Accent', new THREE.Color(character.shirtColor)],
        ['Accent_Dark', accentDark],
        ['Material', new THREE.Color(character.skinColor)]
      ]);
    } else if (species === 'male') {
      addOverrides([
        ['Skin', new THREE.Color(character.skinColor)],
        ['White', new THREE.Color(character.shirtColor)],
        ['Black', new THREE.Color(character.shoesColor)],
        ['LightBlue', new THREE.Color(character.pantsColor)],
        ['Red_Dark', new THREE.Color(character.hairColor)],
        ['Red', new THREE.Color(character.hairColor)],
        ['Eyebrows', new THREE.Color(character.hairColor)]
      ]);
    } else if (species === 'female') {
      addOverrides([
        ['Skin', new THREE.Color(character.skinColor)],
        ['Hair_Brown', new THREE.Color(character.hairColor)],
        ['Brown', new THREE.Color(character.hairColor)],
        ['Swat', new THREE.Color(character.shirtColor)],
        ['Black', new THREE.Color(character.pantsColor)],
        ['Grey', new THREE.Color(character.shoesColor)]
      ]);
    } else if (species === 'alien') {
      addOverrides([
        ['Main', new THREE.Color(character.skinColor)],
        ['Stripe', new THREE.Color(character.shirtColor)]
      ]);
    } else if (species === 'skeleton') {
      addOverrides([
        ['skeleton', new THREE.Color(character.skinColor)],
        ['Glow', new THREE.Color(character.shirtColor)]
      ]);
    }

    model.traverse(object => {
      if (!(object instanceof THREE.Mesh)) return;
      const recolor = (material: THREE.Material) => {
        const color = colorOverrides.get(material.name);
        const hideMaleHair = species === 'male' && (
          (material.name === 'Red' && character.hairStyle !== 'mohawk') ||
          (material.name === 'Red_Dark' && character.hairStyle === 'bald')
        );
        const hideFemaleHair = species === 'female' && character.hairStyle === 'bald' &&
          (material.name === 'Hair_Brown' || material.name === 'Brown');
        const hideBaseDetail = hideMaleHair || hideFemaleHair ||
          (species === 'male' && material.name === 'Earrings');
        const canRecolor = color !== undefined && material instanceof THREE.MeshStandardMaterial;
        if (!hideBaseDetail && !canRecolor) return material;
        const themed = material.clone();
        if (hideBaseDetail) themed.visible = false;
        if (color && themed instanceof THREE.MeshStandardMaterial) {
          themed.color.copy(color);
          if ((species === 'robot' && /accent|blade_edge/i.test(material.name)) ||
            (species === 'skeleton' && material.name.toLowerCase() === 'glow')) {
            themed.emissive.copy(color).multiplyScalar(0.2);
          }
        }
        instanceMaterials.push(themed);
        return themed;
      };
      object.material = Array.isArray(object.material)
        ? object.material.map(recolor)
        : recolor(object.material);
    });
  }

  model.updateMatrixWorld(true);
  const bounds = new THREE.Box3().makeEmpty();
  model.traverse(object => {
    if (object instanceof THREE.Mesh && object.visible) {
      object.updateWorldMatrix(true, false);
      bounds.union(new THREE.Box3().setFromObject(object));
    }
  });
  const height = bounds.getSize(new THREE.Vector3()).y;
  if (!Number.isFinite(height) || height <= 0) {
    throw new Error('The Foyer character model has invalid dimensions.');
  }
  const modelScale = 1.8 / height;
  const bodyWidth = character?.bodyType === 'slim' ? 0.88 : character?.bodyType === 'heavy' ? 1.12 : 1;
  model.scale.set(modelScale * bodyWidth, modelScale, modelScale * bodyWidth);
  model.position.y = -bounds.min.y * modelScale;
  const root = new THREE.Group();
  root.add(model);
  const featureGroup = new THREE.Group();
  featureGroup.scale.x = bodyWidth;
  root.add(featureGroup);
  root.updateMatrixWorld(true);
  const makeFeature = (
    geometry: THREE.BufferGeometry,
    material: THREE.Material,
    position: THREE.Vector3
  ) => {
    instanceGeometries.push(geometry);
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.copy(position);
    mesh.castShadow = false;
    mesh.receiveShadow = false;
    featureGroup.add(mesh);
    return mesh;
  };

  if (character && (species === 'male' || species === 'female')) {
    const faceYOffset = species === 'female' ? 0.16 : 0;
    const hairMaterial = new THREE.MeshStandardMaterial({
      color: character.hairColor,
      roughness: 0.78
    });
    instanceMaterials.push(hairMaterial);
    if (character.hairStyle === 'mohawk') {
      if (species === 'female') {
        makeFeature(
          new THREE.CapsuleGeometry(0.025, 0.12, 3, 8),
          hairMaterial,
          new THREE.Vector3(0, 1.78, 0.1)
        );
      }
    } else if (character.hairStyle === 'long' || character.hairStyle === 'ponytail') {
      for (const side of [-1, 1]) {
        const lock = new THREE.Shape();
        lock.moveTo(-0.012, 0.08);
        lock.bezierCurveTo(-0.035, 0.02, -0.03, -0.12, -0.015, -0.23);
        lock.quadraticCurveTo(0.005, -0.27, 0.025, -0.22);
        lock.bezierCurveTo(0.017, -0.1, 0.03, 0.03, 0.012, 0.08);
        lock.closePath();
        makeFeature(
          new THREE.ExtrudeGeometry(lock, {
            depth: 0.035,
            bevelEnabled: true,
            bevelSegments: 2,
            steps: 1,
            bevelSize: 0.006,
            bevelThickness: 0.008
          }),
          hairMaterial,
          new THREE.Vector3(side * 0.115, 1.58, 0.06)
        );
      }
      if (character.hairStyle === 'ponytail') {
        const ponytail = makeFeature(
          new THREE.ConeGeometry(0.035, 0.24, 8),
          hairMaterial,
          new THREE.Vector3(0, 1.47, -0.105)
        );
        ponytail.rotation.x = -0.28;
      }
    } else if (character.hairStyle === 'curly') {
      for (const side of [-1, 0, 1]) {
        makeFeature(
          new THREE.SphereGeometry(0.055, 8, 6),
          hairMaterial,
          new THREE.Vector3(side * 0.07, 1.72, 0.1)
        );
      }
    } else if (character.hairStyle === 'braids') {
      for (const side of [-1, 1]) {
        for (let segment = 0; segment < 4; segment += 1) {
          const braidSegment = makeFeature(
            new THREE.SphereGeometry(0.026, 8, 6),
            hairMaterial,
            new THREE.Vector3(side * 0.13, 1.6 - segment * 0.065, 0.1)
          );
          braidSegment.scale.set(0.9, 1.2, 0.9);
        }
      }
    }

    if (character.accessory === 'glasses') {
      const glassesMaterial = new THREE.MeshStandardMaterial({
        color: 0x11151c,
        metalness: 0.65,
        roughness: 0.25
      });
      instanceMaterials.push(glassesMaterial);
      makeFeature(
        new THREE.BoxGeometry(0.2, 0.018, 0.018),
        glassesMaterial,
        new THREE.Vector3(0, 1.58 + faceYOffset, 0.14)
      );
      for (const side of [-1, 1]) {
        makeFeature(
          new THREE.TorusGeometry(0.035, 0.006, 6, 12),
          glassesMaterial,
          new THREE.Vector3(side * 0.045, 1.58 + faceYOffset, 0.15)
        );
      }
    } else if (character.accessory === 'headband') {
      const headband = makeFeature(
        new THREE.TorusGeometry(0.095, 0.012, 5, 16),
        hairMaterial,
        new THREE.Vector3(0, 1.68, 0.005)
      );
      headband.rotation.x = Math.PI / 2;
    } else if (character.accessory === 'mask') {
      const maskMaterial = new THREE.MeshStandardMaterial({
        color: character.shirtColor,
        roughness: 0.86
      });
      instanceMaterials.push(maskMaterial);
      makeFeature(
        new THREE.BoxGeometry(0.13, 0.075, 0.025),
        maskMaterial,
        new THREE.Vector3(0, 1.48 + faceYOffset, 0.13)
      );
    }

    const piercings = character.piercings;
    if (piercings && Object.values(piercings).some(Boolean)) {
      const headMeshes: THREE.Mesh[] = [];
      const headBounds = new THREE.Box3().makeEmpty();
      model.traverse(object => {
        if (!(object instanceof THREE.Mesh)) return;
        if (!/head|face|cube\.?026|soldier.?head/i.test(`${object.name} ${object.geometry.name}`)) return;
        if (object instanceof THREE.SkinnedMesh) object.computeBoundingBox();
        object.updateWorldMatrix(true, false);
        headMeshes.push(object);
        headBounds.union(new THREE.Box3().setFromObject(object));
      });

      if (!headMeshes.length || headBounds.isEmpty()) {
        console.warn('[FoyerCharacter] Could not find the face mesh; selected piercings were not attached.');
      } else {
        const piercingMaterial = new THREE.MeshStandardMaterial({
          color: 0xd7dce5,
          metalness: 0.82,
          roughness: 0.24
        });
        instanceMaterials.push(piercingMaterial);
        const headSize = headBounds.getSize(new THREE.Vector3());
        const headCenter = headBounds.getCenter(new THREE.Vector3());
        const raycaster = new THREE.Raycaster();
        const frontZ = headBounds.max.z + Math.max(headSize.z, 0.2);
        const faceHit = (xRatio: number, yRatio: number) => {
          raycaster.set(
            new THREE.Vector3(
              headCenter.x + headSize.x * xRatio,
              headBounds.min.y + headSize.y * yRatio,
              frontZ
            ),
            new THREE.Vector3(0, 0, -1)
          );
          return raycaster.intersectObjects(headMeshes, false)[0];
        };
        const earHit = (side: -1 | 1) => {
          raycaster.set(
            new THREE.Vector3(
              side < 0 ? headBounds.min.x - headSize.x : headBounds.max.x + headSize.x,
              headBounds.min.y + headSize.y * 0.3,
              headCenter.z
            ),
            new THREE.Vector3(-side, 0, 0)
          );
          return raycaster.intersectObjects(headMeshes, false)[0];
        };
        const attachPiercing = (
          geometry: THREE.BufferGeometry,
          hit: ReturnType<typeof faceHit>,
          label: string
        ) => {
          if (!hit?.face) {
            geometry.dispose();
            console.warn(`[FoyerCharacter] Could not anchor the ${label} piercing to the face mesh.`);
            return;
          }
          const normal = hit.face.normal
            .clone()
            .applyMatrix3(new THREE.Matrix3().getNormalMatrix(hit.object.matrixWorld))
            .normalize();
          const point = hit.point.clone().addScaledVector(normal, 0.003);
          const mesh = makeFeature(geometry, piercingMaterial, featureGroup.worldToLocal(point));
          const inverseFeatureRotation = featureGroup.getWorldQuaternion(new THREE.Quaternion()).invert();
          const localNormal = normal.applyQuaternion(inverseFeatureRotation).normalize();
          mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), localNormal);
        };

        if (piercings.septum) {
          attachPiercing(new THREE.TorusGeometry(0.012, 0.003, 6, 12), faceHit(0, 0.42), 'septum');
        }
        if (piercings.snakebites) {
          for (const side of [-1, 1] as const) {
            attachPiercing(
              new THREE.SphereGeometry(0.007, 8, 6),
              faceHit(side * 0.19, 0.27),
              'snakebites'
            );
          }
        }
        if (piercings.monroe) {
          attachPiercing(
            new THREE.SphereGeometry(0.007, 8, 6),
            faceHit(-0.2, 0.34),
            'Monroe'
          );
        }
        if (piercings.ears) {
          for (const side of [-1, 1] as const) {
            attachPiercing(
              new THREE.TorusGeometry(0.012, 0.003, 6, 12),
              earHit(side),
              'ear'
            );
          }
        }
      }
    }

    const outfit = character.outfit ?? 'casual';
    const shirtMaterial = new THREE.MeshStandardMaterial({
      color: character.shirtColor,
      roughness: 0.72
    });
    const trimMaterial = new THREE.MeshStandardMaterial({
      color: 0xbbc5d4,
      metalness: 0.55,
      roughness: 0.34
    });
    instanceMaterials.push(shirtMaterial, trimMaterial);

    if (outfit === 'casual') {
      makeFeature(
        new THREE.BoxGeometry(0.085, 0.07, 0.012),
        shirtMaterial,
        new THREE.Vector3(0.07, 1.34, 0.13)
      );
    } else if (outfit === 'streetwear') {
      const hood = makeFeature(
        new THREE.TorusGeometry(0.075, 0.02, 8, 16, Math.PI),
        shirtMaterial,
        new THREE.Vector3(0, 1.58, -0.025)
      );
      hood.rotation.z = Math.PI;
      makeFeature(
        new THREE.BoxGeometry(0.18, 0.09, 0.02),
        shirtMaterial,
        new THREE.Vector3(0, 1.27, 0.13)
      );
    } else if (outfit === 'formal') {
      makeFeature(
        new THREE.ConeGeometry(0.028, 0.18, 4),
        trimMaterial,
        new THREE.Vector3(0, 1.39, 0.14)
      );
      makeFeature(
        new THREE.BoxGeometry(0.07, 0.025, 0.012),
        trimMaterial,
        new THREE.Vector3(0, 1.49, 0.14)
      );
    } else if (outfit === 'armor') {
      const armorMaterial = new THREE.MeshStandardMaterial({
        color: 0x99a9bf,
        metalness: 0.78,
        roughness: 0.28
      });
      instanceMaterials.push(armorMaterial);
      makeFeature(
        new THREE.BoxGeometry(0.18, 0.12, 0.04),
        armorMaterial,
        new THREE.Vector3(0, 1.28, 0.18)
      );
      for (const side of [-1, 1]) {
        const shoulderPad = makeFeature(
          new THREE.SphereGeometry(0.045, 10, 8),
          armorMaterial,
          new THREE.Vector3(side * 0.17, 1.42, 0.015)
        );
        shoulderPad.scale.set(1.25, 0.65, 0.55);
      }
    } else if (outfit === 'cyberpunk') {
      const glowMaterial = new THREE.MeshStandardMaterial({
        color: 0x20ddf3,
        emissive: 0x08b8d1,
        emissiveIntensity: 0.9,
        metalness: 0.42,
        roughness: 0.2
      });
      instanceMaterials.push(glowMaterial);
      makeFeature(
        new THREE.BoxGeometry(0.2, 0.04, 0.025),
        glowMaterial,
        new THREE.Vector3(0, 1.58 + faceYOffset, 0.145)
      );
      makeFeature(
        new THREE.BoxGeometry(0.19, 0.018, 0.02),
        glowMaterial,
        new THREE.Vector3(0, 1.31, 0.15)
      );
    } else if (outfit === 'explorer') {
      const scarf = makeFeature(
        new THREE.TorusGeometry(0.065, 0.02, 8, 16),
        trimMaterial,
        new THREE.Vector3(0, 1.57, 0)
      );
      scarf.rotation.x = Math.PI / 2;
      makeFeature(
        new THREE.BoxGeometry(0.15, 0.22, 0.06),
        shirtMaterial,
        new THREE.Vector3(0, 1.35, -0.11)
      );
      const strap = makeFeature(
        new THREE.BoxGeometry(0.025, 0.32, 0.015),
        trimMaterial,
        new THREE.Vector3(0.07, 1.36, 0.13)
      );
      strap.rotation.z = -0.3;
    } else if (outfit === 'ceremonial') {
      const sash = makeFeature(
        new THREE.BoxGeometry(0.045, 0.34, 0.02),
        trimMaterial,
        new THREE.Vector3(0, 1.37, 0.145)
      );
      sash.rotation.z = -0.36;
      for (const side of [-1, 1]) {
        makeFeature(
          new THREE.SphereGeometry(0.045, 10, 8),
          trimMaterial,
          new THREE.Vector3(side * 0.15, 1.52, 0.02)
        );
      }
    }
  }

  const normalizeObjectName = (name: string) => name.replace(/[^a-z0-9]/gi, '').toLowerCase();
  const findNamedObject = (names: string[]) => {
    for (const name of names) {
      let found: THREE.Object3D | undefined;
      model.traverse(object => {
        if (!found && normalizeObjectName(object.name) === name) found = object;
      });
      if (found) return found;
    }
    return undefined;
  };
  const weaponAnchor = findNamedObject([
    'weapon',
    'handslotr',
    'wristr',
    'righthand',
    'handr',
    'palmr'
  ]);
  if (!weaponAnchor) {
    throw new Error('The Foyer character model is missing its weapon attachment bone.');
  }

  const clipEntries = asset.animations.map(clip => ({
    clip,
    name: normalizeObjectName(clip.name.split('|').pop() || clip.name)
  }));
  const findClip = (names: string[]) => {
    for (const name of names) {
      const exact = clipEntries.find(entry => entry.name === name);
      if (exact) return exact.clip;
      const suffix = clipEntries.find(entry => entry.name.endsWith(name));
      if (suffix) return suffix.clip;
    }
    return null;
  };

  const idleClip = findClip(options.preview
    ? ['idleneutral', 'idle', 'idlegunpointing', 'idlegun', 'idlea', 'idleb']
    : ['idlegunpointing', 'idlegun', 'idlea', 'idleb', 'idle']
  ) ?? clipEntries.find(entry => !entry.name.includes('death'))?.clip ?? null;
  const movingClip = findClip([
    'runshoot',
    'runninga',
    'running',
    'run',
    'walkinga',
    'walking',
    'walk'
  ]) ?? idleClip;
  const shootClip = findClip([
    'gunshoot',
    'hita',
    'punch',
    'swordslash',
    'attack',
    'throw'
  ]);
  const mixer = clipEntries.length > 0 ? new THREE.AnimationMixer(model) : null;
  const idleAction = mixer && idleClip ? mixer.clipAction(idleClip) : null;
  const movingAction = mixer && movingClip ? mixer.clipAction(movingClip) : idleAction;
  const shootAction = mixer && shootClip ? mixer.clipAction(shootClip) : null;

  if (shootAction) {
    shootAction.setLoop(THREE.LoopOnce, 1);
    shootAction.clampWhenFinished = true;
  }
  idleAction?.play();

  let isMoving = false;
  let isShooting = false;
  let currentAction = idleAction;

  const transitionToLocomotion = () => {
    const nextAction = isMoving ? movingAction : idleAction;
    if (!nextAction || currentAction === nextAction) return;
    if (!nextAction.isRunning()) nextAction.reset().play();
    currentAction?.crossFadeTo(nextAction, 0.2, false);
    currentAction = nextAction;
  };

  return {
    root,
    weaponAnchor,
    style: asset.style,
    setMoving: moving => {
      isMoving = moving;
      if (!isShooting) transitionToLocomotion();
    },
    playShoot: () => {
      if (!shootAction) return;
      shootAction.reset().play();
      if (currentAction !== shootAction) currentAction?.crossFadeTo(shootAction, 0.06, false);
      currentAction = shootAction;
      isShooting = true;
    },
    update: delta => {
      mixer?.update(delta);
      if (isShooting && shootAction && shootClip && shootAction.time >= shootClip.duration) {
        isShooting = false;
        transitionToLocomotion();
      }
    },
    dispose: () => {
      mixer?.stopAllAction();
      root.removeFromParent();
      instanceMaterials.forEach(material => material.dispose());
      instanceGeometries.forEach(geometry => geometry.dispose());
    }
  };
};
