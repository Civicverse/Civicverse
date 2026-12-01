import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { clone as cloneSkeleton } from 'three/examples/jsm/utils/SkeletonUtils.js';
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

const characterAssetPromises = new Map<FoyerCharacterAsset['style'], Promise<FoyerCharacterAsset>>();

const createToonGradient = () => {
  const gradient = new THREE.DataTexture(
    new Uint8Array([
      43, 49, 67, 255,
      91, 103, 127, 255,
      161, 174, 195, 255,
      255, 255, 255, 255
    ]),
    4,
    1,
    THREE.RGBAFormat
  );
  gradient.minFilter = THREE.NearestFilter;
  gradient.magFilter = THREE.NearestFilter;
  gradient.generateMipmaps = false;
  gradient.needsUpdate = true;
  return gradient;
};

const toonGradient = createToonGradient();
const toonPalette = new Map([
  ['Main', 0x30455e],
  ['Black', 0x101820],
  ['Blade', 0x455b70],
  ['Blade_Edge', 0x9debf0],
  ['Accent', 0x00a9c2],
  ['Accent_Dark', 0x075161],
  ['Material', 0xd4a47b]
]);

const loadCharacterAsset = async (style: FoyerCharacterAsset['style']): Promise<FoyerCharacterAsset> => {
  const loader = new GLTFLoader();
  const gltf = await loader.loadAsync(
    `${import.meta.env.BASE_URL}assets/foyer/characters/${style === 'robot' ? 'Cyberpunk_Character.glb' : 'Quaternius_Soldier.glb'}`
  );
  const meshes: THREE.Mesh[] = [];

  gltf.scene.traverse(object => {
    if (object.name === 'Sword') {
      object.visible = false;
      return;
    }
    if (object instanceof THREE.Mesh && object.visible) meshes.push(object);
  });

  meshes.forEach(mesh => {
    const toonMaterial = (source: THREE.Material) => {
      const standard = source as THREE.MeshStandardMaterial;
      const color = toonPalette.get(source.name);
      const baseColor = color === undefined ? standard.color : new THREE.Color(color);
      const emissive = standard.emissive.clone().add(baseColor.clone().multiplyScalar(0.12));
      const material = new THREE.MeshToonMaterial({
        color: baseColor,
        map: standard.map,
        alphaMap: standard.alphaMap,
        alphaTest: standard.alphaTest,
        transparent: standard.transparent,
        opacity: standard.opacity,
        side: standard.side,
        emissive,
        emissiveMap: standard.emissiveMap,
        emissiveIntensity: Math.max(standard.emissiveIntensity, 0.6),
        gradientMap: toonGradient
      });
      material.name = source.name;
      return material;
    };

    mesh.material = Array.isArray(mesh.material)
      ? mesh.material.map(toonMaterial)
      : toonMaterial(mesh.material);
    mesh.castShadow = false;
    mesh.receiveShadow = false;
  });

  return { scene: gltf.scene, animations: gltf.animations, style };
};

export const loadFoyerCharacterAsset = (
  outfit?: CharacterConfig['outfit']
): Promise<FoyerCharacterAsset> => {
  const style = outfit === 'robot' ? 'robot' : 'human';
  let assetPromise = characterAssetPromises.get(style);
  if (!assetPromise) {
    assetPromise = loadCharacterAsset(style);
    characterAssetPromises.set(style, assetPromise);
  }
  return assetPromise;
};

export const createFoyerCharacterInstance = (
  asset: FoyerCharacterAsset,
  character?: CharacterConfig
): FoyerCharacterInstance => {
  const model = cloneSkeleton(asset.scene);
  const instanceMaterials: THREE.Material[] = [];
  if (character) {
    const accentDark = new THREE.Color(character.shirtColor).multiplyScalar(0.32);
    const colorOverrides = asset.style === 'robot'
      ? new Map([
        ['Main', new THREE.Color(character.pantsColor)],
        ['Black', new THREE.Color(character.hairColor)],
        ['Accent', new THREE.Color(character.shirtColor)],
        ['Accent_Dark', accentDark],
        ['Material', new THREE.Color(character.skinColor)]
      ])
      : new Map([
        ['Black', new THREE.Color(character.shirtColor)],
        ['Swat', new THREE.Color(character.pantsColor)],
        ['Skin', new THREE.Color(character.skinColor)],
        ['Hair_Brown', new THREE.Color(character.hairColor)],
        ['Grey', new THREE.Color(character.shoesColor)]
      ]);
    model.traverse(object => {
      if (!(object instanceof THREE.Mesh)) return;
      const recolor = (material: THREE.Material) => {
        const color = colorOverrides.get(material.name);
        if (!color || !(material instanceof THREE.MeshToonMaterial)) return material;
        const themed = material.clone();
        themed.color.copy(color);
        themed.emissive.copy(color).multiplyScalar(0.12);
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

  let weaponAnchor = model.getObjectByName('Weapon');
  if (!weaponAnchor) {
    let rightWrist: THREE.Object3D | undefined;
    model.traverse(object => {
      const boneName = object.name.replace(/[^a-z0-9]/gi, '').toLowerCase();
      if (boneName === 'wristr' || boneName === 'righthand') rightWrist = object;
    });
    if (rightWrist) {
      weaponAnchor = new THREE.Object3D();
      weaponAnchor.name = 'WeaponAnchor';
      rightWrist.add(weaponAnchor);
    }
  }
  if (!weaponAnchor) {
    throw new Error('The Foyer character model is missing its weapon attachment bone.');
  }

  const modelScale = 1.8 / height;
  model.scale.setScalar(modelScale);
  model.position.y = -bounds.min.y * modelScale;

  const root = new THREE.Group();
  root.add(model);

  const clips = new Map(asset.animations.map(clip => [clip.name.split('|').pop() || clip.name, clip]));
  const getClip = (name: string) => {
    const clip = clips.get(name);
    if (!clip) throw new Error(`The Foyer character model is missing its ${name} animation.`);
    return clip;
  };
  const mixer = new THREE.AnimationMixer(model);
  const idleAction = mixer.clipAction(getClip('Idle_Gun_Pointing'));
  const movingAction = mixer.clipAction(getClip('Run_Shoot'));
  const shootClip = getClip('Gun_Shoot');
  const shootAction = mixer.clipAction(shootClip);
  shootAction.setLoop(THREE.LoopOnce, 1);
  shootAction.clampWhenFinished = true;
  idleAction.play();

  let isMoving = false;
  let isShooting = false;
  let currentAction = idleAction;

  const transitionToLocomotion = () => {
    const nextAction = isMoving ? movingAction : idleAction;
    if (currentAction === nextAction) return;
    nextAction.reset().play();
    currentAction.crossFadeTo(nextAction, 0.2, false);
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
      shootAction.reset().play();
      if (currentAction !== shootAction) currentAction.crossFadeTo(shootAction, 0.06, false);
      currentAction = shootAction;
      isShooting = true;
    },
    update: delta => {
      mixer.update(delta);
      if (isShooting && shootAction.time >= shootClip.duration) {
        isShooting = false;
        transitionToLocomotion();
      }
    },
    dispose: () => {
      mixer.stopAllAction();
      root.removeFromParent();
      instanceMaterials.forEach(material => material.dispose());
    }
  };
};
