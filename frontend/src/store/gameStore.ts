import { create } from 'zustand';
import { secureStorage } from '../lib/secureStorage';
import type { CharacterSpecies } from '../lib/characterSpecies';

const loadCivicIdentity = async () => (await import('../lib/civicIdentity')).default;
const loadCivicWallet = async () => (await import('../lib/civicWallet')).default;

export interface CharacterConfig {
  skinColor: string;
  hairColor: string;
  shirtColor: string;
  pantsColor: string;
  shoesColor: string;
  hairStyle: 'short' | 'long' | 'mohawk' | 'bald' | 'ponytail' | 'curly' | 'braids';
  accessory: 'none' | 'glasses' | 'headband' | 'mask';
  piercings?: {
    septum: boolean;
    snakebites: boolean;
    monroe: boolean;
    ears: boolean;
  };
  bodyType: 'slim' | 'athletic' | 'heavy';
  species?: CharacterSpecies;
  presentation?: 'masculine' | 'feminine';
  outfit?: 'streetwear' | 'armor' | 'formal' | 'casual' | 'cyberpunk' | 'explorer' | 'ceremonial' | 'robot';
}

export interface CivicUser {
  civicId: string;
  username: string;
  avatar: string;
  trustScore: number;
  level: number;
  verificationLevel: number; // 1 = Basic, 2 = Verified (Purple Check)
  attestationCount: number; // 0-3
  character: CharacterConfig;
  stats?: {
    environmental?: number;
    civic?: number;
    social?: number;
    educational?: number;
    logistics?: number;
    empathy?: number;
    kills?: number;
    deaths?: number;
  };
}

export interface Wallet {
  address: string;
  balance: number;
  pendingBalance: number;
  currency: string;
}

export interface Mission {
  id: string;
  title: string;
  description: string;
  category: 'civic' | 'environmental' | 'social' | 'educational';
  reward: number;
  difficulty: 'easy' | 'medium' | 'hard';
  status: 'available' | 'in-progress' | 'completed';
  location?: string;
  dueDate?: string;
  image?: string;
}

export interface MiningFacility {
  id: string;
  name: string;
  solarPower: number;
  active: boolean;
  cryptoType: 'BTC' | 'ETH' | 'Monero' | 'Kaspa' | 'CIVIC';
  outputPerSecond: number;
  totalMined: number;
  location: string;
  hashRate?: number; // Hashes per second
  treasuryContribution?: number; // CIVIC value contributed to treasury
}

export interface Job {
  id: string;
  title: string;
  description: string;
  location: string;
  reward: number;
  difficulty: 'easy' | 'medium' | 'hard';
  category: string;
  videoUrl?: string; // Placeholder for instruction video
  verificationTasks?: string[]; // Tasks to verify completion
  status: 'available' | 'in-progress' | 'completed';
  estimatedTime: number; // in minutes
}

export interface GameState {
  isAuthenticated: boolean;
  user: CivicUser | null;
  wallet: Wallet | null;
  multiChainAddresses: Record<string, string> | null; // BTC, ETH, KASPA, MONERO addresses
  treasuryBalance?: number;
  missions: Mission[];
  currentMission: Mission | null;
  demoMode: boolean;
  loading: boolean;
  isInitialized: boolean;
  tempMnemonic: string | null;
  tosAccepted: boolean;
  hasIdentity: boolean;

  // Auth
  initialize: () => Promise<void>;
  setTosAccepted: (accepted: boolean) => void;
  login: (civicId: string, password: string) => Promise<void>;
  signup: (username: string, civicId: string, password: string, mnemonic?: string) => Promise<void>;
  setAuthenticated: (authenticated: boolean) => void;
  logout: () => void;
  updateCharacter: (config: CharacterConfig) => Promise<void>;

  // User
  updateUser: (user: Partial<CivicUser>) => void;

  // Wallet
  updateWallet: (wallet: Partial<Wallet>) => void;
  sendCrypto: (to: string, amount: number) => Promise<void>;
  syncBalances: () => Promise<void>;

