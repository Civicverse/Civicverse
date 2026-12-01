export type GraphicsQuality = 'low' | 'medium' | 'high';

export interface GraphicsPreset {
  label: string;
  description: string;
  maxPixelRatio: number;
  minPixelRatio: number;
  shadows: boolean;
  shadowMapSize: number;
  antiAliasing: boolean;
  bloom: boolean;
  fogDensity: number;
  fogBankCount: number;
  cloudCount: number;
  puddleCount: number;
  streetLightCount: number;
}

const STORAGE_KEY = 'civicverse.graphics-quality.v1';

export const GRAPHICS_PRESETS: Record<GraphicsQuality, GraphicsPreset> = {
  low: {
    label: 'Low',
    description: 'Battery saver · lowest render cost',
    maxPixelRatio: 0.75,
    minPixelRatio: 0.55,
    shadows: false,
    shadowMapSize: 512,
    antiAliasing: false,
    bloom: false,
    fogDensity: 0.0003,
    fogBankCount: 0,
    cloudCount: 3,
    puddleCount: 24,
    streetLightCount: 2
  },
  medium: {
    label: 'Medium',
    description: '60 FPS focus · recommended for handhelds',
    maxPixelRatio: 0.9,
    minPixelRatio: 0.6,
    shadows: false,
    shadowMapSize: 512,
    antiAliasing: false,
    bloom: false,
    fogDensity: 0.00042,
    fogBankCount: 2,
    cloudCount: 6,
    puddleCount: 56,
    streetLightCount: 4
  },
  high: {
    label: 'High',
    description: 'Enhanced lighting and atmosphere',
    maxPixelRatio: 1.25,
    minPixelRatio: 0.8,
    shadows: true,
    shadowMapSize: 1024,
    antiAliasing: true,
    bloom: true,
    fogDensity: 0.00058,
    fogBankCount: 4,
    cloudCount: 10,
    puddleCount: 100,
    streetLightCount: 8
  }
};

export function getGraphicsQuality(): GraphicsQuality {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved === 'low' || saved === 'medium' || saved === 'high') return saved;
  } catch {}
  return 'medium';
}

export function saveGraphicsQuality(quality: GraphicsQuality): void {
  try {
    localStorage.setItem(STORAGE_KEY, quality);
  } catch {}
  window.dispatchEvent(new CustomEvent<GraphicsQuality>('civicverse:graphics-quality-change', { detail: quality }));
}
