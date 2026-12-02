import React, { useState } from 'react';
import { useGameStore, CharacterConfig } from '../store/gameStore';
import { useNavigate } from 'react-router-dom';
import { NeonText, AnimatedButton } from '../components';
import { CharacterViewer } from '../components/3d/CharacterViewer';
import { ArrowLeft, Save, RefreshCw, Shirt, Footprints } from 'lucide-react';
import { getCharacterSpecies, type CharacterSpecies } from '../lib/characterSpecies';
import {
  getAvatarBackdropStorageKey,
  prepareLocalAvatarBackdrop,
  removeLocalAvatarBackdrop,
  saveLocalAvatarBackdrop
} from '../lib/localAvatarBackdrop';

const DEFAULT_PIERCINGS: NonNullable<CharacterConfig['piercings']> = {
  septum: false,
  snakebites: false,
  monroe: false,
  ears: false
};

const DEFAULT_CHARACTER_CONFIG: CharacterConfig = {
  skinColor: '#e0ac69',
  hairColor: '#4a3b2a',
  shirtColor: '#344454',
  pantsColor: '#4a5050',
  shoesColor: '#1c2026',
  hairStyle: 'short',
  accessory: 'none',
  piercings: DEFAULT_PIERCINGS,
  bodyType: 'athletic',
  presentation: 'masculine',
  species: 'male',
  outfit: 'armor'
};

const SPECIES_OPTIONS: { id: CharacterSpecies; label: string }[] = [
  { id: 'male', label: 'Male' },
  { id: 'female', label: 'Female' },
  { id: 'robot', label: 'Robot' },
  { id: 'alien', label: 'Alien' },
  { id: 'skeleton', label: 'Skeleton' }
];

const PIERCING_OPTIONS = [
  { id: 'septum', label: 'Septum' },
  { id: 'snakebites', label: 'Snakebites' },
  { id: 'monroe', label: 'Monroe' },
  { id: 'ears', label: 'Ears' }
] as const;

const WARDROBE_TABS = ['body', 'outfit', 'style'] as const;

