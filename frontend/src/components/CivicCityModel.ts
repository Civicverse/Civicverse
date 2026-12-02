import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { GRAPHICS_PRESETS, type GraphicsQuality } from '../lib/gameGraphics';
import { getMidwestEnvironment, type MidwestEnvironment } from '../lib/midwestEnvironment';
import type { GalleryArtwork } from '../services/gallery';

export interface BillboardStory {
  id: string;
  title: string;
  author: string;
  category: string;
  tag: string;
  color: string;
  sourceUrl: string;
  profileUrl?: string;
  authorId?: string;
  imageUrl?: string;
  videoUrl?: string;
  mimeType?: string;
  reward?: string;
  timestamp?: string;
}

export function updateCityGalleryArtworks(
  handles: Pick<CityAnimationHandles, 'galleryArtworkGroup'>,
  artworks: GalleryArtwork[]
): void {
  const group = handles.galleryArtworkGroup;
  const signature = artworks.map(artwork => `${artwork.id}:${artwork.imageUrl}`).join('|');
  if (group.userData.artworkSignature === signature) return;
  group.userData.artworkSignature = signature;

  group.traverse(object => {
    if (!(object instanceof THREE.Mesh)) return;
    object.geometry.dispose();
    const materials = Array.isArray(object.material) ? object.material : [object.material];
    materials.forEach(material => {
      if (material instanceof THREE.MeshBasicMaterial && material.map) material.map.dispose();
      material.dispose();
    });
  });
  group.clear();
  if (!artworks.length) return;

  const wallWidth = 19.5;
  const wallDepth = 17.5;
  const wallHeight = 5.7;
  const artworksPerWall = Math.ceil(artworks.length / 3);
  const columns = Math.max(1, Math.ceil(Math.sqrt(artworksPerWall * (wallWidth / wallHeight))));
  const rows = Math.ceil(artworksPerWall / columns);
  const slotWidth = wallWidth / columns;
  const slotHeight = wallHeight / rows;
  const frameWidth = Math.min(2.6, slotWidth * 0.82);
  const frameHeight = Math.min(1.9, slotHeight * 0.82);
  const loader = new THREE.TextureLoader();
  const backingMaterial = new THREE.MeshStandardMaterial({
    color: 0x152235,
    metalness: 0.68,
    roughness: 0.32,
    emissive: 0x07121d,
    emissiveIntensity: 0.25
  });

  artworks.forEach((artwork, index) => {
    const wall = index % 3;
    const indexOnWall = Math.floor(index / 3);
    const column = indexOnWall % columns;
    const row = Math.floor(indexOnWall / columns);
    const x = -wallWidth / 2 + (column + 0.5) * slotWidth;
    const z = -wallDepth / 2 + (column + 0.5) * slotWidth;
    const y = 1.25 + (row + 0.5) * slotHeight;
    const frame = new THREE.Mesh(
      new THREE.BoxGeometry(frameWidth + 0.18, frameHeight + 0.18, 0.16),
      backingMaterial
    );
    if (wall === 0) frame.position.set(x, y, -10.92);
    else if (wall === 1) {
      frame.position.set(-11.92, y, z);
      frame.rotation.y = Math.PI / 2;
    } else {
      frame.position.set(11.92, y, z);
      frame.rotation.y = -Math.PI / 2;
    }
    group.add(frame);

    const imageMaterial = new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide, toneMapped: false });
    const image = new THREE.Mesh(new THREE.PlaneGeometry(frameWidth, frameHeight), imageMaterial);
    image.position.copy(frame.position);
    image.rotation.copy(frame.rotation);
    image.position.add(new THREE.Vector3(0, 0, 0.1).applyEuler(frame.rotation));
    image.userData.galleryArtworkId = artwork.id;
    image.userData.galleryArtworkTitle = artwork.title;
    group.add(image);

    loader.load(
      artwork.imageUrl,
      texture => {
        if (!image.parent) {
          texture.dispose();
          return;
        }
        texture.colorSpace = THREE.SRGBColorSpace;
        texture.anisotropy = 4;
        imageMaterial.map = texture;
        imageMaterial.needsUpdate = true;
      },
      undefined,
      error => console.warn(`[CivicGallery] Could not load artwork "${artwork.title}".`, error)
    );
  });
}

export interface BillboardHandle {
  mesh: THREE.Mesh;
  canvas: HTMLCanvasElement;
  context: CanvasRenderingContext2D;
  texture: THREE.CanvasTexture;
  stories: BillboardStory[];
  currentStoryIdx: number;
  lastSwitchTime: number;
  width: number;
  height: number;
  lastRenderTime?: number;
  update: (elapsed: number, delta: number) => void;
}

export interface ShootingStar {
  line: THREE.Line;
  startPos: THREE.Vector3;
  dir: THREE.Vector3;
  speed: number;
  progress: number;
  length: number;
  active: boolean;
  nextTriggerTime: number;
}

export interface TrafficSignalMaterials {
  uAxis: [THREE.MeshStandardMaterial, THREE.MeshStandardMaterial, THREE.MeshStandardMaterial];
  vAxis: [THREE.MeshStandardMaterial, THREE.MeshStandardMaterial, THREE.MeshStandardMaterial];
}

export interface CityAnimationHandles {
  gatGroup?: THREE.Group;
  holidayTreeGroup: THREE.Group;
  holidayTreeLights: Array<{ light: THREE.PointLight; baseIntensity: number }>;
  billboards: BillboardHandle[];
  shootingStars: ShootingStar[];
  fogBankGroup: THREE.Group;
  fogBanks: FogBankHandle[];
  cloudGroup: THREE.Group;
  clouds: FogBankHandle[];
  weatherGroup: THREE.Group;
  lastWeatherParticleUpdate: number;
  starPoints?: THREE.Points;
  sunGroup?: THREE.Group;
  nebulaGroup?: THREE.Group;
  moonGroup?: THREE.Group;
  beaconLights: THREE.Mesh[];
  streetSpotLights: THREE.SpotLight[];
  streetLightLimit: number;
  lastStreetLightUpdate: number;
  trafficSignals: TrafficSignalMaterials;
  buildingFacadeMaterial: THREE.MeshPhysicalMaterial;
  buildingCladdingMaterial: THREE.MeshStandardMaterial;
  puddles: THREE.InstancedMesh;
  puddleMaterial: THREE.MeshPhysicalMaterial;
  asphaltMaterial: THREE.MeshStandardMaterial;
  deciduousCanopy: THREE.InstancedMesh;
  flowerInstances: THREE.InstancedMesh[];
  rainDrops: THREE.LineSegments;
  rainBasePositions: Float32Array;
  snowFlakes: THREE.Points;
  snowBasePositions: Float32Array;
  weatherParticleCount: number;
  vehicles: DriveableVehicleHandle[];
  collisionObstacles: CollisionObstacle[];
  walkableSurfaces: WalkableSurface[];
  mallElevators: MallElevatorHandle[];
  galleryArtworkGroup: THREE.Group;
  galleryInterior: {
    x: number;
    z: number;
    halfWidth: number;
    halfDepth: number;
    floorHeight: number;
    entranceZ: number;
  };
  bridge: SkyBridgeHandle;
}

export interface FogBankHandle {
  sprite: THREE.Sprite;
  originX: number;
  originY: number;
  originZ: number;
  driftX: number;
  driftZ: number;
  phase: number;
  baseOpacity: number;
}

export interface CollisionObstacle {
  x: number;
  z: number;
  halfWidth: number;
  halfDepth: number;
  rotationY: number;
}

export interface WalkableSurface {
  x: number;
  z: number;
  width: number;
  depth: number;
  cornerRadius: number;
  rotationY: number;
  height: number;
  slopeRise?: number;
  boundary?: Array<{ x: number; z: number }>;
  innerWidth?: number;
  innerDepth?: number;
  innerCornerRadius?: number;
}

export interface MallElevatorHandle {
  x: number;
  z: number;
  car: THREE.Group;
  stops: number[];
  currentStopIndex: number;
  targetStopIndex: number;
  pickupStopIndex?: number;
  rideDestinationIndex?: number;
  isCarryingPlayer: boolean;
  surface: WalkableSurface;
}

export interface DriveableVehicleHandle {
  group: THREE.Group;
  label: string;
  profile: VehicleProfile;
  length: number;
  width: number;
  wheelRadius: number;
  cockpitHeight: number;
  cockpitOffsetZ: number;
  collisionRadius: number;
  maxSpeed: number;
  maxReverseSpeed: number;
  acceleration: number;
  brakeForce: number;
  coastDrag: number;
  steeringRate: number;
  wheels: THREE.Group[];
  readonly damage: number;
  applyDamage: (amount: number) => number;
}

export type VehicleProfile = 'sedan' | 'sports' | 'motorcycle' | 'semi' | 'canAm';

export interface SkyBridgeHandle {
  axisX: number;
  axisZ: number;
  sideX: number;
  sideZ: number;
  startDistance: number;
  endDistance: number;
  halfWidth: number;
  heightAt: (distance: number) => number;
}

interface MallSide {
  axis: 'x' | 'z';
  sign: -1 | 1;
}

interface MallWing {
  u: number;
  v: number;
  accent: number;
  facade: number;
  clockwiseSide: MallSide;
  counterClockwiseSide: MallSide;
}

const MALL_BRIDGE_HEIGHT = 52;
const MALL_BRIDGE_WIDTH = 12;
const MALL_BRIDGE_PORTAL_WIDTH = 13.2;
const MALL_FLOOR_HEIGHT = 0.62;
const MALL_FLOOR_LEVELS = [13, 26, 39, MALL_BRIDGE_HEIGHT];
const MALL_FOOTPRINT_EXPANSION = 4;
const MALL_STREET_SETBACK = 1;
const MALL_RING_WIDTH = 8.5;
const MALL_SHOP_DEPTH = 5.4;
const MALL_STORE_FRONT_WIDTH = 6.2;
const MALL_STORE_DOOR_WIDTH = 5.2;
const MALL_STORE_FRONT_HEIGHT = 4.6;
const MALL_STORE_FRONT_CENTER_Y = MALL_FLOOR_HEIGHT + MALL_STORE_FRONT_HEIGHT / 2;
const MALL_PODIUM_BOTTOM = 5.4;
const MALL_LOWER_NEON_Y = 5.6;
const MALL_SKYWAY_OPENING_BOTTOM = MALL_BRIDGE_HEIGHT - 1.6;
const MALL_SKYWAY_OPENING_TOP = MALL_BRIDGE_HEIGHT + 2.4;
const MALL_WINGS: MallWing[] = [
  {
    u: -42, v: 42, accent: 0xff4fd8, facade: 0x8eafbe,
    clockwiseSide: { axis: 'x', sign: 1 },
    counterClockwiseSide: { axis: 'z', sign: -1 }
  },
  {
    u: 42, v: 42, accent: 0x37d8ff, facade: 0x789eae,
    clockwiseSide: { axis: 'z', sign: -1 },
    counterClockwiseSide: { axis: 'x', sign: -1 }
  },
  {
    u: 42, v: -42, accent: 0xffb64d, facade: 0xa0b6be,
    clockwiseSide: { axis: 'x', sign: -1 },
    counterClockwiseSide: { axis: 'z', sign: 1 }
  },
  {
    u: -42, v: -42, accent: 0x9d87ff, facade: 0x7796a7,
    clockwiseSide: { axis: 'z', sign: 1 },
    counterClockwiseSide: { axis: 'x', sign: 1 }
  }
];

// =========================================================================
// PHOTOREALISTIC PROCEDURAL PBR TEXTURES & SYNTHWAVE GENERATORS
// =========================================================================

function createAsphaltPBR(): { map: THREE.CanvasTexture; normalMap: THREE.CanvasTexture; roughnessMap: THREE.CanvasTexture } {
  const size = 1024;
  const cDiff = document.createElement('canvas');
  cDiff.width = size;
  cDiff.height = size;
  const ctxD = cDiff.getContext('2d')!;

  ctxD.fillStyle = '#555960';
  ctxD.fillRect(0, 0, size, size);

  const dData = ctxD.getImageData(0, 0, size, size);
  const pixels = dData.data;
  const heightBuffer = new Float32Array(size * size);

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const idx = (y * size + x) * 4;
      const rand = (Math.random() - 0.5) * 18;

      const v = Math.min(255, Math.max(0, 86 + rand));
      heightBuffer[y * size + x] = v / 255;

      pixels[idx + 0] = Math.min(255, Math.max(0, v + (Math.random() - 0.5) * 6));
      pixels[idx + 1] = Math.min(255, Math.max(0, v + 1 + (Math.random() - 0.5) * 4));
      pixels[idx + 2] = Math.min(255, Math.max(0, v + 3 + (Math.random() - 0.5) * 4));
      pixels[idx + 3] = 255;
    }
  }
  ctxD.putImageData(dData, 0, 0);

  for (let fleck = 0; fleck < 700; fleck += 1) {
    const tone = 52 + Math.floor(Math.random() * 52);
    ctxD.fillStyle = `rgba(${tone}, ${tone + 3}, ${tone + 6}, ${0.025 + Math.random() * 0.045})`;
    ctxD.beginPath();
    ctxD.ellipse(
      Math.random() * size,
      Math.random() * size,
      1 + Math.random() * 5,
      1 + Math.random() * 3,
      Math.random() * Math.PI,
      0,
      Math.PI * 2
    );
    ctxD.fill();
  }

  const map = new THREE.CanvasTexture(cDiff);
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(1, 1);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 16;

  const cNorm = document.createElement('canvas');
  cNorm.width = size;
  cNorm.height = size;
  const ctxN = cNorm.getContext('2d')!;
  const nData = ctxN.createImageData(size, size);
  const nPix = nData.data;

  for (let y = 0; y < size; y++) {
    const yPrev = (y - 1 + size) % size;
    const yNext = (y + 1) % size;
    for (let x = 0; x < size; x++) {
      const xPrev = (x - 1 + size) % size;
      const xNext = (x + 1) % size;

      const dx = (heightBuffer[y * size + xNext] - heightBuffer[y * size + xPrev]) * 0.55;
      const dy = (heightBuffer[yNext * size + x] - heightBuffer[yPrev * size + x]) * 0.55;
      const dz = 1.0;

      const len = Math.sqrt(dx * dx + dy * dy + dz * dz);
      const nx = ((-dx / len) * 0.5 + 0.5) * 255;
      const ny = ((-dy / len) * 0.5 + 0.5) * 255;
      const nz = (dz / len) * 255;

      const idx = (y * size + x) * 4;
      nPix[idx + 0] = nx;
      nPix[idx + 1] = ny;
      nPix[idx + 2] = nz;
      nPix[idx + 3] = 255;
    }
  }
  ctxN.putImageData(nData, 0, 0);

  const normalMap = new THREE.CanvasTexture(cNorm);
  normalMap.wrapS = THREE.RepeatWrapping;
  normalMap.wrapT = THREE.RepeatWrapping;
  normalMap.repeat.set(1, 1);
  normalMap.anisotropy = 16;

  const cRough = document.createElement('canvas');
  cRough.width = size;
  cRough.height = size;
  const ctxR = cRough.getContext('2d')!;
  const rData = ctxR.createImageData(size, size);
  const rPix = rData.data;

  for (let i = 0; i < size * size; i++) {
    const h = heightBuffer[i];
    const rVal = Math.floor(210 + h * 34 + (Math.random() - 0.5) * 10);
    const idx = i * 4;
    rPix[idx + 0] = rVal;
    rPix[idx + 1] = rVal;
    rPix[idx + 2] = rVal;
    rPix[idx + 3] = 255;
  }
  ctxR.putImageData(rData, 0, 0);

  const roughnessMap = new THREE.CanvasTexture(cRough);
  roughnessMap.wrapS = THREE.RepeatWrapping;
  roughnessMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.repeat.set(1, 1);
  roughnessMap.anisotropy = 16;

  return { map, normalMap, roughnessMap };
}

function createConcretePBR(
  repeats = 8,
  sidewalkFinish = false
): { map: THREE.CanvasTexture; normalMap: THREE.CanvasTexture; roughnessMap: THREE.CanvasTexture } {
  const size = 1024;
  const cDiff = document.createElement('canvas');
  cDiff.width = size;
  cDiff.height = size;
  const ctxD = cDiff.getContext('2d')!;

  ctxD.fillStyle = sidewalkFinish ? '#62696a' : '#82888f';
  ctxD.fillRect(0, 0, size, size);

  const dData = ctxD.getImageData(0, 0, size, size);
  const pix = dData.data;
  for (let i = 0; i < size * size * 4; i += 4) {
    const r = (Math.random() - 0.5) * (sidewalkFinish ? 22 : 16);
    pix[i + 0] = Math.min(255, Math.max(0, pix[i + 0] + r));
    pix[i + 1] = Math.min(255, Math.max(0, pix[i + 1] + r));
    pix[i + 2] = Math.min(255, Math.max(0, pix[i + 2] + r - 2));
  }
  ctxD.putImageData(dData, 0, 0);

  if (sidewalkFinish) {
    const tileSize = size / 4;
    const tileColors = ['#adb3b1', '#a4aaa9', '#b4b9b6', '#a9afad'];
    for (let row = 0; row < 4; row += 1) {
      const offsetX = row % 2 === 0 ? 0 : tileSize / 2;
      for (let column = -1; column < 5; column += 1) {
        const x = column * tileSize + offsetX;
        const y = row * tileSize;
        ctxD.fillStyle = tileColors[(row * 3 + column + 4) % tileColors.length];
        ctxD.fillRect(x + 5, y + 5, tileSize - 10, tileSize - 10);
        ctxD.fillStyle = 'rgba(230, 235, 231, 0.34)';
        ctxD.fillRect(x + 6, y + 6, tileSize - 12, 3);
        ctxD.fillRect(x + 6, y + 6, 3, tileSize - 12);
        ctxD.fillStyle = 'rgba(40, 46, 46, 0.22)';
        ctxD.fillRect(x + 6, y + tileSize - 9, tileSize - 12, 3);
        ctxD.fillRect(x + tileSize - 9, y + 6, 3, tileSize - 12);
      }
    }
  }

  for (let fleck = 0; fleck < 1400; fleck += 1) {
    const tone = 86 + Math.floor(Math.random() * 92);
    const grainOpacity = sidewalkFinish
      ? 0.08 + Math.random() * 0.1
      : 0.035 + Math.random() * 0.08;
    ctxD.fillStyle = `rgba(${tone}, ${tone + 3}, ${tone + 6}, ${grainOpacity})`;
    ctxD.beginPath();
    ctxD.ellipse(
      Math.random() * size,
      Math.random() * size,
      0.7 + Math.random() * 3.2,
      0.6 + Math.random() * 2.4,
      Math.random() * Math.PI,
      0,
      Math.PI * 2
    );
    ctxD.fill();
  }
  for (let stain = 0; stain < 34; stain += 1) {
    const tone = 84 + Math.floor(Math.random() * 34);
    ctxD.fillStyle = `rgba(${tone}, ${tone + 4}, ${tone + 7}, ${sidewalkFinish ? 0.075 : 0.045})`;
    ctxD.beginPath();
    ctxD.ellipse(
      Math.random() * size,
      Math.random() * size,
      28 + Math.random() * 90,
      18 + Math.random() * 58,
      Math.random() * Math.PI,
      0,
      Math.PI * 2
    );
    ctxD.fill();
  }

  if (sidewalkFinish) {
    for (let crack = 0; crack < 18; crack += 1) {
      const slabX = (crack % 2) * (size / 2);
      const slabY = (Math.floor(crack / 2) % 2) * (size / 2);
      let x = slabX + 48 + Math.random() * (size / 2 - 96);
      let y = slabY + 48 + Math.random() * (size / 2 - 96);
      ctxD.strokeStyle = `rgba(48, 54, 59, ${0.12 + Math.random() * 0.12})`;
      ctxD.lineWidth = 0.7 + Math.random() * 0.8;
      ctxD.beginPath();
      ctxD.moveTo(x, y);
      for (let segment = 0; segment < 4; segment += 1) {
        x += (Math.random() - 0.5) * 15;
        y += (Math.random() - 0.5) * 15;
        ctxD.lineTo(x, y);
      }
      ctxD.stroke();
    }
  }

  if (!sidewalkFinish) {
    ctxD.strokeStyle = 'rgba(45, 50, 56, 0.45)';
    ctxD.lineWidth = 4;
    ctxD.beginPath();
    ctxD.moveTo(0, size / 2);
    ctxD.lineTo(size, size / 2);
    ctxD.moveTo(size / 2, 0);
    ctxD.lineTo(size / 2, size);
    ctxD.stroke();
    ctxD.strokeRect(0, 0, size, size);
  }

  const map = new THREE.CanvasTexture(cDiff);
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(repeats, repeats);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 16;

  const cNorm = document.createElement('canvas');
  cNorm.width = size;
  cNorm.height = size;
  const ctxN = cNorm.getContext('2d')!;
  ctxN.fillStyle = '#8080ff';
  ctxN.fillRect(0, 0, size, size);
  if (!sidewalkFinish) {
    ctxN.strokeStyle = '#6060e0';
    ctxN.lineWidth = 4;
    ctxN.strokeRect(0, 0, size, size);
    ctxN.beginPath();
    ctxN.moveTo(0, size / 2);
    ctxN.lineTo(size, size / 2);
    ctxN.moveTo(size / 2, 0);
    ctxN.lineTo(size / 2, size);
    ctxN.stroke();
  }
  for (let grain = 0; grain < 900; grain += 1) {
    const radius = 0.7 + Math.random() * 2;
    ctxN.fillStyle = Math.random() < 0.5
      ? 'rgba(116, 138, 255, 0.22)'
      : 'rgba(142, 119, 255, 0.18)';
    ctxN.beginPath();
    ctxN.ellipse(
      Math.random() * size,
      Math.random() * size,
      radius,
      radius * (0.5 + Math.random()),
      Math.random() * Math.PI,
      0,
      Math.PI * 2
    );
    ctxN.fill();
  }

  const normalMap = new THREE.CanvasTexture(cNorm);
  normalMap.wrapS = THREE.RepeatWrapping;
  normalMap.wrapT = THREE.RepeatWrapping;
  normalMap.repeat.set(repeats, repeats);
  normalMap.anisotropy = 16;

  const cRough = document.createElement('canvas');
  cRough.width = size;
  cRough.height = size;
  const ctxR = cRough.getContext('2d')!;
  ctxR.fillStyle = '#a8b0b8';
  ctxR.fillRect(0, 0, size, size);
  for (let grain = 0; grain < 700; grain += 1) {
    const tone = 112 + Math.floor(Math.random() * 96);
    ctxR.fillStyle = `rgba(${tone}, ${tone}, ${tone}, ${sidewalkFinish ? 0.24 : 0.16})`;
    ctxR.beginPath();
    ctxR.ellipse(
      Math.random() * size,
      Math.random() * size,
      1 + Math.random() * 3,
      1 + Math.random() * 2,
      Math.random() * Math.PI,
      0,
      Math.PI * 2
    );
    ctxR.fill();
  }

  const roughnessMap = new THREE.CanvasTexture(cRough);
  roughnessMap.wrapS = THREE.RepeatWrapping;
  roughnessMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.repeat.set(repeats, repeats);
  roughnessMap.anisotropy = 16;

  return { map, normalMap, roughnessMap };
}

function createStainlessSteelPBR(): { map: THREE.CanvasTexture; normalMap: THREE.CanvasTexture; roughnessMap: THREE.CanvasTexture } {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#b8c4d0';
  ctx.fillRect(0, 0, size, size);

  for (let y = 0; y < size; y++) {
    const bright = Math.floor(180 + Math.random() * 75);
    const a = 0.08 + Math.random() * 0.16;
    ctx.fillStyle = `rgba(${bright}, ${bright + 2}, ${bright + 8}, ${a})`;
    ctx.fillRect(0, y, size, 1);
  }

  const map = new THREE.CanvasTexture(canvas);
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(4, 4);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 16;

  const cNorm = document.createElement('canvas');
  cNorm.width = size;
  cNorm.height = size;
  const ctxN = cNorm.getContext('2d')!;
  ctxN.fillStyle = '#8080ff';
  ctxN.fillRect(0, 0, size, size);
  for (let y = 0; y < size; y += 2) {
    const ny = Math.floor(126 + (Math.random() - 0.5) * 8);
    ctxN.fillStyle = `rgb(128, ${ny}, 255)`;
    ctxN.fillRect(0, y, size, 1);
  }
  const normalMap = new THREE.CanvasTexture(cNorm);
  normalMap.wrapS = THREE.RepeatWrapping;
  normalMap.wrapT = THREE.RepeatWrapping;
  normalMap.repeat.set(4, 4);

  const cRough = document.createElement('canvas');
  cRough.width = size;
  cRough.height = size;
  const ctxR = cRough.getContext('2d')!;
  ctxR.fillStyle = '#c2c8ce';
  ctxR.fillRect(0, 0, size, size);
  const roughnessMap = new THREE.CanvasTexture(cRough);
  roughnessMap.wrapS = THREE.RepeatWrapping;
  roughnessMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.repeat.set(4, 4);

  return { map, normalMap, roughnessMap };
}

function createTactilePaverTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#facc15';
  ctx.fillRect(0, 0, size, size);

  const numDomes = 8;
  const spacing = size / numDomes;
  for (let r = 0; r < numDomes; r++) {
    for (let c = 0; c < numDomes; c++) {
      const cx = c * spacing + spacing / 2;
      const cy = r * spacing + spacing / 2;
      const rad = spacing * 0.28;

      ctx.beginPath();
      ctx.arc(cx, cy, rad, 0, Math.PI * 2);
      ctx.fillStyle = '#eab308';
      ctx.fill();

      ctx.beginPath();
      ctx.arc(cx - rad * 0.25, cy - rad * 0.25, rad * 0.45, 0, Math.PI * 2);
      ctx.fillStyle = '#fef08a';
      ctx.fill();
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 2);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createManholeTexture(): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#1c1f24';
  ctx.fillRect(0, 0, size, size);

  const cx = size / 2, cy = size / 2;
  ctx.beginPath();
  ctx.arc(cx, cy, size * 0.48, 0, Math.PI * 2);
  ctx.fillStyle = '#181a1f';
  ctx.fill();
  ctx.lineWidth = 10;
  ctx.strokeStyle = '#383e47';
  ctx.stroke();

  for (const r of [size * 0.40, size * 0.32, size * 0.24, size * 0.16]) {
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.lineWidth = 6;
    ctx.strokeStyle = '#2d333b';
    ctx.stroke();
  }

  for (let i = 0; i < 16; i++) {
    const angle = (i / 16) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(angle) * (size * 0.16), cy + Math.sin(angle) * (size * 0.16));
    ctx.lineTo(cx + Math.cos(angle) * (size * 0.46), cy + Math.sin(angle) * (size * 0.46));
    ctx.lineWidth = 5;
    ctx.strokeStyle = '#383e47';
    ctx.stroke();
  }

  ctx.fillStyle = '#0a0c0e';
  ctx.fillRect(cx - 24, cy - 8, 48, 16);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createParcelGroundTexture(): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#585e64';
  ctx.fillRect(0, 0, size, size);

  const imgData = ctx.getImageData(0, 0, size, size);
  const p = imgData.data;
  for (let i = 0; i < size * size * 4; i += 4) {
    const n = (Math.random() - 0.5) * 18;
    p[i + 0] = Math.min(255, Math.max(0, p[i + 0] + n));
    p[i + 1] = Math.min(255, Math.max(0, p[i + 1] + n + 1));
    p[i + 2] = Math.min(255, Math.max(0, p[i + 2] + n + 2));
  }
  ctx.putImageData(imgData, 0, 0);

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(16, 16);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createSkyscraperFacadeTexture(): {
  map: THREE.CanvasTexture;
  emissiveMap: THREE.CanvasTexture;
  normalMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
} {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const emissiveCanvas = document.createElement('canvas');
  emissiveCanvas.width = size;
  emissiveCanvas.height = size;
  const emissiveCtx = emissiveCanvas.getContext('2d')!;
  const heightCanvas = document.createElement('canvas');
  heightCanvas.width = size;
  heightCanvas.height = size;
  const heightCtx = heightCanvas.getContext('2d')!;
  const roughnessCanvas = document.createElement('canvas');
  roughnessCanvas.width = size;
  roughnessCanvas.height = size;
  const roughnessCtx = roughnessCanvas.getContext('2d')!;

  const facadeGradient = ctx.createLinearGradient(0, 0, size, size);
  facadeGradient.addColorStop(0, '#405a6b');
  facadeGradient.addColorStop(0.5, '#263f52');
  facadeGradient.addColorStop(1, '#152a3a');
  ctx.fillStyle = facadeGradient;
  ctx.fillRect(0, 0, size, size);
  emissiveCtx.fillStyle = '#000000';
  emissiveCtx.fillRect(0, 0, size, size);
  emissiveCtx.globalAlpha = 1;
  heightCtx.fillStyle = '#bcbcbc';
  heightCtx.fillRect(0, 0, size, size);
  roughnessCtx.fillStyle = '#e8e8e8';
  roughnessCtx.fillRect(0, 0, size, size);

  const rows = 8;
  const cols = 8;
  const cellW = size / cols;
  const cellH = size / rows;

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const seed = (r * 11 + c * 17) % 29;
      const windowX = c * cellW + 5;
      const windowY = r * cellH + 4;
      const windowW = cellW - 10;
      const windowH = cellH - 8;
      const isLit = [1, 3, 6, 9, 13, 16, 19, 23, 27].includes(seed);
      const lightColor = ['#fff0a8', '#ffe06a', '#ffd452'][seed % 3];

      heightCtx.fillStyle = '#e0e0e0';
      heightCtx.fillRect(c * cellW + 2, r * cellH + 2, cellW - 4, cellH - 4);
      heightCtx.fillStyle = '#555555';
      heightCtx.fillRect(windowX, windowY, windowW, windowH);
      heightCtx.fillStyle = '#c9c9c9';
      heightCtx.fillRect(windowX + 2, windowY + 2, windowW - 4, 3);
      heightCtx.fillRect(windowX + 2, windowY + windowH - 4, windowW - 4, 3);
      roughnessCtx.fillStyle = '#505050';
      roughnessCtx.fillRect(windowX, windowY, windowW, windowH);

      ctx.fillStyle = (r + c) % 2 === 0 ? '#344e60' : '#263f52';
      ctx.fillRect(c * cellW + 2, r * cellH + 2, cellW - 4, cellH - 4);
      ctx.fillStyle = 'rgba(181, 197, 207, 0.15)';
      ctx.fillRect(c * cellW + 3, (r + 1) * cellH - 3, cellW - 6, 1.5);
      heightCtx.fillStyle = '#c9c9c9';
      heightCtx.fillRect(c * cellW + 3, (r + 1) * cellH - 3, cellW - 6, 2);
      roughnessCtx.fillStyle = '#c8c8c8';
      roughnessCtx.fillRect(c * cellW + 3, (r + 1) * cellH - 3, cellW - 6, 2);
      ctx.fillStyle = isLit ? '#c29c64' : '#102333';
      ctx.fillRect(windowX, windowY, windowW, windowH);

      if (isLit) {
        const roomGradient = ctx.createLinearGradient(0, windowY, 0, windowY + windowH);
        roomGradient.addColorStop(0, '#ffe4a0');
        roomGradient.addColorStop(0.44, '#d6a64f');
        roomGradient.addColorStop(1, '#58401e');
        ctx.fillStyle = roomGradient;
        ctx.fillRect(windowX + 2, windowY + 2, windowW - 4, windowH - 4);

        const furnitureColor = 'rgba(43, 35, 27, 0.88)';
        const furnitureY = windowY + windowH * 0.62;
        ctx.fillStyle = furnitureColor;
        if (seed % 3 === 0) {
          ctx.fillRect(windowX + 8, furnitureY, windowW * 0.56, windowH * 0.2);
          ctx.fillRect(windowX + 11, furnitureY + windowH * 0.2, 3, windowH * 0.13);
          ctx.fillRect(windowX + windowW * 0.56, furnitureY + windowH * 0.2, 3, windowH * 0.13);
          ctx.fillRect(windowX + 12, windowY + windowH * 0.42, windowW * 0.23, windowH * 0.08);
          ctx.fillRect(windowX + windowW * 0.34, windowY + windowH * 0.48, 3, windowH * 0.14);
        } else if (seed % 3 === 1) {
          ctx.fillRect(windowX + 8, furnitureY, windowW * 0.68, 4);
          ctx.fillRect(windowX + 12, furnitureY + 4, 3, windowH * 0.26);
          ctx.fillRect(windowX + windowW * 0.62, furnitureY + 4, 3, windowH * 0.26);
          ctx.fillRect(windowX + windowW * 0.42, windowY + windowH * 0.34, 12, 10);
          ctx.fillRect(windowX + windowW * 0.50, windowY + windowH * 0.34 + 10, 3, 5);
        } else {
          ctx.fillRect(windowX + windowW * 0.25, furnitureY + windowH * 0.08, windowW * 0.36, 3);
          ctx.fillRect(windowX + windowW * 0.29, furnitureY + windowH * 0.11, 3, windowH * 0.2);
          ctx.fillRect(windowX + windowW * 0.56, furnitureY + windowH * 0.11, 3, windowH * 0.2);
          ctx.fillStyle = 'rgba(35, 48, 29, 0.95)';
          ctx.fillRect(windowX + windowW * 0.72, windowY + windowH * 0.42, 4, windowH * 0.4);
          ctx.beginPath();
          ctx.arc(windowX + windowW * 0.74, windowY + windowH * 0.38, 9, 0, Math.PI * 2);
          ctx.fill();
        }

        const screenX = windowX + windowW * (0.18 + (seed % 3) * 0.18);
        const screenY = windowY + windowH * 0.34;
        ctx.fillStyle = seed % 2 === 0
          ? 'rgba(93, 197, 216, 0.86)'
          : 'rgba(255, 213, 145, 0.86)';
        ctx.fillRect(screenX, screenY, windowW * 0.2, windowH * 0.16);
        ctx.fillStyle = 'rgba(235, 239, 223, 0.8)';
        ctx.fillRect(screenX + 2, screenY + 2, windowW * 0.13, 2);
        ctx.fillStyle = 'rgba(255, 228, 166, 0.5)';
        ctx.beginPath();
        ctx.arc(windowX + windowW * 0.82, windowY + windowH * 0.3, 5, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = 'rgba(255, 232, 178, 0.66)';
        ctx.fillRect(windowX + 4, windowY + 4, windowW - 8, 3);
        ctx.fillStyle = 'rgba(255, 224, 152, 0.45)';
        ctx.fillRect(windowX + windowW * 0.48, windowY + 5, 2, windowH - 10);
        ctx.fillStyle = 'rgba(60, 42, 24, 0.62)';
        ctx.fillRect(windowX + 2, windowY + windowH * 0.86, windowW - 4, windowH * 0.1);
      } else {
        ctx.fillStyle = 'rgba(91, 145, 180, 0.18)';
        ctx.fillRect(windowX + 2, windowY + 2, windowW - 4, 3);
        ctx.fillStyle = 'rgba(2, 7, 13, 0.48)';
        ctx.fillRect(windowX + 2, windowY + windowH * 0.72, windowW - 4, windowH * 0.22);
      }

      emissiveCtx.fillStyle = lightColor;
      emissiveCtx.fillRect(c * cellW + 3, r * cellH + 3, cellW - 6, cellH - 6);

      const glassSheen = ctx.createLinearGradient(windowX, windowY, windowX + windowW, windowY + windowH);
      glassSheen.addColorStop(0, 'rgba(154, 204, 224, 0.18)');
      glassSheen.addColorStop(0.38, 'rgba(40, 76, 98, 0.025)');
      glassSheen.addColorStop(1, 'rgba(178, 215, 229, 0.14)');
      ctx.fillStyle = glassSheen;
      ctx.fillRect(windowX + 1, windowY + 1, windowW - 2, windowH - 2);
      ctx.fillStyle = 'rgba(218, 237, 243, 0.28)';
      ctx.beginPath();
      ctx.moveTo(windowX + windowW * 0.74, windowY + 2);
      ctx.lineTo(windowX + windowW * 0.84, windowY + 2);
      ctx.lineTo(windowX + windowW * 0.36, windowY + windowH - 2);
      ctx.lineTo(windowX + windowW * 0.28, windowY + windowH - 2);
      ctx.closePath();
      ctx.fill();

      const dividerWidth = 3;
      ctx.fillStyle = 'rgba(14, 29, 40, 0.96)';
      ctx.fillRect(windowX, windowY, windowW, dividerWidth);
      ctx.fillRect(windowX, windowY + windowH - dividerWidth, windowW, dividerWidth);
      ctx.fillRect(windowX, windowY, dividerWidth, windowH);
      ctx.fillRect(windowX + windowW - dividerWidth, windowY, dividerWidth, windowH);
      ctx.fillRect(windowX + windowW * 0.5 - dividerWidth / 2, windowY + dividerWidth, dividerWidth, windowH - dividerWidth * 2);
      ctx.fillRect(windowX + dividerWidth, windowY + windowH * 0.58, windowW - dividerWidth * 2, dividerWidth);
      emissiveCtx.fillStyle = '#000000';
      emissiveCtx.fillRect(c * cellW + 3, r * cellH + 3, cellW - 6, dividerWidth);
      emissiveCtx.fillRect(c * cellW + 3, r * cellH + cellH - 3 - dividerWidth, cellW - 6, dividerWidth);
      emissiveCtx.fillRect(c * cellW + 3, r * cellH + 3, dividerWidth, cellH - 6);
      emissiveCtx.fillRect(c * cellW + cellW - 3 - dividerWidth, r * cellH + 3, dividerWidth, cellH - 6);
      ctx.strokeStyle = 'rgba(185, 218, 232, 0.62)';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(windowX + 1, windowY + 1, windowW - 2, windowH - 2);
      ctx.fillStyle = 'rgba(180, 214, 230, 0.48)';
      ctx.fillRect(windowX + windowW * 0.49, windowY + 2, 2, windowH - 4);

      ctx.strokeStyle = 'rgba(133, 155, 177, 0.4)';
      ctx.lineWidth = 2;
      ctx.strokeRect(c * cellW + 2.5, r * cellH + 2.5, cellW - 5, cellH - 5);
    }
  }

  const map = new THREE.CanvasTexture(canvas);
  const emissiveMap = new THREE.CanvasTexture(emissiveCanvas);
  const heightData = heightCtx.getImageData(0, 0, size, size).data;
  const normalCanvas = document.createElement('canvas');
  normalCanvas.width = size;
  normalCanvas.height = size;
  const normalContext = normalCanvas.getContext('2d')!;
  const normalData = normalContext.createImageData(size, size);
  for (let y = 0; y < size; y += 1) {
    const previousY = ((y - 1 + size) % size) * size;
    const nextY = ((y + 1) % size) * size;
    for (let x = 0; x < size; x += 1) {
      const previousX = (x - 1 + size) % size;
      const nextX = (x + 1) % size;
      const dx = (heightData[(y * size + nextX) * 4] - heightData[(y * size + previousX) * 4]) / 255;
      const dy = (heightData[(nextY + x) * 4] - heightData[(previousY + x) * 4]) / 255;
      const length = Math.sqrt(dx * dx + dy * dy + 1);
      const index = (y * size + x) * 4;
      normalData.data[index] = ((-dx / length) * 0.5 + 0.5) * 255;
      normalData.data[index + 1] = ((-dy / length) * 0.5 + 0.5) * 255;
      normalData.data[index + 2] = (1 / length) * 255;
      normalData.data[index + 3] = 255;
    }
  }
  normalContext.putImageData(normalData, 0, 0);
  const normalMap = new THREE.CanvasTexture(normalCanvas);
  const roughnessMap = new THREE.CanvasTexture(roughnessCanvas);
  [map, emissiveMap, normalMap, roughnessMap].forEach(texture => {
    texture.wrapS = THREE.RepeatWrapping;
    texture.wrapT = THREE.RepeatWrapping;
    texture.repeat.set(1, 2);
    texture.anisotropy = 16;
  });
  map.colorSpace = THREE.SRGBColorSpace;
  emissiveMap.colorSpace = THREE.SRGBColorSpace;
  return { map, emissiveMap, normalMap, roughnessMap };
}