  // Missions
  setMissions: (missions: Mission[]) => void;
  acceptMission: (missionId: string) => void;
  completeMission: (missionId: string, proof: string) => void;
  setCurrentMission: (mission: Mission | null) => void;
  // Economy
  applyMicrotax: (amount: number) => { net: number; tax: number };
  marketplaceBuy: (sellerAddress: string, price: number) => Promise<void>;
  payoutGambling: (recipientAddress: string, grossAmount: number) => Promise<void>;
  // Marketplace history & seller registry (demo simulation)
  marketplaceHistory?: { id: string; itemId?: string; buyer?: string; seller?: string; price: number; timestamp: number }[];
  sellers?: Record<string, number>;
  creditSeller?: (sellerAddress: string, amount: number) => void;
  // Treasury governance
  proposals?: { id: string; title: string; amount: number; votesFor: number; votesAgainst: number; proposer: string; executed: boolean }[];
  createProposal?: (title: string, amount: number) => void;
  voteProposal?: (proposalId: string, support: boolean) => void;
  distributeUBI?: (amount: number) => Promise<void>;
  processMicrotransaction?: (amount: number, recipient?: string, memo?: string) => Promise<{ grossAmount: number; taxAmount: number; netAmount: number }>;
  // Mining
  miningFacilities?: MiningFacility[];
  totalCryptoMined?: Record<string, number>;
  miningActive?: boolean;
  startMining?: () => void;
  stopMining?: () => void;
  simulateMining?: () => void;
  totalMiningHashRate?: number;
  totalTreasuryFromMining?: number;
  // Job Board
  jobs?: Job[];
  selectedJob?: Job | null;
  currentJobStatus?: 'available' | 'accepting' | 'dispatched' | 'verifying' | 'completed';
  currentJobProgress?: number; // 0-100
  selectJob?: (jobId: string) => void;
  acceptJob?: (jobId: string) => void;
  verifyJobCompletion?: (jobId: string, verificationResult: boolean) => void;
  completeJob?: (jobId: string) => Promise<void>;
}