export function CharacterCreatorPage() {
  const navigate = useNavigate();
  const { user, updateCharacter } = useGameStore();
  const backdropStorageKey = getAvatarBackdropStorageKey(user?.civicId || 'guest');
  const [saving, setSaving] = useState(false);
  const [backdropBusy, setBackdropBusy] = useState(false);
  const [backdropMessage, setBackdropMessage] = useState('');

  const [config, setConfig] = useState<CharacterConfig>(() => {
    const saved = user?.character;
    const species = getCharacterSpecies(saved);
    return {
      ...DEFAULT_CHARACTER_CONFIG,
      ...saved,
      piercings: {
        septum: saved?.piercings?.septum ?? false,
        snakebites: saved?.piercings?.snakebites ?? false,
        monroe: saved?.piercings?.monroe ?? false,
        ears: saved?.piercings?.ears ?? false
      },
      species,
      presentation: species === 'female' ? 'feminine' : 'masculine',
      outfit: saved?.outfit === 'robot' ? 'cyberpunk' : saved?.outfit || 'armor'
    };
  });
  const selectedSpecies = getCharacterSpecies(config);

  const [activeTab, setActiveTab] = useState<typeof WARDROBE_TABS[number]>('body');
  const updateConfig = (changes: Partial<CharacterConfig>) => {
    setConfig(current => ({ ...current, ...changes }));
  };
  const togglePiercing = (piercing: typeof PIERCING_OPTIONS[number]['id']) => {
    setConfig(current => {
      const currentPiercings = current.piercings ?? DEFAULT_PIERCINGS;
      const nextPiercings = {
        septum: currentPiercings.septum,
        snakebites: currentPiercings.snakebites,
        monroe: currentPiercings.monroe,
        ears: currentPiercings.ears
      };
      nextPiercings[piercing] = !currentPiercings[piercing];
      return { ...current, piercings: nextPiercings };
    });
  };

  const handleBackdropFile = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = '';
    if (!file) return;

    setBackdropBusy(true);
    setBackdropMessage('');
    try {
      const playableFile = await prepareLocalAvatarBackdrop(file);
      await saveLocalAvatarBackdrop(playableFile, backdropStorageKey);
      setBackdropMessage(
        playableFile.type === 'image/gif'
          ? 'Animated background saved locally for this account in Wardrobe and Vault.'
          : 'Video converted for this browser and saved locally for this account in Wardrobe and Vault.'
      );
    } catch (error) {
      setBackdropMessage(error instanceof Error ? error.message : 'Could not save the local background.');
    } finally {
      setBackdropBusy(false);
    }
  };

  const handleRemoveBackdrop = async () => {
    setBackdropBusy(true);
    setBackdropMessage('');
    try {
      await removeLocalAvatarBackdrop(backdropStorageKey);
      setBackdropMessage('Local background removed.');
    } catch (error) {
      setBackdropMessage(error instanceof Error ? error.message : 'Could not remove the local background.');
    } finally {
      setBackdropBusy(false);
    }
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      await updateCharacter(config);
      const confirm = window.confirm("Mint this avatar configuration to your local identity vault?");
      if (confirm) {
         navigate('/vault');
      }    } catch (e: any) {
      alert("Save failed: " + e.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="relative min-h-screen bg-black text-white flex flex-col md:flex-row">
      {/* 3D Viewport - Takes full screen on mobile, 60% on desktop */}
      <div className="relative w-full md:w-3/5 h-[50vh] md:h-screen bg-gradient-to-br from-dark-900 via-dark-800 to-black overflow-hidden">
        
        {/* The new High-Fidelity Character Renderer */}
        <CharacterViewer
          config={config}
          className="w-full h-full"
          animate={true}
          scale={1.9}
          withLocalBackdrop
          backdropStorageKey={backdropStorageKey}
          onLocalBackdropError={setBackdropMessage}
        />
        
        {/* View Controls */}
        <div className="absolute bottom-4 left-4 flex gap-2 z-10">
            <button 
                onClick={() => updateConfig({
                        skinColor: `#${Math.floor(Math.random() * 16777216).toString(16).padStart(6, '0')}`,
                        shirtColor: `#${Math.floor(Math.random() * 16777216).toString(16).padStart(6, '0')}`
                    })}
                className="p-2 rounded-full border border-gray-600 bg-black/50 backdrop-blur-sm hover:border-neon-pink transition-all"
            >
                <RefreshCw className="w-6 h-6 text-neon-pink" />
            </button>
        </div>

        <div className="absolute top-4 left-4 z-10">
            <button onClick={() => navigate(-1)} className="flex items-center gap-2 text-gray-400 hover:text-white transition">
                <ArrowLeft className="w-5 h-5" /> Back
            </button>
        </div>
      </div>

      {/* Customization Panel */}
      <div className="w-full md:w-2/5 h-[50vh] md:h-screen overflow-y-auto bg-dark-900 border-l border-neon-cyan/20 p-6">
        <div className="mb-6">
            <NeonText size="3xl" accent className="mb-2">Avatar Studio</NeonText>
            <p className="text-gray-400 text-sm">Design your sovereign digital identity.</p>
        </div>

        <section className="mb-6 rounded-lg border border-neon-cyan/20 bg-dark-800/70 p-4">
            <h2 className="text-sm font-bold text-white">Avatar Background</h2>
            <p className="mt-1 text-xs text-gray-400">
                Upload an animated GIF, MP4, or WebM to use behind your avatar. It is saved locally in this LIFE LAB browser and is not shared online.
            </p>
            <div className="mt-3 flex flex-wrap items-center gap-2">
                <label className={`cursor-pointer rounded-lg border border-neon-cyan/50 px-3 py-2 text-xs font-bold text-neon-cyan hover:bg-neon-cyan/10 ${backdropBusy ? 'pointer-events-none opacity-50' : ''}`}>
                    Upload background
                    <input
                        type="file"
                        accept="image/gif,video/mp4,video/webm,.gif,.mp4,.webm"
                        onChange={handleBackdropFile}
                        disabled={backdropBusy}
                        className="sr-only"
                        aria-label="Upload an animated GIF, MP4, or WebM avatar background"
                    />
                </label>
                <button
                    type="button"
                    onClick={() => void handleRemoveBackdrop()}
                    disabled={backdropBusy}
                    className="rounded-lg border border-gray-700 px-3 py-2 text-xs text-gray-300 hover:bg-white/5 disabled:opacity-50"
                >
                    Use default background
                </button>
            </div>
            {backdropMessage && <p role="status" className="mt-2 text-xs text-gray-300">{backdropMessage}</p>}
        </section>

        {/* Tabs */}
        <div className="flex gap-2 mb-6 border-b border-gray-800 pb-2">
            {WARDROBE_TABS.map((tab) => (
                <button
                    key={tab}
                    onClick={() => setActiveTab(tab)}
                    className={`px-4 py-2 rounded-lg text-sm font-bold capitalize transition-all ${
                        activeTab === tab 
                        ? 'bg-neon-cyan/20 text-neon-cyan border border-neon-cyan/50' 
                        : 'text-gray-500 hover:text-gray-300'
                    }`}
                >
                    {tab}
                </button>
            ))}
        </div>

        <div className="space-y-6">
            {activeTab === 'body' && (
                <div className="space-y-6 animate-slide-up">
                    <div>
                        <label className="block text-gray-400 text-sm mb-3">Character Type</label>
                        <div className="grid grid-cols-2 gap-3">
                            {SPECIES_OPTIONS.map((option) => (
                                <button
                                    key={option.id}
                                    type="button"
                                    aria-pressed={selectedSpecies === option.id}
                                    onClick={() => setConfig(current => ({
                                        ...current,
                                        species: option.id,
                                        presentation: option.id === 'female' ? 'feminine' : 'masculine',
                                        skinColor: option.id === 'alien'
                                            ? '#78b86b'
                                            : option.id === 'skeleton'
                                                ? '#e7dcc5'
                                                : option.id === 'robot'
                                                    ? '#64d6ee'
                                                    : option.id === 'female'
                                                        ? '#f1c7a6'
                                                        : '#e0ac69',
                                        outfit: option.id === 'robot'
                                            ? current.outfit === 'robot' ? 'cyberpunk' : current.outfit
                                            : current.outfit === 'robot' ? 'armor' : current.outfit
                                    }))}
                                    className={`rounded-lg border p-3 text-left transition-all ${
                                        selectedSpecies === option.id
                                            ? 'border-neon-cyan bg-neon-cyan/10 text-neon-cyan'
                                            : 'border-gray-700 bg-dark-800 text-gray-300 hover:border-neon-cyan/50'
                                    }`}
                                >
                                    <span className="block text-sm font-bold">{option.label}</span>
                                </button>
                            ))}
                        </div>
                    </div>
                    <div>
                        <label className="block text-gray-400 text-sm mb-3">
                            {selectedSpecies === 'skeleton' ? 'Bone Tone' : selectedSpecies === 'robot' ? 'Body Color' : 'Skin Tone'}
                        </label>
                        <div className="flex gap-3 flex-wrap">
                            {['#f8d9c6', '#e0ac69', '#8d5524', '#523422', '#281e18', '#7b9c73', '#6a7b9c'].map(color => (
                                <button
                                    key={color}
                                    type="button"
                                    aria-pressed={config.skinColor === color}
                                    onClick={() => updateConfig({ skinColor: color })}
                                    className={`w-10 h-10 rounded-full border-2 transition-transform hover:scale-110 ${config.skinColor === color ? 'border-neon-cyan ring-2 ring-neon-cyan/30' : 'border-transparent'}`}
                                    style={{ backgroundColor: color }}
                                />
                            ))}
                        </div>
                    </div>

                    <div>
                        <label className="block text-gray-400 text-sm mb-3">Body Type</label>
                        <div className="grid grid-cols-3 gap-3">
                            {(['slim', 'athletic', 'heavy'] as const).map((type) => (
                                <button
                                    key={type}
                                    type="button"
                                    aria-pressed={config.bodyType === type}
                                    onClick={() => updateConfig({ bodyType: type })}
                                    className={`p-3 rounded-lg border text-sm font-medium capitalize transition-all ${
                                        config.bodyType === type 
                                        ? 'border-neon-cyan bg-neon-cyan/10 text-neon-cyan' 
                                        : 'border-gray-700 bg-dark-800 text-gray-400'
                                    }`}
                                >
                                    {type}
                                </button>
                            ))}
                        </div>
                    </div>
                </div>
            )}

            {activeTab === 'style' && (
                <div className="space-y-6 animate-slide-up">
                    <div>
                        <label className="block text-gray-400 text-sm mb-3">Hair Style</label>
                        <div className="grid grid-cols-2 gap-3">
                            {(['short', 'long', 'mohawk', 'bald', 'ponytail', 'curly', 'braids'] as const).map((style) => (
                                <button
                                    key={style}
                                    type="button"
                                    aria-pressed={config.hairStyle === style}
                                    onClick={() => updateConfig({ hairStyle: style })}
                                    className={`p-3 rounded-lg border text-sm font-medium capitalize transition-all ${
                                        config.hairStyle === style 
                                        ? 'border-neon-purple bg-neon-purple/10 text-neon-purple' 
                                        : 'border-gray-700 bg-dark-800 text-gray-400'
                                    }`}
                                >
                                    {style}
                                </button>
                            ))}
                        </div>
                    </div>
                    <div>
                        <label className="block text-gray-400 text-sm mb-3">Hair Color</label>
                        <input 
                            type="color" 
                            value={config.hairColor}
                            onChange={(e) => updateConfig({ hairColor: e.target.value })}
                            className="w-full h-10 rounded-lg cursor-pointer bg-dark-800 border border-gray-700"
                        />
                    </div>
                    <div>
                        <label className="block text-gray-400 text-sm mb-3">Accessories</label>
                        <div className="grid grid-cols-2 gap-3">
                            {(['none', 'glasses', 'headband', 'mask'] as const).map((acc) => (
                                <button
                                    key={acc}
                                    type="button"
                                    aria-pressed={config.accessory === acc}
                                    onClick={() => updateConfig({ accessory: acc })}
                                    className={`p-3 rounded-lg border text-sm font-medium capitalize transition-all ${
                                        config.accessory === acc 
                                        ? 'border-neon-pink bg-neon-pink/10 text-neon-pink' 
                                        : 'border-gray-700 bg-dark-800 text-gray-400'
                                    }`}
                                >
                                    {acc}
                                </button>
                            ))}
                        </div>
                    </div>
                    <div>
                        <label className="block text-gray-400 text-sm mb-3">Facial &amp; Ear Piercings (select all that apply)</label>
                        <div className="grid grid-cols-2 gap-3">
                            {PIERCING_OPTIONS.map(({ id, label }) => (
                                <button
                                    key={id}
                                    type="button"
                                    aria-pressed={Boolean(config.piercings?.[id])}
                                    onClick={() => togglePiercing(id)}
                                    className={`p-3 rounded-lg border text-sm font-medium transition-all ${
                                        config.piercings?.[id]
                                            ? 'border-neon-pink bg-neon-pink/10 text-neon-pink'
                                            : 'border-gray-700 bg-dark-800 text-gray-400'
                                    }`}
                                >
                                    {label}
                                </button>
                            ))}
                        </div>
                    </div>
                </div>
            )}

            {activeTab === 'outfit' && (
                <div className="space-y-6 animate-slide-up">
                    <div>
                        <label className="block text-gray-400 text-sm mb-3">Wardrobe Style</label>
                        <div className="grid grid-cols-2 gap-3">
                            {(['casual', 'streetwear', 'formal', 'armor', 'cyberpunk', 'explorer', 'ceremonial'] as const).map((outfit) => (
                                <button
                                    key={outfit}
                                    type="button"
                                    aria-pressed={config.outfit === outfit}
                                    onClick={() => updateConfig({ outfit })}
                                    className={`p-3 rounded-lg border text-sm font-medium capitalize transition-all ${config.outfit === outfit ? 'border-neon-cyan bg-neon-cyan/10 text-neon-cyan' : 'border-gray-700 bg-dark-800 text-gray-400'}`}>
                                    {outfit}
                                </button>
                            ))}
                        </div>
                    </div>
                    <div>
                        <label className="block text-gray-400 text-sm mb-3 flex items-center gap-2">
                            <Shirt className="w-4 h-4" /> Shirt Color
                        </label>
                        <input 
                            type="color" 
                            value={config.shirtColor}
                            onChange={(e) => updateConfig({ shirtColor: e.target.value })}
                            className="w-full h-10 rounded-lg cursor-pointer bg-dark-800 border border-gray-700"
                        />
                    </div>
                    <div>
                        <label className="block text-gray-400 text-sm mb-3 flex items-center gap-2">
                            <Footprints className="w-4 h-4" /> Pants Color
                        </label>
                        <input 
                            type="color" 
                            value={config.pantsColor}
                            onChange={(e) => updateConfig({ pantsColor: e.target.value })}
                            className="w-full h-10 rounded-lg cursor-pointer bg-dark-800 border border-gray-700"
                        />
                    </div>
                    <div>
                        <label className="block text-gray-400 text-sm mb-3">Shoes Color</label>
                        <input 
                            type="color" 
                            value={config.shoesColor}
                            onChange={(e) => updateConfig({ shoesColor: e.target.value })}
                            className="w-full h-10 rounded-lg cursor-pointer bg-dark-800 border border-gray-700"
                        />
                    </div>
                </div>
            )}
        </div>

        <div className="mt-8 pt-6 border-t border-gray-800">
            <AnimatedButton 
                variant="primary" 
                size="lg" 
                className="w-full flex justify-center items-center gap-2"
                onClick={handleSave}
                disabled={saving}
            >
                {saving ? <RefreshCw className="w-5 h-5 animate-spin" /> : <Save className="w-5 h-5" />}
                {saving ? 'Encrypting...' : 'Save & Mint Avatar to Vault'}
            </AnimatedButton>
            <button 
                onClick={async () => {
                  setSaving(true);
                  try {
                    await updateCharacter(config);
                    navigate('/foyer');
                  } catch (e: any) {
                    alert(e.message || 'Failed to update avatar');
                  } finally {
                    setSaving(false);
                  }
                }}
                disabled={saving}
                className="w-full mt-3 py-3 bg-cyan-300 hover:bg-cyan-200 rounded-xl text-xs font-black uppercase tracking-wider text-slate-950 flex items-center justify-center gap-2 shadow-[0_4px_16px_rgba(34,211,238,0.18)] transition-all"
            >
                <span>🚀</span>
                <span>Enter Gathering Grounds with this Outfit</span>
            </button>
            <p className="text-center text-xs text-gray-400 mt-4">
                This sovereign 3D avatar is bound to your CivicID and synchronized into multiplayer lobbies.
            </p>
        </div>
      </div>
    </div>
  );
}