// -------------------------------------------------------------------------
// SYNTHWAVE MOON & CELESTIAL TEXTURES
// -------------------------------------------------------------------------

function createMoonTexture(): THREE.CanvasTexture {
  const size = 1024;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#eef5ff';
  ctx.fillRect(0, 0, size, size);

  const mariaCenters = [
    { x: 380, y: 320, r: 180 },
    { x: 620, y: 410, r: 210 },
    { x: 340, y: 640, r: 190 },
    { x: 550, y: 690, r: 160 },
    { x: 740, y: 310, r: 140 }
  ];
  mariaCenters.forEach(m => {
    const grad = ctx.createRadialGradient(m.x, m.y, 10, m.x, m.y, m.r);
    grad.addColorStop(0, 'rgba(100, 115, 140, 0.85)');
    grad.addColorStop(0.65, 'rgba(135, 150, 175, 0.50)');
    grad.addColorStop(1, 'rgba(238, 245, 255, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(m.x, m.y, m.r, 0, Math.PI * 2);
    ctx.fill();
  });

  for (let i = 0; i < 70; i++) {
    const cx = Math.random() * size;
    const cy = Math.random() * size;
    const r = 8 + Math.random() * 32;

    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(90, 105, 128, 0.65)';
    ctx.fill();

    ctx.beginPath();
    ctx.arc(cx - r * 0.2, cy - r * 0.2, r, 0, Math.PI * 2);
    ctx.lineWidth = Math.max(2, r * 0.22);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.85)';
    ctx.stroke();
  }

  // Retro Synthwave Horizon Venetian Scanlines
  const numBands = 14;
  for (let i = 0; i < numBands; i++) {
    const y0 = size * 0.62 + i * (size * 0.35 / numBands);
    const bandH = Math.max(3, i * 2.0);
    const alpha = 0.45 + (i / numBands) * 0.45;
    ctx.fillStyle = `rgba(255, 107, 0, ${alpha})`;
    ctx.fillRect(0, y0, size, bandH);
    ctx.fillStyle = `rgba(217, 70, 239, ${alpha * 0.6})`;
    ctx.fillRect(0, y0 + bandH * 0.5, size, bandH * 0.5);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createStarTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  const cx = size / 2, cy = size / 2;
  const grad = ctx.createRadialGradient(cx, cy, 2, cx, cy, size * 0.45);
  grad.addColorStop(0, 'rgba(255, 255, 255, 1)');
  grad.addColorStop(0.2, 'rgba(180, 230, 255, 0.85)');
  grad.addColorStop(0.5, 'rgba(90, 180, 255, 0.25)');
  grad.addColorStop(1, 'rgba(0, 0, 0, 0)');

  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  ctx.strokeStyle = 'rgba(255, 255, 255, 0.9)';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(cx, 8);
  ctx.lineTo(cx, size - 8);
  ctx.moveTo(8, cy);
  ctx.lineTo(size - 8, cy);
  ctx.stroke();

  const tex = new THREE.CanvasTexture(canvas);
  return tex;
}

function createNebulaCloudTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  const cx = size / 2, cy = size / 2;
  const grad = ctx.createRadialGradient(cx, cy, 0, cx, cy, size * 0.48);
  grad.addColorStop(0, 'rgba(255, 255, 255, 0.85)');
  grad.addColorStop(0.35, 'rgba(217, 70, 239, 0.55)');
  grad.addColorStop(0.7, 'rgba(6, 182, 212, 0.22)');
  grad.addColorStop(1, 'rgba(0, 0, 0, 0)');

  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(cx, cy, size * 0.48, 0, Math.PI * 2);
  ctx.fill();

  const tex = new THREE.CanvasTexture(canvas);
  return tex;
}

function createRoundedRectShape(w: number, h: number, radius: number): THREE.Shape {
  const shape = new THREE.Shape();
  const hw = w / 2;
  const hh = h / 2;
  const r = Math.min(radius, hw, hh);

  shape.moveTo(-hw + r, -hh);
  shape.lineTo(hw - r, -hh);
  shape.quadraticCurveTo(hw, -hh, hw, -hh + r);
  shape.lineTo(hw, hh - r);
  shape.quadraticCurveTo(hw, hh, hw - r, hh);
  shape.lineTo(-hw + r, hh);
  shape.quadraticCurveTo(-hw, hh, -hw, hh - r);
  shape.lineTo(-hw + r, -hh);
  shape.quadraticCurveTo(-hw, -hh, -hw + r, -hh);

  return shape;
}

function createRoundedRectHole(w: number, h: number, radius: number): THREE.Path {
  const path = new THREE.Path();
  const hw = w / 2;
  const hh = h / 2;
  const r = Math.min(radius, hw, hh);

  path.moveTo(-hw + r, -hh);
  path.quadraticCurveTo(-hw, -hh, -hw, -hh + r);
  path.lineTo(-hw, hh - r);
  path.quadraticCurveTo(-hw, hh, -hw + r, hh);
  path.lineTo(hw - r, hh);
  path.quadraticCurveTo(hw, hh, hw, hh - r);
  path.lineTo(hw, -hh + r);
  path.quadraticCurveTo(hw, -hh, hw - r, -hh);
  path.lineTo(-hw + r, -hh);
  path.closePath();

  return path;
}

function createStoreAwningTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 128;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Could not create storefront awning texture.');

  context.fillStyle = '#e9e1d0';
  context.fillRect(0, 0, canvas.width, canvas.height);
  for (let x = 0; x < canvas.width; x += 48) {
    context.fillStyle = x % 96 === 0 ? '#3d7771' : '#a95b50';
    context.fillRect(x, 0, 24, canvas.height);
  }
  context.fillStyle = 'rgba(25, 30, 29, 0.16)';
  context.fillRect(0, canvas.height - 5, canvas.width, 5);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.ClampToEdgeWrapping;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.generateMipmaps = true;
  return texture;
}

function createFacadeStoneTexture(): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Could not create facade stone texture.');

  const base = context.createLinearGradient(0, 0, size, size);
  base.addColorStop(0, '#b0c1c8');
  base.addColorStop(0.55, '#879ca8');
  base.addColorStop(1, '#607987');
  context.fillStyle = base;
  context.fillRect(0, 0, size, size);

  const stoneColors = ['#a4b6bf', '#95a9b3', '#8297a2', '#b2c1c8'];
  const blockWidth = size / 4;
  const blockHeight = size / 5;
  for (let row = 0; row < 5; row += 1) {
    for (let column = 0; column < 4; column += 1) {
      const offsetX = row % 2 === 0 ? 0 : blockWidth / 2;
      const x = (column * blockWidth + offsetX) % size;
      const y = row * blockHeight;
      context.fillStyle = stoneColors[(row * 3 + column) % stoneColors.length];
      context.globalAlpha = 0.24 + Math.random() * 0.14;
      context.fillRect(x, y, blockWidth - 2, blockHeight - 2);
      context.fillStyle = 'rgba(255, 249, 235, 0.18)';
      context.fillRect(x + 2, y + 2, blockWidth - 4, 2);
    }
  }
  context.globalAlpha = 1;
  for (let fleck = 0; fleck < 1100; fleck += 1) {
    const tone = 104 + Math.floor(Math.random() * 96);
    context.fillStyle = `rgba(${tone}, ${tone - 2}, ${tone - 8}, ${0.025 + Math.random() * 0.05})`;
    context.beginPath();
    context.ellipse(
      Math.random() * size,
      Math.random() * size,
      0.6 + Math.random() * 2.4,
      0.5 + Math.random() * 1.8,
      Math.random() * Math.PI,
      0,
      Math.PI * 2
    );
    context.fill();
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(3, 5);
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.generateMipmaps = true;
  texture.anisotropy = 16;
  return texture;
}

function createMallBrickTexture(): THREE.CanvasTexture {
  const width = 128;
  const height = 64;
  const brickWidth = 64;
  const brickHeight = 32;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Could not create mall brick texture.');

  context.fillStyle = '#aaa095';
  context.fillRect(0, 0, width, height);
  const brickColors = ['#8c4e3b', '#a25e47', '#96533f', '#b26b50', '#794534'];
  for (let row = 0; row < height / brickHeight; row += 1) {
    const offsetX = row % 2 === 0 ? 0 : -brickWidth / 2;
    for (let column = -1; column < width / brickWidth + 1; column += 1) {
      const brickX = column * brickWidth + offsetX;
      const brickY = row * brickHeight;
      const colorIndex = (row * 3 + column + brickColors.length) % brickColors.length;
      context.fillStyle = brickColors[colorIndex];
      context.fillRect(brickX + 2, brickY + 2, brickWidth - 4, brickHeight - 4);
      context.fillStyle = 'rgba(255, 220, 191, 0.18)';
      context.fillRect(brickX + 3, brickY + 3, brickWidth - 6, 2);
      context.fillStyle = 'rgba(34, 20, 17, 0.28)';
      context.fillRect(brickX + 2, brickY + brickHeight - 5, brickWidth - 4, 3);
    }
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(1, 1);
  texture.anisotropy = 8;
  return texture;
}

function createModernCladdingTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Could not create modern cladding texture.');

  const cladding = context.createLinearGradient(0, 0, size, size);
  cladding.addColorStop(0, '#f4f6f7');
  cladding.addColorStop(0.55, '#e1e6e9');
  cladding.addColorStop(1, '#cbd3d8');
  context.fillStyle = cladding;
  context.fillRect(0, 0, size, size);
  const panelWidth = size / 4;
  const panelHeight = size / 4;
  for (let row = 0; row < 4; row += 1) {
    for (let column = 0; column < 4; column += 1) {
      const x = column * panelWidth;
      const y = row * panelHeight;
      context.fillStyle = (row + column) % 2 === 0 ? '#f2f5f6' : '#e5eaed';
      context.fillRect(x + 1, y + 1, panelWidth - 2, panelHeight - 2);
      context.fillStyle = 'rgba(255, 255, 255, 0.8)';
      context.fillRect(x + 3, y + 3, panelWidth - 6, 2);
      context.fillStyle = 'rgba(56, 68, 75, 0.14)';
      context.fillRect(x + 1, y + panelHeight - 3, panelWidth - 2, 2);
    }
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.anisotropy = 8;
  return texture;
}

function createMallWindowTexture(): THREE.CanvasTexture {
  const size = 512;
  const cellSize = size / 8;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Could not create mall window texture.');

  context.fillStyle = '#283f50';
  context.fillRect(0, 0, size, size);
  const glassColors = ['#355366', '#456576', '#2e4a5d', '#527080'];
  for (let row = 0; row < 8; row += 1) {
    for (let column = 0; column < 8; column += 1) {
      const x = column * cellSize;
      const y = row * cellSize;
      const seed = (row * 17 + column * 29) % 13;
      const pane = context.createLinearGradient(x, y, x + cellSize, y + cellSize);
      pane.addColorStop(0, glassColors[seed % glassColors.length]);
      pane.addColorStop(0.55, '#263f52');
      pane.addColorStop(1, '#192f40');
      context.fillStyle = pane;
      context.fillRect(x + 3, y + 3, cellSize - 6, cellSize - 6);
      if (seed === 1 || seed === 8) {
        context.fillStyle = 'rgba(255, 215, 164, 0.34)';
        context.fillRect(x + 6, y + 7, cellSize - 12, cellSize - 14);
      }
      context.fillStyle = 'rgba(220, 239, 247, 0.18)';
      context.beginPath();
      context.moveTo(x + cellSize * 0.72, y + 4);
      context.lineTo(x + cellSize * 0.88, y + 4);
      context.lineTo(x + cellSize * 0.36, y + cellSize - 4);
      context.lineTo(x + cellSize * 0.28, y + cellSize - 4);
      context.closePath();
      context.fill();
      context.strokeStyle = 'rgba(12, 27, 38, 0.82)';
      context.lineWidth = 3;
      context.strokeRect(x + 1.5, y + 1.5, cellSize - 3, cellSize - 3);
    }
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(1, 2);
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.generateMipmaps = true;
  texture.anisotropy = 8;
  return texture;
}

// =========================================================================
// CIVICWATCH JUMBOTRONS DATA & ENGINE (ON BUILDINGS ONLY)
// =========================================================================

const billboardMediaCache = new Map<string, HTMLImageElement | HTMLVideoElement>();

function getBillboardMedia(story: BillboardStory): HTMLImageElement | HTMLVideoElement | undefined {
  const url = story.videoUrl || story.imageUrl;
  if (!url) return undefined;
  const cached = billboardMediaCache.get(url);
  if (cached) return cached;

  if (story.videoUrl) {
    const video = document.createElement('video');
    video.crossOrigin = 'anonymous';
    video.muted = true;
    video.loop = true;
    video.playsInline = true;
    video.src = story.videoUrl;
    video.addEventListener('error', () => {
      console.warn('[CivicWatch] Could not load uploaded billboard video:', story.videoUrl);
    }, { once: true });
    void video.play().catch(error => {
      console.info('[CivicWatch] Uploaded billboard video will play when available.', error);
    });
    billboardMediaCache.set(url, video);
    return video;
  }

  const image = new Image();
  image.crossOrigin = 'anonymous';
  image.src = story.imageUrl || '';
  image.addEventListener('error', () => {
    console.warn('[CivicWatch] Could not load uploaded billboard image:', story.imageUrl);
  }, { once: true });
  billboardMediaCache.set(url, image);
  return image;
}

export function updateCityBillboardStories(
  handles: Pick<CityAnimationHandles, 'billboards'>,
  stories: BillboardStory[]
): void {
  const activeStories = stories.filter(story =>
    (typeof story.videoUrl === 'string' && story.videoUrl.length > 0) ||
    (typeof story.imageUrl === 'string' && story.imageUrl.length > 0)
  );
  handles.billboards.forEach((billboard, index) => {
    billboard.stories = activeStories;
    billboard.mesh.visible = true;
    billboard.currentStoryIdx = activeStories.length > 0 ? index % activeStories.length : 0;
    billboard.lastSwitchTime = 0;
    billboard.mesh.userData.billboardStory = activeStories[billboard.currentStoryIdx] || null;
    renderBillboardCanvas(billboard);
    billboard.texture.needsUpdate = true;
  });
}

function renderBillboardCanvas(handle: BillboardHandle): void {
  const { canvas, context: ctx, stories, currentStoryIdx } = handle;
  const w = canvas.width;
  const h = canvas.height;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  const background = ctx.createLinearGradient(0, 0, w, h);
  background.addColorStop(0, '#102c3c');
  background.addColorStop(1, '#061019');
  ctx.fillStyle = background;
  ctx.fillRect(0, 0, w, h);

  const story = stories[currentStoryIdx];
  if (!story) {
    ctx.fillStyle = '#00e5ff';
    ctx.fillRect(28, 35, 5, h - 70);
    ctx.fillStyle = '#e9fbff';
    ctx.font = 'bold 31px sans-serif';
    ctx.fillText('CIVICWATCH', 50, 90);
    ctx.fillStyle = '#7cecff';
    ctx.font = 'bold 15px sans-serif';
    ctx.fillText('CITY INFORMATION NETWORK', 51, 120);
    ctx.fillStyle = '#b7cbd4';
    ctx.font = '14px sans-serif';
    ctx.fillText('NO LIVE CITIZEN BROADCAST', 51, 170);
    ctx.fillStyle = '#00e5ff';
    ctx.fillRect(51, 190, 90, 3);
    return;
  }

  const media = getBillboardMedia(story);
  if (!media) return;

  const isVideo = media instanceof HTMLVideoElement;
  const mediaWidth = isVideo ? media.videoWidth : media.naturalWidth;
  const mediaHeight = isVideo ? media.videoHeight : media.naturalHeight;
  if (
    (isVideo && media.readyState < 2) ||
    (!isVideo && !media.complete) ||
    mediaWidth === 0 ||
    mediaHeight === 0
  ) {
    ctx.fillStyle = '#e9fbff';
    ctx.font = 'bold 24px sans-serif';
    ctx.fillText('CIVICWATCH', 28, 55);
    ctx.fillStyle = '#b7cbd4';
    ctx.font = '16px sans-serif';
    ctx.fillText(story.title || 'COMMUNITY BROADCAST', 28, 92, w - 56);
    return;
  }

  const scale = Math.max(w / mediaWidth, h / mediaHeight);
  const drawWidth = mediaWidth * scale;
  const drawHeight = mediaHeight * scale;
  ctx.drawImage(media, (w - drawWidth) / 2, (h - drawHeight) / 2, drawWidth, drawHeight);
}

function createBuildingJumbotron(
  w: number,
  h: number,
  stories: BillboardStory[] = [],
  storyOffset = 0
): BillboardHandle {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 256;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Could not create CivicWatch billboard canvas.');

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.minFilter = THREE.LinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.generateMipmaps = false;

  const material = new THREE.MeshBasicMaterial({
    map: texture,
    toneMapped: false,
    side: THREE.FrontSide
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), material);
  const activeStories = stories;
  const initialStoryIdx = activeStories.length > 0 ? storyOffset % activeStories.length : 0;
  mesh.visible = true;
  mesh.userData.billboardStory = activeStories[initialStoryIdx] || null;

  const handle: BillboardHandle = {
    mesh,
    canvas,
    context,
    texture,
    stories: activeStories,
    currentStoryIdx: initialStoryIdx,
    lastSwitchTime: 0,
    width: w,
    height: h,
    lastRenderTime: 0,
    update(elapsed: number, _delta: number) {
      if (this.stories.length === 0) return;
      if (elapsed - this.lastSwitchTime > 8.0) {
        this.currentStoryIdx = (this.currentStoryIdx + 1) % this.stories.length;
        this.lastSwitchTime = elapsed;
        this.mesh.userData.billboardStory = this.stories[this.currentStoryIdx];
      }

      if (elapsed - (this.lastRenderTime || 0) >= 1 / 20) {
        renderBillboardCanvas(this);
        this.texture.needsUpdate = true;
        this.lastRenderTime = elapsed;
      }
    }
  };

  renderBillboardCanvas(handle);
  texture.needsUpdate = true;
  return handle;
}

function createDriveableVehicle(
  label: string,
  bodyColor: number,
  profile: VehicleProfile
): DriveableVehicleHandle {
  const group = new THREE.Group();
  const profileSpecs: Record<VehicleProfile, {
    length: number;
    width: number;
    height: number;
    wheelRadius: number;
    cockpitHeight: number;
    cockpitOffsetZ: number;
    maxSpeed: number;
    maxReverseSpeed: number;
    acceleration: number;
    brakeForce: number;
    coastDrag: number;
    steeringRate: number;
    collisionRadius: number;
  }> = {
    sedan: { length: 4.8, width: 2.0, height: 1.45, wheelRadius: 0.39, cockpitHeight: 1.25, cockpitOffsetZ: -1.05, maxSpeed: 30, maxReverseSpeed: 9, acceleration: 18, brakeForce: 34, coastDrag: 0.75, steeringRate: 1.5, collisionRadius: 2.5 },
    sports: { length: 4.6, width: 1.95, height: 1.15, wheelRadius: 0.38, cockpitHeight: 1.05, cockpitOffsetZ: -1.05, maxSpeed: 43, maxReverseSpeed: 11, acceleration: 27, brakeForce: 42, coastDrag: 0.55, steeringRate: 1.75, collisionRadius: 2.5 },
    motorcycle: { length: 2.35, width: 0.9, height: 1.55, wheelRadius: 0.38, cockpitHeight: 1.35, cockpitOffsetZ: -0.2, maxSpeed: 36, maxReverseSpeed: 5, acceleration: 24, brakeForce: 34, coastDrag: 0.5, steeringRate: 2.0, collisionRadius: 1.5 },
    semi: { length: 12.5, width: 2.7, height: 3.8, wheelRadius: 0.55, cockpitHeight: 2.5, cockpitOffsetZ: -4.35, maxSpeed: 21, maxReverseSpeed: 5, acceleration: 9, brakeForce: 24, coastDrag: 0.9, steeringRate: 0.78, collisionRadius: 5.0 },
    canAm: { length: 3.5, width: 1.7, height: 1.8, wheelRadius: 0.42, cockpitHeight: 1.5, cockpitOffsetZ: -0.25, maxSpeed: 31, maxReverseSpeed: 9, acceleration: 22, brakeForce: 32, coastDrag: 0.65, steeringRate: 1.9, collisionRadius: 2.0 }
  };
  const spec = profileSpecs[profile];
  const bodyMaterial = new THREE.MeshStandardMaterial({
    color: bodyColor,
    metalness: profile === 'motorcycle' ? 0.58 : 0.72,
    roughness: profile === 'semi' ? 0.46 : 0.28
  });
  const glassMaterial = new THREE.MeshStandardMaterial({
    color: 0x14283a,
    metalness: 0.38,
    roughness: 0.16,
    transparent: true,
    opacity: 0.86
  });
  const tireMaterial = new THREE.MeshStandardMaterial({ color: 0x15191f, roughness: 0.88 });
  const frameMaterial = new THREE.MeshStandardMaterial({
    color: 0x596873,
    metalness: 0.68,
    roughness: 0.36
  });
  const wheels: THREE.Group[] = [];
  const addWheel = (x: number, z: number, radius = spec.wheelRadius, width = 0.24) => {
    const axle = new THREE.Group();
    axle.position.set(x, radius, z);
    const tire = new THREE.Mesh(
      new THREE.CylinderGeometry(radius, radius, width, 18),
      tireMaterial
    );
    tire.rotation.z = Math.PI / 2;
    tire.castShadow = true;
    axle.add(tire);
    group.add(axle);
    wheels.push(axle);
  };
  const addLight = (x: number, y: number, z: number, color: number) => {
    const light = new THREE.Mesh(
      new THREE.BoxGeometry(profile === 'motorcycle' ? 0.22 : 0.34, 0.16, 0.08),
      new THREE.MeshBasicMaterial({ color })
    );
    light.position.set(x, y, z);
    group.add(light);
  };

  if (profile === 'motorcycle') {
    const frame = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.38, 1.35), bodyMaterial);
    frame.position.set(0, 0.82, 0.05);
    group.add(frame);
    const tank = new THREE.Mesh(new THREE.SphereGeometry(0.34, 16, 12), bodyMaterial);
    tank.scale.set(1, 0.75, 1.4);
    tank.position.set(0, 1.12, -0.12);
    group.add(tank);
    const seat = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.16, 0.55), tireMaterial);
    seat.position.set(0, 1.22, 0.42);
    group.add(seat);
    addWheel(0, -0.82, spec.wheelRadius, 0.16);
    addWheel(0, 0.82, spec.wheelRadius, 0.16);
    const fork = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.9, 0.08), frameMaterial);
    fork.position.set(0, 0.98, -0.74);
    fork.rotation.x = -0.18;
    group.add(fork);
    const handlebar = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.9, 8), frameMaterial);
    handlebar.rotation.z = Math.PI / 2;
    handlebar.position.set(0, 1.48, -0.67);
    group.add(handlebar);
    addLight(0, 1.05, -1.02, 0xfff0c4);
    addLight(0, 0.85, 1.02, 0xff243c);
  } else if (profile === 'semi') {
    const trailerMaterial = new THREE.MeshStandardMaterial({
      color: 0xcbd5e1,
      metalness: 0.56,
      roughness: 0.42
    });
    const trailer = new THREE.Mesh(
      new THREE.BoxGeometry(spec.width * 0.94, 2.8, 7.8),
      trailerMaterial
    );
    trailer.position.set(0, 2.08, 1.1);
    trailer.castShadow = true;
    trailer.receiveShadow = true;
    group.add(trailer);
    const cab = new THREE.Mesh(new THREE.BoxGeometry(spec.width, 1.75, 3.4), bodyMaterial);
    cab.position.set(0, 1.05, -4.2);
    cab.castShadow = true;
    group.add(cab);
    const windshield = new THREE.Mesh(new THREE.BoxGeometry(spec.width * 0.82, 1.05, 0.12), glassMaterial);
    windshield.position.set(0, 2.45, -5.02);
    group.add(windshield);
    const cabRoof = new THREE.Mesh(new THREE.BoxGeometry(spec.width * 0.94, 0.18, 2.0), bodyMaterial);
    cabRoof.position.set(0, 3.05, -4.25);
    group.add(cabRoof);
    [-1, 1].forEach(side => {
      addWheel(side * 1.13, -5.0, spec.wheelRadius, 0.36);
      addWheel(side * 1.13, -2.45, spec.wheelRadius, 0.36);
      addWheel(side * 1.13, 3.75, spec.wheelRadius, 0.36);
      addWheel(side * 1.13, 4.75, spec.wheelRadius, 0.36);
      addLight(side * 0.85, 0.72, -5.92, 0xfff0c4);
      addLight(side * 0.85, 0.72, 5.92, 0xff243c);
    });
  } else {
    const bodyHeight = profile === 'canAm' ? 0.9 : spec.height * 0.46;
    const body = new THREE.Mesh(
      new THREE.BoxGeometry(spec.width, bodyHeight, spec.length * 0.9),
      bodyMaterial
    );
    body.position.y = profile === 'canAm' ? 0.76 : spec.height * 0.43;
    body.castShadow = true;
    body.receiveShadow = true;
    group.add(body);

    if (profile === 'canAm') {
      const roof = new THREE.Mesh(new THREE.BoxGeometry(spec.width * 0.78, 0.12, spec.length * 0.58), bodyMaterial);
      roof.position.set(0, 1.82, 0.02);
      group.add(roof);
      [-1, 1].forEach(side => {
        [-1, 1].forEach(front => {
          const post = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.075, 1.25, 8), frameMaterial);
          post.position.set(side * spec.width * 0.34, 1.22, front * spec.length * 0.25);
          post.castShadow = true;
          group.add(post);
        });
        const rail = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, spec.length * 0.62), frameMaterial);
        rail.position.set(side * spec.width * 0.34, 1.52, 0.02);
        group.add(rail);
      });
    } else {
      const cabin = new THREE.Mesh(
        new THREE.BoxGeometry(spec.width * 0.76, spec.height * 0.42, spec.length * 0.44),
        glassMaterial
      );
      cabin.position.set(0, spec.height * 0.86, spec.length * 0.04);
      cabin.castShadow = true;
      group.add(cabin);
      if (profile === 'sports') {
        const spoiler = new THREE.Mesh(new THREE.BoxGeometry(spec.width * 0.82, 0.12, 0.28), bodyMaterial);
        spoiler.position.set(0, 0.95, spec.length * 0.42);
        group.add(spoiler);
      }
    }

    const wheelX = spec.width * (profile === 'canAm' ? 0.43 : 0.46);
    const wheelZ = spec.length * (profile === 'canAm' ? 0.34 : 0.33);
    [-1, 1].forEach(side => {
      [-1, 1].forEach(front => addWheel(side * wheelX, front * wheelZ));
      addLight(side * spec.width * 0.31, 0.68, -spec.length / 2, 0xfff0c4);
      addLight(side * spec.width * 0.31, 0.68, spec.length / 2, 0xff243c);
    });
  }

  const cleanPaint = new THREE.Color(bodyColor);
  const damagedPaint = new THREE.Color(0x34383d);
  let damage = 0;

  return {
    group,
    label,
    profile,
    length: spec.length,
    width: spec.width,
    wheelRadius: spec.wheelRadius,
    cockpitHeight: spec.cockpitHeight,
    cockpitOffsetZ: spec.cockpitOffsetZ,
    collisionRadius: spec.collisionRadius,
    maxSpeed: spec.maxSpeed,
    maxReverseSpeed: spec.maxReverseSpeed,
    acceleration: spec.acceleration,
    brakeForce: spec.brakeForce,
    coastDrag: spec.coastDrag,
    steeringRate: spec.steeringRate,
    wheels,
    get damage() {
      return damage;
    },
    applyDamage(amount: number) {
      damage = THREE.MathUtils.clamp(damage + amount, 0, 100);
      bodyMaterial.color.copy(cleanPaint).lerp(damagedPaint, damage / 150);
      return damage;
    }
  };
}

// =========================================================================
// CELESTIAL SYSTEM: SYNTHWAVE MOON, GALAXY NEBULA, TWINKLE STARS, METEORS
// =========================================================================

function buildCelestialSystem(scene: THREE.Scene): {
  sunGroup: THREE.Group;
  moonGroup: THREE.Group;
  nebulaGroup: THREE.Group;
  starPoints: THREE.Points;
  shootingStars: ShootingStar[];
} {
  const celestialGroup = new THREE.Group();
  celestialGroup.name = 'Synthwave_Celestial_System';
  scene.add(celestialGroup);

  const sunGroup = new THREE.Group();
  sunGroup.name = 'Midwest_Sun';
  const sunMesh = new THREE.Mesh(
    new THREE.SphereGeometry(18, 32, 24),
    new THREE.MeshBasicMaterial({ color: 0xffe6bf, fog: false, toneMapped: false })
  );
  sunGroup.add(sunMesh);
  const sunCanvas = document.createElement('canvas');
  sunCanvas.width = 256;
  sunCanvas.height = 256;
  const sunContext = sunCanvas.getContext('2d');
  if (!sunContext) throw new Error('Could not create the sun halo texture.');
  const sunGradient = sunContext.createRadialGradient(128, 128, 22, 128, 128, 128);
  sunGradient.addColorStop(0, 'rgba(255,244,218,0.44)');
  sunGradient.addColorStop(0.35, 'rgba(255,221,166,0.18)');
  sunGradient.addColorStop(1, 'rgba(255,202,130,0)');
  sunContext.fillStyle = sunGradient;
  sunContext.fillRect(0, 0, 256, 256);
  const sunHalo = new THREE.Sprite(new THREE.SpriteMaterial({
    map: new THREE.CanvasTexture(sunCanvas),
    transparent: true,
    depthWrite: false,
    fog: false
  }));
  sunHalo.scale.set(150, 150, 1);
  sunGroup.add(sunHalo);
  sunGroup.visible = false;
  celestialGroup.add(sunGroup);

  // 1. MIDWEST NIGHT MOON
  const moonGroup = new THREE.Group();
  moonGroup.name = 'Synthwave_Moon';
  moonGroup.renderOrder = -40;

  // Located straight ahead in the view gap behind The GAT: x = +420, y = +320, z = -420
  const moonX = 420;
  const moonY = 320;
  const moonZ = -420;
  moonGroup.position.set(moonX, moonY, moonZ);

  const moonRadius = 24;
  const moonGeo = new THREE.SphereGeometry(moonRadius, 48, 32);
  const moonMat = new THREE.MeshBasicMaterial({
    map: createMoonTexture(),
    color: 0xffffff,
    fog: false,
    depthWrite: false
  });
  const moonMesh = new THREE.Mesh(moonGeo, moonMat);
  moonMesh.lookAt(-24, 0, 24); // Look towards player spawn
  moonGroup.add(moonMesh);

  // Glowing Outer Corona Halo Ring
  const haloCanvas = document.createElement('canvas');
  haloCanvas.width = 512;
  haloCanvas.height = 512;
  const hctx = haloCanvas.getContext('2d')!;
  const hgrad = hctx.createRadialGradient(256, 256, 90, 256, 256, 256);
  hgrad.addColorStop(0, 'rgba(235, 239, 248, 0.18)');
  hgrad.addColorStop(0.35, 'rgba(199, 215, 238, 0.10)');
  hgrad.addColorStop(0.70, 'rgba(166, 189, 218, 0.04)');
  hgrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  hctx.fillStyle = hgrad;
  hctx.fillRect(0, 0, 512, 512);

  const haloTex = new THREE.CanvasTexture(haloCanvas);
  const haloMat = new THREE.SpriteMaterial({
    map: haloTex,
    blending: THREE.AdditiveBlending,
    transparent: true,
    depthWrite: false,
    fog: false
  });
  const haloSprite = new THREE.Sprite(haloMat);
  haloSprite.scale.set(moonRadius * 2.2, moonRadius * 2.2, 1);
  moonGroup.add(haloSprite);

  celestialGroup.add(moonGroup);

  // 2. HEAVY GALAXY NEBULA CLOUD BELT
  const nebulaGroup = new THREE.Group();
  nebulaGroup.name = 'Cosmic_Galaxy_Nebula';
  nebulaGroup.renderOrder = -60;

  const nebulaTex = createNebulaCloudTexture();
  const nebulaCount = 26;
  const nebulaRadius = 2200;

  for (let i = 0; i < nebulaCount; i++) {
    const t = (i / (nebulaCount - 1)) * Math.PI - (Math.PI / 2);
    const theta = t + (Math.random() - 0.5) * 0.35;
    const phi = 0.35 + Math.sin((i / nebulaCount) * Math.PI) * 0.50 + (Math.random() - 0.5) * 0.12;

    const nx = Math.cos(theta) * Math.sin(phi) * nebulaRadius;
    const ny = Math.cos(phi) * nebulaRadius + 450;
    const nz = Math.sin(theta) * Math.sin(phi) * nebulaRadius;

    const nebMat = new THREE.SpriteMaterial({
      map: nebulaTex,
      blending: THREE.AdditiveBlending,
      transparent: true,
      opacity: 0.18 + Math.random() * 0.16,
      depthWrite: false,
      fog: false
    });

    if (i % 3 === 0) nebMat.color.setHex(0xd946ef); // Magenta
    else if (i % 3 === 1) nebMat.color.setHex(0x00f3ff); // Cyan
    else nebMat.color.setHex(0x8b5cf6); // Violet

    const nebSprite = new THREE.Sprite(nebMat);
    nebSprite.position.set(nx, ny, nz);
    const scale = 520 + Math.random() * 380;
    nebSprite.scale.set(scale, scale, 1);
    nebulaGroup.add(nebSprite);
  }
  celestialGroup.add(nebulaGroup);

  // 3. TWINKLING 4,500+ STARFIELD
  const starCount = 4500;
  const starGeo = new THREE.BufferGeometry();
  const starPositions = new Float32Array(starCount * 3);
  const starColors = new Float32Array(starCount * 3);

  const starColorPalette = [
    new THREE.Color(0xffffff),
    new THREE.Color(0xdbe9ff),
    new THREE.Color(0xfff1d1),
    new THREE.Color(0xe4e9f4)
  ];

  for (let i = 0; i < starCount; i++) {
    const u = Math.random();
    const v = Math.random();
    const theta = u * 2.0 * Math.PI;
    const phi = Math.acos(2.0 * v - 1.0);
    const r = 2400 + Math.random() * 1100;

    const sy = Math.abs(Math.sin(phi) * r) + 120;
    const sx = Math.cos(theta) * Math.cos(phi) * r;
    const sz = Math.sin(theta) * Math.cos(phi) * r;

    starPositions[i * 3 + 0] = sx;
    starPositions[i * 3 + 1] = sy;
    starPositions[i * 3 + 2] = sz;

    const col = starColorPalette[Math.floor(Math.random() * starColorPalette.length)];
    starColors[i * 3 + 0] = col.r;
    starColors[i * 3 + 1] = col.g;
    starColors[i * 3 + 2] = col.b;
  }

  starGeo.setAttribute('position', new THREE.BufferAttribute(starPositions, 3));
  starGeo.setAttribute('color', new THREE.BufferAttribute(starColors, 3));

  const starMat = new THREE.PointsMaterial({
    size: 26,
    map: createStarTexture(),
    vertexColors: true,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    fog: false
  });

  const starPoints = new THREE.Points(starGeo, starMat);
  starPoints.renderOrder = -50;
  celestialGroup.add(starPoints);

  // 4. DYNAMIC SHOOTING STARS (METEORS)
  const shootingStars: ShootingStar[] = [];
  const numShooters = 8;

  for (let s = 0; s < numShooters; s++) {
    const lineGeo = new THREE.BufferGeometry();
    const linePositions = new Float32Array(6);
    lineGeo.setAttribute('position', new THREE.BufferAttribute(linePositions, 3));

    const lineMat = new THREE.LineBasicMaterial({
      color: s % 2 === 0 ? 0x00f3ff : 0xff007f,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      linewidth: 3,
      fog: false,
      depthWrite: false
    });

    const line = new THREE.Line(lineGeo, lineMat);
    line.renderOrder = -30;
    celestialGroup.add(line);

    shootingStars.push({
      line,
      startPos: new THREE.Vector3(),
      dir: new THREE.Vector3(),
      speed: 1500 + Math.random() * 800,
      progress: 0,
      length: 220 + Math.random() * 150,
      active: false,
      nextTriggerTime: 0.5 + Math.random() * 3.5
    });
  }

  return { sunGroup, moonGroup, nebulaGroup, starPoints, shootingStars };
}

function createVolumetricFogTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 256;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Could not create volumetric fog texture.');

  for (let i = 0; i < 28; i += 1) {
    const radiusX = 0.12 + Math.random() * 0.20;
    const radiusY = 0.18 + Math.random() * 0.30;
    context.save();
    context.translate(Math.random() * canvas.width, Math.random() * canvas.height);
    context.scale(radiusX * canvas.width, radiusY * canvas.height);
    const gradient = context.createRadialGradient(0, 0, 0, 0, 0, 1);
    gradient.addColorStop(0, `rgba(205, 217, 238, ${0.18 + Math.random() * 0.08})`);
    gradient.addColorStop(0.52, 'rgba(190, 204, 229, 0.075)');
    gradient.addColorStop(1, 'rgba(180, 196, 224, 0)');
    context.fillStyle = gradient;
    context.fillRect(-1, -1, 2, 2);
    context.restore();
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.generateMipmaps = true;
  return texture;
}

function createSkyCloudTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 512;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Could not create sky cloud texture.');

  const drawCloudMass = (
    centerX: number,
    centerY: number,
    width: number,
    height: number,
    alpha: number,
    shade: boolean
  ) => {
    context.save();
    context.translate(centerX, centerY);
    context.scale(width / 2, height);
    context.beginPath();
    context.moveTo(-1, 0.18);
    context.bezierCurveTo(-1.08, -0.03, -0.88, -0.2, -0.62, -0.16);
    context.bezierCurveTo(-0.55, -0.52, -0.14, -0.56, 0.02, -0.23);
    context.bezierCurveTo(0.18, -0.62, 0.61, -0.56, 0.68, -0.17);
    context.bezierCurveTo(0.94, -0.18, 1.08, -0.01, 0.92, 0.18);
    context.lineTo(0.82, 0.27);
    context.lineTo(-0.88, 0.27);
    context.closePath();

    const gradient = context.createLinearGradient(0, -0.58, 0, 0.28);
    if (shade) {
      gradient.addColorStop(0, `rgba(189, 205, 231, ${alpha})`);
      gradient.addColorStop(0.56, `rgba(106, 127, 163, ${alpha * 0.82})`);
      gradient.addColorStop(1, `rgba(49, 62, 91, ${alpha * 0.38})`);
    } else {
      gradient.addColorStop(0, `rgba(225, 233, 248, ${alpha})`);
      gradient.addColorStop(0.5, `rgba(168, 185, 215, ${alpha * 0.82})`);
      gradient.addColorStop(1, `rgba(93, 112, 149, ${alpha * 0.3})`);
    }
    context.fillStyle = gradient;
    context.fill();
    context.restore();
  };

  drawCloudMass(215, 330, 330, 150, 0.62, true);
  drawCloudMass(225, 310, 315, 132, 0.72, false);
  drawCloudMass(520, 285, 390, 175, 0.56, true);
  drawCloudMass(520, 265, 370, 152, 0.7, false);
  drawCloudMass(825, 335, 330, 148, 0.6, true);
  drawCloudMass(820, 315, 310, 132, 0.68, false);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.generateMipmaps = true;
  return texture;
}

// =========================================================================
// MAIN BUILDER: PRECISION PHOTOREALISTIC NEW CITY STREET GRID & ASSETS
// =========================================================================

