import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

export interface FoyerWeaponModel {
  slot: number;
  model: THREE.Group;
  length: number;
  muzzleOffset: number;
  scoped: boolean;
  primaryGrip: THREE.Vector3;
  supportGrip: THREE.Vector3;
}

export interface FirstPersonArms {
  root: THREE.Group;
  left: THREE.Group;
  right: THREE.Group;
}

const WEAPON_ASSETS = [
  { slot: 1, file: 'Pistol_1.gltf', length: 0.42 },
  { slot: 2, file: 'SMG_1.gltf', length: 0.68 },
  { slot: 3, file: 'AR_4.gltf', length: 0.92 },
  { slot: 4, file: 'Sniper_1.gltf', length: 1.05, scoped: true },
  { slot: 5, file: 'Pistol_2.gltf', length: 0.42 },
  { slot: 6, file: 'SMG_2.gltf', length: 0.68 },
  { slot: 7, file: 'AR_2.gltf', length: 0.88 },
  { slot: 8, file: 'Sniper_2.gltf', length: 1.02, scoped: true }
] as const;

const weaponModelPromises = new Map<number, Promise<FoyerWeaponModel>>();

async function loadWeaponModel(
  asset: (typeof WEAPON_ASSETS)[number]
): Promise<FoyerWeaponModel> {
  const loader = new GLTFLoader();
  const gltf = await loader.loadAsync(
    `${import.meta.env.BASE_URL}assets/foyer/weapons/${asset.file}`
  );
  const scene = gltf.scene;
  scene.updateMatrixWorld(true);
  const bounds = new THREE.Box3().setFromObject(scene);
  const size = bounds.getSize(new THREE.Vector3());
  if (size.x <= 0) throw new Error(`Weapon model ${asset.file} has no forward dimension`);

  const center = bounds.getCenter(new THREE.Vector3());
  const scale = asset.length / size.x;
  scene.scale.setScalar(scale);
  scene.position.copy(center).multiplyScalar(-scale);
  scene.traverse(object => {
    if (object instanceof THREE.Mesh) {
      object.castShadow = false;
      object.receiveShadow = false;
    }
  });

  const model = new THREE.Group();
  model.rotation.y = Math.PI / 2;
  model.add(scene);
  const isPistol = asset.file.startsWith('Pistol');
  return {
    slot: asset.slot,
    model,
    length: asset.length,
    muzzleOffset: asset.length * 0.48,
    scoped: 'scoped' in asset && asset.scoped,
    primaryGrip: new THREE.Vector3(0.045, -0.13, asset.length * (isPistol ? 0.14 : 0.16)),
    supportGrip: new THREE.Vector3(
      isPistol ? -0.045 : -0.035,
      -0.13,
      asset.length * (isPistol ? 0.1 : -0.14)
    )
  };
}

export async function loadFoyerWeaponModel(slot: number): Promise<FoyerWeaponModel> {
  const asset = WEAPON_ASSETS.find(weapon => weapon.slot === slot);
  if (!asset) throw new Error(`Unknown Foyer weapon slot ${slot}`);

  let modelPromise = weaponModelPromises.get(slot);
  if (!modelPromise) {
    modelPromise = loadWeaponModel(asset).catch(error => {
      weaponModelPromises.delete(slot);
      throw error;
    });
    weaponModelPromises.set(slot, modelPromise);
  }
  return modelPromise;
}

export async function loadFoyerWeaponModels(): Promise<FoyerWeaponModel[]> {
  return Promise.all(WEAPON_ASSETS.map(asset => loadFoyerWeaponModel(asset.slot)));
}

export function createFirstPersonArms(): FirstPersonArms {
  const root = new THREE.Group();
  const sleeveMaterial = new THREE.MeshStandardMaterial({
    color: 0x293d54,
    metalness: 0.22,
    roughness: 0.78
  });
  const armorMaterial = new THREE.MeshStandardMaterial({
    color: 0x45627d,
    metalness: 0.42,
    roughness: 0.46
  });
  const gloveMaterial = new THREE.MeshStandardMaterial({
    color: 0x1b2532,
    metalness: 0.12,
    roughness: 0.86
  });
  const trimMaterial = new THREE.MeshStandardMaterial({
    color: 0x11d8e8,
    emissive: 0x0796a7,
    emissiveIntensity: 0.45,
    metalness: 0.4,
    roughness: 0.35
  });
  const addSegment = (
    arm: THREE.Group,
    start: THREE.Vector3,
    end: THREE.Vector3,
    radius: number,
    material: THREE.Material
  ) => {
    const direction = end.clone().sub(start);
    const length = direction.length();
    const mesh = new THREE.Mesh(
      new THREE.CapsuleGeometry(radius, Math.max(0.01, length - radius * 2), 4, 8),
      material
    );
    mesh.position.copy(start).add(end).multiplyScalar(0.5);
    mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), direction.normalize());
    mesh.castShadow = false;
    mesh.receiveShadow = false;
    arm.add(mesh);
  };

  const makeArm = (side: -1 | 1) => {
    const arm = new THREE.Group();
    const shoulder = new THREE.Vector3(side * 0.3, -0.23, 0.18);
    const elbow = new THREE.Vector3(side * 0.17, -0.13, 0.08);
    const wrist = new THREE.Vector3(0, 0, 0);
    addSegment(arm, shoulder, elbow, 0.095, sleeveMaterial);
    addSegment(arm, elbow, wrist, 0.072, armorMaterial);

    const cuff = new THREE.Mesh(new THREE.TorusGeometry(0.071, 0.014, 6, 14), trimMaterial);
    cuff.rotation.x = Math.PI / 2;
    cuff.position.set(0, 0, 0.015);
    arm.add(cuff);

    const palm = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.075, 0.145), gloveMaterial);
    palm.position.set(0, -0.015, -0.045);
    arm.add(palm);

    for (let finger = 0; finger < 4; finger += 1) {
      const segment = new THREE.Mesh(new THREE.CapsuleGeometry(0.014, 0.055, 3, 6), gloveMaterial);
      segment.rotation.x = -Math.PI / 2;
      segment.position.set((finger - 1.5) * 0.031, 0.022, -0.105);
      arm.add(segment);
    }

    const thumb = new THREE.Mesh(new THREE.CapsuleGeometry(0.018, 0.055, 3, 6), gloveMaterial);
    thumb.rotation.set(-Math.PI / 2, 0, -side * 0.75);
    thumb.position.set(-side * 0.075, 0.005, -0.04);
    arm.add(thumb);

    const knucklePlate = new THREE.Mesh(new THREE.BoxGeometry(0.105, 0.018, 0.05), armorMaterial);
    knucklePlate.position.set(0, 0.032, -0.055);
    arm.add(knucklePlate);
    return arm;
  };

  const left = makeArm(-1);
  const right = makeArm(1);
  root.add(left, right);
  return { root, left, right };
}