export const useGameStore = create<GameState>((set, get) => ({
  isAuthenticated: false,
  hasIdentity: false,
  user: null,
  wallet: null,
  multiChainAddresses: null,
  currentMission: null,
  missions: [
    {
      id: 'm1',
      title: 'Decentralized Air Quality Sampling',
      description: 'Record particulate matter metrics at your local intersection using a community sensor.',
      category: 'environmental',
      reward: 45,
      difficulty: 'easy',
      status: 'available',
      location: 'Sector 4 Air Quality Node'
    },
    {
      id: 'm2',
      title: 'Community Food Forest Stewardship',
      description: 'Assist with rainwater catchment system maintenance and plant bed weeding.',
      category: 'environmental',
      reward: 60,
      difficulty: 'medium',
      status: 'available',
      location: 'Green District Urban Farm'
    },
    {
      id: 'm3',
      title: 'Open Source Mesh Relay Setup',
      description: 'Host and verify a solar-powered off-grid communication node on your rooftop.',
      category: 'civic',
      reward: 120,
      difficulty: 'hard',
      status: 'available',
      location: 'Downtown Mesh Gateway'
    },
    {
      id: 'm4',
      title: 'Decentralized Civic Literacy Workshop',
      description: 'Host a 30-minute peer onboarding session teaching self-custody and DID cryptography.',
      category: 'educational',
      reward: 75,
      difficulty: 'medium',
      status: 'available',
      location: 'Civic Commons Library'
    }
  ],
  demoMode: false,
  loading: true,
  isInitialized: false,
  tempMnemonic: null,
  tosAccepted: false,
  marketplaceHistory: [],
  sellers: {},
  proposals: [],
  miningActive: false,
  totalMiningHashRate: 0,
  totalTreasuryFromMining: 0,
  totalCryptoMined: {
    BTC: 0,
    ETH: 0,
    Monero: 0,
    Kaspa: 0,
    CIVIC: 0,
  },
  miningFacilities: [
    { id: '1', name: 'Solar Farm Alpha', solarPower: 100, active: true, cryptoType: 'BTC', outputPerSecond: 0.0001, totalMined: 0, location: 'Desert Southwest', hashRate: 0, treasuryContribution: 0 },
    { id: '2', name: 'Solar Farm Beta', solarPower: 100, active: true, cryptoType: 'ETH', outputPerSecond: 0.002, totalMined: 0, location: 'Mountain Ridge', hashRate: 0, treasuryContribution: 0 },
    { id: '3', name: 'Solar Farm Gamma', solarPower: 100, active: true, cryptoType: 'Monero', outputPerSecond: 0.01, totalMined: 0, location: 'Tropical Zone', hashRate: 0, treasuryContribution: 0 },
    { id: '4', name: 'Solar Farm Delta', solarPower: 100, active: true, cryptoType: 'Kaspa', outputPerSecond: 0.05, totalMined: 0, location: 'Arctic Station', hashRate: 0, treasuryContribution: 0 },
    { id: '5', name: 'Solar Farm Epsilon', solarPower: 100, active: true, cryptoType: 'CIVIC', outputPerSecond: 0.03, totalMined: 0, location: 'Equatorial Hub', hashRate: 0, treasuryContribution: 0 },
  ],
  jobs: [
    { id: 'job1', title: 'Park Cleanup Drive', description: 'Clean up local park and report via photo verification', location: 'Central Park, Downtown', reward: 25, difficulty: 'easy', category: 'environmental', estimatedTime: 30, verificationTasks: ['Take before photo', 'Take after photo', 'Confirm area cleaned'], status: 'available' },
    { id: 'job2', title: 'Survey Data Collection', description: 'Conduct civic survey in assigned zone', location: 'District 7, Midtown', reward: 50, difficulty: 'medium', category: 'civic', estimatedTime: 45, verificationTasks: ['Complete survey form', 'Photo verification'], status: 'available' },
    { id: 'job3', title: 'Community Garden Maintenance', description: 'Water plants and maintain garden beds', location: 'Green District Hub', reward: 35, difficulty: 'easy', category: 'environmental', estimatedTime: 25, verificationTasks: ['Before/after photos', 'Plant count verification'], status: 'available' },
    { id: 'job4', title: 'Street Art Documentation', description: 'Photograph and catalog street art installations', location: 'Arts Quarter', reward: 60, difficulty: 'hard', category: 'social', estimatedTime: 60, verificationTasks: ['Photo collection', 'GPS verification', 'Artist notes'], status: 'available' },
    { id: 'job5', title: 'Local Interview', description: 'Interview community member about civic initiatives', location: 'Community Center', reward: 40, difficulty: 'medium', category: 'civic', estimatedTime: 40, verificationTasks: ['Audio recording', 'Consent form', 'Summary submission'], status: 'available' },
    { id: 'job6', title: 'Tree Planting Event', description: 'Participate in neighborhood tree planting', location: 'Forest Ridge Trail', reward: 55, difficulty: 'medium', category: 'environmental', estimatedTime: 90, verificationTasks: ['Plant GPS', 'Photo evidence', 'Participant count'], status: 'available' },
  ],
  currentJobStatus: 'available',
  currentJobProgress: 0,
  selectedJob: null,

  syncBalances: async () => {
    const state = useGameStore.getState();
    const addresses = state.multiChainAddresses;
    if (!addresses) return;

    try {
      const { blockchainService } = await import('../services/blockchain');
      const balances = await blockchainService.syncAllBalances(addresses);
      
      set((state) => ({
        multiChainAddresses: state.multiChainAddresses ? {
          ...state.multiChainAddresses,
          ETH_BALANCE: String(balances.ETH),
          KASPA_BALANCE: String(balances.KASPA),
          LAST_SYNC: String(Date.now())
        } : null
      }));
    } catch (e) {
      console.error('[wallet] Balance sync failed:', e);
    }
  },

  initialize: async () => {
    try {
      console.log('[store] initialize START');
      
      // Migrate legacy data if exists
      await secureStorage.migrate();

      // Rehydrate saved flags from secure storage / localStorage
      const savedTosRaw = localStorage.getItem('civicverse_tos_accepted');
      const savedTosAccepted = savedTosRaw === 'true';
      const CivicIdentity = await loadCivicIdentity();
      const hasIdentity = await CivicIdentity.exists();

      let isAuth = false;
      let currentUser: CivicUser | null = null;
      let currentWallet: Wallet | null = null;
      let currentMultiChain: Record<string, string> | null = null;
      let currentMnemonic: string | null = null;

      // Check if session password is in sessionStorage (active tab session) or localStorage (saved device session)
      const sessionPass = sessionStorage.getItem('civicverse_session_pass') || localStorage.getItem('civicverse_saved_session');
      if (hasIdentity && sessionPass) {
        try {
          const CivicWallet = await loadCivicWallet();
          const identity = await CivicIdentity.restore(sessionPass);
          if (identity) {
            const civicWallet = await CivicWallet.restore(identity.did, sessionPass);
            if (civicWallet) {
              const multiChainAddresses = civicWallet.getAllAddresses();
              currentUser = {
                civicId: identity.did,
                username: identity.username || `Citizen_${identity.did.slice(12, 20)}`,
                avatar: `https://api.dicebear.com/7.x/avataaars/svg?seed=${identity.did}`,
                trustScore: 75,
                level: 3,
                verificationLevel: (identity as any).verificationLevel || 1,
                attestationCount: (identity as any).attestationCount || 0,
                character: identity.characterConfig || {
                  skinColor: '#e0ac69',
                  hairColor: '#4a3b2a',
                  shirtColor: '#344454',
                  pantsColor: '#4a5050',
                  shoesColor: '#1c2026',
                  hairStyle: 'short',
                  accessory: 'none',
                  bodyType: 'athletic',
                  outfit: 'armor'
                }
              };
              currentWallet = {
                address: multiChainAddresses.ETH?.slice(0, 42) || identity.publicKey.slice(0, 40),
                balance: 100.0,
                pendingBalance: 0,
                currency: 'CIVIC',
              };
              currentMultiChain = multiChainAddresses;
              currentMnemonic = civicWallet.mnemonic;
              (window as any)._cv_session_pass = sessionPass;
              try { sessionStorage.setItem('civicverse_session_pass', sessionPass); } catch (e) {}
              isAuth = true;
            }
          }
        } catch (e) {
          console.warn('[store] Session restoration failed:', e);
          sessionStorage.removeItem('civicverse_session_pass');
          localStorage.removeItem('civicverse_saved_session');
        }
      }

      // If still not authenticated but user cache exists in localStorage, load for smooth preview
      if (!currentUser) {
        try {
          const savedStr = localStorage.getItem('civicverse_user');
          if (savedStr) {
            const parsed = JSON.parse(savedStr);
            if (parsed.user) {
              currentUser = parsed.user;
              currentWallet = parsed.wallet || null;
              currentMultiChain = parsed.multiChainAddresses || null;
            }
          }
        } catch (e) {}
      }

      set({ 
        tosAccepted: savedTosAccepted,
        hasIdentity,
        isAuthenticated: isAuth,
        user: currentUser,
        wallet: currentWallet,
        multiChainAddresses: currentMultiChain,
        tempMnemonic: currentMnemonic
      });

      console.log('[store] initialized with tosAccepted:', savedTosAccepted, 'hasIdentity:', hasIdentity, 'isAuthenticated:', isAuth);
    } catch (err) {
      console.error('[store] Global initialize error:', err);
    } finally {
      console.log('[store] initialize FINISHED');
      set({ isInitialized: true, loading: false });
    }
  },

  setTosAccepted: (accepted: boolean) => {
    set({ tosAccepted: accepted });
    localStorage.setItem('civicverse_tos_accepted', accepted ? 'true' : 'false');
  },

  login: async (civicId, password) => {
    set({ loading: true });
    try {
      if (!password) {
        throw new Error('Password required to log in.');
      }

      const CivicIdentity = await loadCivicIdentity();
      // Check if identity exists on this device
      if (!(await CivicIdentity.exists())) {
        throw new Error('No identity found on this device. Please sign up first.');
      }

      // Restore identity with password verification
      let identity;
      try {
        identity = await CivicIdentity.restore(password);
      } catch (e: any) {
        console.error('[auth] Identity restoration failed:', e);
        throw new Error(e.message || 'Invalid password or identity data.');
      }
      
      if (!identity) {
        throw new Error('Could not find identity data on this device.');
      }

      // ALWAYS use the DID from the decrypted vault, ignoring the 'device-local' placeholder
      const realCivicId = identity.did;
      
      const user: CivicUser = {
        civicId: realCivicId,
        username: identity.username || `Citizen_${realCivicId.slice(12, 20)}`,
        avatar: `https://api.dicebear.com/7.x/avataaars/svg?seed=${realCivicId}`,
        trustScore: 75,
        level: 3,
        verificationLevel: (identity as any).verificationLevel || 1,
        attestationCount: (identity as any).attestationCount || 0,
        character: identity.characterConfig || {
          skinColor: '#e0ac69',
          hairColor: '#4a3b2a',
          shirtColor: '#344454',
          pantsColor: '#4a5050',
          shoesColor: '#1c2026',
          hairStyle: 'short',
          accessory: 'none',
          bodyType: 'athletic',
          outfit: 'armor'
        }
      };

      // Restore HD wallet with password
      let civicWallet;
      try {
        const CivicWallet = await loadCivicWallet();
        civicWallet = await CivicWallet.restore(realCivicId, password);
      } catch (e: any) {
        console.error('[auth] Wallet restoration failed:', e);
        throw new Error(e.message || 'Invalid password or wallet data.');
      }

      if (!civicWallet) {
        throw new Error('Could not find wallet data on this device.');
      }
      
      const multiChainAddresses = civicWallet.getAllAddresses();

      const wallet: Wallet = {
        address: multiChainAddresses.ETH?.slice(0, 42) || identity.publicKey.slice(0, 40),
        balance: 1250.5,
        pendingBalance: 150,
        currency: 'CIVIC',
      };

      // Store password in session memory and local saved session
      (window as any)._cv_session_pass = password;
      try {
        sessionStorage.setItem('civicverse_session_pass', password);
        localStorage.setItem('civicverse_saved_session', password);
      } catch (e) {}

      set({
        isAuthenticated: true,
        hasIdentity: true,
        user,
        wallet,
        multiChainAddresses: multiChainAddresses && Object.keys(multiChainAddresses).length > 0 ? multiChainAddresses : null,
        tempMnemonic: civicWallet.mnemonic,
        loading: false,
        isInitialized: true,
      });

      // Persist session flags (but keep identity encrypted)
      await secureStorage.setItem('civicId', realCivicId);
      await secureStorage.setItem('isAuthenticated', '1');
      await secureStorage.setItem('civicverse:publicKey', identity.publicKey);
      if (multiChainAddresses && Object.keys(multiChainAddresses).length > 0) {
        await secureStorage.setItem('civicverse:multichain', JSON.stringify(multiChainAddresses));
      }
      try {
        localStorage.setItem('civicverse_user', JSON.stringify({ user, wallet, multiChainAddresses }));
      } catch (e) {
        console.warn('Failed to persist user object', e);
      }
      console.debug('[auth] login successful with Civic ID:', realCivicId);
      console.debug('[wallet] restored addresses:', Object.keys(multiChainAddresses));
      
      // Trigger background sync
      setTimeout(() => useGameStore.getState().syncBalances(), 100);
    } catch (error) {
      console.error('Login failed:', error);
      set({ loading: false, isAuthenticated: false, user: null, wallet: null, multiChainAddresses: null });
      throw error;
    }
  },

  signup: async (username, civicId, password, mnemonic) => {
    set({ loading: true });
    try {
      if (!password || password.length < 8) {
        throw new Error('Password must be at least 8 characters.');
      }

      console.debug('[signup] starting signup process for:', username);

      // Create real Civic Identity with Ed25519 keypair and password encryption
      console.debug('[signup] creating Civic Identity...');
      const CivicIdentity = await loadCivicIdentity();
      const CivicWallet = await loadCivicWallet();
      const { identity, mnemonic: newMnemonic } = await CivicIdentity.create(username, password);
      const realCivicId = identity.did;
      console.debug('[signup] Civic Identity created:', realCivicId);

      // Create non-custodial HD wallet with password encryption
      // Use provided mnemonic if it exists (for restoration)
      console.debug('[signup] creating HD wallet...');
      const civicWallet = await CivicWallet.create(identity, password, mnemonic);
      const multiChainAddresses = civicWallet.getAllAddresses();
      console.debug('[signup] HD wallet created with addresses:', Object.keys(multiChainAddresses));

      const user: CivicUser = {
        civicId: realCivicId,
        username: username, // Use the user-provided username
        avatar: `https://api.dicebear.com/7.x/avataaars/svg?seed=${realCivicId}`,
        trustScore: 50,
        level: 1,
        verificationLevel: 1, 
        attestationCount: 0,
        character: identity.characterConfig || {
          skinColor: '#e0ac69',
          hairColor: '#4a3b2a',
          shirtColor: '#344454',
          pantsColor: '#4a5050',
          shoesColor: '#1c2026',
          hairStyle: 'short',
          accessory: 'none',
          bodyType: 'athletic',
          outfit: 'armor'
        }
      };

      const wallet: Wallet = {
        address: multiChainAddresses.ETH || '',
        balance: 100,
        pendingBalance: 0,
        currency: 'CIVIC',
      };

      set({
        isAuthenticated: false, // Keep false until verified in UI (Memetic Password step)
        hasIdentity: true,
        user,
        wallet,
        multiChainAddresses,
        loading: false,
        isInitialized: true,
        tempMnemonic: civicWallet.mnemonic,
      });

      console.log('Signup SUCCESS. tempMnemonic set:', !!civicWallet.mnemonic);

      // Store password in session memory & sessionStorage & persistent device session
      (window as any)._cv_session_pass = password;
      try {
        sessionStorage.setItem('civicverse_session_pass', password);
        localStorage.setItem('civicverse_saved_session', password);
      } catch (e) {}

      await secureStorage.setItem('civicId', realCivicId);
      // Removed immediate isAuthenticated: '1' storage
      await secureStorage.setItem('civicverse:publicKey', identity.publicKey);
      await secureStorage.setItem('civicverse:multichain', JSON.stringify(multiChainAddresses));
      try {
        localStorage.setItem('civicverse_user', JSON.stringify({ user, wallet, multiChainAddresses }));
      } catch (e) {
        console.warn('Failed to persist user object', e);
      }
      console.debug('[signup] signup successful with Civic ID:', realCivicId);
      console.debug('[wallet] created 12-word HD wallet for chains:', Object.keys(multiChainAddresses));

      // Trigger background sync
      setTimeout(() => useGameStore.getState().syncBalances(), 100);
    } catch (error) {
      console.error('[signup] Signup failed:', error);
      set({ loading: false, isAuthenticated: false, user: null, wallet: null, multiChainAddresses: null });
      throw error;
    }
  },

  setAuthenticated: (authenticated) => {
    set({ isAuthenticated: authenticated });
    if (authenticated) {
      secureStorage.setItem('isAuthenticated', '1');
    } else {
      secureStorage.removeItem('isAuthenticated');
    }
  },

  logout: async () => {
    try {
      sessionStorage.removeItem('civicverse_session_pass');
      localStorage.removeItem('civicverse_saved_session');
    } catch (e) {}
    (window as any)._cv_session_pass = null;
    await secureStorage.removeItem('civicId');
    await secureStorage.removeItem('isAuthenticated');
    await secureStorage.removeItem('civicverse:publicKey');
    await secureStorage.removeItem('civicverse:multichain');
    localStorage.removeItem('civicverse_user');
    const CivicIdentity = await loadCivicIdentity();
    const hasIdentity = await CivicIdentity.exists();
    set({
      isAuthenticated: false,
      hasIdentity,
      user: null,
      wallet: null,
      multiChainAddresses: null,
      missions: [],
      currentMission: null,
      tempMnemonic: null,
    });
    console.debug('[auth] logout - session and wallet cleared');
  },

  updateCharacter: async (config: CharacterConfig) => {
    set((state) => {
      if (!state.user) return state;
      const updatedUser = { ...state.user, character: config };
      localStorage.setItem('civicverse_user', JSON.stringify({
        user: updatedUser,
        wallet: state.wallet,
        multiChainAddresses: state.multiChainAddresses
      }));
      return { user: updatedUser };
    });

    // Notify multiplayer system immediately
    try {
      const { useMultiplayerStore } = await import('../services/multiplayer');
      const currentUser = get().user;
      if (currentUser) {
        useMultiplayerStore.getState().setIdentity(currentUser.username, config, currentUser.civicId);
      }
    } catch (e) {}

    const pass = (window as any)._cv_session_pass || sessionStorage.getItem('civicverse_session_pass') || localStorage.getItem('civicverse_saved_session');
    if (pass) {
      try {
        const CivicIdentity = await loadCivicIdentity();
        await CivicIdentity.updateIdentity(pass, { characterConfig: config });
        console.debug('[character] successfully persisted character config to encrypted identity');
      } catch (err) {
        console.warn('[character] failed to persist to encrypted identity:', err);
      }
    }
  },

  processMicrotransaction: async (amount: number, recipient = 'Community Treasury', memo = 'Citizen Micro-Contribution') => {
    const amt = Math.max(0.1, amount);
    const tax = amt * 0.01;
    const net = amt - tax;

    set((state) => {
      if (!state.wallet || state.wallet.balance < amt) {
        throw new Error('Insufficient balance for microtransaction.');
      }
      const updatedWallet = { ...state.wallet, balance: Math.max(0, state.wallet.balance - amt) };
      const updatedUser = state.user ? {
        ...state.user,
        trustScore: Math.min(100, (state.user.trustScore || 50) + 1),
        attestationCount: Math.min(3, (state.user.attestationCount || 0) + 1)
      } : null;

      try {
        localStorage.setItem('civicverse_user', JSON.stringify({
          user: updatedUser,
          wallet: updatedWallet,
          multiChainAddresses: state.multiChainAddresses
        }));
      } catch (e) {}

      return { wallet: updatedWallet, user: updatedUser };
    });

    try {
      const { useMultiplayerStore } = await import('../services/multiplayer');
      useMultiplayerStore.getState().sendMicrotransaction(amt, memo);
    } catch (e) {}

    return { grossAmount: amt, taxAmount: tax, netAmount: net };
  },

  updateUser: (userUpdates) =>
    set((state) => {
      const newUser = state.user ? { ...state.user, ...userUpdates, stats: userUpdates.stats ? { ...state.user.stats, ...userUpdates.stats } : state.user.stats } : null;
      if (newUser) {
        localStorage.setItem('civicverse_user', JSON.stringify({ 
          user: newUser, 
          wallet: state.wallet, 
          multiChainAddresses: state.multiChainAddresses 
        }));
      }
      return { user: newUser };
    }),

  updateWallet: (walletUpdates) =>
    set((state) => {
      const newWallet = state.wallet ? { ...state.wallet, ...walletUpdates } : null;
      if (newWallet) {
        localStorage.setItem('civicverse_user', JSON.stringify({ 
          user: state.user, 
          wallet: newWallet, 
          multiChainAddresses: state.multiChainAddresses 
        }));
      }
      return { wallet: newWallet };
    }),

  // Apply a global microtax (1%) to an amount, credit treasury, return net
  applyMicrotax: (amount: number) => {
    const tax = Math.max(0, Math.round((amount * 0.01) * 100) / 100);
    const net = Math.max(0, Math.round((amount - tax) * 100) / 100);
    set((state) => ({ treasuryBalance: (state.treasuryBalance || 0) + tax }));
    return { net, tax };
  },

  // Marketplace purchase flow: buyer pays price, seller receives price minus 1% microtax
  marketplaceBuy: async (sellerAddress, price) => {
    set({ loading: true });
    try {
      await new Promise((r) => setTimeout(r, 300));
      set((state) => {
        const wallet = state.wallet
          ? { ...state.wallet, balance: Math.max(0, state.wallet.balance - price) }
          : null;
        return { wallet, loading: false } as any;
      });

      // apply tax, credit treasury, record history, and credit simulated seller balance
      set((state) => {
        const tax = Math.max(0, Math.round((price * 0.01) * 100) / 100);
        const net = Math.max(0, Math.round((price - tax) * 100) / 100);
        const historyEntry = { id: `hist_${Date.now()}`, itemId: undefined, buyer: state.wallet?.address, seller: sellerAddress, price, timestamp: Date.now() };
        const newHistory = (state.marketplaceHistory || []).concat(historyEntry);
        const sellers = { ...(state.sellers || {}) } as Record<string, number>;
        sellers[sellerAddress] = (sellers[sellerAddress] || 0) + net;

        // if the seller is the local wallet, credit wallet balance
        const wallet = state.wallet && state.wallet.address === sellerAddress ? { ...state.wallet, balance: state.wallet.balance + net } : state.wallet;

        return { treasuryBalance: (state.treasuryBalance || 0) + tax, marketplaceHistory: newHistory, sellers, wallet } as any;
      });

      return;
    } catch (err) {
      console.error('marketplaceBuy failed', err);
      set({ loading: false });
      throw err;
    }
  },

  // Payouts (e.g., gambling) - apply 1% microtax on gross payout
  payoutGambling: async (recipientAddress, grossAmount) => {
    set({ loading: true });
    try {
      await new Promise((r) => setTimeout(r, 300));
      // apply tax
      set((state) => {
        const tax = Math.max(0, Math.round((grossAmount * 0.01) * 100) / 100);
        const net = Math.max(0, Math.round((grossAmount - tax) * 100) / 100);
        // credit recipient only if local user matches
        const wallet = state.wallet && state.wallet.address === recipientAddress
          ? { ...state.wallet, balance: state.wallet.balance + net }
          : state.wallet;
        return { wallet, treasuryBalance: (state.treasuryBalance || 0) + tax, loading: false } as any;
      });
      return;
    } catch (err) {
      console.error('payoutGambling failed', err);
      set({ loading: false });
      throw err;
    }
  },

  // Credit seller helper (demo, local only)
  creditSeller: (sellerAddress, amount) => {
    set((state) => {
      const sellers = { ...(state.sellers || {}) } as Record<string, number>;
      sellers[sellerAddress] = (sellers[sellerAddress] || 0) + amount;
      // if local wallet is seller, credit wallet too
      const wallet = state.wallet && state.wallet.address === sellerAddress ? { ...state.wallet, balance: state.wallet.balance + amount } : state.wallet;
      return { sellers, wallet } as any;
    });
  },

  // Treasury governance: proposals and UBI distribution
  createProposal: (title, amount) => {
    set((state) => ({ proposals: [...(state.proposals || []), { id: `prop_${Date.now()}`, title, amount, votesFor: 0, votesAgainst: 0, proposer: state.wallet?.address || 'unknown', executed: false }] }));
  },

  voteProposal: (proposalId, support) => {
    set((state) => ({ proposals: (state.proposals || []).map((p) => p.id === proposalId ? { ...p, votesFor: support ? p.votesFor + 1 : p.votesFor, votesAgainst: support ? p.votesAgainst : p.votesAgainst + 1 } : p) }));
  },

  distributeUBI: async (amount) => {
    set({ loading: true });
    try {
      await new Promise((r) => setTimeout(r, 300));
      set((state) => {
        const treasury = (state.treasuryBalance || 0);
        const disburse = Math.min(treasury, amount);
        // demo: credit current wallet with entire disbursement
        const wallet = state.wallet ? { ...state.wallet, balance: state.wallet.balance + disburse } : state.wallet;
        return { wallet, treasuryBalance: treasury - disburse, loading: false } as any;
      });
    } catch (err) {
      console.error('distributeUBI failed', err);
      set({ loading: false });
      throw err;
    }
  },

  sendCrypto: async (to, amount) => {
    set({ loading: true });
    try {
      // Demo: simulate transaction
      await new Promise((resolve) => setTimeout(resolve, 2000));
      set((state) => ({
        wallet: state.wallet
          ? { ...state.wallet, balance: state.wallet.balance - amount }
          : null,
        loading: false,
      }));
    } catch (error) {
      console.error('Transaction failed:', error);
      set({ loading: false });
      throw error;
    }
  },

  setMissions: (missions) => set({ missions }),

  acceptMission: (missionId) =>
    set((state) => ({
      missions: state.missions.map((m) =>
        m.id === missionId ? { ...m, status: 'in-progress' as const } : m
      ),
    })),

  completeMission: (missionId, proof) =>
    set((state) => ({
      missions: state.missions.map((m) =>
        m.id === missionId ? { ...m, status: 'completed' as const } : m
      ),
      wallet: state.wallet
        ? {
            ...state.wallet,
            pendingBalance:
              state.wallet.pendingBalance +
              (state.missions.find((m) => m.id === missionId)?.reward || 0),
          }
        : null,
    })),

  setCurrentMission: (mission) => set({ currentMission: mission }),

  // Mining simulation: 5 solar facilities, each mining different crypto
  startMining: () => {
    set({ miningActive: true });
    let miningInterval: NodeJS.Timeout;
    
    const runMiningTick = () => {
      set((state) => {
        if (!state.miningActive) {
          clearInterval(miningInterval);
          return state;
        }

        const facilities = state.miningFacilities || [];
        const newTotalMined = { ...(state.totalCryptoMined || {}) };
        const cryptoPrices: Record<string, number> = { BTC: 45000, ETH: 2500, Monero: 150, Kaspa: 0.15, CIVIC: 1.5 };
        
        let totalHashRate = 0;
        let totalTreasuryIncrease = 0;

        const newFacilities = facilities.map((facility) => {
          if (!facility.active) return facility;
          
          // Calculate output based on solar power efficiency (per second)
          const output = (facility.outputPerSecond * facility.solarPower) / 100;
          const currentMined = (newTotalMined[facility.cryptoType] || 0) + output;
          
          // Prevent exceeding 100 units per crypto per facility
          const maxPerFacility = 100;
          const actualOutput = Math.min(output, Math.max(0, maxPerFacility - (newTotalMined[facility.cryptoType] || 0)));
          
          newTotalMined[facility.cryptoType] = Math.min(maxPerFacility, currentMined);
          
          // Hash rate simulation (hashes per second based on crypto type)
          const hashRates: Record<string, number> = { BTC: 1000, ETH: 5000, Monero: 2000, Kaspa: 8000, CIVIC: 3000 };
          const hashRate = (hashRates[facility.cryptoType] || 1000) * (facility.solarPower / 100);
          totalHashRate += hashRate;
          
          // Treasury contribution from this facility
          const price = cryptoPrices[facility.cryptoType] || 1;
          const treasuryValue = (actualOutput * price * 0.005); // 0.5% of mined value per second
          totalTreasuryIncrease += treasuryValue;

          return { 
            ...facility, 
            totalMined: newTotalMined[facility.cryptoType], 
            hashRate,
            treasuryContribution: (facility.treasuryContribution || 0) + treasuryValue
          };
        });

        return {
          miningFacilities: newFacilities,
          totalCryptoMined: newTotalMined,
          totalMiningHashRate: totalHashRate,
          totalTreasuryFromMining: (state.totalTreasuryFromMining || 0) + totalTreasuryIncrease,
          treasuryBalance: (state.treasuryBalance || 0) + totalTreasuryIncrease,
        } as any;
      });
    };

    miningInterval = setInterval(runMiningTick, 1000); // Update every second
  },

  stopMining: () => {
    set({ miningActive: false });
  },

  simulateMining: () => {
    // Manual one-time mining simulation for testing
    set((state) => {
      const facilities = state.miningFacilities || [];
      const newTotalMined = { ...(state.totalCryptoMined || {}) };
      const cryptoPrices: Record<string, number> = { BTC: 45000, ETH: 2500, Monero: 150, Kaspa: 0.15, CIVIC: 1.5 };
      
      let totalTreasuryIncrease = 0;

      const newFacilities = facilities.map((facility) => {
        if (!facility.active) return facility;
        
        const output = facility.outputPerSecond * 10; // Simulate 10 seconds
        newTotalMined[facility.cryptoType] = Math.min(100, (newTotalMined[facility.cryptoType] || 0) + output);
        
        const price = cryptoPrices[facility.cryptoType] || 1;
        const treasuryValue = output * price * 0.05;
        totalTreasuryIncrease += treasuryValue;

        return { ...facility, totalMined: Math.min(100, facility.totalMined + output), treasuryContribution: (facility.treasuryContribution || 0) + treasuryValue };
      });

      return {
        miningFacilities: newFacilities,
        totalCryptoMined: newTotalMined,
        treasuryBalance: (state.treasuryBalance || 0) + totalTreasuryIncrease,
      } as any;
    });
  },

  // Job Board Functions
  selectJob: (jobId) => {
    set((state) => ({
      selectedJob: state.jobs?.find(j => j.id === jobId) || null,
      currentJobStatus: 'accepting',
      currentJobProgress: 0,
    }));
  },

  acceptJob: (jobId) => {
    set((state) => ({
      selectedJob: state.selectedJob?.id === jobId ? { ...state.selectedJob, status: 'in-progress' } : state.selectedJob,
      currentJobStatus: 'dispatched',
      currentJobProgress: 10,
    }));
  },

  verifyJobCompletion: (jobId, verificationResult) => {
    set((state) => ({
      currentJobStatus: verificationResult ? 'completed' : 'verifying',
      currentJobProgress: verificationResult ? 100 : 50,
    }));
  },

  completeJob: async (jobId) => {
    set({ loading: true });
    try {
      await new Promise((r) => setTimeout(r, 800));
      
      set((state) => {
        const job = state.jobs?.find(j => j.id === jobId);
        if (!job) return { loading: false } as any;

        // Apply 1% microtax to job reward
        const tax = Math.max(0, Math.round((job.reward * 0.01) * 100) / 100);
        const netReward = Math.max(0, Math.round((job.reward - tax) * 100) / 100);

        // Credit wallet and treasury
        const wallet = state.wallet ? { ...state.wallet, balance: state.wallet.balance + netReward } : state.wallet;
        const newJobs = state.jobs?.map(j => j.id === jobId ? { ...j, status: 'completed' as const } : j) || [];
        
        // Record in marketplace history
        const historyEntry = {
          id: `hist_${Date.now()}`,
          itemId: jobId,
          buyer: state.wallet?.address,
          seller: 'SYSTEM_JOB_BOARD',
          price: job.reward,
          timestamp: Date.now()
        };

        return {
          wallet,
          jobs: newJobs,
          treasuryBalance: (state.treasuryBalance || 0) + tax,
          marketplaceHistory: [...(state.marketplaceHistory || []), historyEntry],
          selectedJob: null,
          currentJobStatus: 'available',
          currentJobProgress: 0,
          loading: false,
        } as any;
      });
    } catch (err) {
      console.error('Job completion failed', err);
      set({ loading: false });
      throw err;
    }
  },
}));