export function buildDetailedCity(scene: THREE.Scene, quality: GraphicsQuality = 'medium'): CityAnimationHandles {
  console.log('[NewCity] Building connected photorealistic synthwave street grid & assets...');

  const cityGroup = new THREE.Group();
  cityGroup.name = 'NewCity_ConnectedStreets';
  scene.add(cityGroup);

  const SQRT2 = Math.SQRT2;
  const uToWorld = (u: number, v: number) => ({
    x: (u + v) / SQRT2,
    z: (-u + v) / SQRT2
  });
  const scaleTextureUvs = (geometry: THREE.BufferGeometry, uScale: number, vScale: number) => {
    const uv = geometry.getAttribute('uv');
    for (let i = 0; i < uv.count; i += 1) {
      uv.setXY(i, uv.getX(i) * uScale, uv.getY(i) * vScale);
    }
    uv.needsUpdate = true;
  };
  const applyAsphaltPlanarUvs = (geometry: THREE.BufferGeometry) => {
    const position = geometry.getAttribute('position');
    const uv = geometry.getAttribute('uv');
    if (!uv) throw new Error('Asphalt geometry is missing texture coordinates.');
    for (let i = 0; i < uv.count; i += 1) {
      uv.setXY(i, position.getX(i) / 40, position.getZ(i) / 40);
    }
    uv.needsUpdate = true;
  };
  const applyWorldPlanarUvs = (geometry: THREE.BufferGeometry) => {
    const position = geometry.getAttribute('position');
    const uv = geometry.getAttribute('uv');
    if (!uv) throw new Error('Concrete geometry is missing texture coordinates.');
    for (let i = 0; i < uv.count; i += 1) {
      uv.setXY(i, position.getX(i), position.getZ(i));
    }
    uv.needsUpdate = true;
  };

  // -----------------------------------------------------------------------
  // PBR Materials
  // -----------------------------------------------------------------------
  const asphaltPBR = createAsphaltPBR();
  const asphaltMaterial = new THREE.MeshStandardMaterial({
    map: asphaltPBR.map,
    normalMap: asphaltPBR.normalMap,
    roughnessMap: asphaltPBR.roughnessMap,
    roughness: 1,
    metalness: 0
  });
  asphaltMaterial.normalScale.set(0.04, 0.04);

  const concretePBR = createConcretePBR();
  const sidewalkPBR = createConcretePBR(0.25, true);
  const concreteMaterial = new THREE.MeshStandardMaterial({
    map: sidewalkPBR.map,
    normalMap: sidewalkPBR.normalMap,
    roughnessMap: sidewalkPBR.roughnessMap,
    roughness: 0.98,
    metalness: 0
  });
  concreteMaterial.normalScale.set(0, 0);

  const groundMaterial = new THREE.MeshStandardMaterial({
    map: concretePBR.map,
    normalMap: concretePBR.normalMap,
    roughnessMap: concretePBR.roughnessMap,
    color: 0xbfc4c7,
    roughness: 0.98,
    metalness: 0
  });
  const cityGround = new THREE.Mesh(new THREE.PlaneGeometry(900, 900), groundMaterial);
  cityGround.rotation.x = -Math.PI / 2;
  cityGround.position.y = -0.12;
  cityGround.receiveShadow = true;
  cityGroup.add(cityGround);

  const stainlessSteelPBR = createStainlessSteelPBR();
  const stainlessSteelMaterial = new THREE.MeshStandardMaterial({
    map: stainlessSteelPBR.map,
    normalMap: stainlessSteelPBR.normalMap,
    roughnessMap: stainlessSteelPBR.roughnessMap,
    roughness: 0.72,
    metalness: 0.22
  });
  stainlessSteelMaterial.normalScale.set(0.18, 0.18);

  // Realistic Dark Metal Streetlight Material
  const poleMaterial = new THREE.MeshStandardMaterial({
    color: 0x596873,
    roughness: 0.72,
    metalness: 0.16
  });

  const curbMaterial = new THREE.MeshStandardMaterial({
    map: sidewalkPBR.map,
    roughnessMap: sidewalkPBR.roughnessMap,
    roughness: 0.98,
    metalness: 0
  });

  const tactilePaverMaterial = new THREE.MeshStandardMaterial({
    map: createTactilePaverTexture(),
    roughness: 0.86,
    metalness: 0
  });

  const manholeMaterial = new THREE.MeshStandardMaterial({
    map: createManholeTexture(),
    roughness: 0.82,
    metalness: 0.15
  });

  const parcelMaterial = new THREE.MeshStandardMaterial({
    map: createParcelGroundTexture(),
    roughness: 0.90,
    metalness: 0.10
  });

  const whitePaintMaterial = new THREE.MeshStandardMaterial({
    color: 0xf8fafc,
    roughness: 0.86,
    metalness: 0
  });

  const yellowPaintMaterial = new THREE.MeshStandardMaterial({
    color: 0xfacc15,
    roughness: 0.86,
    metalness: 0
  });

  const emissiveLightMaterial = new THREE.MeshBasicMaterial({
    color: 0xffe5b3
  });
  const streetlightBeamMaterial = new THREE.MeshBasicMaterial({
    color: 0xffe7c8,
    transparent: true,
    opacity: 0.008,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending
  });

  // Building Materials
  const facadeTextures = createSkyscraperFacadeTexture();
  const bldgGlassMaterial = new THREE.MeshPhysicalMaterial({
    color: 0xc3d7e0,
    map: createMallWindowTexture(),
    emissiveMap: facadeTextures.emissiveMap,
    roughness: 0.24,
    metalness: 0.26,
    clearcoat: 0.92,
    clearcoatRoughness: 0.12,
    emissive: 0xffe1a0,
    emissiveIntensity: 0.2
  });

  const facadeStoneTexture = createFacadeStoneTexture();
  const modernCladdingTexture = createModernCladdingTexture();
  const bldgDarkFacadeMaterial = new THREE.MeshStandardMaterial({
    color: 0x1d3035,
    roughness: 0.9,
    metalness: 0.05
  });

  const bldgCladdingMaterial = new THREE.MeshStandardMaterial({
    map: facadeStoneTexture,
    normalMap: concretePBR.normalMap,
    roughnessMap: concretePBR.roughnessMap,
    color: 0xffffff,
    vertexColors: true,
    roughness: 0.86,
    metalness: 0.03,
    emissive: 0x53616b,
    emissiveIntensity: 0.035
  });
  bldgCladdingMaterial.normalScale.set(0.24, 0.24);

  const bldgConcreteMaterial = new THREE.MeshStandardMaterial({
    map: modernCladdingTexture,
    normalMap: concretePBR.normalMap,
    roughnessMap: concretePBR.roughnessMap,
    color: 0xf2f4f3,
    roughness: 0.48,
    metalness: 0.12
  });
  bldgConcreteMaterial.normalScale.set(0.14, 0.14);

  const mallBrickMaterial = new THREE.MeshStandardMaterial({
    map: createMallBrickTexture(),
    roughness: 0.9,
    metalness: 0.02
  });
  const mallWallMaterial = new THREE.MeshStandardMaterial({
    map: modernCladdingTexture,
    roughness: 0.42,
    metalness: 0.14
  });
  const mallWindowMaterial = bldgGlassMaterial;
  const mallWindowFrameMaterial = new THREE.MeshStandardMaterial({
    color: 0x536874,
    roughness: 0.34,
    metalness: 0.72
  });
  const bldgBalconyGlassMaterial = new THREE.MeshPhysicalMaterial({
    color: 0xa8d8e5,
    transparent: true,
    opacity: 0.28,
    roughness: 0.44,
    metalness: 0.04,
    depthWrite: false,
    side: THREE.DoubleSide
  });

  const bldgBalconyPlantMaterial = new THREE.MeshStandardMaterial({
    color: 0x315541,
    roughness: 0.88
  });

  const bldgStorefrontGlassMaterial = new THREE.MeshPhysicalMaterial({
    color: 0xdce9e8,
    transparent: true,
    opacity: 0.46,
    roughness: 0.28,
    metalness: 0.04,
    depthWrite: false,
    clearcoat: 0.72,
    clearcoatRoughness: 0.24,
    side: THREE.DoubleSide
  });

  const bldgStoreFloorMaterial = new THREE.MeshStandardMaterial({
    color: 0x51483d,
    roughness: 0.84
  });

  const bldgStoreFixtureMaterial = new THREE.MeshStandardMaterial({
    color: 0x806344,
    roughness: 0.72,
    emissive: 0xb5833a,
    emissiveIntensity: 0.5
  });

  const bldgStoreDisplayMaterial = new THREE.MeshStandardMaterial({
    color: 0x927c5d,
    roughness: 0.48,
    metalness: 0.12,
    emissive: 0xa7843d,
    emissiveIntensity: 0.48
  });

  const bldgStoreWarmLightMaterial = new THREE.MeshBasicMaterial({
    color: 0xffe18a
  });
  const awningMaterial = new THREE.MeshStandardMaterial({
    map: createStoreAwningTexture(),
    roughness: 0.88,
    metalness: 0
  });
  const streetFurnitureMaterial = new THREE.MeshStandardMaterial({
    color: 0x70583f,
    roughness: 0.86,
    metalness: 0.04
  });
  const streetPlantAccentMaterial = new THREE.MeshStandardMaterial({
    color: 0xb64c52,
    roughness: 0.76,
    metalness: 0
  });
  const interiorFloorMaterial = new THREE.MeshStandardMaterial({
    color: 0x6a6b63,
    roughness: 0.88,
    metalness: 0.02
  });
  const interiorFurnitureMaterial = new THREE.MeshStandardMaterial({
    color: 0x514b42,
    roughness: 0.82
  });
  const interiorScreenMaterial = new THREE.MeshBasicMaterial({
    color: 0xc3eaf0,
    toneMapped: false
  });
  const interiorLightMaterial = new THREE.MeshBasicMaterial({
    color: 0xffe18a,
    toneMapped: false
  });

  const bldgNeonMaterials = [
    0x12d8e8,
    0x68bfff,
    0xffbd66
  ].map(color => new THREE.MeshBasicMaterial({ color }));
  const mallAccentMaterials = MALL_WINGS.map(theme => new THREE.MeshStandardMaterial({
    color: theme.accent,
    emissive: theme.accent,
    emissiveIntensity: 0.48,
    metalness: 0.58,
    roughness: 0.26
  }));

  // Geometry collections for merging
  const asphaltGeometries: THREE.BufferGeometry[] = [];
  const concreteGeometries: THREE.BufferGeometry[] = [];
  const curbGeometries: THREE.BufferGeometry[] = [];
  const tactileGeometries: THREE.BufferGeometry[] = [];
  const manholeGeometries: THREE.BufferGeometry[] = [];
  const stainlessGeometries: THREE.BufferGeometry[] = [];
  const parcelGeometries: THREE.BufferGeometry[] = [];
  const whitePaintGeometries: THREE.BufferGeometry[] = [];
  const yellowPaintGeometries: THREE.BufferGeometry[] = [];
  const bldgGlassGeometries: THREE.BufferGeometry[] = [];
  const bldgDarkGeometries: THREE.BufferGeometry[] = [];
  const bldgConcreteGeometries: THREE.BufferGeometry[] = [];
  const mallBrickGeometries: THREE.BufferGeometry[] = [];
  const mallWallGeometries: THREE.BufferGeometry[] = [];
  const mallWindowGeometries: THREE.BufferGeometry[] = [];
  const mallWindowFrameGeometries: THREE.BufferGeometry[] = [];
  const bldgBalconyGlassGeometries: THREE.BufferGeometry[] = [];
  const bldgBalconyPlantGeometries: THREE.BufferGeometry[] = [];
  const bldgStorefrontGlassGeometries: THREE.BufferGeometry[] = [];
  const bldgStoreFloorGeometries: THREE.BufferGeometry[] = [];
  const bldgStoreFixtureGeometries: THREE.BufferGeometry[] = [];
  const bldgStoreDisplayGeometries: THREE.BufferGeometry[] = [];
  const bldgStoreWarmLightGeometries: THREE.BufferGeometry[] = [];
  const awningGeometries: THREE.BufferGeometry[] = [];
  const streetFurnitureGeometries: THREE.BufferGeometry[] = [];
  const streetPlantAccentGeometries: THREE.BufferGeometry[] = [];
  const interiorFloorMatrices: THREE.Matrix4[] = [];
  const interiorFurnitureMatrices: THREE.Matrix4[] = [];
  const interiorScreenMatrices: THREE.Matrix4[] = [];
  const interiorLightMatrices: THREE.Matrix4[] = [];
  const bldgNeonGeometries: THREE.BufferGeometry[][] = bldgNeonMaterials.map(() => []);
  const mallAccentGeometries: THREE.BufferGeometry[][] = mallAccentMaterials.map(() => []);

  const billboards: BillboardHandle[] = [];
  const beaconLights: THREE.Mesh[] = [];
  const streetSpotLights: THREE.SpotLight[] = [];
  const vehicles: DriveableVehicleHandle[] = [];
  const collisionObstacles: CollisionObstacle[] = [];
  const walkableSurfaces: WalkableSurface[] = [];
  const mallElevators: MallElevatorHandle[] = [];

  // CONSTANTS & DIMENSIONS
  const ROUNDABOUT_INNER_R = 14.0;
  const ROUNDABOUT_OUTER_R = 26.0;
  const GRID_U_ROAD_Y = 0.02;
  const GRID_V_ROAD_Y = 0.04;
  const ROUNDABOUT_ROAD_Y = 0.06;
  const AVENUE_ROAD_Y = 0.08;
  const ROAD_MARKING_Y = 0.10;
  const AVENUE_WIDTH = 20.0;
  const AVENUE_HALF = AVENUE_WIDTH / 2;
  const AVENUE_EDGE_OFFSET = AVENUE_HALF - 0.55;
  const PARKING_LANE_OFFSET = AVENUE_HALF + 2.2;
  const PARKING_BAY_WIDTH = 3.6;
  const PARKING_BAY_HALF_WIDTH = PARKING_BAY_WIDTH / 2;
  const ROAD_EDGE_CLEARANCE = 0.12;
  const AVENUE_SIDEWALK_EDGE = PARKING_LANE_OFFSET + PARKING_BAY_HALF_WIDTH + ROAD_EDGE_CLEARANCE;
  const AVENUE_PAVED_WIDTH = AVENUE_SIDEWALK_EDGE * 2;
  const AVENUE_SPAN = 400.0;
  const AVENUE_DASH_SPACING = 9.2;
  const GRID_STREET_WIDTH = 10.0;
  const GRID_SIDEWALK_EDGE = GRID_STREET_WIDTH / 2 - 0.55 + 0.14 / 2;
  const AVENUE_SIDEWALK_OFFSET = AVENUE_SIDEWALK_EDGE + 1.7;
  const AVENUE_LIGHT_POLE_OFFSET = AVENUE_SIDEWALK_OFFSET;
  const AVENUE_SIGNAL_POLE_OFFSET = AVENUE_SIDEWALK_OFFSET;
  const GRID_SIGNAL_POLE_OFFSET = GRID_STREET_WIDTH / 2 + 1.6;
  const ROUNDABOUT_SIDEWALK_OFFSET = 19.0;

  const avenueAngles = [
    Math.PI / 4,
    (3 * Math.PI) / 4,
    (5 * Math.PI) / 4,
    (7 * Math.PI) / 4
  ];

  // -----------------------------------------------------------------------
  // 1. UNIFIED CONTINUOUS ASPHALT ROADWAY NETWORK (Completely Clear of Obstacles)
  // -----------------------------------------------------------------------
  const roundaboutGeo = new THREE.RingGeometry(ROUNDABOUT_INNER_R, ROUNDABOUT_OUTER_R, 64);
  roundaboutGeo.rotateX(-Math.PI / 2);
  roundaboutGeo.translate(0, ROUNDABOUT_ROAD_Y, 0);
  asphaltGeometries.push(roundaboutGeo);

  avenueAngles.forEach(angle => {
    const startR = ROUNDABOUT_OUTER_R - 1.0;
    const avenueLen = AVENUE_SPAN - startR;
    const centerDist = startR + avenueLen / 2;

    const avenueGeo = new THREE.PlaneGeometry(AVENUE_PAVED_WIDTH, avenueLen);
    avenueGeo.rotateX(-Math.PI / 2);
    avenueGeo.rotateY(angle);
    avenueGeo.translate(
      Math.sin(angle) * centerDist,
      AVENUE_ROAD_Y,
      Math.cos(angle) * centerDist
    );
    asphaltGeometries.push(avenueGeo);

    const throatShape = new THREE.Shape();
    throatShape.moveTo(-AVENUE_HALF, startR);
    throatShape.lineTo(AVENUE_HALF, startR);
    throatShape.lineTo(AVENUE_HALF + 3.5, ROUNDABOUT_OUTER_R - 3.5);
    throatShape.lineTo(-AVENUE_HALF - 3.5, ROUNDABOUT_OUTER_R - 3.5);
    throatShape.closePath();
    const throatGeo = new THREE.ShapeGeometry(throatShape);
    throatGeo.rotateX(-Math.PI / 2);
    throatGeo.rotateY(angle);
    throatGeo.translate(0, AVENUE_ROAD_Y, 0);
    asphaltGeometries.push(throatGeo);
  });

  const gridStreets = [-192, -128, -64, 64, 128, 192];
  const intersectionOffsets = [...gridStreets, 0].sort((a, b) => a - b);
  const gridLength = 520.0;

  gridStreets.forEach(u => {
    const street = new THREE.PlaneGeometry(GRID_STREET_WIDTH, gridLength);
    street.rotateX(-Math.PI / 2);
    street.rotateY(Math.PI / 4);
    street.translate(u / SQRT2, GRID_U_ROAD_Y, -u / SQRT2);
    asphaltGeometries.push(street);
  });

  gridStreets.forEach(v => {
    const street = new THREE.PlaneGeometry(GRID_STREET_WIDTH, gridLength);
    street.rotateX(-Math.PI / 2);
    street.rotateY(-Math.PI / 4);
    street.translate(v / SQRT2, GRID_V_ROAD_Y, v / SQRT2);
    asphaltGeometries.push(street);
  });

  const bypassR = 45.0;
  const eastBypass = new THREE.RingGeometry(bypassR - 5.0, bypassR + 5.0, 32, 1, -Math.PI / 4, Math.PI / 2);
  eastBypass.rotateX(-Math.PI / 2);
  eastBypass.translate(0, ROUNDABOUT_ROAD_Y, 0);
  asphaltGeometries.push(eastBypass);

  const westBypass = new THREE.RingGeometry(bypassR - 5.0, bypassR + 5.0, 32, 1, (3 * Math.PI) / 4, Math.PI / 2);
  westBypass.rotateX(-Math.PI / 2);
  westBypass.translate(0, ROUNDABOUT_ROAD_Y, 0);
  asphaltGeometries.push(westBypass);

  // -----------------------------------------------------------------------
  // 2. CENTRAL ROUNDABOUT ISLAND & "THE GAT" CIVIC MONUMENT
  // -----------------------------------------------------------------------
  const centralPlazaShape = new THREE.Shape();
  centralPlazaShape.absarc(0, 0, ROUNDABOUT_INNER_R, 0, Math.PI * 2, false);
  centralPlazaShape.closePath();
  const centralPlazaGeo = new THREE.ExtrudeGeometry(centralPlazaShape, {
    depth: 0.14,
    bevelEnabled: false,
    curveSegments: 64
  });
  centralPlazaGeo.rotateX(-Math.PI / 2);
  centralPlazaGeo.translate(0, 0.150, 0);
  concreteGeometries.push(centralPlazaGeo);
  walkableSurfaces.push({
    x: 0,
    z: 0,
    width: ROUNDABOUT_INNER_R * 2,
    depth: ROUNDABOUT_INNER_R * 2,
    cornerRadius: ROUNDABOUT_INNER_R,
    rotationY: 0,
    height: 0.29
  });

  const centralCurbGeo = new THREE.RingGeometry(ROUNDABOUT_INNER_R - 0.45, ROUNDABOUT_INNER_R, 64);
  centralCurbGeo.rotateX(-Math.PI / 2);
  centralCurbGeo.translate(0, 0.294, 0);
  curbGeometries.push(centralCurbGeo);

  const innerBand = new THREE.RingGeometry(8.0, 8.4, 64);
  innerBand.rotateX(-Math.PI / 2);
  innerBand.translate(0, 0.292, 0);
  curbGeometries.push(innerBand);

  const gatGroup = new THREE.Group();
  gatGroup.name = 'TheGAT_Monument';
  gatGroup.rotation.y = (3 * Math.PI) / 4;

  const basinRing = new THREE.RingGeometry(5.2, 6.2, 48);
  basinRing.rotateX(-Math.PI / 2);
  basinRing.translate(0, 0.54, 0);
  curbGeometries.push(basinRing);

  const waterGeo = new THREE.CircleGeometry(5.2, 48);
  waterGeo.rotateX(-Math.PI / 2);
  waterGeo.translate(0, 0.35, 0);
  const waterMesh = new THREE.Mesh(
    waterGeo,
    new THREE.MeshStandardMaterial({
      color: 0x00f3ff,
      roughness: 0.34,
      metalness: 0.16,
      transparent: true,
      opacity: 0.85
    })
  );
  gatGroup.add(waterMesh);

  const pedestalGeo = new THREE.BoxGeometry(7.5, 2.2, 7.5);
  pedestalGeo.translate(0, 1.25, 0);
  const pedestalMesh = new THREE.Mesh(pedestalGeo, stainlessSteelMaterial);
  pedestalMesh.castShadow = true;
  pedestalMesh.receiveShadow = true;
  gatGroup.add(pedestalMesh);

  const pillarGeo = new THREE.CylinderGeometry(1.6, 1.9, 8.5, 24);
  pillarGeo.translate(0, 6.6, 0);
  const pillarMesh = new THREE.Mesh(pillarGeo, bldgDarkFacadeMaterial);
  pillarMesh.castShadow = true;
  gatGroup.add(pillarMesh);

  const statueTorso = new THREE.Mesh(
    new THREE.CylinderGeometry(0.8, 0.6, 3.2, 16),
    new THREE.MeshStandardMaterial({ color: 0xb77b36, roughness: 0.58, metalness: 0.42 })
  );
  statueTorso.position.set(0, 12.5, 0);
  gatGroup.add(statueTorso);

  const statueHead = new THREE.Mesh(
    new THREE.SphereGeometry(0.55, 16, 16),
    new THREE.MeshStandardMaterial({ color: 0xb77b36, roughness: 0.58, metalness: 0.42 })
  );
  statueHead.position.set(0, 14.5, 0);
  gatGroup.add(statueHead);

  for (const dir of [-1, 1]) {
    for (let f = 0; f < 8; f++) {
      const wingFeather = new THREE.Mesh(
        new THREE.BoxGeometry(0.2, 0.3, 3.5 - f * 0.25),
        new THREE.MeshStandardMaterial({ color: 0xc28b46, metalness: 0.45, roughness: 0.56 })
      );
      wingFeather.position.set(dir * (1.2 + f * 0.45), 13.5 + f * 0.45, -0.2 - f * 0.15);
      wingFeather.rotation.z = dir * (-0.35 - f * 0.08);
      wingFeather.rotation.y = dir * 0.25;
      gatGroup.add(wingFeather);
    }
  }

  const crestGeo = new THREE.OctahedronGeometry(0.7, 0);
  crestGeo.scale(1.2, 1.6, 0.8);
  const crestMesh = new THREE.Mesh(
    crestGeo,
    new THREE.MeshBasicMaterial({ color: 0xa855f7 })
  );
  crestMesh.position.set(0, 14.6, 0.55);
  gatGroup.add(crestMesh);

  const gatCyanLight = new THREE.SpotLight(0x00c5d8, 20, 40, Math.PI / 4, 0.4);
  gatCyanLight.position.set(-6, 0.5, 6);
  gatCyanLight.target = statueTorso;
  gatGroup.add(gatCyanLight);

  const gatMagentaLight = new THREE.SpotLight(0x9bbbe8, 14, 40, Math.PI / 4, 0.4);
  gatMagentaLight.position.set(6, 0.5, -6);
  gatMagentaLight.target = statueTorso;
  gatGroup.add(gatMagentaLight);

  gatGroup.position.y = 0.14;
  cityGroup.add(gatGroup);
  const holidayTreeGroup = new THREE.Group();
  holidayTreeGroup.name = 'Midwest_Holiday_Centerpiece';
  holidayTreeGroup.position.y = 0.14;
  const holidayTreeLights: Array<{ light: THREE.PointLight; baseIntensity: number }> = [];
  const snowBase = new THREE.Mesh(
    new THREE.CylinderGeometry(5.4, 5.7, 0.3, 32),
    new THREE.MeshStandardMaterial({ color: 0xe7edf0, roughness: 0.94 })
  );
  snowBase.position.y = 0.32;
  snowBase.receiveShadow = true;
  holidayTreeGroup.add(snowBase);

  const treeTrunk = new THREE.Mesh(
    new THREE.CylinderGeometry(0.42, 0.62, 2.4, 10),
    new THREE.MeshStandardMaterial({ color: 0x68462e, roughness: 0.94 })
  );
  treeTrunk.position.y = 1.4;
  treeTrunk.castShadow = true;
  holidayTreeGroup.add(treeTrunk);

  const treeLayers = [
    { radius: 5.2, height: 4.4, y: 2.45, color: 0x28583b },
    { radius: 4.3, height: 4.1, y: 4.35, color: 0x2e6541 },
    { radius: 3.35, height: 3.8, y: 6.25, color: 0x367149 },
    { radius: 2.45, height: 3.4, y: 8.0, color: 0x3d7a4d },
    { radius: 1.55, height: 2.8, y: 9.55, color: 0x458452 }
  ];
  treeLayers.forEach(layer => {
    const bough = new THREE.Mesh(
      new THREE.ConeGeometry(layer.radius, layer.height, 32, 8),
      new THREE.MeshStandardMaterial({
        color: layer.color,
        emissive: 0x102619,
        emissiveIntensity: 0.32,
        roughness: 0.88
      })
    );
    bough.position.y = layer.y;
    bough.castShadow = true;
    bough.receiveShadow = true;
    holidayTreeGroup.add(bough);
  });

  const garlandPoints: THREE.Vector3[] = [];
  for (let step = 0; step <= 240; step += 1) {
    const t = step / 240;
    const angle = t * Math.PI * 18;
    const radius = 5.0 * (1 - t) + 0.18;
    garlandPoints.push(new THREE.Vector3(
      Math.cos(angle) * radius,
      0.8 + t * 10.1,
      Math.sin(angle) * radius
    ));
  }
  const garland = new THREE.Mesh(
    new THREE.TubeGeometry(new THREE.CatmullRomCurve3(garlandPoints), 240, 0.055, 6, false),
    new THREE.MeshStandardMaterial({
      color: 0xd4b26a,
      emissive: 0x9b6518,
      emissiveIntensity: 0.85,
      metalness: 0.55,
      roughness: 0.4
    })
  );
  holidayTreeGroup.add(garland);

  const bulbCount = 96;
  const holidayBulbs = new THREE.InstancedMesh(
    new THREE.SphereGeometry(0.17, 10, 8),
    new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false }),
    bulbCount
  );
  const holidayBulbColors = [0xff6657, 0xffd475, 0x7cdbff, 0x8de59a, 0xff9ad5]
    .map(color => new THREE.Color(color));
  const bulbTransform = new THREE.Object3D();
  for (let bulb = 0; bulb < bulbCount; bulb += 1) {
    const t = bulb / bulbCount;
    const angle = t * Math.PI * 18;
    const radius = 5.0 * (1 - t) + 0.18;
    bulbTransform.position.set(
      Math.cos(angle) * radius,
      0.8 + t * 10.1,
      Math.sin(angle) * radius
    );
    bulbTransform.updateMatrix();
    holidayBulbs.setMatrixAt(bulb, bulbTransform.matrix);
    holidayBulbs.setColorAt(bulb, holidayBulbColors[bulb % holidayBulbColors.length]);
  }
  holidayBulbs.instanceMatrix.needsUpdate = true;
  if (holidayBulbs.instanceColor) holidayBulbs.instanceColor.needsUpdate = true;
  holidayTreeGroup.add(holidayBulbs);

  const starShape = new THREE.Shape();
  for (let point = 0; point < 10; point += 1) {
    const angle = point * Math.PI / 5 - Math.PI / 2;
    const radius = point % 2 === 0 ? 0.95 : 0.43;
    const x = Math.cos(angle) * radius;
    const y = Math.sin(angle) * radius;
    if (point === 0) starShape.moveTo(x, y);
    else starShape.lineTo(x, y);
  }
  starShape.closePath();
  const treeStar = new THREE.Mesh(
    new THREE.ExtrudeGeometry(starShape, {
      depth: 0.28,
      bevelEnabled: true,
      bevelSegments: 2,
      steps: 1,
      bevelSize: 0.08,
      bevelThickness: 0.08
    }),
    new THREE.MeshBasicMaterial({ color: 0xffd36c, toneMapped: false })
  );
  treeStar.position.set(0, 10.9, 0);
  treeStar.castShadow = true;
  holidayTreeGroup.add(treeStar);

  [
    { color: 0xffc878, intensity: 22, distance: 48, position: new THREE.Vector3(0, 5.5, 0) },
    { color: 0xffa94f, intensity: 10, distance: 24, position: new THREE.Vector3(3.2, 1.1, 1.8) },
    { color: 0x79dfff, intensity: 7, distance: 20, position: new THREE.Vector3(-3.1, 1.4, -1.6) }
  ].forEach(({ color, intensity, distance, position }) => {
    const light = new THREE.PointLight(color, intensity, distance, 2);
    light.position.copy(position);
    holidayTreeGroup.add(light);
    holidayTreeLights.push({ light, baseIntensity: intensity });
  });
  const holidayEnvironment = getMidwestEnvironment();
  holidayTreeGroup.visible = holidayEnvironment.holidaySeason;
  gatGroup.visible = !holidayEnvironment.holidaySeason;
  cityGroup.add(holidayTreeGroup);

  // -----------------------------------------------------------------------
  // 3. ROADWAY MARKINGS & PEDESTRIAN CROSSWALKS
  // -----------------------------------------------------------------------
  avenueAngles.forEach(angle => {
    const startR = ROUNDABOUT_OUTER_R - 1.0;
    const avenueLen = AVENUE_SPAN - startR;

    const avenueIntersections = [64, 128, 192];
    const laneSegments: Array<[number, number]> = [];
    let segmentStart = startR;
    for (const crossing of avenueIntersections) {
      laneSegments.push([segmentStart, crossing - 9]);
      segmentStart = crossing + 9;
    }
    laneSegments.push([segmentStart, AVENUE_SPAN]);

    [-0.15, 0.15].forEach(offset => {
      for (const [segmentStart, segmentEnd] of laneSegments) {
        const yellowLine = new THREE.PlaneGeometry(0.18, segmentEnd - segmentStart);
        yellowLine.rotateX(-Math.PI / 2);
        yellowLine.rotateY(angle);
        const perpX = Math.cos(angle) * offset;
        const perpZ = -Math.sin(angle) * offset;
        const centerDist = (segmentStart + segmentEnd) / 2;
        yellowLine.translate(
          Math.sin(angle) * centerDist + perpX,
          ROAD_MARKING_Y,
          Math.cos(angle) * centerDist + perpZ
        );
        yellowPaintGeometries.push(yellowLine);
      }
    });

    [-5.0, 5.0].forEach(laneOffset => {
      const numDashes = Math.floor(avenueLen / AVENUE_DASH_SPACING);
      for (let d = 0; d < numDashes; d++) {
        const dDist = startR + 3.0 + d * AVENUE_DASH_SPACING;
        if (avenueIntersections.some(crossing => Math.abs(dDist - crossing) < 11)) continue;
        const dash = new THREE.PlaneGeometry(0.18, 3.2);
        dash.rotateX(-Math.PI / 2);
        dash.rotateY(angle);
        const perpX = Math.cos(angle) * laneOffset;
        const perpZ = -Math.sin(angle) * laneOffset;
        dash.translate(
          Math.sin(angle) * dDist + perpX,
          ROAD_MARKING_Y,
          Math.cos(angle) * dDist + perpZ
        );
        whitePaintGeometries.push(dash);
      }
    });

    [-AVENUE_EDGE_OFFSET, AVENUE_EDGE_OFFSET].forEach(edgeOffset => {
      for (const [segmentStart, segmentEnd] of laneSegments) {
        const edgeLine = new THREE.PlaneGeometry(0.18, segmentEnd - segmentStart);
        edgeLine.rotateX(-Math.PI / 2);
        edgeLine.rotateY(angle);
        const perpX = Math.cos(angle) * edgeOffset;
        const perpZ = -Math.sin(angle) * edgeOffset;
        const centerDist = (segmentStart + segmentEnd) / 2;
        edgeLine.translate(
          Math.sin(angle) * centerDist + perpX,
          ROAD_MARKING_Y,
          Math.cos(angle) * centerDist + perpZ
        );
        whitePaintGeometries.push(edgeLine);
      }
    });

    const crosswalkDist = startR + 4.5;
    const numBars = 14;
    for (let b = 0; b < numBars; b++) {
      const barOffset = -AVENUE_HALF + 1.2 + b * (AVENUE_WIDTH - 2.4) / (numBars - 1);
      const bar = new THREE.PlaneGeometry(0.65, 3.2);
      bar.rotateX(-Math.PI / 2);
      bar.rotateY(angle);
      const perpX = Math.cos(angle) * barOffset;
      const perpZ = -Math.sin(angle) * barOffset;
      bar.translate(
        Math.sin(angle) * crosswalkDist + perpX,
        ROAD_MARKING_Y,
        Math.cos(angle) * crosswalkDist + perpZ
      );
      whitePaintGeometries.push(bar);
    }

    const stopBarDist = crosswalkDist + 3.2;
    const stopBar = new THREE.PlaneGeometry(AVENUE_WIDTH - 2.0, 0.65);
    stopBar.rotateX(-Math.PI / 2);
    stopBar.rotateY(angle);
    stopBar.translate(
      Math.sin(angle) * stopBarDist,
      ROAD_MARKING_Y,
      Math.cos(angle) * stopBarDist
    );
    whitePaintGeometries.push(stopBar);

    [-AVENUE_HALF - 0.9, AVENUE_HALF + 0.9].forEach(sideOffset => {
      const tactile = new THREE.PlaneGeometry(1.4, 2.8);
      tactile.rotateX(-Math.PI / 2);
      tactile.rotateY(angle);
      const perpX = Math.cos(angle) * sideOffset;
      const perpZ = -Math.sin(angle) * sideOffset;
      tactile.translate(
        Math.sin(angle) * crosswalkDist + perpX,
        0.155,
        Math.cos(angle) * crosswalkDist + perpZ
      );
      tactileGeometries.push(tactile);
    });

    for (let m = 0; m < 3; m++) {
      const mDist = startR + 25.0 + m * 55.0;
      const manholeGeo = new THREE.CircleGeometry(0.55, 24);
      manholeGeo.rotateX(-Math.PI / 2);
      const mPerpX = Math.cos(angle) * 3.2;
      const mPerpZ = -Math.sin(angle) * 3.2;
      manholeGeo.translate(
        Math.sin(angle) * mDist + mPerpX,
        AVENUE_ROAD_Y + 0.006,
        Math.cos(angle) * mDist + mPerpZ
      );
      manholeGeometries.push(manholeGeo);

      const grateGeo = new THREE.PlaneGeometry(0.75, 1.2);
      grateGeo.rotateX(-Math.PI / 2);
      grateGeo.rotateY(angle);
      const gPerpX = Math.cos(angle) * (AVENUE_HALF - 0.6);
      const gPerpZ = -Math.sin(angle) * (AVENUE_HALF - 0.6);
      grateGeo.translate(
        Math.sin(angle) * (mDist + 8.0) + gPerpX,
        AVENUE_ROAD_Y + 0.006,
        Math.cos(angle) * (mDist + 8.0) + gPerpZ
      );
      manholeGeometries.push(grateGeo);
    }
  });

  const addGridRoadMarking = (
    axis: 'u' | 'v',
    fixedCoordinate: number,
    start: number,
    end: number,
    lateralOffset: number,
    target: THREE.BufferGeometry[],
    lineWidth: number,
    dashed: boolean
  ) => {
    const roadAngle = axis === 'u' ? Math.PI / 4 : (3 * Math.PI) / 4;
    const roadY = axis === 'u' ? GRID_U_ROAD_Y : GRID_V_ROAD_Y;
    const markingY = roadY + 0.025;
    const dashLength = 3.0;
    const dashStep = 7.6;
    const addMarking = (distance: number, length: number) => {
      const point = axis === 'u'
        ? uToWorld(fixedCoordinate, distance)
        : uToWorld(distance, fixedCoordinate);
      const marking = new THREE.PlaneGeometry(lineWidth, length);
      marking.rotateX(-Math.PI / 2);
      marking.rotateY(roadAngle);
      marking.translate(
        point.x + Math.cos(roadAngle) * lateralOffset,
        markingY,
        point.z - Math.sin(roadAngle) * lateralOffset
      );
      target.push(marking);
    };

    if (dashed) {
      for (let distance = start + 1.5; distance + dashLength <= end; distance += dashStep) {
        addMarking(distance + dashLength / 2, dashLength);
      }
    } else {
      addMarking((start + end) / 2, end - start);
    }
  };

  const gridRoadHalfLength = gridLength / 2;
  for (const axis of ['u', 'v'] as const) {
    for (const fixedCoordinate of gridStreets) {
      let segmentStart = -gridRoadHalfLength;
      for (const crossing of intersectionOffsets) {
        addGridRoadMarking(axis, fixedCoordinate, segmentStart, crossing - 9, 0, yellowPaintGeometries, 0.18, true);
        for (const edgeOffset of [-GRID_STREET_WIDTH / 2 + 0.55, GRID_STREET_WIDTH / 2 - 0.55]) {
          addGridRoadMarking(axis, fixedCoordinate, segmentStart, crossing - 9, edgeOffset, whitePaintGeometries, 0.14, false);
        }
        segmentStart = crossing + 9;
      }
      addGridRoadMarking(axis, fixedCoordinate, segmentStart, gridRoadHalfLength, 0, yellowPaintGeometries, 0.18, true);
      for (const edgeOffset of [-GRID_STREET_WIDTH / 2 + 0.55, GRID_STREET_WIDTH / 2 - 0.55]) {
        addGridRoadMarking(axis, fixedCoordinate, segmentStart, gridRoadHalfLength, edgeOffset, whitePaintGeometries, 0.14, false);
      }
    }
  }

  // -----------------------------------------------------------------------
  // 4. SIDEWALKS, CURBS & URBAN PARCEL LOTS
  // -----------------------------------------------------------------------
  const centralBlocks = [
    { uMin: 18, uMax: 60, vMin: 18, vMax: 60 },
    { uMin: -60, uMax: -18, vMin: -60, vMax: -18 },
    { uMin: 18, uMax: 60, vMin: -60, vMax: -18 },
    { uMin: -60, uMax: -18, vMin: 18, vMax: 60 }
  ];
  const addRaisedSidewalkRing = (
    width: number,
    height: number,
    outerRadius: number,
    innerWidth: number,
    innerHeight: number,
    innerRadius: number,
    center: { x: number; z: number }
  ) => {
    const shape = createRoundedRectShape(width, height, outerRadius);
    shape.holes.push(createRoundedRectHole(innerWidth, innerHeight, innerRadius));
    const sidewalk = new THREE.ExtrudeGeometry(shape, {
      depth: 0.14,
      bevelEnabled: false,
      curveSegments: 8
    });
    sidewalk.rotateX(-Math.PI / 2);
    sidewalk.rotateY(Math.PI / 4);
    sidewalk.translate(center.x, 0.15, center.z);
    concreteGeometries.push(sidewalk);
    walkableSurfaces.push({
      x: center.x,
      z: center.z,
      width,
      depth: height,
      cornerRadius: outerRadius,
      innerWidth,
      innerDepth: innerHeight,
      innerCornerRadius: innerRadius,
      rotationY: Math.PI / 4,
      height: 0.29
    });

    const curbShape = createRoundedRectShape(
      width - 0.12,
      height - 0.12,
      Math.max(0.25, outerRadius - 0.06)
    );
    curbShape.holes.push(createRoundedRectHole(
      width - 0.72,
      height - 0.72,
      Math.max(0.2, outerRadius - 0.36)
    ));
    const curb = new THREE.ExtrudeGeometry(curbShape, {
      depth: 0.143,
      bevelEnabled: false,
      curveSegments: 8
    });
    curb.rotateX(-Math.PI / 2);
    curb.rotateY(Math.PI / 4);
    curb.translate(center.x, 0.15, center.z);
    curbGeometries.push(curb);
    walkableSurfaces.push({
      x: center.x,
      z: center.z,
      width: width - 0.12,
      depth: height - 0.12,
      cornerRadius: Math.max(0.25, outerRadius - 0.06),
      innerWidth: width - 0.72,
      innerDepth: height - 0.72,
      innerCornerRadius: Math.max(0.2, outerRadius - 0.36),
      rotationY: Math.PI / 4,
      height: 0.29
    });

    const rampLength = 2.5;
    const rampHeight = 0.29;
    const rampSlope = Math.atan((rampHeight - AVENUE_ROAD_Y) / rampLength);
    const addRamp = (localX: number, localZ: number, sideRotation: number, slope: number) => {
      const ramp = new THREE.PlaneGeometry(1.8, rampLength);
      ramp.rotateX(-Math.PI / 2);
      ramp.rotateX(slope);
      ramp.rotateY(sideRotation);
      ramp.translate(localX, 0, localZ);
      ramp.rotateY(Math.PI / 4);
      ramp.translate(center.x, (rampHeight + AVENUE_ROAD_Y) / 2, center.z);
      concreteGeometries.push(ramp);

      const rampCenter = new THREE.Vector3(localX, 0, localZ)
        .applyAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI / 4)
        .add(new THREE.Vector3(center.x, 0, center.z));
      walkableSurfaces.push({
        x: rampCenter.x,
        z: rampCenter.z,
        width: 1.8,
        depth: rampLength,
        cornerRadius: 0,
        rotationY: Math.PI / 4 + sideRotation,
        height: (rampHeight + AVENUE_ROAD_Y) / 2,
        slopeRise: -Math.tan(slope) * rampLength
      });
    };

    addRamp(0, height / 2 - rampLength / 2, 0, rampSlope);
    addRamp(0, -height / 2 + rampLength / 2, 0, -rampSlope);
    addRamp(width / 2 - rampLength / 2, 0, Math.PI / 2, rampSlope);
    addRamp(-width / 2 + rampLength / 2, 0, -Math.PI / 2, rampSlope);
  };

  centralBlocks.forEach(blk => {
    const w = blk.uMax - blk.uMin;
    const h = blk.vMax - blk.vMin;
    const cu = (blk.uMin + blk.uMax) / 2;
    const cv = (blk.vMin + blk.vMax) / 2;
    const pos = uToWorld(cu, cv);

    addRaisedSidewalkRing(w, h, 1.0, w - 4.0, h - 4.0, 3.0, pos);

    const lotShape = createRoundedRectShape(w - 4.0, h - 4.0, 3.0);
    const lotGeo = new THREE.ShapeGeometry(lotShape);
    lotGeo.rotateX(-Math.PI / 2);
    lotGeo.rotateY(Math.PI / 4);
    lotGeo.translate(pos.x, 0.152, pos.z);
    parcelGeometries.push(lotGeo);
  });

  const addCentralSidewalkConnector = (
    alongAxis: 'u' | 'v',
    uSign: -1 | 1,
    vSign: -1 | 1
  ) => {
    const edge = AVENUE_SIDEWALK_EDGE;
    const blockEdge = 18;
    const blockEnd = 64 - GRID_SIDEWALK_EDGE;
    const points: Array<{ u: number; v: number }> = [];
    for (let step = 0; step <= 12; step += 1) {
      const offset = edge + (blockEdge - edge) * step / 12;
      const circleEdge = Math.sqrt(ROUNDABOUT_OUTER_R ** 2 - offset ** 2);
      const along = Math.max(circleEdge, blockEdge + 1);
      points.push(alongAxis === 'u'
        ? { u: uSign * offset, v: vSign * along }
        : { u: uSign * along, v: vSign * offset });
    }
    points.push(alongAxis === 'u'
      ? { u: uSign * blockEdge, v: vSign * blockEnd }
      : { u: uSign * blockEnd, v: vSign * blockEdge });
    points.push(alongAxis === 'u'
      ? { u: uSign * edge, v: vSign * blockEnd }
      : { u: uSign * blockEnd, v: vSign * edge });
    if (uSign * vSign < 0) points.reverse();

    const shape = new THREE.Shape();
    points.forEach(({ u, v }, index) => {
      if (index === 0) shape.moveTo(u, -v);
      else shape.lineTo(u, -v);
    });
    shape.closePath();
    const connector = new THREE.ExtrudeGeometry(shape, {
      depth: 0.14,
      bevelEnabled: false
    });
    connector.rotateX(-Math.PI / 2);
    connector.rotateY(Math.PI / 4);
    connector.translate(0, 0.15, 0);
    concreteGeometries.push(connector);

    const minU = Math.min(...points.map(point => point.u));
    const maxU = Math.max(...points.map(point => point.u));
    const minV = Math.min(...points.map(point => point.v));
    const maxV = Math.max(...points.map(point => point.v));
    const centerU = (minU + maxU) / 2;
    const centerV = (minV + maxV) / 2;
    const center = uToWorld(centerU, centerV);
    walkableSurfaces.push({
      x: center.x,
      z: center.z,
      width: maxU - minU,
      depth: maxV - minV,
      cornerRadius: 0,
      rotationY: Math.PI / 4,
      height: 0.29,
      boundary: points.map(({ u, v }) => ({ x: u - centerU, z: v - centerV }))
    });
  };
  for (const uSign of [-1, 1] as const) {
    for (const vSign of [-1, 1] as const) {
      addCentralSidewalkConnector('u', uSign, vSign);
      addCentralSidewalkConnector('v', uSign, vSign);
    }
  }

  const gridSidewalkEdge = GRID_SIDEWALK_EDGE;
  const avenueSidewalkEdge = AVENUE_SIDEWALK_EDGE;
  const sidewalkBlockBounds = [
    { min: -192 + gridSidewalkEdge, max: -128 - gridSidewalkEdge },
    { min: -128 + gridSidewalkEdge, max: -64 - gridSidewalkEdge },
    { min: -64 + gridSidewalkEdge, max: -avenueSidewalkEdge },
    { min: avenueSidewalkEdge, max: 64 - gridSidewalkEdge },
    { min: 64 + gridSidewalkEdge, max: 128 - gridSidewalkEdge },
    { min: 128 + gridSidewalkEdge, max: 192 - gridSidewalkEdge }
  ];
  sidewalkBlockBounds.forEach((uBounds, uIndex) => {
    sidewalkBlockBounds.forEach((vBounds, vIndex) => {
      if ((uIndex === 2 || uIndex === 3) && (vIndex === 2 || vIndex === 3)) return;

      const bw = uBounds.max - uBounds.min;
      const bh = vBounds.max - vBounds.min;
      const cu = (uBounds.min + uBounds.max) / 2;
      const cv = (vBounds.min + vBounds.max) / 2;
      const pos = uToWorld(cu, cv);

      addRaisedSidewalkRing(bw, bh, 1.0, bw - 4.5, bh - 4.5, 2.5, pos);

      const lotShape = createRoundedRectShape(bw - 4.5, bh - 4.5, 2.5);
      const lotGeo = new THREE.ShapeGeometry(lotShape);
      lotGeo.rotateX(-Math.PI / 2);
      lotGeo.rotateY(Math.PI / 4);
      lotGeo.translate(pos.x, 0.152, pos.z);
      parcelGeometries.push(lotGeo);
    });
  });

  // -----------------------------------------------------------------------
  // 5. BUILDINGS ARCHITECTURE & JUMBOTRONS (MOUNTED ON BUILDINGS ONLY)
  // -----------------------------------------------------------------------
  const claddingPalette = [0xa8bec7, 0x91aab6, 0x829eaa, 0x9bb7c4, 0xb6c4ca];
  const activeCladdingTint = new THREE.Color();
  const addBuildingComponent = (geo: THREE.BufferGeometry, targetArray: THREE.BufferGeometry[]) => {
    if (targetArray === bldgDarkGeometries) {
      const position = geo.getAttribute('position');
      const colors = new Float32Array(position.count * 3);
      for (let vertex = 0; vertex < position.count; vertex += 1) {
        const colorOffset = vertex * 3;
        colors[colorOffset] = activeCladdingTint.r;
        colors[colorOffset + 1] = activeCladdingTint.g;
        colors[colorOffset + 2] = activeCladdingTint.b;
      }
      geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    }
    targetArray.push(geo);
  };

  const getTowerFootprint = (u: number, v: number) => {
    const style = Math.abs(Math.round(u * 3 + v * 5)) % 3;
    return {
      style,
      baseW: style === 1 ? 28.0 : style === 2 ? 36.0 : 32.0,
      baseD: style === 1 ? 36.0 : style === 2 ? 28.0 : 32.0,
      baseH: (style === 1 ? 12.0 : style === 2 ? 16.0 : 14.0) + 6.0
    };
  };
  let facadeDesignIndex = 0;
  const nonBillboardProfiles = [
    { setback: 0.38, middleScale: 0.96, topScale: 0.82, offsetX: 0, offsetZ: 0, terraceSide: 0, terraceLevels: [0.43, 0.72], terraceWidth: 0.54, roofScale: 0.72 },
    { setback: 0.45, middleScale: 0.91, topScale: 0.76, offsetX: 1.1, offsetZ: 0, terraceSide: 1, terraceLevels: [0.58], terraceWidth: 0.48, roofScale: 0.64 },
    { setback: 0.52, middleScale: 0.94, topScale: 0.88, offsetX: 0, offsetZ: -1.2, terraceSide: 2, terraceLevels: [0.38, 0.78], terraceWidth: 0.62, roofScale: 0.80 },
    { setback: 0.61, middleScale: 0.88, topScale: 0.73, offsetX: -1.0, offsetZ: 0.6, terraceSide: 3, terraceLevels: [0.64], terraceWidth: 0.70, roofScale: 0.58 },
    { setback: 0.35, middleScale: 0.98, topScale: 0.86, offsetX: 0.5, offsetZ: 1.0, terraceSide: 0, terraceLevels: [0.54], terraceWidth: 0.44, roofScale: 0.76 },
    { setback: 0.48, middleScale: 0.89, topScale: 0.80, offsetX: -0.8, offsetZ: -0.5, terraceSide: 1, terraceLevels: [0.36, 0.68], terraceWidth: 0.58, roofScale: 0.68 },
    { setback: 0.57, middleScale: 0.93, topScale: 0.70, offsetX: 0.8, offsetZ: -0.8, terraceSide: 2, terraceLevels: [0.61], terraceWidth: 0.66, roofScale: 0.56 },
    { setback: 0.42, middleScale: 0.86, topScale: 0.84, offsetX: -1.2, offsetZ: 0, terraceSide: 3, terraceLevels: [0.46, 0.76], terraceWidth: 0.50, roofScale: 0.82 },
    { setback: 0.66, middleScale: 0.95, topScale: 0.78, offsetX: 0, offsetZ: 1.2, terraceSide: 0, terraceLevels: [0.57], terraceWidth: 0.72, roofScale: 0.62 },
    { setback: 0.40, middleScale: 0.90, topScale: 0.68, offsetX: 1.0, offsetZ: 0.7, terraceSide: 1, terraceLevels: [0.41, 0.70], terraceWidth: 0.60, roofScale: 0.54 },
    { setback: 0.55, middleScale: 0.97, topScale: 0.80, offsetX: -0.6, offsetZ: 1.0, terraceSide: 2, terraceLevels: [0.63], terraceWidth: 0.46, roofScale: 0.74 },
    { setback: 0.46, middleScale: 0.87, topScale: 0.90, offsetX: 0.6, offsetZ: -1.1, terraceSide: 3, terraceLevels: [0.35, 0.66], terraceWidth: 0.64, roofScale: 0.86 },
    { setback: 0.63, middleScale: 0.92, topScale: 0.74, offsetX: -1.1, offsetZ: -0.7, terraceSide: 0, terraceLevels: [0.52], terraceWidth: 0.52, roofScale: 0.60 },
    { setback: 0.37, middleScale: 0.85, topScale: 0.88, offsetX: 1.2, offsetZ: -0.4, terraceSide: 1, terraceLevels: [0.45, 0.74], terraceWidth: 0.68, roofScale: 0.78 },
    { setback: 0.59, middleScale: 0.99, topScale: 0.72, offsetX: -0.4, offsetZ: 1.1, terraceSide: 2, terraceLevels: [0.60], terraceWidth: 0.56, roofScale: 0.52 },
    { setback: 0.44, middleScale: 0.89, topScale: 0.86, offsetX: 0.9, offsetZ: 0.8, terraceSide: 3, terraceLevels: [0.39, 0.69], terraceWidth: 0.74, roofScale: 0.84 },
    { setback: 0.68, middleScale: 0.96, topScale: 0.76, offsetX: -0.9, offsetZ: -1.0, terraceSide: 0, terraceLevels: [0.56], terraceWidth: 0.58, roofScale: 0.66 },
    { setback: 0.50, middleScale: 0.84, topScale: 0.82, offsetX: 0.4, offsetZ: -1.2, terraceSide: 1, terraceLevels: [0.42, 0.73], terraceWidth: 0.42, roofScale: 0.70 }
  ];
  let nonBillboardProfileIndex = 0;

  const buildSkyscraperTower = (
    u: number,
    v: number,
    maxH = 95.0,
    jumbotronConfig?: {
      w: number;
      h: number;
      facingAngle: number;
      storyOffset: number;
      allSides?: boolean;
      mallWingIndex?: number;
    }
  ) => {
    const mallWing = jumbotronConfig?.mallWingIndex === undefined
      ? undefined
      : MALL_WINGS[jumbotronConfig.mallWingIndex];
    const mallInset = mallWing
      ? MALL_FOOTPRINT_EXPANSION / 2 + MALL_STREET_SETBACK
      : 0;
    const pos = uToWorld(
      u - Math.sign(u) * mallInset,
      v - Math.sign(v) * mallInset
    );
    const x = pos.x;
    const z = pos.z;

    const designIndex = facadeDesignIndex++;
    const nonBillboardIndex = jumbotronConfig ? -1 : nonBillboardProfileIndex++;
    const nonBillboardProfile = nonBillboardIndex < 0
      ? undefined
      : nonBillboardProfiles[nonBillboardIndex % nonBillboardProfiles.length];
    const footprint = getTowerFootprint(u, v);
    const style = footprint.style;
    const baseW = footprint.baseW + (mallWing ? MALL_FOOTPRINT_EXPANSION : 0);
    const baseD = footprint.baseD + (mallWing ? MALL_FOOTPRINT_EXPANSION : 0);
    const baseH = footprint.baseH;
    const interiorIndex = nonBillboardIndex >= 0 ? nonBillboardIndex : designIndex + 18;
    const storefrontHeight = mallWing ? MALL_STORE_FRONT_HEIGHT : 3.4;
    const storefrontCenterY = mallWing ? MALL_STORE_FRONT_CENTER_Y : 2.32;
    const entryWidth = mallWing ? MALL_STORE_FRONT_WIDTH : 2.5 + (interiorIndex % 4) * 0.25;
    const doorOpeningWidth = mallWing ? MALL_STORE_DOOR_WIDTH : entryWidth;
    const frontWindowWidth = (baseW - entryWidth) / 2;
    if (mallWing) activeCladdingTint.setHex(mallWing.facade);
    else activeCladdingTint.setHex(claddingPalette[(designIndex + style) % claddingPalette.length] ?? 0xd7c3a2);
    const neonIndex = Math.abs(Math.round(u * 17 + v * 13 + (u * v) / 5)) % bldgNeonGeometries.length;
    const neonGeometries = bldgNeonGeometries[neonIndex];
    const collisionScale = nonBillboardProfile
      ? 1.03 + (nonBillboardProfile.topScale - 0.68) * 0.2
      : 1;
    const collisionPadding = jumbotronConfig ? 0.2 : 0.35;
    const localToWorld = (localX: number, localZ: number) => ({
      x: x + Math.cos(Math.PI / 4) * localX + Math.sin(Math.PI / 4) * localZ,
      z: z - Math.sin(Math.PI / 4) * localX + Math.cos(Math.PI / 4) * localZ
    });
    const mallDoorSides = mallWing
      ? [mallWing.clockwiseSide, mallWing.counterClockwiseSide]
      : [];
    if (mallWing) {
      const addWallCollision = (axis: MallSide['axis'], sign: -1 | 1, sideLength: number) => {
        const localX = axis === 'x' ? sign * baseW / 2 : 0;
        const localZ = axis === 'z' ? sign * baseD / 2 : 0;
        const center = localToWorld(localX, localZ);
        collisionObstacles.push({
          x: center.x,
          z: center.z,
          halfWidth: sideLength / 2,
          halfDepth: 0.7,
          rotationY: Math.PI / 4 + (axis === 'x' ? Math.PI / 2 : 0)
        });
      };
      for (const sign of [-1, 1] as const) {
        addWallCollision('x', sign, baseD);
        addWallCollision('z', sign, baseW);
      }
    } else {
      collisionObstacles.push({
        x,
        z,
        halfWidth: (baseW * collisionScale) / 2 + collisionPadding,
        halfDepth: (baseD * collisionScale) / 2 + collisionPadding,
        rotationY: Math.PI / 4
      });
    }

    const addTowerComponent = (
      width: number,
      height: number,
      depth: number,
      localX: number,
      localY: number,
      localZ: number,
      targetArray: THREE.BufferGeometry[]
    ) => {
      const geometry = new THREE.BoxGeometry(width, height, depth);
      geometry.translate(localX, localY, localZ);
      geometry.rotateY(Math.PI / 4);
      geometry.translate(x, 0, z);
      addBuildingComponent(geometry, targetArray);
    };

    const addTowerPerimeterBand = (
      width: number,
      depth: number,
      height: number,
      y: number,
      targetArray: THREE.BufferGeometry[],
      thickness = 0.22
    ) => {
      for (const sign of [-1, 1]) {
        addTowerComponent(width, height, thickness, 0, y, sign * (depth / 2), targetArray);
        addTowerComponent(thickness, height, depth - thickness * 2, sign * (width / 2), y, 0, targetArray);
      }
    };

    if (mallWing) {
      const shellHeight = maxH;
      const wallThickness = 0.6;
      addTowerComponent(
        baseW,
        shellHeight,
        wallThickness,
        0,
        shellHeight / 2,
        baseD / 2 - wallThickness / 2,
        mallWallGeometries
      );
      addTowerComponent(
        baseW,
        shellHeight,
        wallThickness,
        0,
        shellHeight / 2,
        -baseD / 2 + wallThickness / 2,
        mallWallGeometries
      );
      addTowerComponent(
        wallThickness,
        shellHeight,
        baseD - wallThickness,
        baseW / 2 - wallThickness / 2,
        shellHeight / 2,
        0,
        mallWallGeometries
      );
      addTowerComponent(
        wallThickness,
        shellHeight,
        baseD - wallThickness,
        -baseW / 2 + wallThickness / 2,
        shellHeight / 2,
        0,
        mallWallGeometries
      );
      addTowerComponent(
        baseW,
        wallThickness,
        baseD,
        0,
        shellHeight - wallThickness / 2,
        0,
        mallWallGeometries
      );

      const windowStartY = baseH + 0.2;
      const windowTopY = shellHeight - wallThickness - 0.35;
      const windowHeight = windowTopY - windowStartY;
      const windowCenterY = (windowStartY + windowTopY) / 2;
      for (const axis of ['x', 'z'] as const) {
        const faceLength = axis === 'x' ? baseD : baseW;
        const panelWidth = faceLength - wallThickness;
        for (const sign of [-1, 1] as const) {
          const windowPanel = axis === 'x'
            ? new THREE.BoxGeometry(0.12, windowHeight, panelWidth)
            : new THREE.BoxGeometry(panelWidth, windowHeight, 0.12);
          scaleTextureUvs(windowPanel, panelWidth / 25.6, windowHeight / 64);
          windowPanel.translate(
            axis === 'x' ? sign * (baseW / 2 + 0.06) : 0,
            windowCenterY,
            axis === 'x' ? 0 : sign * (baseD / 2 + 0.06)
          );
          windowPanel.rotateY(Math.PI / 4);
          windowPanel.translate(x, 0, z);
          addBuildingComponent(windowPanel, mallWindowGeometries);

          for (let offset = -faceLength / 2 + 3.2; offset < faceLength / 2 - 1; offset += 3.2) {
            addTowerComponent(
              0.12,
              windowHeight,
              0.12,
              axis === 'x' ? sign * (baseW / 2 + 0.16) : offset,
              windowCenterY,
              axis === 'x' ? offset : sign * (baseD / 2 + 0.16),
              mallWindowFrameGeometries
            );
          }
        }
      }

      for (let bandY = windowStartY + 0.38; bandY < windowTopY - 0.4; bandY += 4.2) {
        addTowerPerimeterBand(
          baseW + 0.35,
          baseD + 0.35,
          0.76,
          bandY,
          mallWallGeometries,
          0.42
        );
      }

      if (jumbotronConfig) {
        const { h, facingAngle, storyOffset, allSides = false } = jumbotronConfig;
        const screenAngles = allSides
          ? [Math.PI / 4, (3 * Math.PI) / 4, (5 * Math.PI) / 4, (7 * Math.PI) / 4]
          : [facingAngle];
        const lowerScreenY = MALL_LOWER_NEON_Y;
        const upperScreenY = baseH - 0.65;
        const screenHeight = Math.min(h, upperScreenY - lowerScreenY - 0.3);
        const screenY = (lowerScreenY + upperScreenY) / 2;
        screenAngles.forEach((angle, sideIndex) => {
          const faceIndex = ((Math.round((angle - Math.PI / 4) / (Math.PI / 2)) % 4) + 4) % 4;
          const faceDepth = faceIndex % 2 === 0 ? baseD : baseW;
          const screenWidth = faceDepth - 0.5;
          const forwardDist = faceDepth / 2 + 0.12;
          const screenX = x + Math.sin(angle) * forwardDist;
          const screenZ = z + Math.cos(angle) * forwardDist;
          const billboard = createBuildingJumbotron(
            screenWidth,
            screenHeight,
            [],
            storyOffset + sideIndex
          );
          billboard.mesh.position.set(screenX, screenY, screenZ);
          billboard.mesh.rotation.y = angle;
          cityGroup.add(billboard.mesh);
          billboards.push(billboard);
        });
      }
      return;
    }

    const addMallBrickComponent = (
      width: number,
      height: number,
      depth: number,
      localX: number,
      localY: number,
      localZ: number
    ) => {
      const geometry = new THREE.BoxGeometry(width, height, depth);
      scaleTextureUvs(geometry, Math.max(width, depth), height * 5);
      geometry.translate(localX, localY, localZ);
      geometry.rotateY(Math.PI / 4);
      geometry.translate(x, 0, z);
      addBuildingComponent(geometry, mallBrickGeometries);
    };

    const addStorefrontPanel = (
      width: number,
      height: number,
      localX: number,
      localY: number,
      localZ: number,
      faceRotation = 0
    ) => {
      const geometry = new THREE.PlaneGeometry(width, height);
      geometry.rotateY(faceRotation);
      geometry.translate(localX, localY, localZ);
      geometry.rotateY(Math.PI / 4);
      geometry.translate(x, 0, z);
      addBuildingComponent(geometry, bldgStorefrontGlassGeometries);
    };

    const addMallPodiumFacades = () => {
      if (!mallWing) return;
      const thickness = 0.5;
      const addPanel = (
        axis: MallSide['axis'],
        sign: -1 | 1,
        start: number,
        end: number,
        bottom: number,
        top: number
      ) => {
        const height = top - bottom;
        if (height <= 0 || end <= start) return;
        const width = end - start;
        const geometry = axis === 'x'
          ? new THREE.BoxGeometry(thickness, height, width)
          : new THREE.BoxGeometry(width, height, thickness);
        scaleTextureUvs(geometry, 1, 0.2);
        geometry.translate(
          axis === 'x' ? sign * (baseW / 2 - thickness / 2) : (start + end) / 2,
          (bottom + top) / 2,
          axis === 'x' ? (start + end) / 2 : sign * (baseD / 2 - thickness / 2)
        );
        geometry.rotateY(Math.PI / 4);
        geometry.translate(x, 0, z);
        addBuildingComponent(geometry, bldgGlassGeometries);
      };

      for (const axis of ['x', 'z'] as const) {
        const sideLength = axis === 'x' ? baseD : baseW;
        for (const sign of [-1, 1] as const) {
          addPanel(axis, sign, -sideLength / 2, sideLength / 2, podiumBottom, baseH);
        }
      }
    };

    const recordInteriorBox = (
      matrices: THREE.Matrix4[],
      localX: number,
      localY: number,
      localZ: number,
      width: number,
      height: number,
      depth: number
    ) => {
      const rotationY = Math.PI / 4;
      const cosine = Math.cos(rotationY);
      const sine = Math.sin(rotationY);
      const instance = new THREE.Object3D();
      instance.position.set(
        x + cosine * localX + sine * localZ,
        localY,
        z - sine * localX + cosine * localZ
      );
      instance.rotation.y = rotationY;
      instance.scale.set(width, height, depth);
      instance.updateMatrix();
      matrices.push(instance.matrix.clone());
    };

    const podiumBottom = mallWing ? MALL_PODIUM_BOTTOM : 4.2;
    const podiumTop = baseH + 0.15;
    const podiumHeight = podiumTop - podiumBottom;
    const podiumCenterY = (podiumTop + podiumBottom) / 2;
    if (mallWing) {
      addMallPodiumFacades();
    } else if (!nonBillboardProfile) {
      const podiumGeo = new THREE.BoxGeometry(baseW, podiumHeight, baseD);
      scaleTextureUvs(podiumGeo, 1, 0.2);
      podiumGeo.rotateY(Math.PI / 4);
      podiumGeo.translate(x, podiumCenterY, z);
      addBuildingComponent(podiumGeo, bldgGlassGeometries);
    } else {
      const lowerTop = podiumBottom + podiumHeight * nonBillboardProfile.setback;
      const lowerScale = 1.03 + (nonBillboardProfile.topScale - 0.68) * 0.2;
      const upperScale = 0.84 + (nonBillboardProfile.middleScale - 0.84) * 0.5;
      const lowerMaterial = nonBillboardIndex % 3 === 0
        ? bldgConcreteGeometries
        : bldgDarkGeometries;
      const upperMaterial = nonBillboardIndex % 3 === 1
        ? bldgConcreteGeometries
        : bldgDarkGeometries;
      addTowerComponent(
        baseW * lowerScale,
        lowerTop - podiumBottom,
        baseD * lowerScale,
        0,
        (podiumBottom + lowerTop) / 2,
        0,
        lowerMaterial
      );
      addTowerComponent(
        baseW * upperScale,
        podiumTop - lowerTop,
        baseD * upperScale,
        nonBillboardProfile.offsetX,
        lowerTop + (podiumTop - lowerTop) / 2,
        nonBillboardProfile.offsetZ,
        upperMaterial
      );
    }

    addTowerComponent(
      baseW,
      0.32,
      baseD,
      0,
      0.31,
      0,
      bldgConcreteGeometries
    );

    if (!mallWing) {
      addTowerComponent(
        baseW - 4.0,
        0.16,
        baseD - 4.0,
        0,
        0.53,
        0,
        bldgStoreFloorGeometries
      );
      addTowerComponent(
        baseW - 5.0,
        0.16,
        baseD - 5.0,
        0,
        3.98,
        0,
        bldgStoreDisplayGeometries
      );
    }

    if (!mallWing) {
      for (const side of [-1, 1]) {
        addTowerComponent(
          1.0,
          podiumBottom,
          baseD,
          side * (baseW / 2 - 0.5),
          podiumBottom / 2,
          0,
          bldgConcreteGeometries
        );
      }
    }
    if (!mallWing) {
      addTowerComponent(
        baseW,
        podiumBottom,
        1.0,
        0,
        podiumBottom / 2,
        -baseD / 2 + 0.5,
        bldgConcreteGeometries
      );
    }

    if (mallWing) {
      const groundWallHeight = podiumBottom - MALL_FLOOR_HEIGHT;
      const groundWallCenterY = (podiumBottom + MALL_FLOOR_HEIGHT) / 2;
      for (const side of [
        { axis: 'x', sign: -1 },
        { axis: 'x', sign: 1 },
        { axis: 'z', sign: -1 },
        { axis: 'z', sign: 1 }
      ] as MallSide[]) {
        const sideLength = side.axis === 'x' ? baseD : baseW;
        const hasDoor = mallDoorSides.some(door => door.axis === side.axis && door.sign === side.sign);
        const faceRotation = side.axis === 'x'
          ? side.sign * Math.PI / 2
          : side.sign < 0 ? Math.PI : 0;
        const addPanel = (offset: number, width: number) => {
          if (side.axis === 'x') {
            addStorefrontPanel(
              width,
              storefrontHeight,
              side.sign * baseW / 2,
              storefrontCenterY,
              offset,
              faceRotation
            );
          } else {
            addStorefrontPanel(
              width,
              storefrontHeight,
              offset,
              storefrontCenterY,
              side.sign * baseD / 2,
              faceRotation
            );
          }
        };
        if (!hasDoor) {
          if (side.axis === 'x') {
            addMallBrickComponent(
              0.62,
              groundWallHeight,
              sideLength,
              side.sign * (baseW / 2 - 0.31),
              groundWallCenterY,
              0
            );
          } else {
            addMallBrickComponent(
              sideLength,
              groundWallHeight,
              0.62,
              0,
              groundWallCenterY,
              side.sign * (baseD / 2 - 0.31)
            );
          }
          continue;
        }

        const outerPanelWidth = (sideLength - entryWidth) / 2;
        const sideLightWidth = (entryWidth - doorOpeningWidth) / 2;
        addPanel(-(entryWidth / 2 + outerPanelWidth / 2), outerPanelWidth);
        addPanel(entryWidth / 2 + outerPanelWidth / 2, outerPanelWidth);
        for (const sideLight of [-1, 1]) {
          addPanel(
            sideLight * (doorOpeningWidth / 2 + sideLightWidth / 2),
            sideLightWidth
          );
        }
      }

      const frontX = mallDoorSides.find(side => side.axis === 'x');
      const frontZ = mallDoorSides.find(side => side.axis === 'z');
      if (frontX && frontZ) {
        addMallBrickComponent(
          1.65,
          groundWallHeight,
          1.65,
          frontX.sign * (baseW / 2 - 0.55),
          groundWallCenterY,
          frontZ.sign * (baseD / 2 - 0.55)
        );
      }

      const groundFloorWidth = baseW - 4.4;
      const groundFloorDepth = baseD - 4.4;
      const groundFloor = new THREE.Mesh(
        new THREE.PlaneGeometry(groundFloorWidth, groundFloorDepth),
        interiorFloorMaterial
      );
      groundFloor.rotation.set(-Math.PI / 2, Math.PI / 4, 0);
      groundFloor.position.set(x, MALL_FLOOR_HEIGHT, z);
      groundFloor.receiveShadow = true;
      cityGroup.add(groundFloor);

      walkableSurfaces.push({
        x,
        z,
        width: groundFloorWidth,
        depth: groundFloorDepth,
        cornerRadius: 0,
        rotationY: Math.PI / 4,
        height: MALL_FLOOR_HEIGHT
      });

      const accentGeometries = mallAccentGeometries[jumbotronConfig?.mallWingIndex ?? 0] || mallAccentGeometries[0];
      const addMallEntrance = (side: MallSide) => {
        const frameY = storefrontCenterY;
        const postY = frameY;
        const offset = doorOpeningWidth / 2;
        const headerY = storefrontCenterY + storefrontHeight / 2 + 0.12;
        if (side.axis === 'x') {
          for (const sideOffset of [-1, 1]) {
            addTowerComponent(
              0.2, storefrontHeight, 0.2,
              side.sign * (baseW / 2 + 0.04), postY, sideOffset * offset,
              accentGeometries
            );
          }
          addTowerComponent(
            0.2, 0.2, doorOpeningWidth + 0.3,
            side.sign * (baseW / 2 + 0.04), headerY, 0,
            accentGeometries
          );
        } else {
          for (const sideOffset of [-1, 1]) {
            addTowerComponent(
              0.2, storefrontHeight, 0.2,
              sideOffset * offset, postY, side.sign * (baseD / 2 + 0.04),
              accentGeometries
            );
          }
          addTowerComponent(
            doorOpeningWidth + 0.3, 0.2, 0.2,
            0, headerY, side.sign * (baseD / 2 + 0.04),
            accentGeometries
          );
        }

      };
      mallDoorSides.forEach(addMallEntrance);
    } else {
      addStorefrontPanel(
        frontWindowWidth,
        storefrontHeight,
        -entryWidth / 2 - frontWindowWidth / 2,
        storefrontCenterY,
        baseD / 2
      );
      addStorefrontPanel(
        frontWindowWidth,
        storefrontHeight,
        entryWidth / 2 + frontWindowWidth / 2,
        storefrontCenterY,
        baseD / 2
      );
      addStorefrontPanel(
        entryWidth,
        storefrontHeight,
        0,
        storefrontCenterY,
        baseD / 2
      );
    }

    addTowerComponent(
      baseW - 4.0,
      0.12,
      2.4,
      0,
      0.23,
      baseD / 2 + 1.15,
      bldgConcreteGeometries
    );
    const awningWidth = baseW - 3.2;
    const awningY = mallWing ? MALL_STORE_FRONT_CENTER_Y + MALL_STORE_FRONT_HEIGHT / 2 + 0.2 : 4.10;
    const awningLipY = mallWing ? awningY - 0.19 : 3.91;
    addTowerComponent(
      awningWidth,
      0.16,
      1.35,
      0,
      awningY,
      baseD / 2 + 0.38,
      awningGeometries
    );
    addTowerComponent(
      awningWidth,
      0.24,
      0.10,
      0,
      awningLipY,
      baseD / 2 + 1.02,
      awningGeometries
    );
    for (const side of [-1, 1]) {
      addTowerComponent(
        0.08,
        0.78,
        0.08,
        side * (awningWidth / 2 - 0.45),
        3.68,
        baseD / 2 + 0.88,
        stainlessGeometries
      );
    }

    if (jumbotronConfig) {
      for (const side of [-1, 1]) {
        addTowerComponent(
          2.4,
          0.12,
          baseD - 4.0,
          side * (baseW / 2 + 1.15),
          0.23,
          0,
          bldgConcreteGeometries
        );
        addTowerComponent(
          1.35,
          0.16,
          baseD - 3.2,
          side * (baseW / 2 + 0.38),
          awningY,
          0,
          awningGeometries
        );
        addTowerComponent(
          0.10,
          0.24,
          baseD - 3.2,
          side * (baseW / 2 + 1.02),
          awningLipY,
          0,
          awningGeometries
        );
        for (const end of [-1, 1]) {
          addTowerComponent(
            0.08,
            0.78,
            0.08,
            side * (baseW / 2 + 0.88),
            3.68,
            end * (baseD / 2 - 2.1),
            stainlessGeometries
          );
        }
      }
      addTowerComponent(
        baseW - 4.0,
        0.12,
        2.4,
        0,
        0.23,
        -baseD / 2 - 1.15,
        bldgConcreteGeometries
      );
      addTowerComponent(
        baseW - 3.2,
        0.16,
        1.35,
        0,
        awningY,
        -baseD / 2 - 0.38,
        awningGeometries
      );
      addTowerComponent(
        baseW - 3.2,
        0.24,
        0.10,
        0,
        awningLipY,
        -baseD / 2 - 1.02,
        awningGeometries
      );
      for (const side of [-1, 1]) {
        addTowerComponent(
          0.08,
          0.78,
          0.08,
          side * (baseW / 2 - 2.1),
          3.68,
          -baseD / 2 - 0.88,
          stainlessGeometries
        );
      }

      if (!mallWing) {
      for (const side of [-1, 1]) {
        const planterX = side * (entryWidth / 2 + 1.4);
        const planterZ = baseD / 2 + 0.70;
        addTowerComponent(
          1.0,
          0.62,
          0.9,
          planterX,
          0.46,
          planterZ,
          bldgStoreFixtureGeometries
        );
        const planterShrub = new THREE.IcosahedronGeometry(0.38, 1);
        planterShrub.scale(1, 1.2, 1);
        planterShrub.translate(planterX, 1.02, planterZ);
        planterShrub.rotateY(Math.PI / 4);
        planterShrub.translate(x, 0, z);
        addBuildingComponent(planterShrub, bldgBalconyPlantGeometries);

        for (let berry = 0; berry < 6; berry += 1) {
          const angle = (berry / 6) * Math.PI * 2;
          const berryGeometry = new THREE.SphereGeometry(0.12, 8, 6);
          berryGeometry.scale(0.9, 1.05, 0.9);
          berryGeometry.translate(
            planterX + Math.cos(angle) * 0.28,
            1.24 + (berry % 2) * 0.10,
            planterZ + Math.sin(angle) * 0.28
          );
          berryGeometry.rotateY(Math.PI / 4);
          berryGeometry.translate(x, 0, z);
          addBuildingComponent(berryGeometry, streetPlantAccentGeometries);
        }
      }

      for (const side of [-1, 1]) {
        const planterX = side * (baseW / 2 + 1.15);
        const planterZ = -4.5;
        addTowerComponent(
          0.9,
          0.62,
          1.0,
          planterX,
          0.46,
          planterZ,
          bldgStoreFixtureGeometries
        );
        const planterShrub = new THREE.IcosahedronGeometry(0.38, 1);
        planterShrub.scale(1, 1.2, 1);
        planterShrub.translate(planterX, 1.02, planterZ);
        planterShrub.rotateY(Math.PI / 4);
        planterShrub.translate(x, 0, z);
        addBuildingComponent(planterShrub, bldgBalconyPlantGeometries);

        for (let berry = 0; berry < 6; berry += 1) {
          const angle = (berry / 6) * Math.PI * 2;
          const berryGeometry = new THREE.SphereGeometry(0.12, 8, 6);
          berryGeometry.scale(0.9, 1.05, 0.9);
          berryGeometry.translate(
            planterX + Math.cos(angle) * 0.28,
            1.24 + (berry % 2) * 0.10,
            planterZ + Math.sin(angle) * 0.28
          );
          berryGeometry.rotateY(Math.PI / 4);
          berryGeometry.translate(x, 0, z);
          addBuildingComponent(berryGeometry, streetPlantAccentGeometries);
        }

        const benchX = side * (baseW / 2 + 1.55);
        const benchZ = 4.2;
        addTowerComponent(0.56, 0.14, 2.0, benchX, 0.50, benchZ, streetFurnitureGeometries);
        addTowerComponent(
          0.12,
          0.62,
          2.0,
          side * (baseW / 2 + 1.2),
          0.90,
          benchZ,
          streetFurnitureGeometries
        );
        for (const legSide of [-1, 1]) {
          addTowerComponent(
            0.12,
            0.42,
            0.12,
            benchX,
            0.29,
            benchZ + legSide * 0.78,
            stainlessGeometries
          );
        }
      }

      for (const side of [-1, 1]) {
        const benchX = side * (entryWidth / 2 + 3.1);
        const benchZ = baseD / 2 + 1.55;
        addTowerComponent(2.0, 0.14, 0.56, benchX, 0.50, benchZ, streetFurnitureGeometries);
        addTowerComponent(2.0, 0.62, 0.12, benchX, 0.90, benchZ - 0.34, streetFurnitureGeometries);
        for (const legSide of [-1, 1]) {
          for (const legDepth of [-1, 1]) {
            addTowerComponent(
              0.12,
              0.42,
              0.12,
              benchX + legSide * 0.78,
              0.29,
              benchZ + legDepth * 0.18,
              stainlessGeometries
            );
          }
        }
      }
      }
    }

    const counterWidth = 4.4 + (interiorIndex % 5) * 0.55;
    const counterDepth = 1.0 + (interiorIndex % 3) * 0.16;
    const counterZ = -baseD / 2 + 5.2;
    if (!mallWing) {
      addTowerComponent(
        counterWidth,
        1.05,
        counterDepth,
        0,
        1.18,
        counterZ,
        bldgStoreFixtureGeometries
      );
      addTowerComponent(
        counterWidth + 0.18,
        0.12,
        counterDepth + 0.18,
        0,
        1.76,
        counterZ,
        bldgStoreDisplayGeometries
      );
    }

    const storeLayout = interiorIndex % 4;
    if (!mallWing) {
      if (storeLayout === 0) {
        const tableCount = 1 + interiorIndex % 2;
        for (let table = 0; table < tableCount; table++) {
          const localX = (table - (tableCount - 1) / 2) * 5.2;
          const localZ = -1.0 + (interiorIndex % 3) * 0.7;
          addTowerComponent(2.0, 0.16, 1.6, localX, 1.0, localZ, bldgStoreDisplayGeometries);
          addTowerComponent(0.18, 0.72, 0.18, localX, 0.58, localZ, bldgStoreFixtureGeometries);
          for (const seatSide of [-1, 1]) {
            addTowerComponent(
              0.72,
              0.66,
              0.72,
              localX + seatSide * 1.45,
              0.88,
              localZ,
              bldgStoreFixtureGeometries
            );
          }
        }
      } else if (storeLayout === 1) {
        const shelfWidth = baseW * 0.38;
        const shelfZ = -baseD / 2 + 1.45;
        addTowerComponent(
          shelfWidth,
          2.15,
          0.58,
          0,
          1.68,
          shelfZ,
          bldgStoreFixtureGeometries
        );
        for (let shelf = 0; shelf < 3; shelf++) {
          addTowerComponent(
            shelfWidth - 0.24,
            0.14,
            0.66,
            0,
            0.92 + shelf * 0.62,
            shelfZ + 0.04,
            bldgStoreDisplayGeometries
          );
        }
      } else if (storeLayout === 2) {
        const pedestalCount = 2 + interiorIndex % 2;
        for (let pedestal = 0; pedestal < pedestalCount; pedestal++) {
          const localX = (pedestal - (pedestalCount - 1) / 2) * 4.0;
          const pedestalHeight = 0.92 + ((interiorIndex + pedestal) % 3) * 0.28;
          addTowerComponent(
            1.55,
            pedestalHeight,
            1.55,
            localX,
            0.61 + pedestalHeight / 2,
            0,
            bldgStoreFixtureGeometries
          );
          addTowerComponent(
            1.72,
            0.12,
            1.72,
            localX,
            0.61 + pedestalHeight,
            0,
            bldgStoreDisplayGeometries
          );
        }
      } else {
        addTowerComponent(5.2, 0.92, 1.35, 0, 1.07, 0.4, bldgStoreFixtureGeometries);
        addTowerComponent(2.8, 0.72, 1.1, -4.0, 0.97, -1.6, bldgStoreFixtureGeometries);
        addTowerComponent(2.8, 0.72, 1.1, 4.0, 0.97, -1.6, bldgStoreFixtureGeometries);
        addTowerComponent(3.2, 0.16, 1.6, 0, 1.05, 2.8, bldgStoreDisplayGeometries);
      }
    }

    if (!mallWing && interiorIndex % 3 !== 1) {
      for (const localX of [-baseW * 0.32, baseW * 0.32]) {
        addTowerComponent(0.85, 0.48, 0.85, localX, 0.85, baseD / 2 - 3.2, bldgStoreFixtureGeometries);
        const storePlant = new THREE.DodecahedronGeometry(0.62, 0);
        storePlant.translate(localX, 1.55, baseD / 2 - 3.2);
        storePlant.rotateY(Math.PI / 4);
        storePlant.translate(x, 0, z);
        addBuildingComponent(storePlant, bldgBalconyPlantGeometries);
      }
    }

    if (!mallWing) {
      for (const localX of [-baseW * 0.24, 0, baseW * 0.24]) {
        addTowerComponent(
          2.7,
          0.14,
          1.35,
          localX,
          3.82,
          0,
          bldgStoreWarmLightGeometries
        );
      }
    }
    if (nonBillboardProfile) {
      const storeLight = new THREE.PointLight(0xffc887, 4.5, 18, 2);
      storeLight.position.set(x, 2.9, z);
      cityGroup.add(storeLight);
    }

    if (jumbotronConfig) {
      if (!mallWing) {
        for (const localX of [-baseW / 2 + 1.4, baseW / 2 - 1.4]) {
          for (const localZ of [-baseD / 2 + 1.4, baseD / 2 - 1.4]) {
            addTowerComponent(
              0.72,
              baseH - 2.6,
              0.72,
              localX,
              baseH / 2 + 0.15,
              localZ,
              stainlessGeometries
            );
          }
        }
      }

      if (mallWing) {
        addTowerPerimeterBand(baseW + 1.4, baseD + 1.4, 0.38, baseH - 0.65, neonGeometries, 0.38);
        addTowerPerimeterBand(baseW + 0.2, baseD + 0.2, 0.25, MALL_LOWER_NEON_Y, neonGeometries, 0.25);
      } else {
        addTowerComponent(baseW + 1.4, 0.38, baseD + 1.4, 0, baseH - 0.65, 0, neonGeometries);
        addTowerComponent(baseW + 0.2, 0.25, baseD + 0.2, 0, 4.3, 0, neonGeometries);
      }
    }

    const midH = maxH * 0.65;
    const midW = baseW - 6.0;
    const midD = baseD - 6.0;
    if (mallWing) {
      const addMidFacadePanel = (
        axis: MallSide['axis'],
        sign: -1 | 1,
        start: number,
        end: number,
        bottom: number,
        top: number
      ) => {
        const height = top - bottom;
        if (height <= 0 || end <= start) return;
        const width = end - start;
        const thickness = 0.5;
        const geometry = axis === 'x'
          ? new THREE.BoxGeometry(thickness, height, width)
          : new THREE.BoxGeometry(width, height, thickness);
        scaleTextureUvs(geometry, 1, 0.2);
        geometry.translate(
          axis === 'x' ? sign * (midW / 2 - thickness / 2) : (start + end) / 2,
          (bottom + top) / 2,
          axis === 'x' ? (start + end) / 2 : sign * (midD / 2 - thickness / 2)
        );
        geometry.rotateY(Math.PI / 4);
        geometry.translate(x, 0, z);
        addBuildingComponent(geometry, bldgGlassGeometries);
      };

      for (const axis of ['x', 'z'] as const) {
        const sideLength = axis === 'x' ? midD : midW;
        for (const sign of [-1, 1] as const) {
          const hasPortal = mallDoorSides.some(side => side.axis === axis && side.sign === sign);
          if (!hasPortal) {
            addMidFacadePanel(axis, sign, -sideLength / 2, sideLength / 2, baseH, baseH + midH);
            continue;
          }

          const halfOpening = MALL_BRIDGE_PORTAL_WIDTH / 2;
          addMidFacadePanel(axis, sign, -sideLength / 2, -halfOpening, baseH, baseH + midH);
          addMidFacadePanel(axis, sign, halfOpening, sideLength / 2, baseH, baseH + midH);
          addMidFacadePanel(
            axis,
            sign,
            -sideLength / 2,
            sideLength / 2,
            baseH,
            MALL_SKYWAY_OPENING_BOTTOM
          );
          addMidFacadePanel(
            axis,
            sign,
            -sideLength / 2,
            sideLength / 2,
            MALL_SKYWAY_OPENING_TOP,
            baseH + midH
          );
        }
      }
    } else {
      const midGeo = new THREE.BoxGeometry(midW, midH, midD);
      scaleTextureUvs(midGeo, midW / 25.6, midH / 64);
      midGeo.rotateY(Math.PI / 4);
      midGeo.translate(x, baseH + midH / 2, z);
      addBuildingComponent(midGeo, bldgGlassGeometries);

      for (const axis of ['x', 'z'] as const) {
        const faceLength = axis === 'x' ? midD : midW;
        for (const sign of [-1, 1] as const) {
          for (let offset = -faceLength / 2 + 3.2; offset < faceLength / 2 - 1; offset += 3.2) {
            addTowerComponent(
              0.12,
              midH,
              0.12,
              axis === 'x' ? sign * (midW / 2 + 0.16) : offset,
              baseH + midH / 2,
              axis === 'x' ? offset : sign * (midD / 2 + 0.16),
              mallWindowFrameGeometries
            );
          }
        }
      }
    }

    const finHeight = midH - 0.8;
    const finY = baseH + midH / 2;
    const finWidth = jumbotronConfig ? 0.22 : 0.30;
    const finDepth = 0.22;
    for (const side of [-1, 1]) {
      for (const alongFace of [-midW * 0.32, 0, midW * 0.32]) {
        if (!(mallDoorSides.some(portal => portal.axis === 'z' && portal.sign === side) && alongFace === 0)) {
          addTowerComponent(
            finWidth,
            finHeight,
            finDepth,
            alongFace,
            finY,
            side * (midD / 2 + finDepth / 2 - 0.02),
            bldgConcreteGeometries
          );
        }
        if (!(mallDoorSides.some(portal => portal.axis === 'x' && portal.sign === side) && alongFace === 0)) {
          addTowerComponent(
            finDepth,
            finHeight,
            finWidth,
            side * (midW / 2 + finDepth / 2 - 0.02),
            finY,
            alongFace,
            bldgConcreteGeometries
          );
        }
      }
    }

    for (let bandY = baseH + 0.58; bandY < baseH + midH - 1.0; bandY += 4.2) {
      addTowerPerimeterBand(
        midW + 0.35,
        midD + 0.35,
        0.76,
        bandY,
        bldgConcreteGeometries,
        0.42
      );
    }

    const interiorWidth = Math.max(5, midW - 3.2);
    const interiorDepth = Math.max(5, midD - 3.2);
    if (mallWing) {
      const atriumWidth = interiorWidth - MALL_RING_WIDTH * 2;
      const atriumDepth = interiorDepth - MALL_RING_WIDTH * 2;
      const mallIndex = jumbotronConfig?.mallWingIndex ?? 0;
      const accentGeometries = mallAccentGeometries[mallIndex] ?? mallAccentGeometries[0];
      const addMallFloorComponent = (
        width: number,
        depth: number,
        localX: number,
        localY: number,
        localZ: number
      ) => {
        const thickness = 0.28;
        const geometry = new THREE.BoxGeometry(width, thickness, depth);
        scaleTextureUvs(geometry, width / 2, depth / 2);
        geometry.translate(localX, localY, localZ);
        geometry.rotateY(Math.PI / 4);
        geometry.translate(x, 0, z);
        addBuildingComponent(geometry, bldgStoreFloorGeometries);
      };
      const addMallRingFloor = (floorY: number) => {
        const thickness = 0.28;
        const innerWidth = interiorWidth - MALL_RING_WIDTH * 2;
        const innerDepth = interiorDepth - MALL_RING_WIDTH * 2;
        addMallFloorComponent(
          interiorWidth,
          MALL_RING_WIDTH,
          0,
          floorY - thickness / 2,
          interiorDepth / 2 - MALL_RING_WIDTH / 2,
        );
        addMallFloorComponent(
          interiorWidth,
          MALL_RING_WIDTH,
          0,
          floorY - thickness / 2,
          -interiorDepth / 2 + MALL_RING_WIDTH / 2,
        );
        addMallFloorComponent(
          MALL_RING_WIDTH,
          innerDepth,
          interiorWidth / 2 - MALL_RING_WIDTH / 2,
          floorY - thickness / 2,
          0,
        );
        addMallFloorComponent(
          MALL_RING_WIDTH,
          innerDepth,
          -interiorWidth / 2 + MALL_RING_WIDTH / 2,
          floorY - thickness / 2,
          0,
        );
        const trimHeight = 0.06;
        const trimY = floorY + trimHeight / 2;
        addTowerComponent(
          interiorWidth,
          trimHeight,
          0.08,
          0,
          trimY,
          atriumDepth / 2,
          neonGeometries
        );
        addTowerComponent(
          interiorWidth,
          trimHeight,
          0.08,
          0,
          trimY,
          -atriumDepth / 2,
          neonGeometries
        );
        addTowerComponent(
          0.08,
          trimHeight,
          atriumDepth,
          atriumWidth / 2,
          trimY,
          0,
          neonGeometries
        );
        addTowerComponent(
          0.08,
          trimHeight,
          atriumDepth,
          -atriumWidth / 2,
          trimY,
          0,
          neonGeometries
        );
        walkableSurfaces.push({
          x,
          z,
          width: interiorWidth,
          depth: interiorDepth,
          cornerRadius: 0.2,
          innerWidth,
          innerDepth,
          innerCornerRadius: 0.2,
          rotationY: Math.PI / 4,
          height: floorY
        });
      };

      const addShopBays = (floorY: number) => {
        const shopWallHeight = 3.6;
        const bayCount = 3;
        const addShopSide = (axis: MallSide['axis'], sign: -1 | 1) => {
          const sideLength = axis === 'x' ? interiorDepth : interiorWidth;
          const outerEdge = axis === 'x' ? interiorWidth / 2 : interiorDepth / 2;
          const innerEdge = outerEdge - MALL_SHOP_DEPTH;
          const bayWidth = sideLength / bayCount;

          for (let bay = 0; bay <= bayCount; bay += 1) {
            const alongSide = -sideLength / 2 + bay * bayWidth;
            if (axis === 'x') {
              addTowerComponent(
                MALL_SHOP_DEPTH,
                shopWallHeight,
                0.16,
                sign * (outerEdge - MALL_SHOP_DEPTH / 2),
                floorY + shopWallHeight / 2,
                alongSide,
                mallWallGeometries
              );
            } else {
              addTowerComponent(
                0.16,
                shopWallHeight,
                MALL_SHOP_DEPTH,
                alongSide,
                floorY + shopWallHeight / 2,
                sign * (outerEdge - MALL_SHOP_DEPTH / 2),
                mallWallGeometries
              );
            }
          }

          for (let bay = 0; bay < bayCount; bay += 1) {
            const centerAlong = -sideLength / 2 + (bay + 0.5) * bayWidth;
            const postOffset = bayWidth / 2 - 0.24;
            for (const postSide of [-1, 1]) {
              if (axis === 'x') {
                addTowerComponent(
                  0.18,
                  shopWallHeight,
                  0.18,
                  sign * innerEdge,
                  floorY + shopWallHeight / 2,
                  centerAlong + postSide * postOffset,
                  accentGeometries
                );
              } else {
                addTowerComponent(
                  0.18,
                  shopWallHeight,
                  0.18,
                  centerAlong + postSide * postOffset,
                  floorY + shopWallHeight / 2,
                  sign * innerEdge,
                  accentGeometries
                );
              }
            }
            if (axis === 'x') {
              addTowerComponent(
                0.18,
                0.18,
                bayWidth - 0.24,
                sign * innerEdge,
                floorY + shopWallHeight,
                centerAlong,
                accentGeometries
              );
            } else {
              addTowerComponent(
                bayWidth - 0.24,
                0.18,
                0.18,
                centerAlong,
                floorY + shopWallHeight,
                sign * innerEdge,
                accentGeometries
              );
            }
          }
        };

        for (const side of [-1, 1] as const) {
          addShopSide('x', side);
          addShopSide('z', side);
        }
      };

      const addAtriumRail = (
        axis: MallSide['axis'],
        sign: -1 | 1,
        start: number,
        end: number,
        floorY: number
      ) => {
        const length = end - start;
        if (length <= 0.2) return;
        if (axis === 'x') {
          addTowerComponent(
            length,
            1.05,
            0.12,
            (start + end) / 2,
            floorY + 0.66,
            sign * (atriumDepth / 2),
            bldgBalconyGlassGeometries
          );
          addTowerComponent(
            length,
            0.12,
            0.12,
            (start + end) / 2,
            floorY + 1.24,
            sign * (atriumDepth / 2),
            stainlessGeometries
          );
        } else {
          addTowerComponent(
            0.12,
            1.05,
            length,
            sign * (atriumWidth / 2),
            floorY + 0.66,
            (start + end) / 2,
            bldgBalconyGlassGeometries
          );
          addTowerComponent(
            0.12,
            0.12,
            length,
            sign * (atriumWidth / 2),
            floorY + 1.24,
            (start + end) / 2,
            stainlessGeometries
          );
        }
      };

      const elevatorWidth = 3.2;
      const elevatorDepth = 3.2;
      const elevatorZ = -atriumDepth / 2 + 4.4;
      const elevatorLandingDepth = elevatorZ + elevatorDepth / 2 + atriumDepth / 2;
      const elevatorLandingZ = -atriumDepth / 2 + elevatorLandingDepth / 2;
      const escalatorCenters = [-1.35, 1.35];
      MALL_FLOOR_LEVELS.forEach((floorY, floorIndex) => {
        addMallRingFloor(floorY);
        if (floorIndex < 3) addShopBays(floorY);

        for (const side of [-1, 1] as const) {
          const gaps = escalatorCenters.map(center => ({ center, width: 2.9 }));
          if (side === -1) gaps.push({ center: 0, width: elevatorWidth + 0.4 });
          const intervals = gaps
            .map(gap => ({
              start: Math.max(-atriumWidth / 2, gap.center - gap.width / 2),
              end: Math.min(atriumWidth / 2, gap.center + gap.width / 2)
            }))
            .sort((first, second) => first.start - second.start);
          let start = -atriumWidth / 2;
          intervals.forEach(interval => {
            addAtriumRail('x', side, start, interval.start, floorY);
            start = Math.max(start, interval.end);
          });
          addAtriumRail('x', side, start, atriumWidth / 2, floorY);
        }

        for (const side of [-1, 1] as const) {
          addAtriumRail('z', side, -atriumDepth / 2, atriumDepth / 2, floorY);
        }
      });

      MALL_FLOOR_LEVELS.forEach(floorY => {
        addMallFloorComponent(
          elevatorWidth,
          elevatorLandingDepth,
          0,
          floorY - 0.14,
          elevatorLandingZ
        );
        walkableSurfaces.push({
          ...localToWorld(0, elevatorLandingZ),
          width: elevatorWidth,
          depth: elevatorLandingDepth,
          cornerRadius: 0,
          rotationY: Math.PI / 4,
          height: floorY
        });
      });

      const elevatorHeight = MALL_BRIDGE_HEIGHT - MALL_FLOOR_HEIGHT;
      const elevatorCenterY = (MALL_BRIDGE_HEIGHT + MALL_FLOOR_HEIGHT) / 2;
      for (const side of [-1, 1] as const) {
        addTowerComponent(
          0.16,
          elevatorHeight,
          0.16,
          side * (elevatorWidth / 2 + 0.2),
          elevatorCenterY,
          elevatorZ - elevatorDepth / 2 - 0.2,
          stainlessGeometries
        );
        addTowerComponent(
          0.16,
          elevatorHeight,
          0.16,
          side * (elevatorWidth / 2 + 0.2),
          elevatorCenterY,
          elevatorZ + elevatorDepth / 2 + 0.2,
          stainlessGeometries
        );
      }

      const elevatorPosition = localToWorld(0, elevatorZ);
      const elevatorCar = new THREE.Group();
      elevatorCar.name = `MallElevatorCar_${mallIndex}`;
      elevatorCar.position.set(elevatorPosition.x, MALL_FLOOR_HEIGHT, elevatorPosition.z);
      elevatorCar.rotation.y = Math.PI / 4;
      const elevatorFloor = new THREE.Mesh(
        new THREE.BoxGeometry(elevatorWidth, 0.16, elevatorDepth),
        bldgStoreFloorMaterial
      );
      elevatorFloor.position.y = -0.08;
      elevatorFloor.receiveShadow = true;
      elevatorCar.add(elevatorFloor);
      const elevatorCabinHeight = 2.8;
      const elevatorGlass = bldgBalconyGlassMaterial;
      const elevatorBack = new THREE.Mesh(
        new THREE.BoxGeometry(elevatorWidth, elevatorCabinHeight, 0.08),
        elevatorGlass
      );
      elevatorBack.position.set(0, elevatorCabinHeight / 2, -elevatorDepth / 2 + 0.04);
      elevatorCar.add(elevatorBack);
      for (const side of [-1, 1] as const) {
        const elevatorSide = new THREE.Mesh(
          new THREE.BoxGeometry(0.08, elevatorCabinHeight, elevatorDepth),
          elevatorGlass
        );
        elevatorSide.position.set(side * (elevatorWidth / 2 - 0.04), elevatorCabinHeight / 2, 0);
        elevatorCar.add(elevatorSide);
      }
      cityGroup.add(elevatorCar);

      const elevatorSurface: WalkableSurface = {
        x: elevatorPosition.x,
        z: elevatorPosition.z,
        width: elevatorWidth - 0.2,
        depth: elevatorDepth - 0.2,
        cornerRadius: 0,
        rotationY: Math.PI / 4,
        height: MALL_FLOOR_HEIGHT
      };
      walkableSurfaces.push(elevatorSurface);
      mallElevators.push({
        x: elevatorPosition.x,
        z: elevatorPosition.z,
        car: elevatorCar,
        stops: [MALL_FLOOR_HEIGHT, ...MALL_FLOOR_LEVELS],
        currentStopIndex: 0,
        targetStopIndex: 0,
        isCarryingPlayer: false,
        surface: elevatorSurface
      });

      const escalatorRun = Math.min(16, interiorDepth);
      MALL_FLOOR_LEVELS.forEach((upperFloorY, escalatorIndex) => {
        const lowerFloorY = escalatorIndex === 0
          ? MALL_FLOOR_HEIGHT
          : MALL_FLOOR_LEVELS[escalatorIndex - 1];
        const rise = upperFloorY - lowerFloorY;
        const centerY = (lowerFloorY + upperFloorY) / 2;
        const slope = Math.atan(rise / escalatorRun);
        const addSlopedEscalatorBox = (
          width: number,
          height: number,
          depth: number,
          localX: number,
          localY: number,
          localZ: number,
          riseDirection: number,
          target: THREE.BufferGeometry[]
        ) => {
          const geometry = new THREE.BoxGeometry(width, height, depth);
          geometry.rotateX(-riseDirection * slope);
          geometry.translate(localX, localY, localZ);
          geometry.rotateY(Math.PI / 4);
          geometry.translate(x, 0, z);
          addBuildingComponent(geometry, target);
        };

        escalatorCenters.forEach((centerX, escalatorLane) => {
          const riseDirection = escalatorLane === 0 ? -1 : 1;
          const escalatorWidth = 2.4;
          const stepCount = Math.ceil(rise / 0.22);

          addSlopedEscalatorBox(
            0.1,
            0.14,
            escalatorRun,
            centerX - escalatorWidth / 2,
            centerY + 0.08,
            0,
            riseDirection,
            stainlessGeometries
          );
          addSlopedEscalatorBox(
            0.1,
            0.14,
            escalatorRun,
            centerX + escalatorWidth / 2,
            centerY + 0.08,
            0,
            riseDirection,
            stainlessGeometries
          );

          for (let step = 0; step < stepCount; step += 1) {
            const localZ = -escalatorRun / 2 + (step + 0.5) * escalatorRun / stepCount;
            const stepY = centerY + (localZ / escalatorRun) * riseDirection * rise;
            addTowerComponent(
              escalatorWidth - 0.2,
              0.12,
              Math.max(0.28, escalatorRun / stepCount),
              centerX,
              stepY,
              localZ,
              bldgStoreFloorGeometries
            );
          }

          const escalatorPosition = localToWorld(centerX, 0);
          walkableSurfaces.push({
            x: escalatorPosition.x,
            z: escalatorPosition.z,
            width: escalatorWidth - 0.2,
            depth: escalatorRun,
            cornerRadius: 0,
            rotationY: Math.PI / 4,
            height: centerY,
            slopeRise: riseDirection * rise
          });
        });
      });

      mallDoorSides.forEach(side => {
        const landingWidth = side.axis === 'x' ? 4.2 : MALL_BRIDGE_WIDTH;
        const landingDepth = side.axis === 'x' ? MALL_BRIDGE_WIDTH : 4.2;
        const landingX = side.axis === 'x' ? side.sign * (midW / 2 - 2.1) : 0;
        const landingZ = side.axis === 'z' ? side.sign * (midD / 2 - 2.1) : 0;
        addTowerComponent(
          landingWidth,
          0.28,
          landingDepth,
          landingX,
          MALL_BRIDGE_HEIGHT - 0.14,
          landingZ,
          bldgStoreFloorGeometries
        );
        walkableSurfaces.push({
          ...localToWorld(landingX, landingZ),
          width: landingWidth,
          depth: landingDepth,
          cornerRadius: 0,
          rotationY: Math.PI / 4,
          height: MALL_BRIDGE_HEIGHT
        });
      });
    }

    if (!mallWing) {
      let interiorFloorIndex = 0;
      for (let floorY = baseH + 3.35; floorY < baseH + midH - 1.5; floorY += 4.2) {
        recordInteriorBox(
          interiorFloorMatrices,
          0,
          floorY,
          0,
          interiorWidth,
          0.16,
          interiorDepth
        );
        recordInteriorBox(
          interiorLightMatrices,
          0,
          floorY + 3.55,
          0,
          interiorWidth * 0.4,
          0.055,
          0.16
        );

        const roomOffsets = [
          [-interiorWidth * 0.22, interiorDepth * 0.2],
          [interiorWidth * 0.22, -interiorDepth * 0.2]
        ];
        roomOffsets.forEach(([deskX, deskZ], roomIndex) => {
          const deskY = floorY + 0.88;
          recordInteriorBox(interiorFurnitureMatrices, deskX, deskY, deskZ, 2.4, 0.14, 1.05);
          for (const legX of [-0.98, 0.98]) {
            for (const legZ of [-0.38, 0.38]) {
              recordInteriorBox(
                interiorFurnitureMatrices,
                deskX + legX,
                floorY + 0.43,
                deskZ + legZ,
                0.09,
                0.78,
                0.09
              );
            }
          }
          recordInteriorBox(
            interiorFurnitureMatrices,
            deskX,
            floorY + 0.53,
            deskZ - 0.82,
            0.72,
            0.14,
            0.7
          );
          recordInteriorBox(
            interiorFurnitureMatrices,
            deskX,
            floorY + 0.95,
            deskZ - 1.12,
            0.72,
            0.85,
            0.12
          );
          if ((interiorFloorIndex + roomIndex) % 2 === 0) {
            recordInteriorBox(
              interiorScreenMatrices,
              deskX,
              floorY + 1.24,
              deskZ + 0.28,
              0.76,
              0.48,
              0.07
            );
          }
        });
        interiorFloorIndex += 1;
      }
    }

    for (const heightRatio of [0.2, 0.4, 0.6, 0.8]) {
      const bandY = baseH + midH * heightRatio;
      if (mallWing) {
        addTowerPerimeterBand(midW + 0.42, midD + 0.42, 0.14, bandY, stainlessGeometries);
      } else {
        addTowerComponent(midW + 0.42, 0.14, midD + 0.42, 0, bandY, 0, stainlessGeometries);
      }
    }

    const balconyLevels = nonBillboardProfile || jumbotronConfig
      ? []
      : (neonIndex === 2 ? [0.42, 0.76] : [0.3, 0.53, 0.76]);
    const balconyWidth = midW + 3.4;
    const balconyDepth = midD + 3.4;
    const halfBalconyWidth = balconyWidth / 2;
    const halfBalconyDepth = balconyDepth / 2;
    const railThickness = 0.12;
    const balconyPosts: Array<[number, number]> = [
      [-halfBalconyWidth, -halfBalconyDepth],
      [-halfBalconyWidth, halfBalconyDepth],
      [halfBalconyWidth, -halfBalconyDepth],
      [halfBalconyWidth, halfBalconyDepth],
      [0, -halfBalconyDepth],
      [0, halfBalconyDepth],
      [-halfBalconyWidth, 0],
      [halfBalconyWidth, 0]
    ];

    balconyLevels.forEach((heightRatio, levelIndex) => {
      const balconyY = baseH + midH * heightRatio;
      addTowerComponent(
        balconyWidth,
        0.24,
        balconyDepth,
        0,
        balconyY,
        0,
        bldgConcreteGeometries
      );

      const panelHeight = 0.68;
      const panelY = balconyY + 0.56;
      const railY = balconyY + 1.0;
      addTowerComponent(
        balconyWidth - 0.24,
        panelHeight,
        0.08,
        0,
        panelY,
        halfBalconyDepth,
        bldgBalconyGlassGeometries
      );
      addTowerComponent(
        balconyWidth - 0.24,
        panelHeight,
        0.08,
        0,
        panelY,
        -halfBalconyDepth,
        bldgBalconyGlassGeometries
      );
      addTowerComponent(
        0.08,
        panelHeight,
        balconyDepth - 0.24,
        halfBalconyWidth,
        panelY,
        0,
        bldgBalconyGlassGeometries
      );
      addTowerComponent(
        0.08,
        panelHeight,
        balconyDepth - 0.24,
        -halfBalconyWidth,
        panelY,
        0,
        bldgBalconyGlassGeometries
      );

      addTowerComponent(
        balconyWidth,
        railThickness,
        railThickness,
        0,
        railY,
        halfBalconyDepth,
        stainlessGeometries
      );
      addTowerComponent(
        balconyWidth,
        railThickness,
        railThickness,
        0,
        railY,
        -halfBalconyDepth,
        stainlessGeometries
      );
      addTowerComponent(
        railThickness,
        railThickness,
        balconyDepth,
        halfBalconyWidth,
        railY,
        0,
        stainlessGeometries
      );
      addTowerComponent(
        railThickness,
        railThickness,
        balconyDepth,
        -halfBalconyWidth,
        railY,
        0,
        stainlessGeometries
      );

      balconyPosts.forEach(([localX, localZ]) => {
        addTowerComponent(
          railThickness,
          0.94,
          railThickness,
          localX,
          balconyY + 0.58,
          localZ,
          stainlessGeometries
        );
      });

      if (levelIndex % 2 === 0) {
        for (const side of [-1, 1]) {
          const planterZ = side * (halfBalconyDepth - 1.25);
          addTowerComponent(
            3.6,
            0.52,
            0.82,
            0,
            balconyY + 0.38,
            planterZ,
            bldgDarkGeometries
          );
          for (const localX of [-1.15, 0, 1.15]) {
            const foliage = new THREE.DodecahedronGeometry(0.42, 0);
            foliage.translate(localX, balconyY + 0.78, planterZ);
            foliage.rotateY(Math.PI / 4);
            foliage.translate(x, 0, z);
            addBuildingComponent(foliage, bldgBalconyPlantGeometries);
          }
        }
      }
    });

    if (!nonBillboardProfile && !jumbotronConfig) {
      for (const cx of [-midW / 2, midW / 2]) {
        for (const cz of [-midD / 2, midD / 2]) {
          const col = new THREE.BoxGeometry(1.2, midH, 1.2);
          col.translate(cx, baseH + midH / 2, cz);
          col.rotateY(Math.PI / 4);
          col.translate(x, 0, z);
          addBuildingComponent(col, stainlessGeometries);
        }
      }
    }

    if (nonBillboardProfile) {
      nonBillboardProfile.terraceLevels.forEach(level => {
        const scale = level < nonBillboardProfile.setback
          ? 1
          : level < 0.80
            ? nonBillboardProfile.middleScale
            : nonBillboardProfile.topScale;
        const halfWidth = midW * scale / 2;
        const halfDepth = midD * scale / 2;
        const terraceWidth = midW * nonBillboardProfile.terraceWidth;
        const terraceDepth = 2.8;
        const side = nonBillboardProfile.terraceSide;
        const direction = side === 0 || side === 1 ? 1 : -1;
        const onX = side === 1 || side === 3;
        const bodyOffsetX = level >= 0.80 ? nonBillboardProfile.offsetX : 0;
        const bodyOffsetZ = level >= 0.80 ? nonBillboardProfile.offsetZ : 0;
        const centerX = bodyOffsetX + (onX ? direction * (halfWidth + terraceDepth / 2 - 0.15) : 0);
        const centerZ = bodyOffsetZ + (!onX ? direction * (halfDepth + terraceDepth / 2 - 0.15) : 0);
        const slabWidth = onX ? terraceDepth : terraceWidth;
        const slabDepth = onX ? terraceWidth : terraceDepth;
        const terraceY = baseH + midH * level;
        addTowerComponent(
          slabWidth,
          0.32,
          slabDepth,
          centerX,
          terraceY,
          centerZ,
          bldgConcreteGeometries
        );
        const parapetY = terraceY + 0.55;
        const parapetCenterX = centerX + (onX ? direction * (terraceDepth / 2 - 0.12) : 0);
        const parapetCenterZ = centerZ + (!onX ? direction * (terraceDepth / 2 - 0.12) : 0);
        addTowerComponent(
          onX ? 0.24 : terraceWidth,
          0.8,
          onX ? terraceWidth : 0.24,
          parapetCenterX,
          parapetY,
          parapetCenterZ,
          bldgConcreteGeometries
        );
      });
    }

    const crownH = maxH * (nonBillboardProfile ? 0.14 : 0.20);
    const crownW = nonBillboardProfile ? midW * nonBillboardProfile.roofScale : midW - 6.0;
    const crownD = nonBillboardProfile ? midD * nonBillboardProfile.roofScale : midD - 6.0;
    const mallRoofStyle = jumbotronConfig?.mallWingIndex ?? -1;
    const roofDiameter = Math.max(crownW, crownD);
    if (mallWing) {
      const crownCenterY = baseH + midH + crownH / 2;
      const wallThickness = 0.5;
      for (const sign of [-1, 1]) {
        addTowerComponent(
          crownW,
          crownH,
          wallThickness,
          0,
          crownCenterY,
          sign * crownD / 2,
          bldgGlassGeometries
        );
        addTowerComponent(
          wallThickness,
          crownH,
          crownD,
          sign * crownW / 2,
          crownCenterY,
          0,
          bldgGlassGeometries
        );
      }
    } else {
      const crownGeo = style === 1
        ? new THREE.CylinderGeometry(crownW * 0.30, crownW * 0.58, crownH, 8)
        : new THREE.BoxGeometry(crownW, crownH, crownD);
      if (style !== 1) crownGeo.rotateY(Math.PI / 4);
      crownGeo.translate(x, baseH + midH + crownH / 2, z);
      addBuildingComponent(crownGeo, bldgDarkGeometries);
    }

    const roofY = baseH + midH + crownH;
    if (!mallWing) {
      for (const side of [-1, 1]) {
        const unitX = side * Math.min(crownW * 0.22, 4.5);
        addTowerComponent(2.4, 1.15, 1.8, unitX, roofY + 0.58, 0, bldgDarkGeometries);
        addTowerComponent(2.55, 0.12, 1.95, unitX, roofY + 1.2, 0, stainlessGeometries);
      }
    }

    if (jumbotronConfig) {
      const neonRing = (mallWing ? mallRoofStyle === 1 || mallRoofStyle === 3 : style === 1)
        ? new THREE.CylinderGeometry(roofDiameter * 0.58, roofDiameter * 0.58, 0.4, 8)
        : new THREE.BoxGeometry(crownW + 0.3, 0.4, crownD + 0.3);
      if (mallRoofStyle === 0 || mallRoofStyle === 2 || (!mallWing && style !== 1)) {
        neonRing.rotateY(Math.PI / 4);
      }
      neonRing.translate(x, baseH + midH + crownH + 0.2, z);
      addBuildingComponent(neonRing, neonGeometries);

      if (!mallWing) {
        const spireH = 18.0;
        const spireGeo = new THREE.CylinderGeometry(0.18, 0.6, spireH, 8);
        spireGeo.translate(x, baseH + midH + crownH + spireH / 2, z);
        addBuildingComponent(spireGeo, stainlessGeometries);

        const beaconGeo = new THREE.SphereGeometry(0.55, 8, 8);
        const beaconMesh = new THREE.Mesh(
          beaconGeo,
          new THREE.MeshBasicMaterial({ color: 0xff0044 })
        );
        beaconMesh.position.set(x, baseH + midH + crownH + spireH, z);
        cityGroup.add(beaconMesh);
        beaconLights.push(beaconMesh);
      }
    }

    // JUMBOTRON MOUNTED ON BUILDING FACADE
    if (jumbotronConfig) {
      const { w: jbW, h: jbH, facingAngle, storyOffset, allSides = false } = jumbotronConfig;
      const lowerNeonY = mallWing ? MALL_LOWER_NEON_Y : 4.3;
      const upperNeonY = baseH - 0.65;
      const screenHeight = Math.min(jbH, upperNeonY - lowerNeonY - 0.3);
      const jbY = (lowerNeonY + upperNeonY) / 2;
      const facadeAngles = [Math.PI / 4, (3 * Math.PI) / 4, (5 * Math.PI) / 4, (7 * Math.PI) / 4];
      const screenAngles = allSides ? facadeAngles : [facingAngle];

      screenAngles.forEach((angle, sideIndex) => {
        const faceIndex = ((Math.round((angle - Math.PI / 4) / (Math.PI / 2)) % 4) + 4) % 4;
        const faceDepth = faceIndex % 2 === 0 ? baseD : baseW;
        const screenWidth = mallWing ? faceDepth - 0.5 : Math.min(jbW, faceDepth - 0.8);
        const forwardDist = faceDepth / 2 + 0.22;
        const jbX = x + Math.sin(angle) * forwardDist;
        const jbZ = z + Math.cos(angle) * forwardDist;
        const jbHandle = createBuildingJumbotron(
          screenWidth,
          screenHeight,
          [],
          storyOffset + sideIndex
        );

        jbHandle.mesh.position.set(jbX, jbY, jbZ);
        jbHandle.mesh.rotation.y = angle;
        cityGroup.add(jbHandle.mesh);
        billboards.push(jbHandle);

        const frameGeo = new THREE.BoxGeometry(screenWidth + 0.5, screenHeight + 0.5, 0.25);
        frameGeo.rotateY(angle);
        frameGeo.translate(
          jbX + Math.sin(angle) * 0.05,
          jbY,
          jbZ + Math.cos(angle) * 0.05
        );
        addBuildingComponent(frameGeo, stainlessGeometries);
      });

      if (!mallWing) {
        const lobbyLight = new THREE.PointLight(0xffcf88, 5, 42, 2);
        const lobbyAngle = screenAngles[0];
        const lobbyFaceIndex = ((Math.round((lobbyAngle - Math.PI / 4) / (Math.PI / 2)) % 4) + 4) % 4;
        const lobbyFaceDepth = lobbyFaceIndex % 2 === 0 ? baseD : baseW;
        const lobbyDepth = lobbyFaceDepth / 2 - 2.0;
        lobbyLight.position.set(
          x + Math.sin(lobbyAngle) * lobbyDepth,
          2.9,
          z + Math.cos(lobbyAngle) * lobbyDepth
        );
        cityGroup.add(lobbyLight);
      }
    }
  };

  const galleryWorldPosition = uToWorld(-35, 95);
  const galleryGroup = new THREE.Group();
  galleryGroup.name = 'CivicGalleryBuilding';
  galleryGroup.position.set(galleryWorldPosition.x, 0, galleryWorldPosition.z);
  cityGroup.add(galleryGroup);
  const galleryArtworkGroup = new THREE.Group();
  galleryArtworkGroup.name = 'CivicGalleryArtwork';
  galleryGroup.add(galleryArtworkGroup);
  const galleryWallMaterial = new THREE.MeshStandardMaterial({ color: 0xd7d1c5, roughness: 0.82 });
  const galleryFloorMaterial = new THREE.MeshStandardMaterial({ color: 0x343b4b, roughness: 0.75 });
  const galleryFrameMaterial = new THREE.MeshStandardMaterial({
    color: 0x162234,
    metalness: 0.72,
    roughness: 0.3,
    emissive: 0x0b2630,
    emissiveIntensity: 0.35
  });
  const galleryTrimMaterial = new THREE.MeshStandardMaterial({
    color: 0x61e8ee,
    metalness: 0.55,
    roughness: 0.3,
    emissive: 0x168c9b,
    emissiveIntensity: 1.25
  });
  const addGalleryBox = (
    width: number,
    height: number,
    depth: number,
    x: number,
    y: number,
    z: number,
    material: THREE.Material
  ) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(width, height, depth), material);
    mesh.position.set(x, y, z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    galleryGroup.add(mesh);
    return mesh;
  };
  addGalleryBox(25, 0.36, 23, 0, 0.18, 0, galleryFloorMaterial);
  addGalleryBox(25, 8, 0.42, 0, 4, -11.3, galleryWallMaterial);
  addGalleryBox(0.42, 8, 23, -12.3, 4, 0, galleryWallMaterial);
  addGalleryBox(0.42, 8, 23, 12.3, 4, 0, galleryWallMaterial);
  addGalleryBox(10, 8, 0.42, -7.5, 4, 11.3, galleryWallMaterial);
  addGalleryBox(10, 8, 0.42, 7.5, 4, 11.3, galleryWallMaterial);
  addGalleryBox(5.8, 0.9, 0.62, 0, 7.55, 11.3, galleryFrameMaterial);
  addGalleryBox(0.5, 8, 0.7, -2.9, 4, 11.15, galleryTrimMaterial);
  addGalleryBox(0.5, 8, 0.7, 2.9, 4, 11.15, galleryTrimMaterial);
  addGalleryBox(27, 0.38, 0.8, 0, 8, 11.2, galleryFrameMaterial);

  const gallerySignCanvas = document.createElement('canvas');
  gallerySignCanvas.width = 1024;
  gallerySignCanvas.height = 192;
  const gallerySignContext = gallerySignCanvas.getContext('2d');
  if (gallerySignContext) {
    gallerySignContext.fillStyle = '#07121e';
    gallerySignContext.fillRect(0, 0, gallerySignCanvas.width, gallerySignCanvas.height);
    gallerySignContext.strokeStyle = '#61e8ee';
    gallerySignContext.lineWidth = 8;
    gallerySignContext.strokeRect(8, 8, gallerySignCanvas.width - 16, gallerySignCanvas.height - 16);
    gallerySignContext.font = 'bold 76px sans-serif';
    gallerySignContext.textAlign = 'center';
    gallerySignContext.textBaseline = 'middle';
    gallerySignContext.fillStyle = '#e9fcff';
    gallerySignContext.shadowColor = '#19d8ea';
    gallerySignContext.shadowBlur = 18;
    gallerySignContext.fillText('CIVIC GALLERY', gallerySignCanvas.width / 2, 85);
    gallerySignContext.font = 'bold 25px monospace';
    gallerySignContext.fillStyle = '#61e8ee';
    gallerySignContext.shadowBlur = 0;
    gallerySignContext.fillText('E  ·  OPEN ART CHANNEL', gallerySignCanvas.width / 2, 152);
  }
  const gallerySignTexture = new THREE.CanvasTexture(gallerySignCanvas);
  gallerySignTexture.colorSpace = THREE.SRGBColorSpace;
  const gallerySign = new THREE.Mesh(
    new THREE.PlaneGeometry(8.5, 1.6),
    new THREE.MeshBasicMaterial({ map: gallerySignTexture, toneMapped: false, side: THREE.DoubleSide })
  );
  gallerySign.position.set(0, 6.55, 11.54);
  gallerySign.userData.galleryPortal = true;
  galleryGroup.add(gallerySign);
  addGalleryBox(1.1, 0.16, 19, 0, 0.42, 0, galleryTrimMaterial);
  const galleryLight = new THREE.PointLight(0xffddb0, 7, 38, 2);
  galleryLight.position.set(0, 6.5, 0);
  galleryGroup.add(galleryLight);

  for (const obstacle of [
    { x: 0, z: -11.3, halfWidth: 12.5, halfDepth: 0.3 },
    { x: -12.3, z: 0, halfWidth: 0.3, halfDepth: 11.5 },
    { x: 12.3, z: 0, halfWidth: 0.3, halfDepth: 11.5 },
    { x: -7.5, z: 11.3, halfWidth: 5, halfDepth: 0.3 },
    { x: 7.5, z: 11.3, halfWidth: 5, halfDepth: 0.3 }
  ]) {
    collisionObstacles.push({
      ...obstacle,
      x: obstacle.x + galleryWorldPosition.x,
      z: obstacle.z + galleryWorldPosition.z,
      rotationY: 0
    });
  }

  // Give each core plaza tower one CivicWatch display on each facade.
  buildSkyscraperTower(-42, 42, 110.0, {
    w: 32.0,
    h: 16.0,
    facingAngle: (5 * Math.PI) / 4,
    storyOffset: 0,
    allSides: true,
    mallWingIndex: 0
  });

  buildSkyscraperTower(42, 42, 115.0, {
    w: 32.0,
    h: 16.0,
    facingAngle: (7 * Math.PI) / 4,
    storyOffset: 1,
    allSides: true,
    mallWingIndex: 1
  });

  buildSkyscraperTower(-42, -42, 100.0, {
    w: 32.0,
    h: 16.0,
    facingAngle: Math.PI / 4,
    storyOffset: 2,
    allSides: true,
    mallWingIndex: 3
  });

  buildSkyscraperTower(42, -42, 105.0, {
    w: 32.0,
    h: 16.0,
    facingAngle: (3 * Math.PI) / 4,
    storyOffset: 3,
    allSides: true,
    mallWingIndex: 2
  });

  const mallBridgeWidth = MALL_BRIDGE_WIDTH;
  const mallBridgeMaterial = new THREE.MeshPhysicalMaterial({
    color: 0x9de8ef,
    transparent: true,
    opacity: 0.52,
    roughness: 0.2,
    metalness: 0.12,
    clearcoat: 1,
    clearcoatRoughness: 0.12
  });
  const mallBridgeGlass = new THREE.MeshPhysicalMaterial({
    color: 0x8deaff,
    transparent: true,
    opacity: 0.28,
    metalness: 0.12,
    roughness: 0.2,
    side: THREE.DoubleSide
  });
  const mallBridgeFrameMaterial = new THREE.MeshStandardMaterial({
    color: 0x8daab8,
    metalness: 0.72,
    roughness: 0.24
  });
  const mallBridgeRoofMaterial = new THREE.MeshPhysicalMaterial({
    color: 0xb9f4f4,
    transparent: true,
    opacity: 0.22,
    metalness: 0.08,
    roughness: 0.16,
    side: THREE.DoubleSide
  });

  const mallSidePosition = (wing: MallWing, side: MallSide) => {
    const mallInset = MALL_FOOTPRINT_EXPANSION / 2 + MALL_STREET_SETBACK;
    const center = uToWorld(
      wing.u - Math.sign(wing.u) * mallInset,
      wing.v - Math.sign(wing.v) * mallInset
    );
    const footprint = getTowerFootprint(wing.u, wing.v);
    const baseW = footprint.baseW + MALL_FOOTPRINT_EXPANSION;
    const baseD = footprint.baseD + MALL_FOOTPRINT_EXPANSION;
    const localX = side.axis === 'x' ? side.sign * (baseW - 6.0) / 2 : 0;
    const localZ = side.axis === 'z' ? side.sign * (baseD - 6.0) / 2 : 0;
    return {
      x: center.x + Math.cos(Math.PI / 4) * localX + Math.sin(Math.PI / 4) * localZ,
      z: center.z - Math.sin(Math.PI / 4) * localX + Math.cos(Math.PI / 4) * localZ
    };
  };

  MALL_WINGS.forEach((fromWing, index) => {
    const toWing = MALL_WINGS[(index + 1) % MALL_WINGS.length];
    const start = mallSidePosition(fromWing, fromWing.clockwiseSide);
    const end = mallSidePosition(toWing, toWing.counterClockwiseSide);
    const dx = end.x - start.x;
    const dz = end.z - start.z;
    const length = Math.hypot(dx, dz);
    const yaw = Math.atan2(dx, dz);
    const middleX = (start.x + end.x) / 2;
    const middleZ = (start.z + end.z) / 2;
    const sideX = Math.cos(yaw);
    const sideZ = -Math.sin(yaw);
    const alongX = Math.sin(yaw);
    const alongZ = Math.cos(yaw);

    const deck = new THREE.Mesh(
      new THREE.BoxGeometry(mallBridgeWidth, 0.36, length),
      mallBridgeMaterial
    );
    deck.position.set(middleX, MALL_BRIDGE_HEIGHT - 0.18, middleZ);
    deck.rotation.y = yaw;
    deck.receiveShadow = true;
    deck.castShadow = true;
    cityGroup.add(deck);

    const neonMaterial = new THREE.MeshBasicMaterial({ color: fromWing.accent, toneMapped: false });
    for (const railSide of [-1, 1]) {
      const offsetX = sideX * railSide * (mallBridgeWidth / 2 - 0.14);
      const offsetZ = sideZ * railSide * (mallBridgeWidth / 2 - 0.14);
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.18, 1.18, length), mallBridgeGlass);
      rail.position.set(middleX + offsetX, MALL_BRIDGE_HEIGHT + 0.59, middleZ + offsetZ);
      rail.rotation.y = yaw;
      rail.castShadow = true;
      cityGroup.add(rail);

      const handrail = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.1, length), neonMaterial);
      handrail.position.set(middleX + offsetX, MALL_BRIDGE_HEIGHT + 1.2, middleZ + offsetZ);
      handrail.rotation.y = yaw;
      cityGroup.add(handrail);

      const floorLight = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.05, length), neonMaterial);
      floorLight.position.set(
        middleX + sideX * railSide * (mallBridgeWidth / 2 - 0.32),
        MALL_BRIDGE_HEIGHT + 0.025,
        middleZ + sideZ * railSide * (mallBridgeWidth / 2 - 0.32)
      );
      floorLight.rotation.y = yaw;
      cityGroup.add(floorLight);
    }

    const roof = new THREE.Mesh(
      new THREE.BoxGeometry(mallBridgeWidth, 0.14, length),
      mallBridgeRoofMaterial
    );
    roof.position.set(middleX, MALL_BRIDGE_HEIGHT + 2.08, middleZ);
    roof.rotation.y = yaw;
    cityGroup.add(roof);

    for (let frameOffset = -length / 2 + 5; frameOffset < length / 2; frameOffset += 10) {
      const frameX = middleX + alongX * frameOffset;
      const frameZ = middleZ + alongZ * frameOffset;
      for (const frameSide of [-1, 1]) {
        const frame = new THREE.Mesh(
          new THREE.BoxGeometry(0.16, 2.0, 0.16),
          mallBridgeFrameMaterial
        );
        frame.position.set(
          frameX + sideX * frameSide * (mallBridgeWidth / 2 - 0.12),
          MALL_BRIDGE_HEIGHT + 1.0,
          frameZ + sideZ * frameSide * (mallBridgeWidth / 2 - 0.12)
        );
        frame.rotation.y = yaw;
        frame.castShadow = true;
        cityGroup.add(frame);
      }

      const crossBeam = new THREE.Mesh(
        new THREE.BoxGeometry(mallBridgeWidth, 0.16, 0.16),
        mallBridgeFrameMaterial
      );
      crossBeam.position.set(frameX, MALL_BRIDGE_HEIGHT + 2.0, frameZ);
      crossBeam.rotation.y = yaw;
      cityGroup.add(crossBeam);
    }

    walkableSurfaces.push({
      x: middleX,
      z: middleZ,
      width: mallBridgeWidth - 0.8,
      depth: length,
      cornerRadius: 0,
      rotationY: yaw,
      height: MALL_BRIDGE_HEIGHT
    });
  });

  // Outer District Skyscrapers & Mid-rises inside blocks
  const outerBuildingCoords = [
    { u: 95, v: 35, h: 85 },
    { u: 35, v: 95, h: 78 },
    { u: -95, v: 35, h: 90 },
    { u: 35, v: -95, h: 82 },
    { u: -95, v: -95, h: 72 },
    { u: 95, v: -95, h: 96 },
    { u: 95, v: 95, h: 108 },
    { u: -95, v: 95, h: 88 },
    { u: 160, v: 35, h: 65 },
    { u: 35, v: 160, h: 62 },
    { u: -160, v: 35, h: 70 },
    { u: 35, v: -160, h: 68 },
    { u: 160, v: 160, h: 80 },
    { u: -160, v: -160, h: 75 }
  ];

  outerBuildingCoords.forEach(bld => {
    buildSkyscraperTower(bld.u, bld.v, bld.h);
  });

  const infillBuildingCoords = [
    { u: 95, v: 160, h: 54 },
    { u: -95, v: 160, h: 58 },
    { u: 95, v: -160, h: 52 },
    { u: -95, v: -160, h: 56 },
    { u: 160, v: 95, h: 60 },
    { u: -160, v: 95, h: 54 },
    { u: 160, v: -95, h: 58 },
    { u: -160, v: -95, h: 52 }
  ];
  infillBuildingCoords.forEach(({ u, v, h }) => buildSkyscraperTower(u, v, h));

  const skywalkConnections = [
    { from: { u: 160, v: 35, h: 65 }, to: { u: 160, v: 95, h: 60 } },
    { from: { u: 35, v: 160, h: 62 }, to: { u: 95, v: 160, h: 54 } },
    { from: { u: -160, v: 35, h: 70 }, to: { u: -160, v: 95, h: 54 } },
    { from: { u: -160, v: -160, h: 75 }, to: { u: -160, v: -95, h: 52 } }
  ];
  skywalkConnections.forEach(({ from, to }, linkIndex) => {
    const fromWorld = uToWorld(from.u, from.v);
    const toWorld = uToWorld(to.u, to.v);
    const directionX = toWorld.x - fromWorld.x;
    const directionZ = toWorld.z - fromWorld.z;
    const horizontalLength = Math.hypot(directionX, directionZ);
    const dirX = directionX / horizontalLength;
    const dirZ = directionZ / horizontalLength;
    const alongU = from.u !== to.u;
    const fromFootprint = getTowerFootprint(from.u, from.v);
    const toFootprint = getTowerFootprint(to.u, to.v);
    const fromOffset = (alongU ? fromFootprint.baseW : fromFootprint.baseD) / 2 - 3;
    const toOffset = (alongU ? toFootprint.baseW : toFootprint.baseD) / 2 - 3;
    const fromY = fromFootprint.baseH + from.h * 0.65 * 0.58;
    const toY = toFootprint.baseH + to.h * 0.65 * 0.58;
    const start = new THREE.Vector3(
      fromWorld.x + dirX * fromOffset,
      fromY,
      fromWorld.z + dirZ * fromOffset
    );
    const end = new THREE.Vector3(
      toWorld.x - dirX * toOffset,
      toY,
      toWorld.z - dirZ * toOffset
    );
    const spanLength = start.distanceTo(end);
    const transform = new THREE.Object3D();
    transform.position.copy(start).add(end).multiplyScalar(0.5);
    transform.quaternion.setFromUnitVectors(
      new THREE.Vector3(0, 0, 1),
      end.clone().sub(start).normalize()
    );
    transform.updateMatrix();
    const addSkywalkBox = (
      width: number,
      height: number,
      localX: number,
      localY: number,
      target: THREE.BufferGeometry[]
    ) => {
      const geometry = new THREE.BoxGeometry(width, height, spanLength);
      geometry.translate(localX, localY, 0);
      geometry.applyMatrix4(transform.matrix);
      target.push(geometry);
    };
    addSkywalkBox(4.8, 0.5, 0, -0.25, bldgConcreteGeometries);
    for (const side of [-1, 1]) {
      addSkywalkBox(0.12, 1.15, side * 2.3, 0.58, bldgBalconyGlassGeometries);
      addSkywalkBox(0.16, 0.14, side * 2.3, 1.22, stainlessGeometries);
      addSkywalkBox(
        0.14,
        0.14,
        side * 2.3,
        -0.52,
        bldgNeonGeometries[(linkIndex + (side > 0 ? 1 : 0)) % bldgNeonGeometries.length]
      );
    }
  });

  const treeSites: Array<{ x: number; z: number }> = [];
  sidewalkBlockBounds.forEach((uBounds, uIndex) => {
    sidewalkBlockBounds.forEach((vBounds, vIndex) => {
      if ((uIndex === 2 || uIndex === 3) && (vIndex === 2 || vIndex === 3)) return;
      const centerU = (uBounds.min + uBounds.max) / 2;
      const centerV = (vBounds.min + vBounds.max) / 2;
      const treeOffsetU = (uBounds.max - uBounds.min) / 2 - 5;
      const treeOffsetV = (vBounds.max - vBounds.min) / 2 - 5;
      for (const signU of [-1, 1]) {
        for (const signV of [-1, 1]) {
          treeSites.push(uToWorld(
            centerU + signU * treeOffsetU,
            centerV + signV * treeOffsetV
          ));
        }
      }
    });
  });

  const planterInstances = new THREE.InstancedMesh(
    new THREE.BoxGeometry(3.6, 0.48, 3.6),
    stainlessSteelMaterial,
    treeSites.length
  );
  const soilInstances = new THREE.InstancedMesh(
    new THREE.BoxGeometry(3.2, 0.10, 3.2),
    new THREE.MeshStandardMaterial({ color: 0x675943, roughness: 1 }),
    treeSites.length
  );
  const trunkHeight = 5.8;
  const trunkInstances = new THREE.InstancedMesh(
    new THREE.CylinderGeometry(0.18, 0.34, trunkHeight, 12, 6),
    new THREE.MeshStandardMaterial({ color: 0x806044, roughness: 0.94 }),
    treeSites.length
  );
  const branchInstances = new THREE.InstancedMesh(
    new THREE.CylinderGeometry(0.035, 0.075, 1, 8),
    new THREE.MeshStandardMaterial({ color: 0x684d38, roughness: 0.96 }),
    treeSites.length * 12
  );
  const deciduousCanopy = new THREE.InstancedMesh(
    new THREE.IcosahedronGeometry(1, 2),
    new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.94 }),
    treeSites.length * 9
  );
  const evergreenCanopy = new THREE.InstancedMesh(
    new THREE.IcosahedronGeometry(1, 2),
    new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.92 }),
    treeSites.length * 11
  );
  const shrubInstances = new THREE.InstancedMesh(
    new THREE.IcosahedronGeometry(1, 1),
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      emissive: 0x0a1706,
      emissiveIntensity: 0.12,
      roughness: 0.94
    }),
    treeSites.length * 4
  );
  const grassVertices: number[] = [];
  for (let blade = 0; blade < 8; blade += 1) {
    const angle = (blade / 8) * Math.PI * 2;
    const directionX = Math.cos(angle);
    const directionZ = Math.sin(angle);
    const length = 0.48 + (blade % 3) * 0.12;
    const width = 0.045;
    const base = new THREE.Vector3(0, 0, 0);
    const middle = new THREE.Vector3(directionX * 0.22, length * 0.52, directionZ * 0.22);
    const tip = new THREE.Vector3(directionX * length * 0.55, length, directionZ * length * 0.55);
    const perpendicularX = -directionZ * width;
    const perpendicularZ = directionX * width;
    grassVertices.push(
      base.x, base.y, base.z,
      middle.x + perpendicularX, middle.y, middle.z + perpendicularZ,
      middle.x - perpendicularX, middle.y, middle.z - perpendicularZ,
      middle.x + perpendicularX, middle.y, middle.z + perpendicularZ,
      tip.x, tip.y, tip.z,
      middle.x - perpendicularX, middle.y, middle.z - perpendicularZ
    );
  }
  const grassGeometry = new THREE.BufferGeometry();
  grassGeometry.setAttribute('position', new THREE.Float32BufferAttribute(grassVertices, 3));
  grassGeometry.computeVertexNormals();
  const grassInstances = new THREE.InstancedMesh(
    grassGeometry,
    new THREE.MeshStandardMaterial({
      color: 0x6b9852,
      emissive: 0x101b08,
      emissiveIntensity: 0.12,
      roughness: 0.92,
      side: THREE.DoubleSide
    }),
    treeSites.length * 3
  );
  const flowerCountPerSite = 14;
  const flowerCount = treeSites.length * flowerCountPerSite;
  const flowerStemInstances = new THREE.InstancedMesh(
    new THREE.CylinderGeometry(0.018, 0.03, 0.38, 5),
    new THREE.MeshStandardMaterial({ color: 0x527342, roughness: 0.96 }),
    flowerCount
  );
  const flowerPetalInstances = new THREE.InstancedMesh(
    new THREE.SphereGeometry(1, 8, 6),
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      emissive: 0x160b05,
      emissiveIntensity: 0.1,
      roughness: 0.68
    }),
    flowerCount * 5
  );
  const flowerCenterInstances = new THREE.InstancedMesh(
    new THREE.SphereGeometry(1, 8, 6),
    new THREE.MeshStandardMaterial({ color: 0xe9bd58, roughness: 0.72 }),
    flowerCount
  );
  const flowerColors = [0xf08b9e, 0xffc15e, 0xf3e7cf, 0xb4a1dd].map(color => new THREE.Color(color));
  const currentSeason = getMidwestEnvironment().season;
  const deciduousLeafColors = (
    currentSeason === 'autumn'
      ? [0xa64f2d, 0xc47637, 0xd09a45, 0x8e573b]
      : [0x39734b, 0x4b8550, 0x5b8f58, 0x36734e]
  ).map(color => new THREE.Color(color));
  const shrubColors = [0x3e7543, 0x56864b, 0x6b9650].map(color => new THREE.Color(color));
  const evergreenColors = [0x225a3b, 0x2d7046, 0x39794a].map(color => new THREE.Color(color));
  const evergreenLayers = [
    { x: 0, z: 0, y: 1.55, scaleX: 1.0, scaleY: 0.9, scaleZ: 1.05 },
    { x: 0.72, z: 0, y: 1.72, scaleX: 0.72, scaleY: 0.74, scaleZ: 0.74 },
    { x: -0.72, z: 0, y: 1.68, scaleX: 0.76, scaleY: 0.7, scaleZ: 0.72 },
    { x: 0, z: 0.72, y: 1.72, scaleX: 0.72, scaleY: 0.72, scaleZ: 0.78 },
    { x: 0, z: -0.72, y: 1.68, scaleX: 0.74, scaleY: 0.72, scaleZ: 0.72 },
    { x: 0, z: 0, y: 2.65, scaleX: 0.88, scaleY: 0.86, scaleZ: 0.92 },
    { x: 0.52, z: 0, y: 2.72, scaleX: 0.58, scaleY: 0.62, scaleZ: 0.6 },
    { x: -0.5, z: 0.12, y: 2.70, scaleX: 0.62, scaleY: 0.62, scaleZ: 0.58 },
    { x: 0, z: 0.5, y: 2.73, scaleX: 0.58, scaleY: 0.6, scaleZ: 0.62 },
    { x: 0.08, z: -0.5, y: 2.68, scaleX: 0.6, scaleY: 0.62, scaleZ: 0.58 },
    { x: 0.04, z: 0, y: 3.75, scaleX: 0.52, scaleY: 0.74, scaleZ: 0.56 }
  ];
  const treeTransform = new THREE.Object3D();
  const treeUp = new THREE.Vector3(0, 1, 0);

  treeSites.forEach((site, index) => {
    treeTransform.position.set(site.x, 0.24, site.z);
    treeTransform.rotation.y = Math.PI / 4;
    treeTransform.updateMatrix();
    planterInstances.setMatrixAt(index, treeTransform.matrix);

    treeTransform.position.y = 0.54;
    treeTransform.scale.set(0.9, 1, 0.9);
    treeTransform.updateMatrix();
    soilInstances.setMatrixAt(index, treeTransform.matrix);

    treeTransform.position.set(site.x, 0.59 + trunkHeight / 2, site.z);
    treeTransform.scale.set(1, 1, 1);
    treeTransform.updateMatrix();
    trunkInstances.setMatrixAt(index, treeTransform.matrix);

    for (let branch = 0; branch < 12; branch += 1) {
      const tier = Math.floor(branch / 3);
      const angle = (branch / 12) * Math.PI * 2 + (index % 5) * 0.22;
      const start = new THREE.Vector3(
        site.x,
        0.59 + trunkHeight * (0.28 + tier * 0.18),
        site.z
      );
      const end = new THREE.Vector3(
        site.x + Math.cos(angle) * (1.05 + (branch % 3) * 0.32),
        start.y + 0.34,
        site.z + Math.sin(angle) * (1.05 + (branch % 3) * 0.32)
      );
      const direction = end.clone().sub(start);
      treeTransform.position.copy(start).add(end).multiplyScalar(0.5);
      treeTransform.quaternion.setFromUnitVectors(treeUp, direction.clone().normalize());
      treeTransform.scale.set(1, direction.length(), 1);
      treeTransform.updateMatrix();
      branchInstances.setMatrixAt(index * 12 + branch, treeTransform.matrix);
    }

    const leafClusters = [
      [0, 6.9, 0, 1.75, 1.55, 1.75],
      [0.18, 5.55, 0.05, 1.25, 1.0, 1.22],
      [-0.24, 5.65, -0.5, 1.18, 1.04, 1.12],
      [1.12, 6.15, 0.2, 1.3, 1.25, 1.3],
      [-1.08, 6.0, -0.1, 1.38, 1.2, 1.35],
      [0.2, 6.05, 1.08, 1.28, 1.2, 1.32],
      [-0.15, 5.9, -1.06, 1.32, 1.18, 1.28],
      [0.82, 7.65, -0.56, 1.0, 1.1, 1.0],
      [-0.78, 7.55, 0.48, 1.05, 1.1, 1.0]
    ];
    const isEvergreen = index % 2 === 0;
    leafClusters.forEach((cluster, clusterIndex) => {
      const instanceIndex = index * 9 + clusterIndex;
      treeTransform.position.set(
        site.x + cluster[0],
        0.59 + cluster[1],
        site.z + cluster[2]
      );
      treeTransform.rotation.set(0, (index + clusterIndex) * 0.31, 0);
      const canopyScale = isEvergreen ? 0.001 : 1;
      treeTransform.scale.set(
        cluster[3] * canopyScale,
        cluster[4] * canopyScale,
        cluster[5] * canopyScale
      );
      treeTransform.updateMatrix();
      deciduousCanopy.setMatrixAt(instanceIndex, treeTransform.matrix);
      deciduousCanopy.setColorAt(
        instanceIndex,
        deciduousLeafColors[(index + clusterIndex) % deciduousLeafColors.length]
      );
    });

    evergreenLayers.forEach((layer, layerIndex) => {
      const instanceIndex = index * evergreenLayers.length + layerIndex;
      const layerScale = isEvergreen ? 1 : 0.001;
      treeTransform.position.set(site.x + layer.x, 0.59 + layer.y, site.z + layer.z);
      treeTransform.rotation.set(0, (index % 7) * 0.37, 0);
      treeTransform.scale.set(
        layer.scaleX * layerScale,
        layer.scaleY * layerScale,
        layer.scaleZ * layerScale
      );
      treeTransform.updateMatrix();
      evergreenCanopy.setMatrixAt(instanceIndex, treeTransform.matrix);
      evergreenCanopy.setColorAt(instanceIndex, evergreenColors[(index + layerIndex) % evergreenColors.length]);
    });

    for (let plant = 0; plant < 4; plant += 1) {
      const angle = (plant / 4) * Math.PI * 2 + (index % 5) * 0.2;
      const plantIndex = index * 4 + plant;
      treeTransform.position.set(
        site.x + Math.cos(angle) * 1.0,
        0.83,
        site.z + Math.sin(angle) * 1.0
      );
      treeTransform.rotation.set(0, angle, 0);
      treeTransform.scale.set(0.48, 0.32 + (plant % 2) * 0.06, 0.43);
      treeTransform.updateMatrix();
      shrubInstances.setMatrixAt(plantIndex, treeTransform.matrix);
      shrubInstances.setColorAt(plantIndex, shrubColors[(index + plant) % shrubColors.length]);
    }

    for (let tuft = 0; tuft < 3; tuft += 1) {
      const angle = (tuft / 3) * Math.PI * 2 + (index % 4) * 0.17;
      const tuftIndex = index * 3 + tuft;
      treeTransform.position.set(
        site.x + Math.cos(angle) * 0.72,
        0.59,
        site.z + Math.sin(angle) * 0.72
      );
      treeTransform.rotation.set(0, angle, 0);
      treeTransform.scale.set(0.82, 0.86 + (tuft % 2) * 0.12, 0.82);
      treeTransform.updateMatrix();
      grassInstances.setMatrixAt(tuftIndex, treeTransform.matrix);
    }

    for (let flower = 0; flower < flowerCountPerSite; flower += 1) {
      const flowerIndex = index * flowerCountPerSite + flower;
      const angle = (flower / flowerCountPerSite) * Math.PI * 2 + (index % 3) * 0.22;
      const flowerX = site.x + Math.cos(angle) * 1.38;
      const flowerZ = site.z + Math.sin(angle) * 1.38;
      treeTransform.position.set(flowerX, 0.78, flowerZ);
      treeTransform.rotation.set(0, 0, (index + flower) % 2 === 0 ? 0.08 : -0.08);
      treeTransform.scale.set(1, 1, 1);
      treeTransform.updateMatrix();
      flowerStemInstances.setMatrixAt(flowerIndex, treeTransform.matrix);

      for (let petal = 0; petal < 5; petal += 1) {
        const petalIndex = flowerIndex * 5 + petal;
        const petalAngle = (petal / 5) * Math.PI * 2;
        treeTransform.position.set(
          flowerX + Math.cos(petalAngle) * 0.095,
          0.99,
          flowerZ + Math.sin(petalAngle) * 0.095
        );
        treeTransform.rotation.set(0, petalAngle, 0);
        treeTransform.scale.set(0.105, 0.045, 0.075);
        treeTransform.updateMatrix();
        flowerPetalInstances.setMatrixAt(petalIndex, treeTransform.matrix);
        flowerPetalInstances.setColorAt(
          petalIndex,
          flowerColors[(index + flower) % flowerColors.length]
        );
      }

      treeTransform.position.set(flowerX, 1.0, flowerZ);
      treeTransform.rotation.set(0, 0, 0);
      treeTransform.scale.set(0.055, 0.045, 0.055);
      treeTransform.updateMatrix();
      flowerCenterInstances.setMatrixAt(flowerIndex, treeTransform.matrix);
    }
  });

  planterInstances.castShadow = true;
  planterInstances.receiveShadow = true;
  soilInstances.receiveShadow = true;
  trunkInstances.castShadow = true;
  branchInstances.castShadow = true;
  deciduousCanopy.castShadow = true;
  deciduousCanopy.receiveShadow = true;
  deciduousCanopy.visible = currentSeason !== 'winter';
  evergreenCanopy.castShadow = true;
  evergreenCanopy.receiveShadow = true;
  branchInstances.instanceMatrix.needsUpdate = true;
  deciduousCanopy.instanceMatrix.needsUpdate = true;
  if (deciduousCanopy.instanceColor) deciduousCanopy.instanceColor.needsUpdate = true;
  evergreenCanopy.instanceMatrix.needsUpdate = true;
  if (evergreenCanopy.instanceColor) evergreenCanopy.instanceColor.needsUpdate = true;
  shrubInstances.instanceMatrix.needsUpdate = true;
  if (shrubInstances.instanceColor) shrubInstances.instanceColor.needsUpdate = true;
  grassInstances.instanceMatrix.needsUpdate = true;
  flowerStemInstances.instanceMatrix.needsUpdate = true;
  flowerPetalInstances.instanceMatrix.needsUpdate = true;
  if (flowerPetalInstances.instanceColor) flowerPetalInstances.instanceColor.needsUpdate = true;
  flowerCenterInstances.instanceMatrix.needsUpdate = true;
  const flowerInstances = [flowerStemInstances, flowerPetalInstances, flowerCenterInstances];
  flowerInstances.forEach(instance => {
    instance.visible = currentSeason !== 'winter';
  });
  cityGroup.add(
    planterInstances,
    soilInstances,
    trunkInstances,
    branchInstances,
    deciduousCanopy,
    evergreenCanopy,
    shrubInstances,
    grassInstances,
    flowerStemInstances,
    flowerPetalInstances,
    flowerCenterInstances
  );

  const createSignalMaterial = (emission: number) => new THREE.MeshStandardMaterial({
    color: 0x17202a,
    emissive: emission,
    emissiveIntensity: 0.03,
    roughness: 0.62
  });
  const trafficSignals: TrafficSignalMaterials = {
    uAxis: [
      createSignalMaterial(0xff243c),
      createSignalMaterial(0xffad27),
      createSignalMaterial(0x35ff9a)
    ],
    vAxis: [
      createSignalMaterial(0xff243c),
      createSignalMaterial(0xffad27),
      createSignalMaterial(0x35ff9a)
    ]
  };
  const intersectionCount = intersectionOffsets.length * intersectionOffsets.length - 1;
  const approachCount = intersectionCount * 4;
  const axisApproachCount = intersectionCount * 2;
  const maxTrafficMastSpan = AVENUE_HALF;
  const trafficMastCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(0, -0.04, 1.5),
    new THREE.Vector3(0, -0.2, 3.6),
    new THREE.Vector3(0, -0.58, maxTrafficMastSpan)
  ]);
  const trafficMastGeometry = new THREE.TubeGeometry(trafficMastCurve, 20, 0.085, 8, false);
  const streetLampCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(0, 0.48, 1.0),
    new THREE.Vector3(0, 0.78, 2.2),
    new THREE.Vector3(0, 0.78, 3.0)
  ]);
  const streetLampArmGeometry = new THREE.TubeGeometry(streetLampCurve, 16, 0.075, 8, false);
  const streetLampLensMaterial = new THREE.MeshBasicMaterial({
    color: 0xffe6a3,
    toneMapped: false
  });
  const createStreetSignMaterial = (label: string) => {
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 112;
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Could not create a traffic street sign.');
    context.fillStyle = '#1475c8';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.strokeStyle = '#f6fbff';
    context.lineWidth = 8;
    context.strokeRect(4, 4, canvas.width - 8, canvas.height - 8);
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    context.fillStyle = '#ffffff';
    context.font = '700 58px Arial, sans-serif';
    context.fillText(label, canvas.width / 2, canvas.height / 2);
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    return new THREE.MeshBasicMaterial({ map: texture, toneMapped: false });
  };
  const streetSignMaterials = {
    uAxis: createStreetSignMaterial('CIVIC AVE'),
    vAxis: createStreetSignMaterial('FOUNDERS ST')
  };
  const pedestrianCanvas = document.createElement('canvas');
  pedestrianCanvas.width = 128;
  pedestrianCanvas.height = 80;
  const pedestrianContext = pedestrianCanvas.getContext('2d');
  if (!pedestrianContext) throw new Error('Could not create a pedestrian signal.');
  pedestrianContext.fillStyle = '#071016';
  pedestrianContext.fillRect(0, 0, pedestrianCanvas.width, pedestrianCanvas.height);
  pedestrianContext.strokeStyle = '#ffe74e';
  pedestrianContext.fillStyle = '#ffe74e';
  pedestrianContext.lineWidth = 8;
  pedestrianContext.lineCap = 'round';
  pedestrianContext.beginPath();
  pedestrianContext.arc(67, 16, 8, 0, Math.PI * 2);
  pedestrianContext.fill();
  pedestrianContext.beginPath();
  pedestrianContext.moveTo(64, 28);
  pedestrianContext.lineTo(53, 47);
  pedestrianContext.lineTo(70, 50);
  pedestrianContext.lineTo(82, 36);
  pedestrianContext.moveTo(58, 42);
  pedestrianContext.lineTo(43, 54);
  pedestrianContext.lineTo(33, 70);
  pedestrianContext.moveTo(68, 49);
  pedestrianContext.lineTo(78, 61);
  pedestrianContext.lineTo(91, 70);
  pedestrianContext.stroke();
  const pedestrianTexture = new THREE.CanvasTexture(pedestrianCanvas);
  pedestrianTexture.colorSpace = THREE.SRGBColorSpace;
  const pedestrianSignalMaterial = new THREE.MeshBasicMaterial({
    map: pedestrianTexture,
    toneMapped: false
  });
  const signalPoleInstances = new THREE.InstancedMesh(
    new THREE.CylinderGeometry(0.10, 0.16, 8.4, 10),
    poleMaterial,
    approachCount
  );
  const signalHeadInstances = new THREE.InstancedMesh(
    new THREE.BoxGeometry(0.60, 1.78, 0.46),
    bldgDarkFacadeMaterial,
    approachCount * 3
  );
  const signalVisorInstances = new THREE.InstancedMesh(
    new THREE.BoxGeometry(0.42, 0.08, 0.22),
    bldgDarkFacadeMaterial,
    approachCount * 9
  );
  const signalMastArmInstances = new THREE.InstancedMesh(
    trafficMastGeometry,
    poleMaterial,
    approachCount
  );
  const signalHangerInstances = new THREE.InstancedMesh(
    new THREE.CylinderGeometry(0.035, 0.035, 1, 8),
    poleMaterial,
    approachCount
  );
  const streetLampArmInstances = new THREE.InstancedMesh(
    streetLampArmGeometry,
    poleMaterial,
    approachCount
  );
  const streetLampHousingInstances = new THREE.InstancedMesh(
    new THREE.BoxGeometry(0.62, 0.12, 0.28),
    bldgDarkFacadeMaterial,
    approachCount
  );
  const streetLampLensInstances = new THREE.InstancedMesh(
    new THREE.BoxGeometry(0.4, 0.035, 0.18),
    streetLampLensMaterial,
    approachCount
  );
  const streetSignFrameInstances = new THREE.InstancedMesh(
    new THREE.BoxGeometry(2.45, 0.56, 0.12),
    bldgDarkFacadeMaterial,
    approachCount
  );
  const streetSignHangerInstances = new THREE.InstancedMesh(
    new THREE.CylinderGeometry(0.025, 0.025, 1, 8),
    poleMaterial,
    approachCount
  );
  const streetSignPanelInstances = {
    uAxis: new THREE.InstancedMesh(
      new THREE.PlaneGeometry(2.25, 0.42),
      streetSignMaterials.uAxis,
      axisApproachCount * 2
    ),
    vAxis: new THREE.InstancedMesh(
      new THREE.PlaneGeometry(2.25, 0.42),
      streetSignMaterials.vAxis,
      axisApproachCount * 2
    )
  };
  const pedestrianSignalInstances = new THREE.InstancedMesh(
    new THREE.BoxGeometry(0.72, 0.48, 0.24),
    bldgDarkFacadeMaterial,
    approachCount
  );
  const pedestrianIconInstances = new THREE.InstancedMesh(
    new THREE.PlaneGeometry(0.60, 0.36),
    pedestrianSignalMaterial,
    approachCount * 2
  );
  const signalLensGeometry = new THREE.SphereGeometry(0.17, 12, 8);
  const signalLensInstances: Record<
    'uAxis' | 'vAxis',
    [THREE.InstancedMesh, THREE.InstancedMesh, THREE.InstancedMesh]
  > = {
    uAxis: [
      new THREE.InstancedMesh(signalLensGeometry, trafficSignals.uAxis[0], axisApproachCount * 3),
      new THREE.InstancedMesh(signalLensGeometry, trafficSignals.uAxis[1], axisApproachCount * 3),
      new THREE.InstancedMesh(signalLensGeometry, trafficSignals.uAxis[2], axisApproachCount * 3)
    ],
    vAxis: [
      new THREE.InstancedMesh(signalLensGeometry, trafficSignals.vAxis[0], axisApproachCount * 3),
      new THREE.InstancedMesh(signalLensGeometry, trafficSignals.vAxis[1], axisApproachCount * 3),
      new THREE.InstancedMesh(signalLensGeometry, trafficSignals.vAxis[2], axisApproachCount * 3)
    ]
  };
  const axisApproachIndices = { uAxis: 0, vAxis: 0 };
  const signalTransform = new THREE.Object3D();
  const lensForward = new THREE.Vector3();
  const signalRight = new THREE.Vector3();
  const mastDirection = new THREE.Vector3();
  const lensMatrix = new THREE.Matrix4();
  let signalIndex = 0;

  const addTrafficSignal = (
    intersectionU: number,
    intersectionV: number,
    axis: 'uAxis' | 'vAxis',
    offsetU: number,
    offsetV: number,
    yaw: number
  ) => {
    const polePosition = uToWorld(intersectionU + offsetU, intersectionV + offsetV);
    signalRight.set(Math.cos(yaw), 0, -Math.sin(yaw));
    mastDirection.copy(signalRight);
    const acrossRoadOffset = axis === 'uAxis' ? offsetV : offsetU;
    const mastSpan = Math.min(Math.abs(acrossRoadOffset) - 0.8, maxTrafficMastSpan);
    const approachDirection = new THREE.Vector3(Math.sin(yaw), 0, Math.cos(yaw));
    const poleWorldPosition = new THREE.Vector3(polePosition.x, 0, polePosition.z);
    const axisIndex = axisApproachIndices[axis]++;
    const otherAxis = axis === 'uAxis' ? 'vAxis' : 'uAxis';

    signalTransform.position.set(polePosition.x, 4.2, polePosition.z);
    signalTransform.rotation.set(0, 0, 0);
    signalTransform.scale.set(1, 1, 1);
    signalTransform.updateMatrix();
    signalPoleInstances.setMatrixAt(signalIndex, signalTransform.matrix);

    signalTransform.position.set(polePosition.x, 5.55, polePosition.z);
    signalTransform.rotation.set(0, yaw + Math.PI / 2, 0);
    signalTransform.scale.set(1, 1, mastSpan / maxTrafficMastSpan);
    signalTransform.updateMatrix();
    signalMastArmInstances.setMatrixAt(signalIndex, signalTransform.matrix);

    const lampYaw = yaw + Math.PI / 2;
    const lampDirection = new THREE.Vector3(Math.sin(lampYaw), 0, Math.cos(lampYaw));
    signalTransform.position.set(polePosition.x, 7.35, polePosition.z);
    signalTransform.rotation.set(0, lampYaw, 0);
    signalTransform.scale.set(1, 1, 1);
    signalTransform.updateMatrix();
    streetLampArmInstances.setMatrixAt(signalIndex, signalTransform.matrix);

    const lampPosition = poleWorldPosition.clone().addScaledVector(lampDirection, 3);
    lampPosition.y = 8.13;
    signalTransform.position.copy(lampPosition);
    signalTransform.rotation.set(0, lampYaw, 0);
    signalTransform.scale.set(1, 1, 1);
    signalTransform.updateMatrix();
    streetLampHousingInstances.setMatrixAt(signalIndex, signalTransform.matrix);
    signalTransform.position.set(lampPosition.x, lampPosition.y - 0.08, lampPosition.z);
    signalTransform.updateMatrix();
    streetLampLensInstances.setMatrixAt(signalIndex, signalTransform.matrix);

    const signPosition = poleWorldPosition.clone()
      .addScaledVector(mastDirection, mastSpan * 0.52);
    signPosition.y = 4.98;
    signalTransform.position.copy(signPosition);
    signalTransform.rotation.set(0, yaw, 0);
    signalTransform.scale.set(1, 1, 1);
    signalTransform.updateMatrix();
    streetSignFrameInstances.setMatrixAt(signalIndex, signalTransform.matrix);
    signalTransform.position.set(signPosition.x, 5.34, signPosition.z);
    signalTransform.rotation.set(0, 0, 0);
    signalTransform.scale.set(1, 0.34, 1);
    signalTransform.updateMatrix();
    streetSignHangerInstances.setMatrixAt(signalIndex, signalTransform.matrix);

    const signNormal = approachDirection.clone().multiplyScalar(-0.07);
    const signFront = signPosition.clone().add(signNormal);
    signalTransform.position.copy(signFront);
    signalTransform.rotation.set(0, yaw + Math.PI, 0);
    signalTransform.scale.set(1, 1, 1);
    signalTransform.updateMatrix();
    streetSignPanelInstances[axis].setMatrixAt(axisIndex * 2, signalTransform.matrix);
    const signBack = signPosition.clone().sub(signNormal);
    signalTransform.position.copy(signBack);
    signalTransform.rotation.set(0, yaw, 0);
    signalTransform.updateMatrix();
    streetSignPanelInstances[axis].setMatrixAt(axisIndex * 2 + 1, signalTransform.matrix);

    const pedestrianPosition = poleWorldPosition.clone()
      .addScaledVector(approachDirection, -0.18);
    pedestrianPosition.y = 2.55;
    signalTransform.position.copy(pedestrianPosition);
    signalTransform.rotation.set(0, yaw + Math.PI, 0);
    signalTransform.scale.set(1, 1, 1);
    signalTransform.updateMatrix();
    pedestrianSignalInstances.setMatrixAt(signalIndex, signalTransform.matrix);
    const pedestrianNormal = approachDirection.clone().multiplyScalar(-0.13);
    signalTransform.position.copy(pedestrianPosition).add(pedestrianNormal);
    signalTransform.rotation.set(0, yaw + Math.PI, 0);
    signalTransform.updateMatrix();
    pedestrianIconInstances.setMatrixAt(signalIndex * 2, signalTransform.matrix);
    signalTransform.position.copy(pedestrianPosition).sub(pedestrianNormal);
    signalTransform.rotation.set(0, yaw, 0);
    signalTransform.updateMatrix();
    pedestrianIconInstances.setMatrixAt(signalIndex * 2 + 1, signalTransform.matrix);

    const mastHeadPosition = poleWorldPosition.clone()
      .addScaledVector(mastDirection, mastSpan);
    mastHeadPosition.y = 4.05;
    signalTransform.position.set(mastHeadPosition.x, 5.08, mastHeadPosition.z);
    signalTransform.rotation.set(0, 0, 0);
    signalTransform.scale.set(1, 0.22, 1);
    signalTransform.updateMatrix();
    signalHangerInstances.setMatrixAt(signalIndex, signalTransform.matrix);

    const poleHeadPosition = poleWorldPosition.clone()
      .addScaledVector(signalRight, 0.55)
      .addScaledVector(approachDirection, 0.22);
    poleHeadPosition.y = 3.65;
    const crossHeadPosition = poleWorldPosition.clone()
      .addScaledVector(signalRight, -0.55)
      .addScaledVector(approachDirection, 0.22);
    crossHeadPosition.y = 3.65;
    const signalHeadConfigs = [
      {
        position: mastHeadPosition,
        yaw: yaw + Math.PI,
        lensAxis: axis,
        lensSlot: axisIndex
      },
      {
        position: poleHeadPosition,
        yaw: yaw + Math.PI / 2,
        lensAxis: otherAxis,
        lensSlot: axisApproachCount + axisIndex
      },
      {
        position: crossHeadPosition,
        yaw: yaw - Math.PI / 2,
        lensAxis: otherAxis,
        lensSlot: axisApproachCount * 2 + axisIndex
      }
    ] as const;

    signalHeadConfigs.forEach((head, headIndex) => {
      signalTransform.position.copy(head.position);
      signalTransform.rotation.set(0, head.yaw, 0);
      signalTransform.scale.set(1, 1, 1);
      signalTransform.updateMatrix();
      signalHeadInstances.setMatrixAt(signalIndex * 3 + headIndex, signalTransform.matrix);

      lensForward.set(Math.sin(head.yaw), 0, Math.cos(head.yaw));
      [0.52, 0, -0.52].forEach((verticalOffset, lampIndex) => {
        signalTransform.position.set(
          head.position.x + lensForward.x * 0.28,
          head.position.y + verticalOffset + 0.2,
          head.position.z + lensForward.z * 0.28
        );
        signalTransform.rotation.set(0, head.yaw, 0);
        signalTransform.scale.set(1, 1, 1);
        signalTransform.updateMatrix();
        signalVisorInstances.setMatrixAt(
          signalIndex * 9 + headIndex * 3 + lampIndex,
          signalTransform.matrix
        );

        signalTransform.position.set(
          head.position.x + lensForward.x * 0.24,
          head.position.y + verticalOffset,
          head.position.z + lensForward.z * 0.24
        );
        signalTransform.rotation.set(0, head.yaw, 0);
        signalTransform.scale.set(1, 1, 1);
        signalTransform.updateMatrix();
        lensMatrix.copy(signalTransform.matrix);
        signalLensInstances[head.lensAxis][lampIndex].setMatrixAt(head.lensSlot, lensMatrix);
      });
    });

    signalIndex += 1;
  };

  for (const u of intersectionOffsets) {
    for (const v of intersectionOffsets) {
      if (u === 0 && v === 0) continue;
      const offsetU = u === 0 ? AVENUE_SIGNAL_POLE_OFFSET : GRID_SIGNAL_POLE_OFFSET;
      const offsetV = v === 0 ? AVENUE_SIGNAL_POLE_OFFSET : GRID_SIGNAL_POLE_OFFSET;
      addTrafficSignal(u, v, 'uAxis', -offsetU, -offsetV, -Math.PI / 4);
      addTrafficSignal(u, v, 'uAxis', offsetU, offsetV, (3 * Math.PI) / 4);
      addTrafficSignal(u, v, 'vAxis', offsetU, -offsetV, -(3 * Math.PI) / 4);
      addTrafficSignal(u, v, 'vAxis', -offsetU, offsetV, Math.PI / 4);
    }
  }

  const trafficSignalInstances = [
    signalPoleInstances,
    signalMastArmInstances,
    signalHangerInstances,
    signalHeadInstances,
    signalVisorInstances,
    streetLampArmInstances,
    streetLampHousingInstances,
    streetLampLensInstances,
    streetSignFrameInstances,
    streetSignHangerInstances,
    pedestrianSignalInstances,
    pedestrianIconInstances,
    ...signalLensInstances.uAxis,
    ...signalLensInstances.vAxis,
    ...Object.values(streetSignPanelInstances)
  ];
  trafficSignalInstances.forEach(instances => {
    instances.instanceMatrix.needsUpdate = true;
    instances.castShadow = true;
    instances.receiveShadow = true;
  });
  cityGroup.add(...trafficSignalInstances);

  const yieldCanvas = document.createElement('canvas');
  yieldCanvas.width = 512;
  yieldCanvas.height = 512;
  const yieldContext = yieldCanvas.getContext('2d');
  if (!yieldContext) throw new Error('Could not create a roundabout yield sign.');
  yieldContext.beginPath();
  yieldContext.moveTo(256, 28);
  yieldContext.lineTo(484, 452);
  yieldContext.lineTo(28, 452);
  yieldContext.closePath();
  yieldContext.fillStyle = '#f5f7fa';
  yieldContext.fill();
  yieldContext.lineWidth = 30;
  yieldContext.strokeStyle = '#db2438';
  yieldContext.stroke();
  yieldContext.fillStyle = '#161a20';
  yieldContext.font = '900 62px Arial';
  yieldContext.textAlign = 'center';
  yieldContext.textBaseline = 'middle';
  yieldContext.fillText('YIELD', 256, 360);
  const yieldTexture = new THREE.CanvasTexture(yieldCanvas);
  yieldTexture.colorSpace = THREE.SRGBColorSpace;

  for (const angle of avenueAngles) {
    const rightX = -Math.cos(angle);
    const rightZ = Math.sin(angle);
    const yieldSignDistance = ROUNDABOUT_OUTER_R + 2.5;
    const sign = new THREE.Group();
    sign.position.set(
      Math.sin(angle) * yieldSignDistance - rightX * ROUNDABOUT_SIDEWALK_OFFSET,
      0,
      Math.cos(angle) * yieldSignDistance - rightZ * ROUNDABOUT_SIDEWALK_OFFSET
    );
    sign.rotation.y = angle;
    const post = new THREE.Mesh(
      new THREE.CylinderGeometry(0.07, 0.10, 2.25, 10),
      poleMaterial
    );
    post.position.y = 1.13;
    post.castShadow = true;
    sign.add(post);
    const face = new THREE.Mesh(
      new THREE.PlaneGeometry(1.7, 1.7),
      new THREE.MeshBasicMaterial({ map: yieldTexture, transparent: true, side: THREE.DoubleSide })
    );
    face.position.set(0, 2.2, 0.08);
    sign.add(face);
    cityGroup.add(sign);
  }

  // -----------------------------------------------------------------------
  // 6. STREET LIGHTS ON SIDEWALKS WITH LUMINAIRES OVER THE ROAD
  // -----------------------------------------------------------------------
  const avenueSidewalkLimit = gridStreets[gridStreets.length - 1] - GRID_STREET_WIDTH / 2;
  const holidayRows: Array<{ anchors: THREE.Vector3[]; orientation: number }> = [];
  const addStreetLamp = (
    lx: number,
    lz: number,
    _armDirection: THREE.Vector3,
    _orientation: number,
    _addSpotlight: boolean
  ) => {
    return new THREE.Vector3(lx, 0, lz);
  };

  avenueAngles.forEach(angle => {
    [-AVENUE_LIGHT_POLE_OFFSET, AVENUE_LIGHT_POLE_OFFSET].forEach(sideOffset => {
      const anchors: THREE.Vector3[] = [];
      for (let p = 1; ROUNDABOUT_OUTER_R + 12 + p * 24 < avenueSidewalkLimit; p++) {
        const pDist = ROUNDABOUT_OUTER_R + 12 + p * 24;
        const perpX = Math.cos(angle) * sideOffset;
        const perpZ = -Math.sin(angle) * sideOffset;
        const lx = Math.sin(angle) * pDist + perpX;
        const lz = Math.cos(angle) * pDist + perpZ;
        const armDirection = new THREE.Vector3(
          -Math.sign(sideOffset) * Math.cos(angle),
          0,
          Math.sign(sideOffset) * Math.sin(angle)
        );
        anchors.push(addStreetLamp(lx, lz, armDirection, angle, p % 2 === 0));
      }
    });
  });

  const gridLightSideOffset = GRID_SIGNAL_POLE_OFFSET;
  const gridLampStations = [-160, -96, -32, 32, 96, 160];
  const uAxisAcross = new THREE.Vector3(Math.SQRT1_2, 0, Math.SQRT1_2);
  const vAxisAcross = new THREE.Vector3(Math.SQRT1_2, 0, -Math.SQRT1_2);
  for (const streetCoordinate of gridStreets) {
    for (const side of [-1, 1] as const) {
      const uAnchors: THREE.Vector3[] = [];
      const vAnchors: THREE.Vector3[] = [];
      gridLampStations.forEach((station, stationIndex) => {
        const uPoint = uToWorld(station, streetCoordinate + side * gridLightSideOffset);
        const uArmDirection = uAxisAcross.clone().multiplyScalar(-side);
        uAnchors.push(addStreetLamp(
          uPoint.x,
          uPoint.z,
          uArmDirection,
          (3 * Math.PI) / 4,
          stationIndex % 3 === 1
        ));

        const vPoint = uToWorld(streetCoordinate + side * gridLightSideOffset, station);
        const vArmDirection = vAxisAcross.clone().multiplyScalar(-side);
        vAnchors.push(addStreetLamp(
          vPoint.x,
          vPoint.z,
          vArmDirection,
          Math.PI / 4,
          stationIndex % 3 === 1
        ));
      });
    }
  }

  const wirePositions: number[] = [];
  const holidayBulbTransforms: THREE.Matrix4[] = [];
  const streetHolidayBulbColors: THREE.Color[] = [];
  const wreathTransforms: THREE.Matrix4[] = [];
  const bowTransforms: THREE.Matrix4[] = [];
  const decorationTransform = new THREE.Object3D();
  const festiveColors = [0xff355e, 0x39f2a0, 0xffd166, 0x50c8ff]
    .map(color => new THREE.Color(color));
  holidayRows.forEach(({ anchors, orientation }) => {
    for (let anchorIndex = 0; anchorIndex < anchors.length; anchorIndex += 1) {
      if (anchorIndex % 2 === 1) {
        const anchor = anchors[anchorIndex];
        decorationTransform.position.set(anchor.x, 4.45, anchor.z);
        decorationTransform.rotation.set(0, orientation, 0);
        decorationTransform.scale.set(1, 1, 1);
        decorationTransform.updateMatrix();
        wreathTransforms.push(decorationTransform.matrix.clone());

        [-1, 1].forEach(side => {
          const bowOffset = new THREE.Vector3(side * 0.13, 0.34, 0.12)
            .applyAxisAngle(new THREE.Vector3(0, 1, 0), orientation);
          decorationTransform.position.set(
            anchor.x + bowOffset.x,
            4.45 + bowOffset.y,
            anchor.z + bowOffset.z
          );
          decorationTransform.rotation.set(0, orientation, side * 0.65);
          decorationTransform.scale.set(1, 1, 1);
          decorationTransform.updateMatrix();
          bowTransforms.push(decorationTransform.matrix.clone());
        });
      }

      if (anchorIndex === anchors.length - 1) continue;
      const start = anchors[anchorIndex];
      const end = anchors[anchorIndex + 1];
      const pointOnWire = (t: number) => new THREE.Vector3(
        THREE.MathUtils.lerp(start.x, end.x, t),
        7.1 - 0.78 * 4 * t * (1 - t),
        THREE.MathUtils.lerp(start.z, end.z, t)
      );
      let previousPoint = pointOnWire(0);
      for (let segment = 1; segment <= 8; segment += 1) {
        const nextPoint = pointOnWire(segment / 8);
        wirePositions.push(
          previousPoint.x, previousPoint.y, previousPoint.z,
          nextPoint.x, nextPoint.y, nextPoint.z
        );
        previousPoint = nextPoint;
      }
      for (let bulb = 1; bulb <= 8; bulb += 1) {
        const t = bulb / 9;
        const point = pointOnWire(t);
        decorationTransform.position.copy(point);
        decorationTransform.scale.setScalar(0.35);
        decorationTransform.rotation.set(0, 0, 0);
        decorationTransform.updateMatrix();
        holidayBulbTransforms.push(decorationTransform.matrix.clone());
        streetHolidayBulbColors.push(festiveColors[(anchorIndex + bulb) % festiveColors.length]);
      }
    }
  });

  if (wirePositions.length > 0) {
    const holidayWireGeometry = new THREE.BufferGeometry();
    holidayWireGeometry.setAttribute(
      'position',
      new THREE.Float32BufferAttribute(wirePositions, 3)
    );
    const holidayWires = new THREE.LineSegments(
      holidayWireGeometry,
      new THREE.LineBasicMaterial({ color: 0x273b3b })
    );
    cityGroup.add(holidayWires);
  }

  if (holidayBulbTransforms.length > 0) {
    const holidayBulbs = new THREE.InstancedMesh(
      new THREE.SphereGeometry(0.12, 8, 6),
      new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false }),
      holidayBulbTransforms.length
    );
    holidayBulbTransforms.forEach((matrix, index) => {
      holidayBulbs.setMatrixAt(index, matrix);
      holidayBulbs.setColorAt(index, streetHolidayBulbColors[index]);
    });
    holidayBulbs.instanceMatrix.needsUpdate = true;
    if (holidayBulbs.instanceColor) holidayBulbs.instanceColor.needsUpdate = true;
    cityGroup.add(holidayBulbs);
  }

  if (wreathTransforms.length > 0) {
    const wreaths = new THREE.InstancedMesh(
      new THREE.TorusGeometry(0.34, 0.07, 6, 16),
      new THREE.MeshStandardMaterial({ color: 0x176b3d, roughness: 0.72 }),
      wreathTransforms.length
    );
    wreathTransforms.forEach((matrix, index) => wreaths.setMatrixAt(index, matrix));
    wreaths.instanceMatrix.needsUpdate = true;
    cityGroup.add(wreaths);

    const bows = new THREE.InstancedMesh(
      new THREE.TorusGeometry(0.13, 0.045, 6, 8),
      new THREE.MeshBasicMaterial({ color: 0xe52e4d, toneMapped: false }),
      bowTransforms.length
    );
    bowTransforms.forEach((matrix, index) => bows.setMatrixAt(index, matrix));
    bows.instanceMatrix.needsUpdate = true;
    cityGroup.add(bows);
  }

  const addZebraCrossing = (
    centerU: number,
    centerV: number,
    axis: 'u' | 'v',
    side: -1 | 1
  ) => {
    const isUAxis = axis === 'u';
    const centerline = isUAxis ? centerV : centerU;
    const roadWidth = centerline === 0 ? AVENUE_WIDTH : GRID_STREET_WIDTH;
    const roadHeight = isUAxis
      ? (centerV === 0 ? AVENUE_ROAD_Y : GRID_V_ROAD_Y)
      : (centerU === 0 ? AVENUE_ROAD_Y : GRID_U_ROAD_Y);
    const markingHeight = roadHeight + 0.025;
    const stripeCount = roadWidth > GRID_STREET_WIDTH ? 14 : 8;
    const roadAngle = isUAxis ? (3 * Math.PI) / 4 : Math.PI / 4;
    for (let stripe = 0; stripe < stripeCount; stripe += 1) {
      const offset = (stripe / (stripeCount - 1) - 0.5) * (roadWidth - 2);
      const point = isUAxis
        ? uToWorld(centerU + side * 7.5, centerV + offset)
        : uToWorld(centerU + offset, centerV + side * 7.5);
      const bar = new THREE.PlaneGeometry(0.55, 2.2);
      bar.rotateX(-Math.PI / 2);
      bar.rotateY(roadAngle);
      bar.translate(point.x, markingHeight, point.z);
      whitePaintGeometries.push(bar);
    }

    const stopPoint = isUAxis
      ? uToWorld(centerU + side * 4.6, centerV)
      : uToWorld(centerU, centerV + side * 4.6);
    const stopBar = new THREE.PlaneGeometry(roadWidth - 1, 0.3);
    stopBar.rotateX(-Math.PI / 2);
    stopBar.rotateY(roadAngle);
    stopBar.translate(stopPoint.x, markingHeight, stopPoint.z);
    whitePaintGeometries.push(stopBar);
  };

  for (const u of intersectionOffsets) {
    for (const v of intersectionOffsets) {
      if (u === 0 && v === 0) continue;
      addZebraCrossing(u, v, 'u', -1);
      addZebraCrossing(u, v, 'u', 1);
      addZebraCrossing(u, v, 'v', -1);
      addZebraCrossing(u, v, 'v', 1);
    }
  }

  // -----------------------------------------------------------------------
  // 7. BATCH & MERGE ALL GEOMETRIES FOR MAXIMUM 60+ FPS PERFORMANCE
  // -----------------------------------------------------------------------
  console.log('[NewCity] Merging geometry buffers for silky-smooth 60+ FPS performance...');

  const addMergedMesh = (
    geometries: THREE.BufferGeometry[],
    mat: THREE.Material,
    castShadow: boolean,
    receiveShadow: boolean
  ): THREE.Mesh | undefined => {
    if (geometries.length > 0) {
      const needsIndexNormalization = geometries.some(geometry => !geometry.index);
      const mergeInputs = needsIndexNormalization
        ? geometries.map(geometry => geometry.index ? geometry.toNonIndexed() : geometry)
        : geometries;
      const merged = mergeGeometries(mergeInputs, false);
      if (needsIndexNormalization) {
        mergeInputs.forEach((geometry, index) => {
          if (geometry !== geometries[index]) geometry.dispose();
        });
      }
      if (!merged) throw new Error(`Could not merge ${geometries.length} city geometries.`);
      const mesh = new THREE.Mesh(merged, mat);
      mesh.castShadow = castShadow;
      mesh.receiveShadow = receiveShadow;
      cityGroup.add(mesh);
      return mesh;
    }
    return undefined;
  };

  const addInteriorInstances = (
    name: string,
    matrices: THREE.Matrix4[],
    material: THREE.Material
  ) => {
    if (matrices.length === 0) return;
    const instances = new THREE.InstancedMesh(
      new THREE.BoxGeometry(1, 1, 1),
      material,
      matrices.length
    );
    instances.name = name;
    matrices.forEach((matrix, index) => instances.setMatrixAt(index, matrix));
    instances.instanceMatrix.needsUpdate = true;
    instances.castShadow = false;
    instances.receiveShadow = false;
    instances.computeBoundingSphere();
    cityGroup.add(instances);
  };

  addInteriorInstances('Highrise_Interior_Floors', interiorFloorMatrices, interiorFloorMaterial);
  addInteriorInstances('Highrise_Interior_Furniture', interiorFurnitureMatrices, interiorFurnitureMaterial);
  addInteriorInstances('Highrise_Interior_Screens', interiorScreenMatrices, interiorScreenMaterial);
  addInteriorInstances('Highrise_Interior_Ceiling_Lights', interiorLightMatrices, interiorLightMaterial);

  asphaltGeometries.forEach(applyAsphaltPlanarUvs);
  addMergedMesh(asphaltGeometries, asphaltMaterial, false, false);
  const puddleCapacity = GRAPHICS_PRESETS.high.puddleCount;
  const puddleGeometry = new THREE.CircleGeometry(1, 16);
  puddleGeometry.rotateX(-Math.PI / 2);
  const puddleMaterial = new THREE.MeshPhysicalMaterial({
    color: 0x71849b,
    roughness: 0.86,
    metalness: 0.08,
    clearcoat: 0.08,
    clearcoatRoughness: 0.72,
    transparent: true,
    opacity: 0.025,
    depthWrite: false,
    side: THREE.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: -1
  });
  const puddles = new THREE.InstancedMesh(puddleGeometry, puddleMaterial, puddleCapacity);
  puddles.name = 'Rainwater_Street_Pooling';
  puddles.frustumCulled = false;
  puddles.receiveShadow = false;
  const puddleTransform = new THREE.Object3D();
  for (let index = 0; index < puddleCapacity; index += 1) {
    const isUStreet = index < puddleCapacity / 2;
    const streetIndex = index % gridStreets.length;
    const streetCoordinate = gridStreets[streetIndex];
    const along = (Math.random() - 0.5) * 450;
    const across = (Math.random() - 0.5) * 7.8;
    const position = isUStreet
      ? uToWorld(streetCoordinate + across, along)
      : uToWorld(along, streetCoordinate + across);
    puddleTransform.position.set(position.x, (isUStreet ? GRID_U_ROAD_Y : GRID_V_ROAD_Y) + 0.035, position.z);
    puddleTransform.rotation.set(0, (isUStreet ? -Math.PI / 4 : Math.PI / 4) + (Math.random() - 0.5) * 0.3, 0);
    puddleTransform.scale.set(0.75 + Math.random() * 2.3, 1, 0.16 + Math.random() * 0.42);
    puddleTransform.updateMatrix();
    puddles.setMatrixAt(index, puddleTransform.matrix);
  }
  puddles.count = GRAPHICS_PRESETS[quality].puddleCount;
  puddles.visible = false;
  cityGroup.add(puddles);
  concreteGeometries.forEach(applyWorldPlanarUvs);
  curbGeometries.forEach(applyWorldPlanarUvs);
  addMergedMesh(concreteGeometries, concreteMaterial, false, false);
  addMergedMesh(curbGeometries, curbMaterial, false, false);
  addMergedMesh(tactileGeometries, tactilePaverMaterial, false, true);
  addMergedMesh(manholeGeometries, manholeMaterial, false, true);
  addMergedMesh(parcelGeometries, parcelMaterial, false, true);
  addMergedMesh(whitePaintGeometries, whitePaintMaterial, false, true);
  addMergedMesh(yellowPaintGeometries, yellowPaintMaterial, false, true);
  addMergedMesh(stainlessGeometries, stainlessSteelMaterial, true, true);
  addMergedMesh(bldgGlassGeometries, bldgGlassMaterial, true, true);
  addMergedMesh(mallWindowGeometries, mallWindowMaterial, true, true);
  addMergedMesh(mallWindowFrameGeometries, mallWindowFrameMaterial, true, true);
  addMergedMesh(bldgDarkGeometries, bldgCladdingMaterial, true, true);
  addMergedMesh(bldgConcreteGeometries, bldgConcreteMaterial, true, true);
  addMergedMesh(mallBrickGeometries, mallBrickMaterial, true, true);
  addMergedMesh(mallWallGeometries, mallWallMaterial, true, true);
  addMergedMesh(bldgBalconyPlantGeometries, bldgBalconyPlantMaterial, false, false);
  addMergedMesh(bldgStoreFloorGeometries, bldgStoreFloorMaterial, true, true);
  addMergedMesh(bldgStoreFixtureGeometries, bldgStoreFixtureMaterial, true, true);
  addMergedMesh(bldgStoreDisplayGeometries, bldgStoreDisplayMaterial, true, true);
  addMergedMesh(bldgStoreWarmLightGeometries, bldgStoreWarmLightMaterial, false, false);
  addMergedMesh(awningGeometries, awningMaterial, true, true);
  addMergedMesh(streetFurnitureGeometries, streetFurnitureMaterial, true, true);
  addMergedMesh(streetPlantAccentGeometries, streetPlantAccentMaterial, false, false);
  bldgNeonGeometries.forEach((geometries, index) => {
    if (geometries.length > 0) {
      addMergedMesh(geometries, bldgNeonMaterials[index], false, false);
    }
  });
  addMergedMesh(bldgBalconyGlassGeometries, bldgBalconyGlassMaterial, false, false);
  addMergedMesh(bldgStorefrontGlassGeometries, bldgStorefrontGlassMaterial, false, false);
  const bridgeAngle = Math.PI / 4;
  const bridge: SkyBridgeHandle = {
    axisX: Math.sin(bridgeAngle),
    axisZ: Math.cos(bridgeAngle),
    sideX: Math.cos(bridgeAngle),
    sideZ: -Math.sin(bridgeAngle),
    startDistance: AVENUE_SPAN,
    endDistance: 808,
    halfWidth: 18,
    heightAt(distance: number) {
      const rampLength = 68;
      const topHeight = 16;
      const rise = THREE.MathUtils.smoothstep(distance, this.startDistance, this.startDistance + rampLength);
      const fall = 1 - THREE.MathUtils.smoothstep(distance, this.endDistance - rampLength, this.endDistance);
      return 0.08 + topHeight * Math.min(rise, fall);
    }
  };
  const bridgeGeometry = new THREE.BufferGeometry();
  const bridgeSteps = 52;
  const bridgePositions = new Float32Array((bridgeSteps + 1) * 2 * 3);
  const bridgeUvs = new Float32Array((bridgeSteps + 1) * 2 * 2);
  const bridgeIndices: number[] = [];
  for (let step = 0; step <= bridgeSteps; step += 1) {
    const distance = THREE.MathUtils.lerp(bridge.startDistance, bridge.endDistance, step / bridgeSteps);
    const centerX = bridge.axisX * distance;
    const centerZ = bridge.axisZ * distance;
    const height = bridge.heightAt(distance);
    const offset = step * 6;
    bridgePositions.set([
      centerX + bridge.sideX * bridge.halfWidth, height, centerZ + bridge.sideZ * bridge.halfWidth,
      centerX - bridge.sideX * bridge.halfWidth, height, centerZ - bridge.sideZ * bridge.halfWidth
    ], offset);
    const uvOffset = step * 4;
    bridgeUvs.set([0, distance / 6, 1, distance / 6], uvOffset);
    if (step < bridgeSteps) {
      const current = step * 2;
      const next = current + 2;
      bridgeIndices.push(current, current + 1, next, current + 1, next + 1, next);
    }
  }
  bridgeGeometry.setAttribute('position', new THREE.BufferAttribute(bridgePositions, 3));
  bridgeGeometry.setAttribute('uv', new THREE.BufferAttribute(bridgeUvs, 2));
  bridgeGeometry.setIndex(bridgeIndices);
  bridgeGeometry.computeVertexNormals();
  const bridgeDeck = new THREE.Mesh(bridgeGeometry, asphaltMaterial);
  bridgeDeck.receiveShadow = false;
  scene.add(bridgeDeck);

  const addBridgeMarkings = (
    strips: Array<{ start: number; end: number; offset: number; width: number }>,
    material: THREE.Material
  ) => {
    const positions: number[] = [];
    const indices: number[] = [];
    for (const strip of strips) {
      const segments = Math.max(1, Math.ceil((strip.end - strip.start) / 8));
      const firstVertex = positions.length / 3;
      for (let segment = 0; segment <= segments; segment += 1) {
        const distance = THREE.MathUtils.lerp(strip.start, strip.end, segment / segments);
        const centerX = bridge.axisX * distance;
        const centerZ = bridge.axisZ * distance;
        const lateralOffset = strip.offset + strip.width / 2;
        const oppositeOffset = strip.offset - strip.width / 2;
        const y = bridge.heightAt(distance) + 0.035;
        positions.push(
          centerX + bridge.sideX * lateralOffset, y, centerZ + bridge.sideZ * lateralOffset,
          centerX + bridge.sideX * oppositeOffset, y, centerZ + bridge.sideZ * oppositeOffset
        );
      }
      for (let segment = 0; segment < segments; segment += 1) {
        const first = firstVertex + segment * 2;
        indices.push(first, first + 1, first + 2, first + 2, first + 1, first + 3);
      }
    }

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setIndex(indices);
    geometry.computeVertexNormals();
    const markings = new THREE.Mesh(geometry, material);
    markings.renderOrder = 1;
    scene.add(markings);
  };

  addBridgeMarkings(
    [-0.15, 0.15].map(offset => ({
      start: bridge.startDistance,
      end: bridge.endDistance,
      offset,
      width: 0.18
    })),
    yellowPaintMaterial
  );

  const bridgeWhiteMarkings: Array<{ start: number; end: number; offset: number; width: number }> = [
    -AVENUE_EDGE_OFFSET,
    AVENUE_EDGE_OFFSET
  ].map(offset => ({
    start: bridge.startDistance,
    end: bridge.endDistance,
    offset,
    width: 0.18
  }));
  let dashCenter = ROUNDABOUT_OUTER_R + 2.0;
  while (dashCenter <= bridge.startDistance) dashCenter += AVENUE_DASH_SPACING;
  for (; dashCenter + 1.6 <= bridge.endDistance; dashCenter += AVENUE_DASH_SPACING) {
    [-5.0, 5.0].forEach(offset => {
      bridgeWhiteMarkings.push({ start: dashCenter - 1.6, end: dashCenter + 1.6, offset, width: 0.18 });
    });
  }
  addBridgeMarkings(bridgeWhiteMarkings, whitePaintMaterial);

  const bridgeCyanTrimMaterial = new THREE.MeshStandardMaterial({
    color: 0x7ef9ff,
    emissive: 0x05b9e8,
    emissiveIntensity: 1.8,
    metalness: 0.68,
    roughness: 0.24
  });
  const bridgeMagentaTrimMaterial = new THREE.MeshStandardMaterial({
    color: 0xff81df,
    emissive: 0xd719a9,
    emissiveIntensity: 1.45,
    metalness: 0.62,
    roughness: 0.28
  });
  const bridgeRailMaterial = stainlessSteelMaterial;
  const bridgeGroup = new THREE.Group();
  const bridgeSegmentLength = (bridge.endDistance - bridge.startDistance) / bridgeSteps;
  const bridgeSteelGeometries: THREE.BufferGeometry[] = [];
  const bridgeCableGeometries: THREE.BufferGeometry[] = [];
  const bridgeCyanGeometries: THREE.BufferGeometry[] = [];
  const bridgeMagentaGeometries: THREE.BufferGeometry[] = [];
  const bridgePoint = (distance: number, lateral: number, height: number) => new THREE.Vector3(
    bridge.axisX * distance + bridge.sideX * lateral,
    height,
    bridge.axisZ * distance + bridge.sideZ * lateral
  );
  const addBridgeBox = (
    width: number,
    height: number,
    depth: number,
    distance: number,
    lateral: number,
    y: number,
    target: THREE.BufferGeometry[]
  ) => {
    const geometry = new THREE.BoxGeometry(width, height, depth);
    geometry.rotateY(bridgeAngle);
    geometry.translate(
      bridge.axisX * distance + bridge.sideX * lateral,
      y,
      bridge.axisZ * distance + bridge.sideZ * lateral
    );
    target.push(geometry);
  };
  const alignBridgeGeometry = (
    geometry: THREE.BufferGeometry,
    start: THREE.Vector3,
    end: THREE.Vector3
  ) => {
    const direction = end.clone().sub(start);
    const transform = new THREE.Object3D();
    transform.position.copy(start).add(end).multiplyScalar(0.5);
    transform.quaternion.setFromUnitVectors(
      new THREE.Vector3(0, 1, 0),
      direction.normalize()
    );
    transform.updateMatrix();
    geometry.applyMatrix4(transform.matrix);
  };
  const addBridgeBeam = (
    start: THREE.Vector3,
    end: THREE.Vector3,
    width: number,
    depth: number,
    target: THREE.BufferGeometry[]
  ) => {
    const length = start.distanceTo(end);
    const geometry = new THREE.BoxGeometry(width, length, depth);
    alignBridgeGeometry(geometry, start, end);
    target.push(geometry);
  };
  const addBridgeCable = (
    start: THREE.Vector3,
    end: THREE.Vector3,
    radius: number,
    target: THREE.BufferGeometry[]
  ) => {
    const geometry = new THREE.CylinderGeometry(radius * 0.82, radius, start.distanceTo(end), 6);
    alignBridgeGeometry(geometry, start, end);
    target.push(geometry);
  };

  for (let step = 0; step < bridgeSteps; step += 1) {
    const distance = bridge.startDistance + (step + 0.5) * bridgeSegmentLength;
    const height = bridge.heightAt(distance);
    for (const side of [-1, 1]) {
      addBridgeBox(
        0.32,
        0.9,
        bridgeSegmentLength + 0.12,
        distance,
        side * (bridge.halfWidth - 0.25),
        height + 0.8,
        bridgeSteelGeometries
      );
      addBridgeBox(
        0.12,
        0.12,
        bridgeSegmentLength + 0.12,
        distance,
        side * (bridge.halfWidth - 0.25),
        height + 1.34,
        side < 0 ? bridgeCyanGeometries : bridgeMagentaGeometries
      );
    }
    if (step > 6 && step < bridgeSteps - 6 && step % 7 === 0) {
      const supportHeight = height - 1;
      addBridgeBox(2.2, supportHeight, 2.2, distance, 0, supportHeight / 2, bridgeSteelGeometries);
    }
  }

  const pylonStations = [535, 675];
  const pylonOffset = bridge.halfWidth + 1.6;
  const pylonHeight = 48;
  pylonStations.forEach((distance, stationIndex) => {
    const deckHeight = bridge.heightAt(distance);
    for (const side of [-1, 1]) {
      addBridgeBox(
        2.8,
        pylonHeight,
        3.2,
        distance,
        side * pylonOffset,
        deckHeight + pylonHeight / 2,
        bridgeSteelGeometries
      );
      addBridgeBox(
        3.6,
        1.4,
        4.2,
        distance,
        side * (bridge.halfWidth - 0.7),
        deckHeight + 0.7,
        bridgeSteelGeometries
      );
      addBridgeBox(
        0.16,
        pylonHeight - 3,
        0.18,
        distance,
        side * (pylonOffset + 1.48),
        deckHeight + pylonHeight / 2,
        side < 0 ? bridgeCyanGeometries : bridgeMagentaGeometries
      );
    }

    addBridgeBox(
      pylonOffset * 2 + 3,
      2.8,
      3.4,
      distance,
      0,
      deckHeight + pylonHeight,
      bridgeSteelGeometries
    );
    addBridgeBox(
      pylonOffset * 2 + 2,
      1.8,
      2.8,
      distance,
      0,
      deckHeight + pylonHeight * 0.48,
      bridgeSteelGeometries
    );
    addBridgeBox(
      pylonOffset * 2 - 2,
      0.16,
      0.18,
      distance,
      0,
      deckHeight + pylonHeight - 0.12,
      stationIndex === 0 ? bridgeCyanGeometries : bridgeMagentaGeometries
    );

    const lowerLeft = bridgePoint(distance, -pylonOffset, deckHeight + 4);
    const lowerRight = bridgePoint(distance, pylonOffset, deckHeight + 4);
    const upperLeft = bridgePoint(distance, -pylonOffset, deckHeight + pylonHeight - 4);
    const upperRight = bridgePoint(distance, pylonOffset, deckHeight + pylonHeight - 4);
    addBridgeBeam(lowerLeft, upperRight, 1.3, 1.8, bridgeSteelGeometries);
    addBridgeBeam(lowerRight, upperLeft, 1.3, 1.8, bridgeSteelGeometries);

    for (const side of [-1, 1]) {
      const top = bridgePoint(distance, side * pylonOffset, deckHeight + pylonHeight - 5);
      [-72, -54, -36, -18, 18, 36, 54, 72].forEach((offset, cableIndex) => {
        const anchorDistance = distance + offset;
        const anchorHeight = bridge.heightAt(anchorDistance) + 1.2;
        const anchorLateral = side * (bridge.halfWidth - 0.8);
        const anchor = bridgePoint(anchorDistance, anchorLateral, anchorHeight);
        addBridgeCable(top, anchor, 0.11, bridgeCableGeometries);

        const neonTop = bridgePoint(
          distance,
          side * (pylonOffset + 0.2),
          deckHeight + pylonHeight - 5
        );
        const neonAnchor = bridgePoint(anchorDistance, anchorLateral + side * 0.16, anchorHeight);
        addBridgeCable(
          neonTop,
          neonAnchor,
          0.045,
          (cableIndex + stationIndex + (side > 0 ? 1 : 0)) % 2 === 0
            ? bridgeCyanGeometries
            : bridgeMagentaGeometries
        );
      });
    }
  });

  for (const side of [-1, 1]) {
    const firstTop = bridgePoint(pylonStations[0], side * pylonOffset, bridge.heightAt(pylonStations[0]) + pylonHeight - 1);
    const secondTop = bridgePoint(pylonStations[1], side * pylonOffset, bridge.heightAt(pylonStations[1]) + pylonHeight - 1);
    addBridgeBeam(firstTop, secondTop, 2.0, 2.4, bridgeSteelGeometries);
    const firstLight = bridgePoint(pylonStations[0], side * (pylonOffset + 0.25), bridge.heightAt(pylonStations[0]) + pylonHeight - 1.2);
    const secondLight = bridgePoint(pylonStations[1], side * (pylonOffset + 0.25), bridge.heightAt(pylonStations[1]) + pylonHeight - 1.2);
    addBridgeBeam(
      firstLight,
      secondLight,
      0.14,
      0.16,
      side < 0 ? bridgeCyanGeometries : bridgeMagentaGeometries
    );
  }

  const addMergedBridgeMesh = (
    geometries: THREE.BufferGeometry[],
    material: THREE.Material,
    castShadow: boolean
  ) => {
    if (geometries.length === 0) return;
    const merged = mergeGeometries(geometries, false);
    if (!merged) return;
    const mesh = new THREE.Mesh(merged, material);
    mesh.castShadow = castShadow;
    mesh.receiveShadow = true;
    bridgeGroup.add(mesh);
  };
  addMergedBridgeMesh(bridgeSteelGeometries, bridgeRailMaterial, true);
  addMergedBridgeMesh(bridgeCableGeometries, bridgeRailMaterial, false);
  addMergedBridgeMesh(bridgeCyanGeometries, bridgeCyanTrimMaterial, false);
  addMergedBridgeMesh(bridgeMagentaGeometries, bridgeMagentaTrimMaterial, false);
  scene.add(bridgeGroup);

  const mirrorDistance = 1200;
  const mirroredCity = cityGroup.clone(true);
  mirroredCity.name = 'NewCity_MirroredDistrict';
  mirroredCity.position.set(bridge.axisX * mirrorDistance, 0, bridge.axisZ * mirrorDistance);
  mirroredCity.rotation.y = Math.PI;
  scene.add(mirroredCity);
  collisionObstacles.push(...collisionObstacles.map(obstacle => ({
    x: bridge.axisX * mirrorDistance - obstacle.x,
    z: bridge.axisZ * mirrorDistance - obstacle.z,
    halfWidth: obstacle.halfWidth,
    halfDepth: obstacle.halfDepth,
    rotationY: obstacle.rotationY
  })));
  const sourceWalkableSurfaceCount = walkableSurfaces.length;
  const mirroredWalkableSurfaces = walkableSurfaces.map(surface => ({
    ...surface,
    x: bridge.axisX * mirrorDistance - surface.x,
    z: bridge.axisZ * mirrorDistance - surface.z,
    rotationY: surface.rotationY + Math.PI
  }));
  walkableSurfaces.push(...mirroredWalkableSurfaces);
  const mirroredMallElevators = mallElevators.map(elevator => {
    const sourceSurfaceIndex = walkableSurfaces
      .slice(0, sourceWalkableSurfaceCount)
      .indexOf(elevator.surface);
    const surface = mirroredWalkableSurfaces[sourceSurfaceIndex];
    const car = mirroredCity.getObjectByName(elevator.car.name);
    if (!surface || !(car instanceof THREE.Group)) {
      throw new Error(`Could not create mirrored mall elevator ${elevator.car.name}.`);
    }
    return {
      ...elevator,
      x: bridge.axisX * mirrorDistance - elevator.x,
      z: bridge.axisZ * mirrorDistance - elevator.z,
      car,
      currentStopIndex: elevator.currentStopIndex,
      targetStopIndex: elevator.currentStopIndex,
      pickupStopIndex: undefined,
      rideDestinationIndex: undefined,
      isCarryingPlayer: false,
      surface
    };
  });
  mallElevators.push(...mirroredMallElevators);

  const vehicleSpecs: Array<{
    label: string;
    color: number;
    profile: VehicleProfile;
    distance: number;
    side: number;
    angle: number;
  }> = [
    { label: 'Civic Sedan', color: 0x14b8a6, profile: 'sedan', distance: 29, side: -PARKING_LANE_OFFSET, angle: Math.PI / 4 },
    { label: 'Neon GT Sports Car', color: 0xd946ef, profile: 'sports', distance: 86, side: PARKING_LANE_OFFSET, angle: (3 * Math.PI) / 4 },
    { label: 'Foundry Semi', color: 0x64748b, profile: 'semi', distance: 150, side: PARKING_LANE_OFFSET, angle: (3 * Math.PI) / 4 },
    { label: 'Pulse Motorcycle', color: 0xf97316, profile: 'motorcycle', distance: 150, side: PARKING_LANE_OFFSET, angle: (5 * Math.PI) / 4 },
    { label: 'Can-Am Trail Runner', color: 0x84cc16, profile: 'canAm', distance: 150, side: PARKING_LANE_OFFSET, angle: (7 * Math.PI) / 4 }
  ];
  vehicleSpecs.forEach(spec => {
    const vehicle = createDriveableVehicle(spec.label, spec.color, spec.profile);
    const position = {
      x: Math.sin(spec.angle) * spec.distance + Math.cos(spec.angle) * spec.side,
      z: Math.cos(spec.angle) * spec.distance - Math.sin(spec.angle) * spec.side
    };
    const heading = spec.angle + Math.sign(spec.side) * 0.12;
    vehicle.group.position.set(position.x, AVENUE_ROAD_Y, position.z);
    vehicle.group.rotation.y = heading;

    const parkingLength = vehicle.length + 1.4;
    const acrossX = Math.cos(heading);
    const acrossZ = -Math.sin(heading);
    [-1, 1].forEach(side => {
      const bayLine = new THREE.Mesh(
        new THREE.BoxGeometry(0.10, 0.018, parkingLength),
        whitePaintMaterial
      );
      bayLine.position.set(
        position.x + acrossX * side * (PARKING_BAY_HALF_WIDTH - 0.08),
        AVENUE_ROAD_Y + 0.025,
        position.z + acrossZ * side * (PARKING_BAY_HALF_WIDTH - 0.08)
      );
      bayLine.rotation.y = heading;
      cityGroup.add(bayLine);
    });
    vehicle.group.userData.driveableVehicle = vehicle;
    vehicle.group.traverse((object: THREE.Object3D) => {
      if (object instanceof THREE.Mesh) {
        object.userData.driveableVehicle = vehicle;
      }
    });
    scene.add(vehicle.group);
    vehicles.push(vehicle);
  });

  // -----------------------------------------------------------------------
  // 8. CELESTIAL SKY SYSTEM
  // -----------------------------------------------------------------------
  const celestial = buildCelestialSystem(scene);

  const fogBankGroup = new THREE.Group();
  fogBankGroup.name = 'Volumetric_Fog_Banks';
  const fogTexture = createVolumetricFogTexture();
  const fogBanks: FogBankHandle[] = [];
  const fogColors = [0xc2cede, 0x9fafc9, 0xd1d4df];
  for (let i = 0; i < 12; i += 1) {
    const angle = (i / 12) * Math.PI * 2 + (Math.random() - 0.5) * 0.35;
    const distance = 75 + Math.random() * 105;
    const originX = Math.cos(angle) * distance;
    const originY = 1.2 + Math.random() * 3.5;
    const originZ = Math.sin(angle) * distance;
    const baseOpacity = 0.13 + Math.random() * 0.06;
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({
      map: fogTexture,
      color: fogColors[i % fogColors.length],
      transparent: true,
      opacity: baseOpacity,
      depthWrite: false,
      fog: true
    }));
    sprite.position.set(originX, originY, originZ);
    sprite.scale.set(88 + Math.random() * 56, 20 + Math.random() * 12, 1);
    sprite.visible = i < GRAPHICS_PRESETS[quality].fogBankCount;
    sprite.renderOrder = 1;
    fogBankGroup.add(sprite);
    fogBanks.push({
      sprite,
      originX,
      originY,
      originZ,
      driftX: 2 + Math.random() * 5,
      driftZ: 2 + Math.random() * 5,
      phase: Math.random() * Math.PI * 2,
      baseOpacity
    });
  }
  scene.add(fogBankGroup);

  const cloudGroup = new THREE.Group();
  cloudGroup.name = 'Dynamic_Sky_Clouds';
  const cloudTexture = createSkyCloudTexture();
  const clouds: FogBankHandle[] = [];
  const cloudColors = [0xaebed8, 0xc3cde0, 0x93a8c8];
  for (let i = 0; i < 10; i += 1) {
    const angle = (i / 10) * Math.PI * 2 + (Math.random() - 0.5) * 0.5;
    const distance = 600 + Math.random() * 300;
    const originX = Math.cos(angle) * distance;
    const originY = 105 + Math.random() * 55;
    const originZ = Math.sin(angle) * distance;
    const baseOpacity = 0.38 + Math.random() * 0.16;
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({
      map: cloudTexture,
      color: cloudColors[i % cloudColors.length],
      transparent: true,
      opacity: baseOpacity,
      depthWrite: false,
      fog: false
    }));
    sprite.position.set(originX, originY, originZ);
    sprite.scale.set(300 + Math.random() * 180, 72 + Math.random() * 36, 1);
    sprite.visible = i < GRAPHICS_PRESETS[quality].cloudCount;
    cloudGroup.add(sprite);
    clouds.push({
      sprite,
      originX,
      originY,
      originZ,
      driftX: 4 + Math.random() * 8,
      driftZ: 4 + Math.random() * 8,
      phase: Math.random() * Math.PI * 2,
      baseOpacity
    });
  }
  scene.add(cloudGroup);

  const weatherGroup = new THREE.Group();
  weatherGroup.name = 'Midwest_Weather_Particles';
  const rainCount = 900;
  const rainBasePositions = new Float32Array(rainCount * 3);
  const rainRenderPositions = new Float32Array(rainCount * 6);
  for (let drop = 0; drop < rainCount; drop += 1) {
    const index = drop * 3;
    rainBasePositions[index] = (Math.random() - 0.5) * 70;
    rainBasePositions[index + 1] = Math.random() * 42;
    rainBasePositions[index + 2] = (Math.random() - 0.5) * 70;
  }
  const rainGeometry = new THREE.BufferGeometry();
  rainGeometry.setAttribute('position', new THREE.BufferAttribute(rainRenderPositions, 3));
  rainGeometry.setDrawRange(0, 0);
  const rainDrops = new THREE.LineSegments(
    rainGeometry,
    new THREE.LineBasicMaterial({
      color: 0xc2dcf5,
      transparent: true,
      opacity: 0.62,
      depthWrite: false
    })
  );
  rainDrops.frustumCulled = false;
  rainDrops.visible = false;
  weatherGroup.add(rainDrops);

  const snowCount = 900;
  const snowBasePositions = new Float32Array(snowCount * 3);
  const snowRenderPositions = new Float32Array(snowCount * 3);
  for (let flake = 0; flake < snowCount; flake += 1) {
    const index = flake * 3;
    snowBasePositions[index] = (Math.random() - 0.5) * 70;
    snowBasePositions[index + 1] = Math.random() * 42;
    snowBasePositions[index + 2] = (Math.random() - 0.5) * 70;
    snowRenderPositions[index] = snowBasePositions[index];
    snowRenderPositions[index + 1] = snowBasePositions[index + 1];
    snowRenderPositions[index + 2] = snowBasePositions[index + 2];
  }
  const snowGeometry = new THREE.BufferGeometry();
  snowGeometry.setAttribute('position', new THREE.BufferAttribute(snowRenderPositions, 3));
  snowGeometry.setDrawRange(0, 0);
  const snowflakeCanvas = document.createElement('canvas');
  snowflakeCanvas.width = 64;
  snowflakeCanvas.height = 64;
  const snowflakeContext = snowflakeCanvas.getContext('2d');
  if (!snowflakeContext) throw new Error('Could not create the snow particle texture.');
  const snowflakeGlow = snowflakeContext.createRadialGradient(32, 32, 2, 32, 32, 31);
  snowflakeGlow.addColorStop(0, 'rgba(255,255,255,1)');
  snowflakeGlow.addColorStop(0.35, 'rgba(245,250,255,0.82)');
  snowflakeGlow.addColorStop(1, 'rgba(230,240,255,0)');
  snowflakeContext.fillStyle = snowflakeGlow;
  snowflakeContext.fillRect(0, 0, 64, 64);
  const snowflakeTexture = new THREE.CanvasTexture(snowflakeCanvas);
  snowflakeTexture.colorSpace = THREE.SRGBColorSpace;
  const snowFlakes = new THREE.Points(
    snowGeometry,
    new THREE.PointsMaterial({
      map: snowflakeTexture,
      color: 0xf2f7ff,
      size: 0.16,
      transparent: true,
      opacity: 0.82,
      depthWrite: false,
      sizeAttenuation: true
    })
  );
  snowFlakes.frustumCulled = false;
  snowFlakes.visible = false;
  weatherGroup.add(snowFlakes);
  const weatherParticleCount = quality === 'high' ? 800 : quality === 'medium' ? 360 : 100;
  rainGeometry.setDrawRange(0, weatherParticleCount * 2);
  snowGeometry.setDrawRange(0, weatherParticleCount);
  scene.add(weatherGroup);

  console.log('[NewCity] Synthwave city skyline, building jumbotrons, celestial moon & stars active!');

  return {
    gatGroup,
    holidayTreeGroup,
    holidayTreeLights,
    billboards,
    shootingStars: celestial.shootingStars,
    fogBankGroup,
    fogBanks,
    cloudGroup,
    clouds,
    weatherGroup,
    lastWeatherParticleUpdate: Number.NEGATIVE_INFINITY,
    starPoints: celestial.starPoints,
    sunGroup: celestial.sunGroup,
    nebulaGroup: celestial.nebulaGroup,
    moonGroup: celestial.moonGroup,
    beaconLights,
    streetSpotLights,
    streetLightLimit: GRAPHICS_PRESETS[quality].streetLightCount,
    lastStreetLightUpdate: Number.NEGATIVE_INFINITY,
    trafficSignals,
    buildingFacadeMaterial: bldgGlassMaterial,
    buildingCladdingMaterial: bldgCladdingMaterial,
    puddles,
    puddleMaterial,
    asphaltMaterial,
    deciduousCanopy,
    flowerInstances,
    rainDrops,
    rainBasePositions,
    snowFlakes,
    snowBasePositions,
    weatherParticleCount,
    vehicles,
    collisionObstacles,
    walkableSurfaces,
    mallElevators,
    galleryArtworkGroup,
    galleryInterior: {
      x: galleryWorldPosition.x,
      z: galleryWorldPosition.z,
      halfWidth: 12.5,
      halfDepth: 11.5,
      floorHeight: 0.36,
      entranceZ: galleryWorldPosition.z + 11.5
    },
    bridge
  };
}

// =========================================================================
// REAL-TIME ANIMATION LOOP (Shooting Stars, Jumbotrons, Celestial Sky)
// =========================================================================

export function applyCityGraphicsQuality(handles: CityAnimationHandles, quality: GraphicsQuality): void {
  const preset = GRAPHICS_PRESETS[quality];
  handles.puddles.count = preset.puddleCount;
  handles.streetLightLimit = preset.streetLightCount;
  handles.weatherParticleCount = quality === 'high' ? 800 : quality === 'medium' ? 360 : 100;
  handles.rainDrops.geometry.setDrawRange(0, handles.weatherParticleCount * 2);
  handles.snowFlakes.geometry.setDrawRange(0, handles.weatherParticleCount);
  handles.lastStreetLightUpdate = Number.NEGATIVE_INFINITY;
  handles.fogBanks.forEach((bank, index) => {
    bank.sprite.visible = index < preset.fogBankCount;
  });
  handles.clouds.forEach((cloud, index) => {
    cloud.sprite.visible = index < preset.cloudCount;
  });
}

export function updateCityAnimation(
  handles: CityAnimationHandles,
  elapsed: number,
  playerPos?: THREE.Vector3,
  frameDelta = 0.016,
  environment: MidwestEnvironment = getMidwestEnvironment()
): void {
  const delta = Math.min(frameDelta, 0.05);
  handles.mallElevators.forEach(elevator => {
    const targetY = elevator.stops[elevator.targetStopIndex];
    if (targetY === undefined) return;
    const nextY = THREE.MathUtils.damp(elevator.car.position.y, targetY, 1.8, delta);
    elevator.car.position.y = nextY;
    elevator.surface.height = nextY;
    if (elevator.isCarryingPlayer && playerPos) {
      playerPos.set(elevator.x, nextY, elevator.z);
    }

    if (Math.abs(targetY - nextY) > 0.06) return;
    elevator.car.position.y = targetY;
    elevator.surface.height = targetY;
    elevator.currentStopIndex = elevator.targetStopIndex;

    if (elevator.pickupStopIndex !== undefined) {
      elevator.targetStopIndex = elevator.rideDestinationIndex ?? elevator.targetStopIndex;
      elevator.pickupStopIndex = undefined;
      elevator.rideDestinationIndex = undefined;
      elevator.isCarryingPlayer = true;
      if (playerPos) playerPos.set(elevator.x, targetY, elevator.z);
    } else {
      elevator.isCarryingPlayer = false;
    }
  });
  const isNight = environment.daylight < 0.18;
  const lightsNeeded = isNight ||
    (environment.daylight < 0.42 && environment.cloudCover > 0.7);
  const isRain = environment.weather === 'rain' || environment.weather === 'thunderstorm';
  const isSnow = environment.weather === 'snow';
  const fogMultiplier =
    environment.weather === 'fog' ? 2.6 :
    environment.weather === 'snow' || environment.weather === 'thunderstorm' ? 1.7 :
    isRain ? 1.45 : 1;

  handles.holidayTreeGroup.visible = environment.holidaySeason;
  const treeLightFactor = 0.22 + (1 - environment.daylight) * 0.78;
  handles.holidayTreeLights.forEach(({ light, baseIntensity }) => {
    light.intensity = baseIntensity * treeLightFactor;
  });
  handles.buildingFacadeMaterial.emissiveIntensity =
    0.12 + Math.pow(1 - environment.daylight, 1.4) * 3.8;
  handles.buildingCladdingMaterial.emissiveIntensity =
    0.04 + (1 - environment.daylight) * 0.42 + environment.cloudCover * 0.08;
  if (handles.gatGroup) handles.gatGroup.visible = !environment.holidaySeason;
  handles.deciduousCanopy.visible = environment.season !== 'winter';
  handles.flowerInstances.forEach(instance => {
    instance.visible = environment.season !== 'winter';
  });
  const standingWater = isRain && environment.wetness > 0.2;
  handles.puddles.visible = standingWater;
  handles.puddleMaterial.opacity = standingWater ? 0.055 + environment.wetness * 0.17 : 0;
  handles.puddleMaterial.roughness = 0.86 - environment.wetness * 0.44;
  handles.puddleMaterial.clearcoat = 0.08 + environment.wetness * 0.32;
  handles.asphaltMaterial.roughness = 1 - environment.wetness * 0.3;
  if (handles.moonGroup) handles.moonGroup.visible = isNight;
  if (handles.sunGroup) handles.sunGroup.visible = environment.daylight > 0.14;
  if (handles.nebulaGroup) handles.nebulaGroup.visible = false;
  if (handles.starPoints) handles.starPoints.visible = isNight;

  const seasonKey = handles.deciduousCanopy.userData.currentSeason as string | undefined;
  if (seasonKey !== environment.season && handles.deciduousCanopy.instanceColor) {
    const leafPalette = (
      environment.season === 'autumn'
        ? [0xa64f2d, 0xc47637, 0xd09a45, 0x8e573b]
        : [0x39734b, 0x4b8550, 0x5b8f58, 0x36734e]
    ).map(color => new THREE.Color(color));
    for (let index = 0; index < handles.deciduousCanopy.count; index += 1) {
      handles.deciduousCanopy.setColorAt(
        index,
        leafPalette[(Math.floor(index / 7) + index) % leafPalette.length]
      );
    }
    handles.deciduousCanopy.instanceColor.needsUpdate = true;
    handles.deciduousCanopy.userData.currentSeason = environment.season;
  }

  handles.rainDrops.visible = isRain;
  handles.snowFlakes.visible = isSnow;
  (handles.rainDrops.material as THREE.LineBasicMaterial).opacity =
    environment.weather === 'thunderstorm' ? 0.78 : 0.58;
  (handles.snowFlakes.material as THREE.PointsMaterial).size =
    environment.temperatureC < -4 ? 0.34 : 0.26;

  if (playerPos) {
    handles.fogBankGroup.position.copy(playerPos);
    handles.cloudGroup.position.copy(playerPos);
    handles.weatherGroup.position.copy(playerPos);
    const sunAngle = ((environment.hour - 12) / 12) * Math.PI;
    const sunElevation = Math.sin(((environment.hour - 6) / 12) * Math.PI);
    if (handles.sunGroup) {
      handles.sunGroup.position.set(
        playerPos.x + Math.cos(sunAngle) * 1450,
        playerPos.y + Math.max(70, sunElevation * 1150),
        playerPos.z + Math.sin(sunAngle) * 1450
      );
      handles.sunGroup.lookAt(playerPos);
    }
    if (handles.moonGroup) {
      handles.moonGroup.position.set(
        playerPos.x - Math.cos(sunAngle) * 1350,
        playerPos.y + Math.max(90, -sunElevation * 1050),
        playerPos.z - Math.sin(sunAngle) * 1350
      );
      handles.moonGroup.lookAt(playerPos);
    }
    if (elapsed - handles.lastStreetLightUpdate >= 0.35) {
      const activeLights = new Set(
        handles.streetSpotLights
          .map(light => ({
            light,
            distanceSquared: light.position.distanceToSquared(playerPos)
          }))
          .sort((first, second) => first.distanceSquared - second.distanceSquared)
          .slice(0, handles.streetLightLimit)
          .map(({ light }) => light)
      );
      handles.streetSpotLights.forEach(light => {
        light.visible = lightsNeeded && activeLights.has(light);
      });
      handles.lastStreetLightUpdate = elapsed;
    } else if (!lightsNeeded) {
      handles.streetSpotLights.forEach(light => {
        light.visible = false;
      });
    }
  }
  if (elapsed - handles.lastWeatherParticleUpdate >= 0.05) {
    const rainPositions = handles.rainDrops.geometry.getAttribute('position') as THREE.BufferAttribute;
    const rainArray = rainPositions.array as Float32Array;
    const snowPositions = handles.snowFlakes.geometry.getAttribute('position') as THREE.BufferAttribute;
    const snowArray = snowPositions.array as Float32Array;
    for (let particle = 0; particle < handles.weatherParticleCount; particle += 1) {
      const base = particle * 3;
      const rain = particle * 6;
      const rainX = handles.rainBasePositions[base] + elapsed * 0.7;
      const rainY = ((handles.rainBasePositions[base + 1] - elapsed * 24) % 42 + 42) % 42;
      const rainZ = handles.rainBasePositions[base + 2] + elapsed * 0.3;
      rainArray[rain] = rainX;
      rainArray[rain + 1] = rainY;
      rainArray[rain + 2] = rainZ;
      rainArray[rain + 3] = rainX - 0.16;
      rainArray[rain + 4] = rainY + 0.9;
      rainArray[rain + 5] = rainZ - 0.08;

      snowArray[base] = handles.snowBasePositions[base] + Math.sin(elapsed * 0.45 + particle) * 0.9;
      snowArray[base + 1] =
        ((handles.snowBasePositions[base + 1] - elapsed * 1.5) % 42 + 42) % 42;
      snowArray[base + 2] = handles.snowBasePositions[base + 2] + Math.cos(elapsed * 0.38 + particle) * 0.8;
    }
    rainPositions.needsUpdate = true;
    snowPositions.needsUpdate = true;
    handles.lastWeatherParticleUpdate = elapsed;
  }
  handles.fogBanks.forEach(bank => {
    if (!bank.sprite.visible) return;
    const drift = elapsed * 0.025 + bank.phase;
    bank.sprite.position.set(
      bank.originX + Math.sin(drift) * bank.driftX,
      bank.originY,
      bank.originZ + Math.cos(drift * 0.8) * bank.driftZ
    );
    (bank.sprite.material as THREE.SpriteMaterial).opacity =
      Math.min(0.52, bank.baseOpacity * fogMultiplier) *
      (0.90 + Math.sin(elapsed * 0.12 + bank.phase) * 0.10);
  });
  handles.clouds.forEach(cloud => {
    if (!cloud.sprite.visible) return;
    const drift = elapsed * 0.008 + cloud.phase;
    cloud.sprite.position.set(
      cloud.originX + Math.sin(drift) * cloud.driftX,
      cloud.originY + Math.sin(drift * 0.45) * 2.5,
      cloud.originZ + Math.cos(drift * 0.8) * cloud.driftZ
    );
    (cloud.sprite.material as THREE.SpriteMaterial).opacity =
      cloud.baseOpacity * (0.35 + environment.cloudCover * 0.9) *
      (0.92 + Math.sin(elapsed * 0.08 + cloud.phase) * 0.08);
  });

  const setSignalPhase = (
    materials: [THREE.MeshStandardMaterial, THREE.MeshStandardMaterial, THREE.MeshStandardMaterial],
    activeIndex: number
  ) => {
    materials.forEach((material, index) => {
      material.emissiveIntensity = index === activeIndex ? 3.2 : 0.025;
    });
  };
  const signalPhase = elapsed % 40;
  setSignalPhase(handles.trafficSignals.uAxis, signalPhase < 16 ? 2 : signalPhase < 19 ? 1 : 0);
  setSignalPhase(
    handles.trafficSignals.vAxis,
    signalPhase >= 20 && signalPhase < 36 ? 2 : signalPhase >= 36 && signalPhase < 39 ? 1 : 0
  );

  // 1. Update Building Jumbotrons
  if (handles.billboards && handles.billboards.length > 0) {
    for (let i = 0; i < handles.billboards.length; i++) {
      handles.billboards[i].update(elapsed, delta);
    }
  }

  // 2. Update Dynamic Shooting Stars (Meteors)
  if (handles.shootingStars) {
    for (let i = 0; i < handles.shootingStars.length; i++) {
      const star = handles.shootingStars[i];
      if (!isNight) {
        star.active = false;
        star.line.visible = false;
        continue;
      }
      if (!star.active) {
        if (elapsed > star.nextTriggerTime) {
          star.active = true;
          star.line.visible = true;
          star.progress = 0;
          const sAngle = Math.random() * Math.PI * 2;
          const sRadius = 1400 + Math.random() * 800;
          const startX = Math.cos(sAngle) * sRadius;
          const startY = 800 + Math.random() * 600;
          const startZ = Math.sin(sAngle) * sRadius;
          star.startPos.set(startX, startY, startZ);

          star.dir.set(
            -0.6 + (Math.random() - 0.5) * 0.4,
            -0.45 - Math.random() * 0.35,
            -0.6 + (Math.random() - 0.5) * 0.4
          ).normalize();
          star.speed = 1400 + Math.random() * 800;
        }
      } else {
        star.progress += delta * star.speed;
        const head = star.startPos.clone().addScaledVector(star.dir, star.progress);
        const tail = star.startPos.clone().addScaledVector(star.dir, Math.max(0, star.progress - star.length));

        const posAttr = star.line.geometry.attributes.position as THREE.BufferAttribute;
        const arr = posAttr.array as Float32Array;
        arr[0] = head.x; arr[1] = head.y; arr[2] = head.z;
        arr[3] = tail.x; arr[4] = tail.y; arr[5] = tail.z;
        posAttr.needsUpdate = true;

        const mat = star.line.material as THREE.LineBasicMaterial;
        mat.opacity = Math.sin((star.progress / (star.length * 3.5)) * Math.PI);

        if (star.progress > star.length * 3.5 || head.y < 100) {
          star.active = false;
          mat.opacity = 0;
          star.nextTriggerTime = elapsed + 1.2 + Math.random() * 4.0;
        }
      }
    }
  }

  // 3. Update Cosmic Galaxy Nebula & Celestial Twinkle
  if (handles.nebulaGroup) {
    handles.nebulaGroup.rotation.y = elapsed * 0.004;
  }

  if (handles.starPoints) {
    const starMat = handles.starPoints.material as THREE.PointsMaterial;
    starMat.size = 24 + Math.sin(elapsed * 2.2) * 5;
  }

  // 4. Flashing Aviation Beacon Lights on Skyscraper Spires
  if (handles.beaconLights && handles.beaconLights.length > 0) {
    const flash = (Math.sin(elapsed * 3.5) > 0.3) ? 1 : 0;
    for (let b = 0; b < handles.beaconLights.length; b++) {
      handles.beaconLights[b].visible = isNight;
      const bmat = handles.beaconLights[b].material as THREE.MeshBasicMaterial;
      bmat.color.setHex(flash ? 0xff0044 : 0x220008);
    }
  }

  // 5. Pulse "The GAT" Monument Energy Aura
  if (handles.gatGroup) {
    const crest = handles.gatGroup.getObjectByName('TheGAT_Crest');
    if (crest) {
      crest.rotation.y = elapsed * 0.8;
    }
  }
}
