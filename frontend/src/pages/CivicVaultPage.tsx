import React, { useState, useEffect, useRef } from 'react'
import { useNavigate } from 'react-router-dom'
import { useGameStore } from '../store/gameStore'
import { CharacterViewer } from '../components/3d/CharacterViewer'
import { CIVICVERSE_LOGO } from '../assets/logo'
import { socialService } from '../services/social'
import { GRAPHICS_PRESETS, getGraphicsQuality, saveGraphicsQuality, type GraphicsQuality } from '../lib/gameGraphics'
import { getTouchControlsEnabled, saveTouchControlsEnabled } from '../lib/gameControls'
import { deleteVaultMedia, getVaultMediaObjectUrl, saveVaultMedia } from '../lib/civicVaultStore'
import {
  Shield,
  Check,
  QrCode,
  UserPlus,
  AlertCircle,
  ExternalLink,
  ChevronDown,
  ChevronUp,
  Play,
  Pause,
  Music,
  Copy,
  Lock,
  MessageSquare,
  UserCheck,
  Heart,
  Send,
  Plus,
  Trash2,
  Radio,
  Eye,
  EyeOff,
  ShoppingBag,
  Coins,
  Landmark,
  Upload,
  FileAudio,
  Clock,
  RefreshCw,
  Calendar,
  Download,
  CheckCircle2,
  Edit3,
  Video,
  Film,
  Tv,
  Settings,
  Share2,
  Monitor,
  Volume2,
  VolumeX,
  Sliders,
  Maximize2,
  ImagePlus,
  Images
} from 'lucide-react'
import {
  setFoyerBroadcast,
  FoyerBroadcastTrack,
  UserVideo,
  getUserBroadcastVideos,
  setUserBroadcastVideos,
  isGlobalSharingEnabled,
  setGlobalSharingEnabled,
  isFoyerFmSharingEnabled,
  setFoyerFmSharingEnabled
} from '../services/mediaService'
import { fetchGalleryArtworks, GALLERY_FEED_ERROR_COPY, uploadGalleryArtwork, type GalleryArtwork } from '../services/gallery'
import { getAvatarBackdropStorageKey } from '../lib/localAvatarBackdrop'

const VAULT_DEFAULT_BACKGROUND_URL = `${import.meta.env.BASE_URL}images/apartment-night-rain.webm`
const LEGACY_EMBED_CODE_KEY = 'civicverse:myspace:embed_code'
const LEGACY_ABOUT_ME_KEY = 'civicverse:myspace:about_me'

function readAccountPreference(key: string, legacyKey: string, isGuestMode: boolean): string {
  const saved = localStorage.getItem(key)
  if (saved !== null || isGuestMode) return saved || ''

  const legacyValue = localStorage.getItem(legacyKey)
  if (legacyValue === null) return ''
  localStorage.setItem(key, legacyValue)
  localStorage.removeItem(legacyKey)
  return legacyValue
}

export interface UserSong {
  id: string
  title: string
  artist: string
  url: string // audio URL or Base64 data URL
  priceRights: number // in XMR (e.g. 0.0065 = $1.00/mo)
  priceOutright: number // in XMR (e.g. 0.0774 = $12.00 outright)
  isBroadcast: boolean
  sellerAddress?: string // Monero wallet address
  vaultMediaId?: string
}

export interface BoughtSong {
  id: string
  title: string
  artist: string
  url: string
  purchasedAt: number
  amountXmr: number
  sellerAddress?: string
  license: string
}

export interface RentedSong {
  id: string
  title: string
  artist: string
  url: string
  rentedAt: number
  expiresAt: number
  autoRenew: boolean
  priceRights: number // in XMR (0.0065 = $1.00/mo)
  sellerAddress?: string
  license: string
}

export interface UserFriend {
  id: string
  username: string
  civicId: string
  avatar: string
}

type VaultSignStyle = 'neon' | 'marquee' | 'scanline' | 'rainbow' | 'glitch'

const VAULT_SIGN_STYLES: { id: VaultSignStyle; label: string }[] = [
  { id: 'neon', label: 'Neon pulse' },
  { id: 'marquee', label: 'Marquee scroll' },
  { id: 'scanline', label: 'Retro scanline' },
  { id: 'rainbow', label: 'Color wave' },
  { id: 'glitch', label: 'Digital glitch' }
]

function extractAboutMeText(markup: string) {
  if (!markup) return ''
  const looksLikeLayout = /<\s*(style|script|iframe|html|body|table|div|section)\b|@import|(?:^|\n)\s*[.#\w-]+\s*\{[^}]*\}/i.test(markup)
  if (typeof DOMParser === 'undefined') return looksLikeLayout ? '' : markup.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim()
  const document = new DOMParser().parseFromString(markup, 'text/html')
  document.querySelectorAll('style, script, iframe, noscript').forEach(node => node.remove())
  const aboutBlock = document.querySelector('#about-me, #about, .about-me, .about, [data-about-me]')
  if (aboutBlock) return (aboutBlock.textContent || '').replace(/\s+/g, ' ').trim()
  if (looksLikeLayout) return ''
  return (document.body.textContent || '').replace(/\s+/g, ' ').trim()
}

function normalizePimpMarkup(markup: string) {
  return markup
    .replace(/\\([<>:.])/g, '$1')
    .replace(/\\\r?\n/g, '\n')
    .replace(/&#x20;|&#32;|&nbsp;/gi, ' ')
    .replace(/&#x9;|&#9;/gi, '\t')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
}

function isPimpLayoutMarkup(markup: string) {
  const normalized = normalizePimpMarkup(markup)
  return /<style\b|<iframe\b|@import|(?:^|\n)\s*[.#\w-][^{}]*\{[^}]*:[^}]*\}/i.test(normalized)
}

function mapPimpSelector(selector: string) {
  const trimmed = selector.trim()
  if (/^span\.blacktext12$/i.test(trimmed)) return '.cv-vault-username-banner'
  if (/\.contactTable/i.test(trimmed)) {
    return trimmed
      .replace(/table\.contactTable|\.contactTable/gi, '.cv-vault-contact-actions')
      .replace(/\s+(?:table|tr|td)\b/gi, '')
      .replace(/\s+a\s+img\b/gi, ' button svg')
      .replace(/\s+a(?=[:.#\s]|$)/gi, ' button')
      .replace(/\s+\.text\b/gi, ' span')
      .replace(/\s+\.whitetext12\b/gi, ' span')
  }
  if (/^(?:(?:table|tr|td)\s*)+$/i.test(trimmed)) return '.myspace-box'
  return trimmed
    .replace(/\b(?:table|tr|td)(?:\s+(?:table|tr|td))*\b/gi, '.myspace-box')
    .replace(/\.bodyContent\b/gi, '')
    .replace(/\.nametext\b/gi, '.cv-vault-username-banner')
    .replace(/\.(?:blacktext12|whitetext12|orangetext15|lightbluetext8|blacktext10|redbtext|btext)\b/gi, '.myspace-table-header')
}

function buildScopedPimpStyles(markup: string) {
  const normalizedMarkup = normalizePimpMarkup(markup)
  const source = (normalizedMarkup.match(/<style\b[^>]*>([\s\S]*?)<\/style\s*>/gi) || [])
    .map(block => block.replace(/^<style\b[^>]*>/i, '').replace(/<\/style\s*>$/i, ''))
    .join('\n') || (/^[\s\S]*\{[\s\S]*\}$/.test(normalizedMarkup) && !normalizedMarkup.includes('<') ? normalizedMarkup : '')
  const css = source
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/@import[^;]+;?/gi, '')
    .replace(/expression\s*\([^)]*\)/gi, '')
    .replace(/url\(\s*(['"]?)\s*(?:javascript:|data:text\/html)[^)]*\)/gi, 'none')
    .replace(/(?:behavior|\-moz-binding)\s*:[^;]+;?/gi, '')
    .replace(/((?:^|[;{]\s*)(?:color|background-color|border-color)\s*:\s*)([0-9a-f]{3,8})(?=\s*[;}]|$)/gim, (_whole, prefix: string, hex: string) => {
      const normalized = hex.length === 5 ? `0${hex}` : hex
      return `${prefix}#${normalized}`
    })
  const scope = '.cv-vault-profile-root'
  const safeRules: string[] = []
  const rulePattern = /([^{}]+)\{([^{}]*)\}/g
  let match: RegExpExecArray | null
  while ((match = rulePattern.exec(css))) {
    const rawSelector = match[1].trim()
    const declarations = match[2].trim()
    if (!rawSelector || rawSelector.startsWith('@') || !declarations) continue
    const scopedSelectors = rawSelector.split(',').map(selector => {
      const trimmed = mapPimpSelector(selector)
      if (!trimmed) return ''
      if (/^(html|body|:root)(?=$|[\s.#:[>+~])/i.test(trimmed)) {
        const rest = trimmed.replace(/^(html|body|:root)/i, '')
        return `${scope}${rest}`
      }
      return `${scope} ${trimmed}`
    }).filter(Boolean)
    if (scopedSelectors.length) safeRules.push(`${scopedSelectors.join(', ')} { ${declarations} }`)

    const isLegacyTextRule = /^(?:div|p|li|\.text|\.redtext|\.blacktext12)$/i.test(rawSelector)
    if (isLegacyTextRule && /(?:color|font-family|font-size|font-weight)\s*:/i.test(declarations)) {
      const textDeclarations = declarations.split(';').map(rule => rule.trim()).filter(rule => /^(?:color|font-family|font-size|font-weight)\s*:/i.test(rule))
        .map(rule => `${rule.replace(/\s*!important\s*$/i, '')} !important`).join('; ')
      if (textDeclarations) safeRules.push(`${scope} :is(h1,h2,h3,h4,p,span,a,button,label,strong,small) { ${textDeclarations} }`)
    }
  }
  return safeRules.join('\n')
}

function getPimpBodyDeclarations(markup: string) {
  const normalizedMarkup = normalizePimpMarkup(markup)
  const styles = (normalizedMarkup.match(/<style\b[^>]*>([\s\S]*?)<\/style\s*>/gi) || [])
    .map(block => block.replace(/^<style\b[^>]*>/i, '').replace(/<\/style\s*>$/i, ''))
    .join('\n') || markup
  return styles.match(/(?:^|})\s*(?:html|body|\.bodyContent)\s*\{([^}]*)\}/i)?.[1] || ''
}

export default function CivicVaultPage() {
  const nav = useNavigate()
  const { user: rawUser, logout, tempMnemonic, updateUser, multiChainAddresses } = useGameStore()

  const isGuestMode = !rawUser

  const user = rawUser || {
    civicId: 'did:civic:guest_' + Math.random().toString(36).substring(2, 8),
    username: 'Player1',
    avatar: 'https://api.dicebear.com/7.x/avataaars/svg?seed=player1',
    trustScore: 75,
    level: 1,
    verificationLevel: 1,
    attestationCount: 1,
    character: {
      skinColor: '#e0ac69',
      hairColor: '#4a3b2a',
      shirtColor: '#00d9ff',
      pantsColor: '#1a1a2e',
      shoesColor: '#333333',
      hairStyle: 'short' as const,
      accessory: 'none' as const,
      bodyType: 'athletic' as const
    }
  }
  const profileStorageScope = isGuestMode ? 'guest-preview' : (user.civicId || user.username)
  const customEmbedStorageKey = `civicverse:myspace:embed_code:${encodeURIComponent(profileStorageScope)}`
  const aboutMeStorageKey = `civicverse:myspace:about_me:${encodeURIComponent(profileStorageScope)}`
  const avatarBackdropStorageKey = getAvatarBackdropStorageKey(isGuestMode ? 'guest' : (user.civicId || user.username))

  // PoP Dropdown state
  const [showPopDropdown, setShowPopDropdown] = useState(false)
  const popDropdownRef = useRef<HTMLDivElement>(null)

  // PoP Verification Modal states
  const [verifying, setVerifying] = useState(false)
  const [verifStep, setVerifStep] = useState(1)
  const [verifCode, setVerifCode] = useState('')
  const [peerPassInput, setPeerPassInput] = useState('')
  const [verifError, setVerifError] = useState('')

  // Seed phrase toggle
  const [showSeed, setShowSeed] = useState(false)
  const [copiedUrl, setCopiedUrl] = useState(false)

  // ---------------------------------------------------------------------------
  // Real PimpMyProfile Embed Code & About Me State
  // ---------------------------------------------------------------------------
  const [customEmbedCode, setCustomEmbedCode] = useState<string>(() => {
    return readAccountPreference(customEmbedStorageKey, LEGACY_EMBED_CODE_KEY, isGuestMode)
  })
  const [embedCodeDraft, setEmbedCodeDraft] = useState(customEmbedCode)
  const [aboutMe, setAboutMe] = useState(() => readAccountPreference(aboutMeStorageKey, LEGACY_ABOUT_ME_KEY, isGuestMode))
  const [aboutMeDraft, setAboutMeDraft] = useState(aboutMe)
  const [isEditingAboutMe, setIsEditingAboutMe] = useState(false)
  const [aboutMeSaveStatus, setAboutMeSaveStatus] = useState<string>('')
  const visibleAboutMe = extractAboutMeText(aboutMe) || extractAboutMeText(customEmbedCode)

  useEffect(() => {
    const savedEmbedCode = readAccountPreference(customEmbedStorageKey, LEGACY_EMBED_CODE_KEY, isGuestMode)
    const savedAboutMe = readAccountPreference(aboutMeStorageKey, LEGACY_ABOUT_ME_KEY, isGuestMode)
    setCustomEmbedCode(savedEmbedCode)
    setEmbedCodeDraft(savedEmbedCode)
    setAboutMe(savedAboutMe)
    setAboutMeDraft(savedAboutMe)
  }, [aboutMeStorageKey, customEmbedStorageKey, isGuestMode])

  const storefrontStorageKey = `civicverse:vault:storefront:${isGuestMode ? 'preview' : (user.civicId || user.username)}`
  const defaultStorefrontBanner = `WELCOME TO ${user.username.toUpperCase()}'S VAULT`
  const [storefrontBanner, setStorefrontBanner] = useState(defaultStorefrontBanner)
  const [storefrontBannerDraft, setStorefrontBannerDraft] = useState(defaultStorefrontBanner)
  const [storefrontStyle, setStorefrontStyle] = useState<VaultSignStyle>('neon')
  const [storefrontStyleDraft, setStorefrontStyleDraft] = useState<VaultSignStyle>('neon')
  const [storefrontSaveStatus, setStorefrontSaveStatus] = useState('')

  useEffect(() => {
    try {
      const stored = JSON.parse(localStorage.getItem(storefrontStorageKey) || '{}') as { banner?: string; style?: VaultSignStyle }
      const banner = typeof stored.banner === 'string' ? stored.banner : defaultStorefrontBanner
      const style = VAULT_SIGN_STYLES.some(option => option.id === stored.style) ? stored.style as VaultSignStyle : 'neon'
      setStorefrontBanner(banner)
      setStorefrontBannerDraft(banner)
      setStorefrontStyle(style)
      setStorefrontStyleDraft(style)
    } catch {
      setStorefrontBanner(defaultStorefrontBanner)
      setStorefrontBannerDraft(defaultStorefrontBanner)
      setStorefrontStyle('neon')
      setStorefrontStyleDraft('neon')
    }
  }, [storefrontStorageKey, defaultStorefrontBanner])

  useEffect(() => {
    if (isGuestMode || !rawUser?.civicId) return
    let active = true
    socialService.storefront(rawUser.civicId).then(stored => {
      if (!active || !stored) return
      setStorefrontBanner(stored.banner)
      setStorefrontBannerDraft(stored.banner)
      setStorefrontStyle(stored.style)
      setStorefrontStyleDraft(stored.style)
      localStorage.setItem(storefrontStorageKey, JSON.stringify({ banner: stored.banner, style: stored.style }))
    }).catch(() => {})
    return () => { active = false }
  }, [isGuestMode, rawUser?.civicId, storefrontStorageKey])

  const saveStorefrontSign = async () => {
    const banner = storefrontBannerDraft.trim().slice(0, 90) || defaultStorefrontBanner
    setStorefrontBanner(banner)
    setStorefrontStyle(storefrontStyleDraft)
    localStorage.setItem(storefrontStorageKey, JSON.stringify({ banner, style: storefrontStyleDraft }))
    setStorefrontSaveStatus('Saving sign…')
    if (!isGuestMode && rawUser) {
      try {
        await socialService.saveStorefront(rawUser, banner, storefrontStyleDraft)
        setStorefrontSaveStatus('Sign saved for everyone who visits your Vault.')
      } catch {
        setStorefrontSaveStatus('Saved on this device. Unlock your Civic identity to share it with visitors.')
      }
    } else {
      setStorefrontSaveStatus('Preview saved on this device.')
    }
    window.setTimeout(() => setStorefrontSaveStatus(''), 3500)
  }

  useEffect(() => {
    const styleId = 'civicverse-pimp-my-profile-theme'
    document.getElementById(styleId)?.remove()
    const css = buildScopedPimpStyles(customEmbedCode)
    if (!css) return
    const style = document.createElement('style')
    style.id = styleId
    style.textContent = css
    // The page has its own inline theme stylesheet. Append after the Vault tree
    // so layout rules can override its glass-card defaults where intended.
    document.body.appendChild(style)
    return () => style.remove()
  }, [customEmbedCode])

  // Check if a custom MySpace layout or theme is active
  const hasCustomTheme = Boolean(
    customEmbedCode &&
      customEmbedCode.trim().length > 0 &&
      (customEmbedCode.toLowerCase().includes('<style') ||
        customEmbedCode.toLowerCase().includes('background') ||
        customEmbedCode.toLowerCase().includes('pimp') ||
        customEmbedCode.toLowerCase().includes('<table') ||
        customEmbedCode.toLowerCase().includes('body') ||
        customEmbedCode.toLowerCase().includes('http') ||
        customEmbedCode.toLowerCase().includes('<div') ||
        customEmbedCode.toLowerCase().includes('<img') ||
        customEmbedCode.toLowerCase().includes('url('))
  )

  // Extract background image URL if present in the custom layout code
  const customBgUrl = React.useMemo(() => {
    if (!customEmbedCode) return null
    const match = getPimpBodyDeclarations(customEmbedCode).match(/url\(['"]?([^'")\s]+)['"]?\)/i)
    return match ? match[1] : null
  }, [customEmbedCode])

  // Extract background color if present in the custom layout code
  const customBgColor = React.useMemo(() => {
    if (!customEmbedCode) return null
    const colorMatch = getPimpBodyDeclarations(customEmbedCode).match(/background-color\s*:\s*(#[0-9a-fA-F]{3,8}|[0-9a-fA-F]{3,8}|rgba?\([^)]+\)|[a-zA-Z]+)/i)
    if (!colorMatch) return null
    const color = colorMatch[1]
    if (/^[0-9a-f]{3,8}$/i.test(color)) return `#${color.length === 5 ? `0${color}` : color}`
    return color
  }, [customEmbedCode])

  // ---------------------------------------------------------------------------
  // Real User Music & Offline Monero (XMR) Settlement (No Placeholders)
  // ---------------------------------------------------------------------------
  const defaultSellerXmr =
    multiChainAddresses?.MONERO ||
    '888tNkZrPN6JsEAnVsh4J7738fK8c9a3JdFZ1Q23xmrSellerNode9CivicReserve'

  // INITIAL STATE HAS ZERO PLACEHOLDER SONGS - PURGE ANY LEGACY PLACEHOLDERS
  const [mySongs, setMySongs] = useState<UserSong[]>(() => {
    try {
      const saved = localStorage.getItem('civicverse:my_music')
      if (saved) {
        const parsed: UserSong[] = JSON.parse(saved)
        // Purge any legacy placeholder tracks
        const filtered = parsed.filter(
          s => s.id !== 'song_1' && !s.title?.toLowerCase().includes('neo tokyo')
        )
        if (filtered.length !== parsed.length) {
          localStorage.setItem('civicverse:my_music', JSON.stringify(filtered))
        }
        return filtered
      }
    } catch {}
    return []
  })

  // Music Hub Navigation: 'uploaded' | 'bought' | 'rented'
  const [musicTab, setMusicTab] = useState<'uploaded' | 'bought' | 'rented'>('uploaded')

  // Bought Music State
  const [boughtSongs, setBoughtSongs] = useState<BoughtSong[]>(() => {
    try {
      const saved = localStorage.getItem('civicverse:bought_music')
      if (saved) return JSON.parse(saved)
    } catch {}
    return []
  })

  // Rented Music State
  const [rentedSongs, setRentedSongs] = useState<RentedSong[]>(() => {
    try {
      const saved = localStorage.getItem('civicverse:rented_music')
      if (saved) return JSON.parse(saved)
    } catch {}
    return []
  })

  const [currentPlayingId, setCurrentPlayingId] = useState<string | null>(null)
  const [isPlayingSong, setIsPlayingSong] = useState(false)
  const audioRef = useRef<HTMLAudioElement | null>(null)

  // Add Song Modal & Real File Upload
  const [showAddSongModal, setShowAddSongModal] = useState(false)
  const [newSongTitle, setNewSongTitle] = useState('')
  const [newSongArtist, setNewSongArtist] = useState(user.username)
  const [newSongUrl, setNewSongUrl] = useState('')
  const [newSongVaultMediaId, setNewSongVaultMediaId] = useState<string>()
  const [uploadedFileName, setUploadedFileName] = useState('')
  const [newSongPriceRights, setNewSongPriceRights] = useState(0.0065) // ~$1.00/mo
  const [newSongPriceOutright, setNewSongPriceOutright] = useState(0.0774) // ~$12.00 outright
  const [newSongBroadcast, setNewSongBroadcast] = useState(true)

  // Offline XMR Purchase Modal & Breakdown
  const [checkoutData, setCheckoutData] = useState<{
    song: UserSong
    type: 'rights' | 'outright'
    amount: number
    fiatAmount: string
    sellerAddress: string
  } | null>(null)
  const [copiedSellerAddress, setCopiedSellerAddress] = useState(false)
  const [purchaseSuccess, setPurchaseSuccess] = useState('')

  // ---------------------------------------------------------------------------
  // Real Friends State (No fake placeholders)
  // ---------------------------------------------------------------------------
  const [friends, setFriends] = useState<UserFriend[]>(() => {
    try {
      const saved = localStorage.getItem('civicverse:my_friends')
      if (saved) return JSON.parse(saved)
    } catch {}
    return []
  })

  // Add Friend Modal
  const [showAddFriendModal, setShowAddFriendModal] = useState(false)
  const [newFriendUsername, setNewFriendUsername] = useState('')
  const [newFriendCivicId, setNewFriendCivicId] = useState('')

  // ---------------------------------------------------------------------------
  // Real Uploaded Videos & Broadcast Pipelines (CivicWatch & Billboards)
  // ---------------------------------------------------------------------------
  const [myVideos, setMyVideos] = useState<UserVideo[]>(() => {
    return getUserBroadcastVideos()
  })

  // Add Video Modal State
  const [showAddVideoModal, setShowAddVideoModal] = useState(false)
  const [newVideoTitle, setNewVideoTitle] = useState('')
  const [newVideoDesc, setNewVideoDesc] = useState('')
  const [newVideoUrl, setNewVideoUrl] = useState('')
  const [newVideoVaultMediaId, setNewVideoVaultMediaId] = useState<string>()
  const [uploadedVideoFileName, setUploadedVideoFileName] = useState('')
  const [newVideoCivicWatch, setNewVideoCivicWatch] = useState(true)
  const [newVideoBillboards, setNewVideoBillboards] = useState(true)
  const [vaultMediaError, setVaultMediaError] = useState('')
  const [myGalleryArtworks, setMyGalleryArtworks] = useState<GalleryArtwork[]>([])
  const [isGalleryLoading, setIsGalleryLoading] = useState(true)
  const [isUploadingArtwork, setIsUploadingArtwork] = useState(false)
  const [galleryLoadError, setGalleryLoadError] = useState('')
  const [galleryUploadError, setGalleryUploadError] = useState('')

  useEffect(() => {
    let active = true
    const restoreVaultMedia = async () => {
      const restoredSongs = new Map<string, string>()
      const restoredVideos = new Map<string, string>()
      const failures: string[] = []

      for (const song of mySongs) {
        if (!song.vaultMediaId) continue
        try {
          restoredSongs.set(song.id, await getVaultMediaObjectUrl(song.vaultMediaId))
        } catch (error) {
          failures.push(`${song.title}: ${error instanceof Error ? error.message : 'media unavailable'}`)
        }
      }
      for (const video of myVideos) {
        if (!video.vaultMediaId) continue
        try {
          restoredVideos.set(video.id, await getVaultMediaObjectUrl(video.vaultMediaId))
        } catch (error) {
          failures.push(`${video.title}: ${error instanceof Error ? error.message : 'media unavailable'}`)
        }
      }

      if (!active) return
      if (restoredSongs.size) {
        setMySongs(current => current.map(song => {
          const url = restoredSongs.get(song.id)
          return url ? { ...song, url } : song
        }))
      }
      if (restoredVideos.size) {
        setMyVideos(current => current.map(video => {
          const url = restoredVideos.get(video.id)
          return url ? { ...video, url } : video
        }))
      }
      if (failures.length) setVaultMediaError(`Some saved Vault media could not be restored: ${failures.join('; ')}`)
    }

    void restoreVaultMedia().catch(error => {
      if (active) setVaultMediaError(error instanceof Error ? error.message : 'Vault media could not be restored.')
    })
    return () => { active = false }
  }, [])

  useEffect(() => {
    let active = true
    const civicId = rawUser?.civicId
    if (!civicId) {
      setMyGalleryArtworks([])
      setIsGalleryLoading(false)
      return () => { active = false }
    }

    setIsGalleryLoading(true)
    const refreshGalleryArtworks = async () => {
      try {
        const feed = await fetchGalleryArtworks()
        if (!active) return
        setMyGalleryArtworks(feed.artworks.filter(artwork => artwork.authorId === civicId))
        setGalleryLoadError(feed.errors.join(' '))
      } catch (error) {
        if (active) {
          setGalleryLoadError(error instanceof Error ? error.message : 'Gallery artwork could not be loaded.')
        }
      } finally {
        if (active) setIsGalleryLoading(false)
      }
    }

    void refreshGalleryArtworks()
    window.addEventListener('civicverse:gallery-artworks-updated', refreshGalleryArtworks)
    return () => {
      active = false
      window.removeEventListener('civicverse:gallery-artworks-updated', refreshGalleryArtworks)
    }
  }, [rawUser?.civicId])

  // Video Settings / Broadcast Menu Modal
  const [settingsVideo, setSettingsVideo] = useState<UserVideo | null>(null)
  const [editVideoTitle, setEditVideoTitle] = useState('')
  const [editVideoDesc, setEditVideoDesc] = useState('')
  const [editVideoCivicWatch, setEditVideoCivicWatch] = useState(true)
  const [editVideoBillboards, setEditVideoBillboards] = useState(true)

  // Video Playback Modal
  const [playingVideo, setPlayingVideo] = useState<UserVideo | null>(null)

  // ---------------------------------------------------------------------------
  // Vault Settings: Public Sharing & Foyer FM Broadcast Control
  // ---------------------------------------------------------------------------
  const [globalSharing, setGlobalSharing] = useState<boolean>(() => isGlobalSharingEnabled())
  const [foyerFmSharing, setFoyerFmSharing] = useState<boolean>(() => isFoyerFmSharingEnabled())
  const [showSettingsModal, setShowSettingsModal] = useState<boolean>(false)
  const [showSettingsDropdown, setShowSettingsDropdown] = useState<boolean>(false)
  const [graphicsQuality, setGraphicsQualityUI] = useState<GraphicsQuality>(() => getGraphicsQuality())
  const [touchControlsEnabled, setTouchControlsEnabledUI] = useState<boolean>(() => getTouchControlsEnabled())

  const handleGraphicsQualityChange = (quality: GraphicsQuality) => {
    setGraphicsQualityUI(quality)
    saveGraphicsQuality(quality)
  }

  const handleTouchControlsToggle = () => {
    const next = !touchControlsEnabled
    setTouchControlsEnabledUI(next)
    saveTouchControlsEnabled(next)
  }

  const handleToggleGlobalSharing = (targetState?: boolean) => {
    const next = targetState !== undefined ? targetState : !globalSharing
    setGlobalSharing(next)
    setGlobalSharingEnabled(next)
  }

  const handleToggleFoyerFmSharing = (targetState?: boolean) => {
    const next = targetState !== undefined ? targetState : !foyerFmSharing
    setFoyerFmSharing(next)
    setFoyerFmSharingEnabled(next)
    if (!next) {
      setMySongs(prev => prev.map(s => ({ ...s, isBroadcast: false })))
    } else {
      if (mySongs.length > 0 && !mySongs.some(s => s.isBroadcast)) {
        setMySongs(prev => prev.map((s, idx) => (idx === 0 ? { ...s, isBroadcast: true } : s)))
      }
    }
  }

  // Sync videos to localStorage and broadcast pipelines (CivicWatch & Billboards)
  useEffect(() => {
    try {
      setUserBroadcastVideos(myVideos)
    } catch (err) {
      console.warn('[Vault] Could not persist videos to storage:', err)
    }
  }, [myVideos])

  // Sync active broadcast to Foyer FM
  useEffect(() => {
    if (!foyerFmSharing) {
      setFoyerBroadcast(null)
      return
    }
    const broadcastSong = mySongs.find(s => s.isBroadcast)
    if (broadcastSong) {
      const track: FoyerBroadcastTrack = {
        id: broadcastSong.id,
        title: broadcastSong.title,
        artist: broadcastSong.artist || user.username,
        url: broadcastSong.url,
        creatorUsername: user.username,
        creatorCivicId: user.civicId,
        priceRights: broadcastSong.priceRights,
        priceOutright: broadcastSong.priceOutright,
        timestamp: Date.now(),
        vaultMediaId: broadcastSong.vaultMediaId
      }
      setFoyerBroadcast(track)
    } else {
      setFoyerBroadcast(null)
    }
  }, [mySongs, foyerFmSharing, user.username, user.civicId])

  // Save songs to localStorage
  useEffect(() => {
    const persistedSongs = mySongs.map(song => ({
      ...song,
      url: (song.vaultMediaId || (typeof song.url === 'string' && song.url.startsWith('blob:'))) ? '' : song.url
    }))
    localStorage.setItem('civicverse:my_music', JSON.stringify(persistedSongs))
  }, [mySongs])

  // Save bought songs to localStorage
  useEffect(() => {
    localStorage.setItem('civicverse:bought_music', JSON.stringify(boughtSongs))
  }, [boughtSongs])

  // Save rented songs to localStorage
  useEffect(() => {
    localStorage.setItem('civicverse:rented_music', JSON.stringify(rentedSongs))
  }, [rentedSongs])

  // Save friends to localStorage
  useEffect(() => {
    localStorage.setItem('civicverse:my_friends', JSON.stringify(friends))
  }, [friends])

  // Close PoP dropdown on outside click
  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (popDropdownRef.current && !popDropdownRef.current.contains(event.target as Node)) {
        setShowPopDropdown(false)
      }
    }
    document.addEventListener('mousedown', handleClickOutside)
    return () => document.removeEventListener('mousedown', handleClickOutside)
  }, [])

  // Universal Audio play/pause handler (works for uploaded, bought, and rented music)
  const togglePlayTrack = (trackId: string, url: string) => {
    if (!audioRef.current || !url) return

    if (currentPlayingId === trackId && isPlayingSong) {
      audioRef.current.pause()
      setIsPlayingSong(false)
    } else {
      setCurrentPlayingId(trackId)
      audioRef.current.src = url
      audioRef.current
        .play()
        .then(() => {
          setIsPlayingSong(true)
        })
        .catch(err => {
          console.warn('Playback error:', err)
          setIsPlayingSong(false)
        })
    }
  }

  // Toggle sharing to Foyer FM
  const handleToggleBroadcast = (songId: string) => {
    setMySongs(prev =>
      prev.map(s => {
        if (s.id === songId) {
          const nextState = !s.isBroadcast
          return { ...s, isBroadcast: nextState }
        }
        return { ...s, isBroadcast: false }
      })
    )
  }

  const handleSongUrlChange = (url: string) => {
    if (newSongVaultMediaId) {
      void deleteVaultMedia(newSongVaultMediaId).catch(error => {
        setVaultMediaError(error instanceof Error ? error.message : 'Temporary audio could not be removed from your Vault.')
      })
      setNewSongVaultMediaId(undefined)
    }
    setNewSongUrl(url)
  }

  const handleCloseAddSongModal = () => {
    if (newSongVaultMediaId) {
      void deleteVaultMedia(newSongVaultMediaId).catch(error => {
        setVaultMediaError(error instanceof Error ? error.message : 'Temporary audio could not be removed from your Vault.')
      })
      setNewSongVaultMediaId(undefined)
      setNewSongUrl('')
      setUploadedFileName('')
    }
    setShowAddSongModal(false)
  }

  const handleAudioFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return

    if (file.type && !file.type.startsWith('audio/')) {
      setVaultMediaError('Select an audio file to add it to your Vault.')
      e.target.value = ''
      return
    }

    const previousMediaId = newSongVaultMediaId
    let savedMediaId: string | undefined
    try {
      const saved = await saveVaultMedia(file)
      savedMediaId = saved.id
      const url = await getVaultMediaObjectUrl(saved.id)
      if (previousMediaId) await deleteVaultMedia(previousMediaId)
      setNewSongVaultMediaId(saved.id)
      setNewSongUrl(url)
      setUploadedFileName(file.name)
      setVaultMediaError('')
      if (!newSongTitle.trim()) {
        const cleanName = file.name.replace(/\.[^/.]+$/, '').replace(/[-_]/g, ' ')
        setNewSongTitle(cleanName)
      }
    } catch (error) {
      if (savedMediaId) {
        try {
          await deleteVaultMedia(savedMediaId)
        } catch (cleanupError) {
          console.warn('[Vault] Could not clean up an incomplete audio upload.', cleanupError)
        }
      }
      setVaultMediaError(error instanceof Error ? error.message : 'Audio file could not be saved to your Vault.')
    } finally {
      e.target.value = ''
    }
  }

  // Handle adding a new song
  const handleAddSong = (e: React.FormEvent) => {
    e.preventDefault()
    if (!newSongTitle.trim() || !newSongUrl.trim()) {
      alert('Please upload an audio file or provide a valid audio URL.')
      return
    }

    const newSong: UserSong = {
      id: 'song_' + Date.now(),
      title: newSongTitle.trim(),
      artist: newSongArtist.trim() || user.username,
      url: newSongUrl.trim(),
      vaultMediaId: newSongVaultMediaId,
      priceRights: Number(newSongPriceRights) || 0.0065,
      priceOutright: Number(newSongPriceOutright) || 0.0774,
      isBroadcast: newSongBroadcast,
      sellerAddress: defaultSellerXmr
    }

    setMySongs(prev => {
      if (newSongBroadcast) {
        return [newSong, ...prev.map(s => ({ ...s, isBroadcast: false }))]
      }
      return [newSong, ...prev]
    })

    setNewSongTitle('')
    setNewSongUrl('')
    setNewSongVaultMediaId(undefined)
    setUploadedFileName('')
    setShowAddSongModal(false)
  }

  const handleDeleteSong = async (songId: string) => {
    const song = mySongs.find(item => item.id === songId)
    if (song?.vaultMediaId) {
      try {
        await deleteVaultMedia(song.vaultMediaId)
      } catch (error) {
        setVaultMediaError(error instanceof Error ? error.message : 'Saved audio could not be deleted.')
        return
      }
    }
    setMySongs(prev => prev.filter(s => s.id !== songId))
    if (isPlayingSong && currentPlayingId === songId && audioRef.current) {
      audioRef.current.pause()
      setIsPlayingSong(false)
      setCurrentPlayingId(null)
    }
  }

  const handleDeleteBoughtSong = (songId: string) => {
    setBoughtSongs(prev => prev.filter(s => s.id !== songId))
    if (isPlayingSong && currentPlayingId === songId && audioRef.current) {
      audioRef.current.pause()
      setIsPlayingSong(false)
      setCurrentPlayingId(null)
    }
  }

  const handleDeleteRentedSong = (songId: string) => {
    setRentedSongs(prev => prev.filter(s => s.id !== songId))
    if (isPlayingSong && currentPlayingId === songId && audioRef.current) {
      audioRef.current.pause()
      setIsPlayingSong(false)
      setCurrentPlayingId(null)
    }
  }

  // Toggle Auto-Renew for Creator Rented Music
  const toggleAutoRenew = (songId: string) => {
    setRentedSongs(prev =>
      prev.map(r => (r.id === songId ? { ...r, autoRenew: !r.autoRenew } : r))
    )
  }

  // Open XMR Checkout with fixed fiat reflection: $1.00/mo rights, $12.00 outright
  const openXmrCheckout = (song: UserSong, type: 'rights' | 'outright') => {
    const amount = type === 'rights' ? (song.priceRights || 0.0065) : (song.priceOutright || 0.0774)
    const fiatAmount = type === 'rights' ? '$1.00 / Month' : '$12.00 Outright'
    const sellerAddress = song.sellerAddress || defaultSellerXmr
    setCheckoutData({
      song,
      type,
      amount,
      fiatAmount,
      sellerAddress
    })
    setCopiedSellerAddress(false)
  }

  // Confirm XMR Sent offline
  const handleConfirmXmrSent = () => {
    if (!checkoutData) return
    const { song, type, amount, fiatAmount } = checkoutData
    const label = type === 'rights' ? 'Media Rights Rental' : 'Full Outright Ownership'

    const receipt = {
      id: 'xmr_rec_' + Date.now(),
      songId: song.id,
      title: song.title,
      artist: song.artist,
      type,
      amount,
      fiatAmount,
      sellerNet: Number((amount * 0.92).toFixed(4)),
      taxTreasuryCut: Number((amount * 0.07).toFixed(4)), // 7% USA Sales Tax
      communityTreasuryCut: Number((amount * 0.01).toFixed(4)), // 1% Protocol Micro-contribution
      sellerAddress: checkoutData.sellerAddress,
      date: new Date().toISOString()
    }

    try {
      const existing = JSON.parse(localStorage.getItem('civicverse:my_music_receipts') || '[]')
      localStorage.setItem('civicverse:my_music_receipts', JSON.stringify([receipt, ...existing]))
    } catch {}

    // Add into Bought or Rented Music tab immediately
    if (type === 'rights') {
      const oneMonth = 30 * 24 * 60 * 60 * 1000
      const now = Date.now()
      setRentedSongs(prev => {
        const existingIdx = prev.findIndex(r => r.id === song.id)
        if (existingIdx >= 0) {
          const currentExp = Math.max(prev[existingIdx].expiresAt, now)
          const updated = [...prev]
          updated[existingIdx] = {
            ...updated[existingIdx],
            expiresAt: currentExp + oneMonth,
            autoRenew: true
          }
          return updated
        }
        return [
          {
            id: song.id,
            title: song.title,
            artist: song.artist,
            url: song.url,
            rentedAt: now,
            expiresAt: now + oneMonth,
            autoRenew: true,
            priceRights: amount,
            sellerAddress: checkoutData.sellerAddress,
            license: 'Media Rights Rental (1 Month)'
          },
          ...prev
        ]
      })
      setMusicTab('rented')
    } else {
      setBoughtSongs(prev => [
        {
          id: song.id,
          title: song.title,
          artist: song.artist,
          url: song.url,
          purchasedAt: Date.now(),
          amountXmr: amount,
          sellerAddress: checkoutData.sellerAddress,
          license: 'Full Outright Ownership & Commercial License'
        },
        ...prev.filter(b => b.id !== song.id)
      ])
      setMusicTab('bought')
    }

    setPurchaseSuccess(
      `✓ Confirmed offline transfer of ${amount} XMR (${fiatAmount}) for "${song.title}" (${label})! ` +
        `Settled wallet-to-wallet: ${(amount * 0.92).toFixed(4)} XMR to creator, ${(amount * 0.07).toFixed(4)} XMR (7% USA Tax), and ${(amount * 0.01).toFixed(4)} XMR (1% Protocol Micro-contribution).`
    )
    setCheckoutData(null)
    setTimeout(() => setPurchaseSuccess(''), 8000)
  }

  // Handle adding a real friend
  const handleAddFriend = (e: React.FormEvent) => {
    e.preventDefault()
    if (!newFriendUsername.trim()) {
      alert('Please enter a username.')
      return
    }

    const newFriend: UserFriend = {
      id: 'friend_' + Date.now(),
      username: newFriendUsername.trim(),
      civicId: newFriendCivicId.trim() || `did:civic:${newFriendUsername.trim().toLowerCase()}`,
      avatar: `https://api.dicebear.com/7.x/avataaars/svg?seed=${encodeURIComponent(newFriendUsername.trim())}`
    }

    setFriends(prev => [newFriend, ...prev])
    setNewFriendUsername('')
    setNewFriendCivicId('')
    setShowAddFriendModal(false)
  }

  const handleRemoveFriend = (friendId: string) => {
    setFriends(prev => prev.filter(f => f.id !== friendId))
  }

  // Handle saving embedded PimpMyProfile code & About Me
  const handleSaveEmbedCode = (code = embedCodeDraft) => {
    setCustomEmbedCode(code)
    setEmbedCodeDraft(code)
    localStorage.setItem(customEmbedStorageKey, code)
    setAboutMeSaveStatus('Layout applied and saved.')
    setTimeout(() => setAboutMeSaveStatus(''), 4000)
  }

  const handleVideoUrlChange = (url: string) => {
    if (newVideoVaultMediaId) {
      void deleteVaultMedia(newVideoVaultMediaId).catch(error => {
        setVaultMediaError(error instanceof Error ? error.message : 'Temporary video could not be removed from your Vault.')
      })
      setNewVideoVaultMediaId(undefined)
    }
    setNewVideoUrl(url)
  }

  const handleCloseAddVideoModal = () => {
    if (newVideoVaultMediaId) {
      void deleteVaultMedia(newVideoVaultMediaId).catch(error => {
        setVaultMediaError(error instanceof Error ? error.message : 'Temporary video could not be removed from your Vault.')
      })
      setNewVideoVaultMediaId(undefined)
      setNewVideoUrl('')
      setUploadedVideoFileName('')
    }
    setShowAddVideoModal(false)
  }

  const handleVideoFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return

    if (file.type && !file.type.startsWith('video/')) {
      setVaultMediaError('Select a video file to add it to your Vault.')
      e.target.value = ''
      return
    }

    const previousMediaId = newVideoVaultMediaId
    let savedMediaId: string | undefined
    try {
      const saved = await saveVaultMedia(file)
      savedMediaId = saved.id
      const url = await getVaultMediaObjectUrl(saved.id)
      if (previousMediaId) await deleteVaultMedia(previousMediaId)
      setNewVideoVaultMediaId(saved.id)
      setNewVideoUrl(url)
      setUploadedVideoFileName(file.name)
      setVaultMediaError('')
      if (!newVideoTitle.trim()) {
        const cleanName = file.name.replace(/\.[^/.]+$/, '').replace(/[-_]/g, ' ')
        setNewVideoTitle(cleanName)
      }
    } catch (error) {
      if (savedMediaId) {
        try {
          await deleteVaultMedia(savedMediaId)
        } catch (cleanupError) {
          console.warn('[Vault] Could not clean up an incomplete video upload.', cleanupError)
        }
      }
      setVaultMediaError(error instanceof Error ? error.message : 'Video file could not be saved to your Vault.')
    } finally {
      e.target.value = ''
    }
  }

  const handleGalleryArtworkUpload = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    event.target.value = ''
    setGalleryUploadError('')
    if (!file) return
    if (isGuestMode) {
      setGalleryUploadError('Unlock your Civic ID to upload artwork to the community Gallery.')
      return
    }

    setIsUploadingArtwork(true)
    try {
      await uploadGalleryArtwork(file)
    } catch (error) {
      setGalleryUploadError(error instanceof Error ? error.message : 'The artwork could not be uploaded.')
    } finally {
      setIsUploadingArtwork(false)
    }
  }

  // Handle Add New Video
  const handleAddVideo = (e: React.FormEvent) => {
    e.preventDefault()
    if (!newVideoTitle.trim() || !newVideoUrl.trim()) {
      alert('Please upload a video file or provide a valid video URL.')
      return
    }

    const newVid: UserVideo = {
      id: 'video_' + Date.now(),
      title: newVideoTitle.trim(),
      description: newVideoDesc.trim(),
      url: newVideoUrl.trim(),
      vaultMediaId: newVideoVaultMediaId,
      creatorUsername: user.username,
      creatorCivicId: user.civicId,
      uploadedAt: Date.now(),
      shareToCivicWatch: newVideoCivicWatch,
      shareToBillboards: newVideoBillboards
    }

    setMyVideos(prev => [newVid, ...prev])
    setNewVideoTitle('')
    setNewVideoDesc('')
    setNewVideoUrl('')
    setNewVideoVaultMediaId(undefined)
    setUploadedVideoFileName('')
    setShowAddVideoModal(false)
  }

  // Handle Delete Video
  const handleDeleteVideo = async (videoId: string) => {
    const video = myVideos.find(item => item.id === videoId)
    if (video?.vaultMediaId) {
      try {
        await deleteVaultMedia(video.vaultMediaId)
      } catch (error) {
        setVaultMediaError(error instanceof Error ? error.message : 'Saved video could not be deleted.')
        return
      }
    }
    setMyVideos(prev => prev.filter(v => v.id !== videoId))
    if (playingVideo?.id === videoId) setPlayingVideo(null)
    if (settingsVideo?.id === videoId) setSettingsVideo(null)
  }

  // Quick toggle CivicWatch broadcast
  const handleToggleCivicWatch = (videoId: string) => {
    setMyVideos(prev =>
      prev.map(v => (v.id === videoId ? { ...v, shareToCivicWatch: !v.shareToCivicWatch } : v))
    )
  }

  // Quick toggle Billboards broadcast
  const handleToggleBillboards = (videoId: string) => {
    setMyVideos(prev =>
      prev.map(v => (v.id === videoId ? { ...v, shareToBillboards: !v.shareToBillboards } : v))
    )
  }

  // Open Video Settings Menu
  const openVideoSettings = (vid: UserVideo) => {
    setSettingsVideo(vid)
    setEditVideoTitle(vid.title)
    setEditVideoDesc(vid.description || '')
    setEditVideoCivicWatch(vid.shareToCivicWatch)
    setEditVideoBillboards(vid.shareToBillboards)
  }

  // Save Video Settings Menu
  const handleSaveVideoSettings = (e: React.FormEvent) => {
    e.preventDefault()
    if (!settingsVideo) return
    setMyVideos(prev =>
      prev.map(v =>
        v.id === settingsVideo.id
          ? {
              ...v,
              title: editVideoTitle.trim() || v.title,
              description: editVideoDesc.trim(),
              shareToCivicWatch: editVideoCivicWatch,
              shareToBillboards: editVideoBillboards
            }
          : v
      )
    )
    setSettingsVideo(null)
  }

  // PoP verification handlers
  const startVerification = () => {
    const code = Math.floor(100000 + Math.random() * 900000).toString()
    setVerifCode(code)
    setVerifying(true)
    setVerifStep(1)
    setShowPopDropdown(false)

    if (user.attestationCount === 0) {
      updateUser({ attestationCount: 1 })
    }
  }

  const handleNextVerifStep = () => {
    if (verifStep === 1) {
      setVerifStep(2)
    } else if (verifStep === 2) {
      if (peerPassInput.length === 6) {
        setVerifError('')
        const nextCount = (user.attestationCount || 0) + 1

        if (nextCount >= 3) {
          updateUser({ attestationCount: 3, verificationLevel: 2 })
          setVerifStep(3)
        } else {
          updateUser({ attestationCount: nextCount })
          const newCode = Math.floor(100000 + Math.random() * 900000).toString()
          setVerifCode(newCode)
          setPeerPassInput('')
          setVerifStep(1)
        }
      } else {
        setVerifError('Please enter the 6-digit password from your peer.')
      }
    }
  }

  const handleExportBackup = async () => {
    try {
      const backupData = {
        version: '1.7',
        timestamp: Date.now(),
        did: user.civicId,
        username: user.username,
        aboutMe,
        customEmbedCode,
        songs: mySongs,
        friends
      }
      const blob = new Blob([JSON.stringify(backupData, null, 2)], { type: 'application/json' })
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = `Vault_Backup_${user.username}.json`
      document.body.appendChild(link)
      link.click()
      document.body.removeChild(link)
      URL.revokeObjectURL(url)
    } catch (e) {
      alert('Failed to generate backup: ' + (e instanceof Error ? e.message : String(e)))
    }
  }

  const handleCopyUrl = () => {
    const url = window.location.origin + '/vault'
    navigator.clipboard.writeText(url)
    setCopiedUrl(true)
    setTimeout(() => setCopiedUrl(false), 2000)
  }

  return (
    <div className={`cv-vault-profile-root relative min-h-screen ${hasCustomTheme ? 'bg-transparent' : 'bg-[#070b14]/30'} text-white font-sans pb-24 transition-colors duration-500`}>
      {/* Hidden audio element for universal track playback (uploaded, bought, rented) */}
      <audio
        ref={audioRef}
        onEnded={() => {
          setIsPlayingSong(false)
          setCurrentPlayingId(null)
        }}
      />

      {/* Brushed Stainless Steel Official Custom Styles with Translucent Glass effect */}
      <style>{`
        .myspace-table-header {
          background: repeating-linear-gradient(
            0deg,
            rgba(255, 255, 255, 0.035) 0px,
            rgba(255, 255, 255, 0.035) 1px,
            transparent 1px,
            transparent 2px
          ),
          linear-gradient(
            135deg,
            rgba(42, 51, 66, 0.72) 0%,
            rgba(56, 68, 87, 0.72) 25%,
            rgba(34, 42, 54, 0.72) 50%,
            rgba(60, 73, 92, 0.72) 75%,
            rgba(42, 51, 66, 0.72) 100%
          ) !important;
          backdrop-filter: blur(12px);
          -webkit-backdrop-filter: blur(12px);
          border-bottom: 1px solid rgba(62, 76, 98, 0.5);
          color: #e2e8f0;
          font-weight: 800;
          font-size: 11px;
          text-transform: uppercase;
          letter-spacing: 0.06em;
          padding: 8px 12px;
          box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.12), inset 0 -1px 0 rgba(0, 0, 0, 0.4);
        }
        .myspace-box {
          background: repeating-linear-gradient(
            0deg,
            rgba(255, 255, 255, 0.02) 0px,
            rgba(255, 255, 255, 0.02) 1px,
            transparent 1px,
            transparent 2px
          ),
          linear-gradient(
            180deg,
            rgba(23, 29, 38, 0.62) 0%,
            rgba(16, 20, 27, 0.72) 100%
          ) !important;
          backdrop-filter: blur(16px);
          -webkit-backdrop-filter: blur(16px);
          border: 1px solid rgba(46, 59, 78, 0.55);
          box-shadow: 0 10px 28px rgba(0, 0, 0, 0.4), inset 0 1px 0 rgba(255, 255, 255, 0.06);
        }
        .bg-stainless-steel-panel {
          background: repeating-linear-gradient(
            0deg,
            rgba(255, 255, 255, 0.02) 0px,
            rgba(255, 255, 255, 0.02) 1px,
            transparent 1px,
            transparent 2px
          ),
          linear-gradient(
            180deg,
            rgba(26, 32, 42, 0.65) 0%,
            rgba(17, 21, 28, 0.75) 100%
          ) !important;
          backdrop-filter: blur(16px);
          -webkit-backdrop-filter: blur(16px);
        }
        .bg-stainless-steel {
          background: repeating-linear-gradient(
            0deg,
            rgba(255, 255, 255, 0.035) 0px,
            rgba(255, 255, 255, 0.035) 1px,
            transparent 1px,
            transparent 2px
          ),
          linear-gradient(
            135deg,
            rgba(38, 45, 58, 0.82) 0%,
            rgba(53, 62, 79, 0.82) 20%,
            rgba(34, 40, 52, 0.82) 40%,
            rgba(63, 73, 92, 0.82) 60%,
            rgba(36, 43, 55, 0.82) 80%,
            rgba(47, 55, 71, 0.82) 100%
          ) !important;
          backdrop-filter: blur(14px);
          -webkit-backdrop-filter: blur(14px);
        }
        .myspace-box div[class*="bg-[#111620]"],
        .myspace-box div[class*="bg-[#151c27]"],
        .myspace-box div[class*="bg-[#0c1017]"],
        .myspace-box div[class*="bg-[#141b27]"],
        .myspace-box div[class*="bg-[#10151e]"],
        .myspace-box div[class*="bg-[#0d121a]"],
        .bg-stainless-steel-panel div[class*="bg-[#111620]"],
        .bg-stainless-steel-panel div[class*="bg-[#151c27]"],
        .bg-stainless-steel-panel div[class*="bg-[#0c1017]"],
        .bg-stainless-steel-panel div[class*="bg-[#141b27]"],
        .bg-stainless-steel-panel div[class*="bg-[#10151e]"],
        .bg-stainless-steel-panel div[class*="bg-[#0d121a]"] {
          background-color: rgba(17, 22, 32, 0.62) !important;
          backdrop-filter: blur(8px);
          -webkit-backdrop-filter: blur(8px);
        }
        .vault-storefront-sign {
          isolation: isolate;
          overflow: hidden;
          border: 1px solid rgba(103, 232, 249, 0.7);
          border-radius: 10px;
          background: linear-gradient(115deg, rgba(4, 10, 26, 0.96), rgba(16, 26, 54, 0.94));
          box-shadow: 0 0 18px rgba(34, 211, 238, 0.38), inset 0 0 18px rgba(34, 211, 238, 0.12);
          backdrop-filter: blur(8px);
        }
        .vault-storefront-sign-copy {
          display: block;
          width: 100%;
          overflow: hidden;
          color: #cffafe;
          font: 900 14px/1.25 ui-monospace, SFMono-Regular, Menlo, monospace;
          letter-spacing: 0.12em;
          text-align: center;
          text-shadow: 0 0 7px currentColor, 0 0 18px currentColor;
        }
        .vault-storefront-sign--neon { animation: vault-sign-neon 2.4s ease-in-out infinite; }
        .vault-storefront-sign--marquee .vault-storefront-sign-copy { width: max-content; min-width: 100%; animation: vault-sign-marquee 12s linear infinite; }
        .vault-storefront-sign--scanline::after { content: ''; position: absolute; inset: 0; z-index: -1; pointer-events: none; background: repeating-linear-gradient(0deg, transparent 0 4px, rgba(103,232,249,.13) 5px, transparent 6px); animation: vault-sign-scan 5s linear infinite; }
        .vault-storefront-sign--rainbow .vault-storefront-sign-copy { animation: vault-sign-hue 6s linear infinite; }
        .vault-storefront-sign--glitch .vault-storefront-sign-copy { animation: vault-sign-glitch 2.8s steps(1,end) infinite; }
        @keyframes vault-sign-neon { 0%,100% { box-shadow: 0 0 14px rgba(34,211,238,.3), inset 0 0 12px rgba(34,211,238,.1); } 50% { box-shadow: 0 0 28px rgba(34,211,238,.78), inset 0 0 22px rgba(34,211,238,.22); } }
        @keyframes vault-sign-marquee { from { transform: translateX(0); } to { transform: translateX(-22%); } }
        @keyframes vault-sign-scan { from { transform: translateY(-45%); } to { transform: translateY(45%); } }
        @keyframes vault-sign-hue { from { filter: hue-rotate(0deg); } to { filter: hue-rotate(360deg); } }
        @keyframes vault-sign-glitch { 0%,92%,100% { transform: none; text-shadow: 0 0 7px currentColor; } 93% { transform: translateX(2px); text-shadow: -2px 0 #fb7185, 2px 0 #67e8f9; } 95% { transform: translateX(-2px); text-shadow: 2px 0 #fb7185, -2px 0 #67e8f9; } }
      `}</style>

      {/* The shared Apartment Night Rain wallpaper remains the base until a custom Vault background is set. */}
      <video
        className="fixed inset-0 z-0 h-full w-full pointer-events-none object-cover opacity-100 transition-opacity duration-700"
        src={VAULT_DEFAULT_BACKGROUND_URL}
        autoPlay
        loop
        muted
        playsInline
        preload="auto"
        aria-hidden="true"
      />
      {hasCustomTheme && customBgUrl && (
        <div
          className="fixed inset-0 z-0 pointer-events-none transition-all duration-700"
          style={{
            backgroundImage: `url("${customBgUrl}")`,
            backgroundColor: customBgColor || '#0a0d14',
            backgroundSize: 'cover',
            backgroundPosition: 'center',
            backgroundRepeat: 'repeat',
            backgroundAttachment: 'fixed'
          }}
        />
      )}
      <div className={`fixed inset-0 z-0 pointer-events-none ${hasCustomTheme ? 'bg-black/20' : 'bg-gradient-to-b from-[#070b14]/15 via-transparent to-[#070b14]/20'}`} />

      {/* ========================================================================= */}
      {/* 1. BRUSHED STAINLESS STEEL CIVICVERSE HEADER & METAVERSE IDENTITY          */}
      {/* ========================================================================= */}
      <header className="relative z-40 bg-stainless-steel border-b border-stainless-steel text-white shadow-[0_12px_32px_rgba(0,0,0,0.6)]">
        <div className="container mx-auto max-w-6xl px-3 py-1.5 grid grid-cols-1 md:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2 text-xs">
          <div className="flex items-center gap-3 justify-self-start md:col-start-1 md:row-start-1">
            <div className="flex items-center gap-2.5">
              <img
                src={CIVICVERSE_LOGO}
                onError={e => {
                  ;(e.currentTarget as HTMLImageElement).src = './Civicverselogo.png'
                }}
                alt="CivicVerse"
                className="w-7 h-7 rounded-full object-cover border border-orange-500/60 shadow-[0_0_12px_rgba(255,107,0,0.6)]"
              />
              <span className="font-display font-black text-sm tracking-wide text-white drop-shadow-[0_0_8px_rgba(255,255,255,0.25)]">
                civicverse.github.io
              </span>
              <span className="hidden sm:inline-block text-[10px] text-gray-300 font-normal italic pl-2.5 border-l border-[#4a5568]">
                A civilian owned and governed decentralized non custodial 3d social metaverse
              </span>
            </div>
          </div>

          {/* Citizen search takes the former PoP position at the top right */}
          <div className="contents">
            <div className="flex items-center justify-self-end bg-[#141b27]/90 border border-stainless-steel rounded px-2.5 py-1 md:col-start-3 md:row-start-1">
              <span className="text-gray-400 text-[11px] pr-2 font-mono">Citizen Search:</span>
              <input
                type="text"
                placeholder="Find username / DID..."
                className="bg-transparent border-none text-[11px] text-white focus:outline-none w-36 font-mono placeholder-gray-500"
              />
              <button className="bg-[#242d3a] hover:bg-[#323d4e] border border-cyan-400/40 text-cyan-300 text-[10px] font-black px-2 py-0.5 rounded ml-1 transition">
                GO
              </button>
            </div>

          </div>
        </div>

        {/* Top Navbar with Main Portals */}
        <nav className="bg-stainless-steel-panel border-t border-stainless-steel text-gray-200">
          <div className="container mx-auto max-w-6xl px-3 flex flex-wrap items-center justify-between gap-1 overflow-visible text-[11px] font-bold py-1.5 scrollbar-none">
            <div className="flex items-center space-x-1 sm:space-x-2 shrink-0">
              <span className="text-cyan-400 font-black px-2.5 py-0.5 bg-[#141b27] border border-cyan-500/40 rounded">
                MY VAULT
              </span>
              <span className="text-gray-500">|</span>
              <button onClick={() => nav('/foyer')} className="hover:text-cyan-300 hover:underline px-2 py-0.5 transition">
                🌐 Gathering Grounds
              </button>
              <span className="text-gray-500">|</span>
              <button onClick={() => nav('/civicwatch')} className="hover:text-cyan-300 hover:underline px-2 py-0.5 transition">
                📋 CivicWatch
              </button>
              <span className="text-gray-500">|</span>
              <button onClick={() => nav('/governance')} className="hover:text-cyan-300 hover:underline px-2 py-0.5 transition">
                🏛️ Governance
              </button>
              <span className="text-gray-500">|</span>
              <button onClick={() => nav('/treasury')} className="hover:text-cyan-300 hover:underline px-2 py-0.5 transition">
                🏦 Treasury
              </button>
              <span className="text-gray-500">|</span>
              <button onClick={() => nav('/mining-pool')} className="hover:text-cyan-300 hover:underline px-2 py-0.5 transition">
                ⛏️ Mining Pool
              </button>
              <span className="text-gray-500">|</span>
              <div className="relative inline-block">
                <button
                  type="button"
                  onClick={() => setShowSettingsDropdown(!showSettingsDropdown)}
                  className={`hover:text-cyan-300 px-2.5 py-0.5 rounded transition flex items-center gap-1 font-bold ${
                    showSettingsDropdown
                      ? 'bg-cyan-500 text-black shadow'
                      : 'text-cyan-300 hover:bg-white/10'
                  }`}
                  title="Broadcast & Sharing Settings"
                >
                  <Settings className="w-3.5 h-3.5" />
                  <span>Settings</span>
                  <ChevronDown className={`w-3 h-3 transition-transform ${showSettingsDropdown ? 'rotate-180' : ''}`} />
                </button>

                {/* Dropdown Feature */}
                {showSettingsDropdown && (
                  <div className="absolute right-0 sm:left-0 top-full mt-2 w-80 max-w-[calc(100vw-1.5rem)] max-h-[calc(100vh-5rem)] overflow-y-auto overscroll-contain touch-pan-y bg-stainless-steel-panel border-2 border-stainless-steel rounded-xl shadow-[0_15px_50px_rgba(0,0,0,0.85)] p-3.5 z-50 text-white animate-fade-in backdrop-blur-xl">
                    <div className="flex items-center justify-between border-b border-white/10 pb-2 mb-3">
                      <span className="text-xs font-black uppercase tracking-wider text-cyan-300 flex items-center gap-1.5">
                        <Settings className="w-3.5 h-3.5 text-cyan-400" /> Broadcast & Privacy
                      </span>
                      <button
                        type="button"
                        onClick={() => setShowSettingsDropdown(false)}
                        className="text-gray-400 hover:text-white text-xs px-1"
                      >
                        ✕
                      </button>
                    </div>

                    <div className="space-y-3 mb-3">
                      <section className="rounded-lg border border-cyan-400/25 bg-[#0e131b]/80 p-2.5">
                        <div className="mb-2 flex items-center justify-between gap-2">
                          <div>
                            <div className="text-[11px] font-bold text-white flex items-center gap-1"><Monitor className="h-3 w-3 text-cyan-400" /> Game Graphics</div>
                            <p className="text-[9px] text-gray-400">Choose the look and frame-rate budget for your device.</p>
                          </div>
                          <span className="shrink-0 rounded border border-cyan-300/20 px-1.5 py-0.5 text-[8px] font-black uppercase text-cyan-200">{GRAPHICS_PRESETS[graphicsQuality].label}</span>
                        </div>
                        <div className="grid grid-cols-3 gap-1.5">
                          {(['low', 'medium', 'high'] as GraphicsQuality[]).map(quality => (
                            <button
                              key={quality}
                              type="button"
                              onClick={() => handleGraphicsQualityChange(quality)}
                              aria-pressed={graphicsQuality === quality}
                              className={`rounded-md border px-2 py-1.5 text-left transition ${graphicsQuality === quality ? 'border-cyan-300 bg-cyan-400/15 text-cyan-100 shadow-[0_0_10px_rgba(34,211,238,.12)]' : 'border-white/10 bg-black/20 text-gray-300 hover:border-cyan-300/40'}`}
                            >
                              <span className="block text-[10px] font-black uppercase">{GRAPHICS_PRESETS[quality].label}</span>
                              <span className="mt-0.5 block text-[8px] leading-tight text-gray-400">{GRAPHICS_PRESETS[quality].description}</span>
                            </button>
                          ))}
                        </div>
                      </section>

                      <section className="rounded-lg border border-cyan-400/25 bg-[#0e131b]/80 p-2.5">
                        <div className="flex items-center justify-between gap-2.5">
                          <div className="min-w-0">
                            <div className="text-[11px] font-bold text-white">Phone & Tablet Touch Controls</div>
                            <p className="text-[9px] leading-tight text-gray-400">
                              Landscape-first controls on supported phones and tablets only.
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={handleTouchControlsToggle}
                            aria-pressed={touchControlsEnabled}
                            className={`shrink-0 rounded px-2.5 py-1 text-[10px] font-black uppercase tracking-wider transition ${
                              touchControlsEnabled
                                ? 'bg-emerald-500 text-black shadow-[0_0_8px_rgba(16,185,129,0.4)]'
                                : 'border border-[#3e4f68] bg-[#1e2736] text-gray-300'
                            }`}
                          >
                            {touchControlsEnabled ? 'ON' : 'OFF'}
                          </button>
                        </div>
                      </section>

                      {/* Master Public Media Sharing Toggle */}
                      <div className="bg-[#0e131b]/80 border border-[#2e3b4e] rounded-lg p-2.5 flex items-center justify-between gap-2.5">
                        <div className="min-w-0">
                          <div className="text-[11px] font-bold text-white flex items-center gap-1">
                            <Share2 className="w-3 h-3 text-cyan-400" />
                            <span>Public Media Sharing</span>
                          </div>
                          <p className="text-[9px] text-gray-400 leading-tight">
                            Stream videos to CivicWatch HUD & buildings.
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleToggleGlobalSharing()}
                          className={`px-2.5 py-1 rounded text-[10px] font-black uppercase tracking-wider transition shrink-0 ${
                            globalSharing
                              ? 'bg-emerald-500 hover:bg-emerald-400 text-black shadow-[0_0_8px_rgba(16,185,129,0.4)]'
                              : 'bg-[#1e2736] hover:bg-[#2a374b] text-gray-300 border border-[#3e4f68]'
                          }`}
                        >
                          {globalSharing ? 'ON' : 'OFF'}
                        </button>
                      </div>

                      {/* Music to Foyer FM Broadcast Toggle */}
                      <div className="bg-[#0e131b]/80 border border-[#2e3b4e] rounded-lg p-2.5 flex items-center justify-between gap-2.5">
                        <div className="min-w-0">
                          <div className="text-[11px] font-bold text-white flex items-center gap-1">
                            <Radio className="w-3 h-3 text-orange-400" />
                            <span>Music to Foyer FM</span>
                          </div>
                          <p className="text-[9px] text-gray-400 leading-tight">
                            Broadcast vault music live on Foyer FM.
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleToggleFoyerFmSharing()}
                          className={`px-2.5 py-1 rounded text-[10px] font-black uppercase tracking-wider transition shrink-0 ${
                            foyerFmSharing
                              ? 'bg-orange-500 hover:bg-orange-400 text-black shadow-[0_0_8px_rgba(249,115,22,0.4)]'
                              : 'bg-[#1e2736] hover:bg-[#2a374b] text-gray-300 border border-[#3e4f68]'
                          }`}
                        >
                          {foyerFmSharing ? 'ON' : 'OFF'}
                        </button>
                      </div>
                    </div>

                    <details className="rounded-lg border border-[#2e3b4e] bg-[#0e131b]/80 p-2.5">
                      <summary className="cursor-pointer text-[10px] font-black uppercase tracking-widest text-cyan-200">Customize welcome sign</summary>
                      <div className="mt-3 grid gap-2">
                        <label className="block text-[9px] font-bold uppercase tracking-widest text-gray-400">
                          Guest welcome banner
                          <input value={storefrontBannerDraft} maxLength={90} onChange={event => setStorefrontBannerDraft(event.target.value)} placeholder="Welcome to my Vault!"
                            className="mt-1.5 w-full rounded-lg border border-[#2e3b4e] bg-[#070b12] px-3 py-2 text-xs font-mono text-white focus:border-cyan-400 focus:outline-none" />
                        </label>
                        <label className="block text-[9px] font-bold uppercase tracking-widest text-gray-400">
                          Animation
                          <select value={storefrontStyleDraft} onChange={event => setStorefrontStyleDraft(event.target.value as VaultSignStyle)}
                            className="mt-1.5 w-full rounded-lg border border-[#2e3b4e] bg-[#070b12] px-2 py-2 text-xs text-white focus:border-cyan-400 focus:outline-none">
                            {VAULT_SIGN_STYLES.map(option => <option key={option.id} value={option.id}>{option.label}</option>)}
                          </select>
                        </label>
                        <button type="button" onClick={saveStorefrontSign} className="rounded-lg bg-cyan-400 px-3 py-2 text-[10px] font-black uppercase text-slate-950 hover:bg-cyan-300">Save sign</button>
                      </div>
                      {storefrontSaveStatus && <p role="status" className="mt-2 text-[10px] font-bold text-emerald-300">{storefrontSaveStatus}</p>}
                    </details>

                    <button
                      type="button"
                      onClick={() => { logout(); nav('/signin'); }}
                      className="w-full rounded-lg border border-red-400/30 bg-red-950/30 px-3 py-2 text-left text-[10px] font-black uppercase tracking-wider text-red-300 hover:bg-red-900/40"
                    >
                      Sign Out
                    </button>

                    {/* Status Pill Footer */}
                    <div className="text-[9px] font-mono text-gray-400 pt-2 border-t border-white/5 flex items-center justify-between">
                      <span>CivicWatch: <strong className={globalSharing ? 'text-cyan-300' : 'text-gray-500'}>{globalSharing ? 'Active' : 'Muted'}</strong></span>
                      <span>Foyer FM: <strong className={foyerFmSharing && mySongs.some(s => s.isBroadcast) ? 'text-orange-300' : 'text-gray-500'}>{foyerFmSharing && mySongs.some(s => s.isBroadcast) ? 'On Air' : 'Private'}</strong></span>
                    </div>
                  </div>
                )}
              </div>
            </div>

            <div className="relative shrink-0" ref={popDropdownRef}>
              <button
                type="button"
                onClick={() => setShowPopDropdown(!showPopDropdown)}
                className={`flex items-center gap-2 rounded border px-3 py-1.5 text-[10px] font-black uppercase tracking-wider ${user.verificationLevel === 2 ? 'border-purple-400 bg-purple-950/80 text-purple-300' : 'border-[#3e4c62] bg-[#1b2330] text-gray-200 hover:bg-[#232c3d]'}`}
              >
                <Shield className="h-3.5 w-3.5 text-cyan-400" />
                PoP: {user.verificationLevel === 2 ? 'Verified ✓' : `${user.attestationCount || 0}/3`}
                {showPopDropdown ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
              </button>
              {showPopDropdown && (
                <div className="absolute right-0 top-full z-50 mt-2 w-80 max-w-[calc(100vw-1.5rem)] rounded-xl border border-cyan-500/60 bg-[#131923] p-4 text-left shadow-[0_15px_50px_rgba(0,0,0,0.85)] backdrop-blur-xl">
                  <div className="mb-3 flex items-center justify-between border-b border-white/10 pb-2">
                    <span className="text-xs font-black uppercase tracking-wider text-cyan-300">Proof of Personhood</span>
                    <button type="button" onClick={() => setShowPopDropdown(false)} className="text-xs text-gray-400 hover:text-white">Close</button>
                  </div>
                  <p className="mb-3 text-[11px] text-gray-300">Physical attestations: {user.attestationCount || 0} of 3 verified</p>
                  {user.verificationLevel === 2 ? (
                    <p className="rounded-lg border border-purple-500/50 bg-purple-950/50 p-2 text-center text-[10px] font-black text-purple-300">PURPLE CHECK IDENTITY ACTIVE</p>
                  ) : (
                    <button type="button" onClick={startVerification} className="w-full rounded-lg bg-cyan-400 px-3 py-2 text-[10px] font-black uppercase text-slate-950 hover:bg-cyan-300">
                      {verifying ? 'Verifying…' : 'Start peer verification'}
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>
        </nav>
      </header>

      <div className="container mx-auto max-w-6xl px-3 pt-3">
        {isGuestMode ? (
          <div className="p-3 bg-stainless-steel border border-cyan-500/40 rounded-xl flex flex-wrap items-center justify-between gap-2 shadow-lg">
            <div>
              <p className="text-xs font-black uppercase text-white tracking-wider">Preview Session</p>
              <p className="text-[10px] text-gray-300">You are editing your vault profile in preview mode.</p>
            </div>
            <button
              onClick={() => nav('/signup')}
              className="bg-cyan-500 hover:bg-cyan-400 text-black font-black text-xs px-3 py-1.5 rounded-lg uppercase tracking-wider transition"
            >
              Mint Real CivicID
            </button>
          </div>
        ) : (
          <div className={`vault-storefront-sign vault-storefront-sign--${storefrontStyle} rounded-xl px-4 py-3`}>
            <div className="vault-sign-content relative z-10 flex items-center justify-center">
              <span className="vault-storefront-sign-copy">{storefrontBanner}</span>
            </div>
          </div>
        )}
      </div>

      {/* Purchase Notification Banner */}
      {purchaseSuccess && (
        <div className="container mx-auto max-w-6xl px-3 pt-3">
          <div className="p-3 bg-emerald-950/80 border-2 border-emerald-400 rounded-xl text-emerald-300 text-xs font-bold text-center animate-bounce shadow-[0_0_20px_rgba(16,185,129,0.4)]">
            {purchaseSuccess}
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* 2. CLASSIC 2-COLUMN BRUSHED STAINLESS STEEL PROFILE LAYOUT                */}
      {/* ========================================================================= */}
      <main className="container mx-auto max-w-6xl px-3 pt-3 relative z-10">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
          {/* ----------------------------------------------------------------------- */}
          {/* LEFT COLUMN: User Header, 3D AVATAR (ONLY Wardrobe link at bottom), Tools */}
          {/* ----------------------------------------------------------------------- */}
          <div className="lg:col-span-5 space-y-4">
            {/* 3D AVATAR DIRECTLY RENDERED (NO EXTRA EDIT AT TOP, NO EXPORT IN STRIP) */}
            <div className="myspace-box rounded-lg overflow-hidden border border-stainless-steel shadow-[0_0_20px_rgba(0,0,0,0.5)]">
              <div className="myspace-table-header flex items-center justify-between">
                <span className="cv-vault-username-banner flex items-center gap-1.5 font-black uppercase">
                  <span className="w-2 h-2 rounded-full bg-cyan-400 animate-ping" />
                  {user.username}
                </span>
              </div>

              {/* 3D Character Canvas */}
              <div className="relative w-full h-[860px] bg-gradient-to-b from-[#161d28] via-[#0d121a] to-black">
                <CharacterViewer
                  config={
                    user.character || {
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
                  }
                  className="w-full h-full"
                  animate={true}
                  scale={1.9}
                  withLocalBackdrop
                  backdropStorageKey={avatarBackdropStorageKey}
                />

                <div className="absolute bottom-2 right-2 bg-black/80 border border-purple-500/40 backdrop-blur-md px-2 py-0.5 rounded text-[9px] font-mono text-purple-300">
                  PoP: {user.attestationCount || 1}/3
                </div>
              </div>

              {/* Avatar sub-strip - SINGLE WARDROBE LINK, NO EXPORT HERE */}
              <div className="bg-[#141b26] border-t border-stainless-steel p-2.5 text-center text-xs">
                <button
                  onClick={() => nav('/wardrobe')}
                  className="text-cyan-400 hover:text-cyan-300 font-bold transition flex items-center justify-center gap-1.5 mx-auto"
                >
                  <span>Customize in Wardrobe</span>
                  <span>↗</span>
                </button>
              </div>
            </div>

            {/* CONTACTING BOX */}
            <div className="myspace-box cv-vault-contact-actions rounded-lg overflow-hidden">
              <div className="myspace-table-header">Contacting {user.username}</div>
              <div className="p-3 bg-[#111620] grid grid-cols-2 gap-2 text-xs">
                <button
                  onClick={() => alert(`Direct message opened for ${user.username}`)}
                  className="flex items-center gap-2 p-1.5 rounded hover:bg-white/10 text-gray-200 transition text-left"
                >
                  <Send className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
                  <span className="truncate">Send Message</span>
                </button>
                <button
                  onClick={handleCopyUrl}
                  className="flex items-center gap-2 p-1.5 rounded hover:bg-white/10 text-gray-200 transition text-left"
                >
                  <Copy className="w-3.5 h-3.5 text-pink-400 shrink-0" />
                  <span className="truncate">Forward to Friend</span>
                </button>
                <button
                  onClick={() => setShowAddFriendModal(true)}
                  className="flex items-center gap-2 p-1.5 rounded hover:bg-white/10 text-gray-200 transition text-left"
                >
                  <UserPlus className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                  <span className="truncate">Add to Friends</span>
                </button>
                <button
                  onClick={() => alert(`Added ${user.username} to Favorites!`)}
                  className="flex items-center gap-2 p-1.5 rounded hover:bg-white/10 text-gray-200 transition text-left"
                >
                  <Heart className="w-3.5 h-3.5 text-red-400 shrink-0" />
                  <span className="truncate">Add to Favorites</span>
                </button>
                <button
                  onClick={() => alert(`Citizen blocked.`)}
                  className="flex items-center gap-2 p-1.5 rounded hover:bg-white/10 text-gray-200 transition text-left"
                >
                  <Lock className="w-3.5 h-3.5 text-gray-400 shrink-0" />
                  <span className="truncate">Block User</span>
                </button>
                <button
                  onClick={() => nav('/governance')}
                  className="flex items-center gap-2 p-1.5 rounded hover:bg-white/10 text-gray-200 transition text-left"
                >
                  <UserCheck className="w-3.5 h-3.5 text-purple-400 shrink-0" />
                  <span className="truncate">Add to Guild</span>
                </button>
                <button
                  onClick={() => setShowPopDropdown(true)}
                  className="flex items-center gap-2 p-1.5 rounded hover:bg-white/10 text-gray-200 transition text-left"
                >
                  <Shield className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
                  <span className="truncate">Attest Peer (PoP)</span>
                </button>
              </div>
            </div>

            {/* URL BOX */}
            <div className="myspace-box rounded-lg p-3">
              <div className="text-[10px] font-black uppercase text-gray-400 mb-1">Citizen Vault URL:</div>
              <div className="flex items-center gap-2 bg-[#0e131b] border border-[#2e3b4e] rounded p-2 text-xs font-mono">
                <span className="truncate text-cyan-300">https://civicverse.github.io/vault/{user.username}</span>
                <button
                  onClick={handleCopyUrl}
                  className="shrink-0 text-[10px] bg-white/10 hover:bg-white/20 px-2 py-0.5 rounded text-white font-sans transition"
                >
                  {copiedUrl ? 'COPIED!' : 'COPY'}
                </button>
              </div>
            </div>

            {/* CITIZEN DETAILS TABLE */}
            <div className="myspace-box rounded-lg overflow-hidden">
              <div className="myspace-table-header">{user.username}'s Details</div>
              <div className="p-3 bg-[#111620] text-xs divide-y divide-[#2e3b4e] space-y-2">
                <div className="flex pt-1">
                  <span className="w-28 text-gray-400 font-bold shrink-0">Civic ID:</span>
                  <span className="text-gray-200 font-mono text-[10px] truncate">{user.civicId}</span>
                </div>
                <div className="flex pt-2">
                  <span className="w-28 text-gray-400 font-bold shrink-0">Verification:</span>
                  <span className={user.verificationLevel === 2 ? 'text-purple-300 font-bold' : 'text-emerald-400'}>
                    {user.verificationLevel === 2 ? 'Purple Check Verified' : `Level 1 (${user.attestationCount || 1}/3 PoP)`}
                  </span>
                </div>
                <div className="flex pt-2">
                  <span className="w-28 text-gray-400 font-bold shrink-0">Game K/D:</span>
                  <span className="text-cyan-200 font-bold">{user.stats?.kills || 0} / {user.stats?.deaths || 0} <span className="text-gray-400 font-normal">(ratio {((user.stats?.kills || 0) / Math.max(1, user.stats?.deaths || 0)).toFixed(2)})</span></span>
                </div>
                <div className="flex pt-2">
                  <span className="w-28 text-gray-400 font-bold shrink-0">Music Catalog:</span>
                  <span className="text-gray-200 font-bold">
                    {mySongs.length} Uploaded · {boughtSongs.length} Bought · {rentedSongs.length} Rented
                  </span>
                </div>
                <div className="flex pt-2">
                  <span className="w-28 text-gray-400 font-bold shrink-0">Foyer FM Status:</span>
                  {mySongs.length === 0 ? (
                    <span className="text-gray-400 italic">Upload a song to broadcast</span>
                  ) : (
                    <span className={mySongs.some(s => s.isBroadcast) ? 'text-orange-400 font-bold' : 'text-gray-400 font-bold'}>
                      {mySongs.some(s => s.isBroadcast) ? '● Broadcasting Live' : 'Offline'}
                    </span>
                  )}
                </div>
              </div>
            </div>

            {/* VAULT SECURITY & RECOVERY */}
            <div className="myspace-box rounded-lg p-4 space-y-3">
              <div className="text-xs font-black uppercase tracking-wider text-purple-300 flex items-center justify-between">
                <span>Vault Key Management</span>
                <Lock className="w-3.5 h-3.5" />
              </div>

              <button
                onClick={() => setShowSeed(!showSeed)}
                className="w-full bg-[#141b27] hover:bg-[#1a2334] border border-[#2e3b4e] rounded px-3 py-2 text-xs font-bold flex items-center justify-between transition"
              >
                <span>{showSeed ? 'HIDE RECOVERY PHRASE' : 'REVEAL RECOVERY PHRASE'}</span>
                {showSeed ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
              </button>

              {showSeed && (
                <div className="bg-[#0b0f16] rounded p-3 border border-pink-500/30 font-mono text-[10px] grid grid-cols-3 gap-1.5 animate-fade-in">
                  {(tempMnemonic || 'SEED_KEY_ENCRYPTED_VAULT').split(' ').map((w, i) => (
                    <div key={i} className="text-cyan-400 truncate">
                      <span className="opacity-30">{i + 1}.</span> {w}
                    </div>
                  ))}
                </div>
              )}

              <button
                onClick={handleExportBackup}
                className="w-full bg-[#141b27] hover:bg-[#1a2334] border border-[#2e3b4e] rounded px-3 py-2 text-xs font-bold flex items-center justify-between transition"
              >
                <span>EXPORT ENCRYPTED BACKUP (.JSON)</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {/* ----------------------------------------------------------------------- */}
          {/* RIGHT COLUMN: Real Music, PimpMyProfile, Friends, Comments              */}
          {/* ----------------------------------------------------------------------- */}
          <div className="lg:col-span-7 space-y-4">
            {/* REAL USER MUSIC & FOYER FM BROADCAST HUB */}
            <div className="myspace-box rounded-lg p-4 bg-stainless-steel-panel border border-stainless-steel">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 pb-3 mb-3">
                <div className="flex items-center gap-2">
                  <Music className="w-5 h-5 text-orange-400" />
                  <div>
                    <h3 className="text-sm font-black text-white uppercase tracking-wider">
                      {user.username}'s Music Hub & Foyer FM Broadcast
                    </h3>
                    <p className="text-[10px] text-gray-400">
                      Manage uploaded tracks, bought licenses, and active media rights rentals with auto-renew
                    </p>
                  </div>
                </div>
                {musicTab === 'uploaded' && (
                  <button
                    onClick={() => setShowAddSongModal(true)}
                    className="bg-[#2a3547] hover:bg-[#37455c] border border-cyan-400/50 text-cyan-200 text-xs font-black px-3 py-1.5 rounded flex items-center gap-1.5 transition shadow"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    <span>Upload Song</span>
                  </button>
                )}
              </div>

              {/* THREE TABS: Uploaded Music | Bought Music | Rented Music */}
              <div className="flex items-center gap-2 border-b border-white/10 pb-2 mb-4 overflow-x-auto">
                <button
                  onClick={() => setMusicTab('uploaded')}
                  className={`px-3 py-1.5 rounded-t text-xs font-black uppercase tracking-wider transition flex items-center gap-1.5 ${
                    musicTab === 'uploaded'
                      ? 'bg-stainless-steel text-white border-t border-l border-r border-stainless-steel shadow-[0_-2px_8px_rgba(0,0,0,0.5)]'
                      : 'bg-[#121824] text-gray-400 hover:text-white hover:bg-[#1a2334]'
                  }`}
                >
                  <Upload className="w-3.5 h-3.5 text-cyan-400" />
                  <span>Your Uploaded Music</span>
                  <span className="text-[10px] px-1.5 py-0.2 rounded-full bg-cyan-950/80 text-cyan-300 font-mono ml-1">
                    {mySongs.length}
                  </span>
                </button>

                <button
                  onClick={() => setMusicTab('bought')}
                  className={`px-3 py-1.5 rounded-t text-xs font-black uppercase tracking-wider transition flex items-center gap-1.5 ${
                    musicTab === 'bought'
                      ? 'bg-stainless-steel text-white border-t border-l border-r border-stainless-steel shadow-[0_-2px_8px_rgba(0,0,0,0.5)]'
                      : 'bg-[#121824] text-gray-400 hover:text-white hover:bg-[#1a2334]'
                  }`}
                >
                  <Coins className="w-3.5 h-3.5 text-emerald-400" />
                  <span>Bought Music</span>
                  <span className="text-[10px] px-1.5 py-0.2 rounded-full bg-emerald-950/80 text-emerald-300 font-mono ml-1">
                    {boughtSongs.length}
                  </span>
                </button>

                <button
                  onClick={() => setMusicTab('rented')}
                  className={`px-3 py-1.5 rounded-t text-xs font-black uppercase tracking-wider transition flex items-center gap-1.5 ${
                    musicTab === 'rented'
                      ? 'bg-stainless-steel text-white border-t border-l border-r border-stainless-steel shadow-[0_-2px_8px_rgba(0,0,0,0.5)]'
                      : 'bg-[#121824] text-gray-400 hover:text-white hover:bg-[#1a2334]'
                  }`}
                >
                  <ShoppingBag className="w-3.5 h-3.5 text-orange-400" />
                  <span>Rented Music</span>
                  <span className="text-[10px] px-1.5 py-0.2 rounded-full bg-orange-950/80 text-orange-300 font-mono ml-1">
                    {rentedSongs.length}
                  </span>
                </button>
              </div>

              {/* TAB 1: UPLOADED MUSIC */}
              {musicTab === 'uploaded' && (
                <>
                  {mySongs.length === 0 ? (
                    <div className="text-center py-8 bg-[#0d121a] rounded-xl border border-dashed border-[#2e3b4e]">
                      <FileAudio className="w-10 h-10 text-cyan-400/60 mx-auto mb-2" />
                      <p className="text-sm text-gray-200 font-bold mb-1">No Music in Catalog Yet</p>
                      <p className="text-xs text-gray-400 mb-4 max-w-sm mx-auto">
                        Upload your real audio tracks (MP3/WAV/OGG) to play on your page, broadcast to Foyer FM, and license media rights.
                      </p>
                      <button
                        onClick={() => setShowAddSongModal(true)}
                        className="bg-cyan-500 hover:bg-cyan-400 text-black text-xs font-black px-5 py-2 rounded-lg uppercase tracking-wider transition shadow-md"
                      >
                        + Upload Your Real Music
                      </button>
                    </div>
                  ) : (
                    <div className="space-y-3">
                      {mySongs.map((song) => {
                        const isCurrent = currentPlayingId === song.id && isPlayingSong
                        return (
                          <div
                            key={song.id}
                            className={`p-3 rounded-lg border transition ${
                              isCurrent
                                ? 'bg-[#151c27] border-cyan-500/60 shadow-[0_0_15px_rgba(6,182,212,0.2)]'
                                : 'bg-[#10151e] border-[#2e3b4e] hover:border-[#3e4f68]'
                            }`}
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                              <div className="flex items-center gap-3 min-w-0">
                                <button
                                  onClick={() => togglePlayTrack(song.id, song.url)}
                                  className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 transition ${
                                    isCurrent
                                      ? 'bg-emerald-400 text-black shadow-[0_0_12px_rgba(52,211,153,0.5)]'
                                      : 'bg-[#2a3547] hover:bg-[#37455c] text-cyan-300 border border-cyan-400/40 shadow'
                                  }`}
                                >
                                  {isCurrent ? (
                                    <Pause className="w-4 h-4 fill-black" />
                                  ) : (
                                    <Play className="w-4 h-4 fill-cyan-300 ml-0.5" />
                                  )}
                                </button>
                                <div className="min-w-0">
                                  <h4 className="text-xs font-black text-white truncate">{song.title}</h4>
                                  <p className="text-[10px] text-gray-400 truncate">By {song.artist}</p>
                                </div>
                              </div>

                              {/* Foyer FM Broadcast Toggle Badge */}
                              <button
                                onClick={() => handleToggleBroadcast(song.id)}
                                className={`flex items-center gap-1.5 px-2.5 py-1 rounded text-[10px] font-black uppercase tracking-wider transition ${
                                  song.isBroadcast
                                    ? 'bg-orange-950/70 border border-orange-500/70 text-orange-400 shadow-[0_0_10px_rgba(249,115,22,0.3)]'
                                    : 'bg-[#18212e] border border-[#323f54] text-gray-400 hover:text-white'
                                }`}
                                title="Toggle broadcasting this song on Foyer FM in Gathering Grounds"
                              >
                                <Radio className={`w-3.5 h-3.5 ${song.isBroadcast ? 'animate-pulse text-orange-400' : ''}`} />
                                <span>{song.isBroadcast ? '● LIVE ON FOYER FM' : 'BROADCAST TO FOYER FM'}</span>
                              </button>
                            </div>

                            {/* Buy Buttons Alone Represent Message */}
                            <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-[#2a374a] text-[11px]">
                              <div className="flex items-center gap-2 flex-wrap">
                                <button
                                  onClick={() => openXmrCheckout(song, 'rights')}
                                  className="bg-[#1a2332] hover:bg-[#253247] border border-cyan-500/50 hover:border-cyan-400 text-cyan-300 text-xs font-bold px-3 py-1.5 rounded-lg transition flex items-center gap-1.5 shadow"
                                >
                                  <ShoppingBag className="w-3.5 h-3.5 text-cyan-400" />
                                  <span>Rent Media Rights ($1.00/mo · {song.priceRights || 0.0065} XMR)</span>
                                </button>
                                <button
                                  onClick={() => openXmrCheckout(song, 'outright')}
                                  className="bg-[#14261f] hover:bg-[#1e382d] border border-emerald-500/50 hover:border-emerald-400 text-emerald-300 text-xs font-bold px-3 py-1.5 rounded-lg transition flex items-center gap-1.5 shadow"
                                >
                                  <Coins className="w-3.5 h-3.5 text-emerald-400" />
                                  <span>Buy Outright ($12.00 · {song.priceOutright || 0.0774} XMR)</span>
                                </button>
                                <button
                                  onClick={() => handleDeleteSong(song.id)}
                                  className="text-gray-500 hover:text-red-400 p-1.5 transition ml-1"
                                  title="Delete song"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </div>
                          </div>
                        )
                      })}
                    </div>
                  )}
                </>
              )}

              {/* TAB 2: BOUGHT MUSIC (Permanent Outright Ownership) */}
              {musicTab === 'bought' && (
                <>
                  {boughtSongs.length === 0 ? (
                    <div className="text-center py-8 bg-[#0d121a] rounded-xl border border-dashed border-[#2e3b4e]">
                      <Coins className="w-10 h-10 text-emerald-400/60 mx-auto mb-2" />
                      <p className="text-sm text-gray-200 font-bold mb-1">No Bought Music Yet</p>
                      <p className="text-xs text-gray-400 max-w-sm mx-auto">
                        Tracks you buy outright ($12.00 · 0.0774 XMR) appear here with permanent lifetime commercial media ownership and offline downloads.
                      </p>
                    </div>
                  ) : (
                    <div className="space-y-3">
                      {boughtSongs.map((song) => {
                        const isCurrent = currentPlayingId === song.id && isPlayingSong
                        return (
                          <div
                            key={song.id}
                            className={`p-3 rounded-lg border transition ${
                              isCurrent
                                ? 'bg-[#151c27] border-emerald-500/60 shadow-[0_0_15px_rgba(16,185,129,0.2)]'
                                : 'bg-[#10151e] border-[#2e3b4e] hover:border-[#3e4f68]'
                            }`}
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                              <div className="flex items-center gap-3 min-w-0">
                                <button
                                  onClick={() => togglePlayTrack(song.id, song.url)}
                                  className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 transition ${
                                    isCurrent
                                      ? 'bg-emerald-400 text-black shadow-[0_0_12px_rgba(52,211,153,0.5)]'
                                      : 'bg-[#2a3547] hover:bg-[#37455c] text-emerald-300 border border-emerald-400/40 shadow'
                                  }`}
                                >
                                  {isCurrent ? (
                                    <Pause className="w-4 h-4 fill-black" />
                                  ) : (
                                    <Play className="w-4 h-4 fill-emerald-300 ml-0.5" />
                                  )}
                                </button>
                                <div className="min-w-0">
                                  <h4 className="text-xs font-black text-white truncate">{song.title}</h4>
                                  <p className="text-[10px] text-gray-400 truncate">By {song.artist}</p>
                                </div>
                              </div>

                              <span className="bg-emerald-950/80 border border-emerald-500/70 text-emerald-300 text-[10px] font-black uppercase px-2 py-0.5 rounded flex items-center gap-1 shadow">
                                <Shield className="w-3 h-3 text-emerald-400" />
                                <span>Permanent License Owned</span>
                              </span>
                            </div>

                            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#2a374a] text-[11px]">
                              <span className="text-[10px] text-gray-400">
                                Purchased: {new Date(song.purchasedAt).toLocaleDateString()} · {song.amountXmr} XMR ($12.00)
                              </span>
                              <div className="flex items-center gap-2">
                                <a
                                  href={song.url}
                                  download={`${song.title.replace(/\s+/g, '_')}.mp3`}
                                  className="bg-[#1e293b] hover:bg-[#2b3a52] border border-cyan-400/40 text-cyan-300 text-xs font-bold px-3 py-1.5 rounded-lg transition flex items-center gap-1.5 shadow"
                                >
                                  <Download className="w-3.5 h-3.5" />
                                  <span>Download Audio</span>
                                </a>
                                <button
                                  onClick={() => handleDeleteBoughtSong(song.id)}
                                  className="text-gray-500 hover:text-red-400 p-1.5 transition"
                                  title="Remove from library"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </div>
                          </div>
                        )
                      })}
                    </div>
                  )}
                </>
              )}

              {/* TAB 3: RENTED MUSIC (Media Rights, Expiration & Auto-Renew for Creators) */}
              {musicTab === 'rented' && (
                <>
                  {rentedSongs.length === 0 ? (
                    <div className="text-center py-8 bg-[#0d121a] rounded-xl border border-dashed border-[#2e3b4e]">
                      <ShoppingBag className="w-10 h-10 text-orange-400/60 mx-auto mb-2" />
                      <p className="text-sm text-gray-200 font-bold mb-1">No Rented Music Active</p>
                      <p className="text-xs text-gray-400 max-w-sm mx-auto">
                        Tracks you license media rights for ($1.00/mo · 0.0065 XMR) appear here with expiration countdowns and creator auto-renewal controls.
                      </p>
                    </div>
                  ) : (
                    <div className="space-y-3">
                      {rentedSongs.map((song) => {
                        const isCurrent = currentPlayingId === song.id && isPlayingSong
                        const diffMs = song.expiresAt - Date.now()
                        const daysLeft = Math.ceil(diffMs / (1000 * 60 * 60 * 24))
                        const isExpired = diffMs <= 0
                        const expDateStr = new Date(song.expiresAt).toLocaleDateString(undefined, {
                          month: 'short',
                          day: 'numeric',
                          year: 'numeric'
                        })

                        return (
                          <div
                            key={song.id}
                            className={`p-3 rounded-lg border transition ${
                              isCurrent
                                ? 'bg-[#151c27] border-orange-500/60 shadow-[0_0_15px_rgba(249,115,22,0.2)]'
                                : 'bg-[#10151e] border-[#2e3b4e] hover:border-[#3e4f68]'
                            }`}
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                              <div className="flex items-center gap-3 min-w-0">
                                <button
                                  onClick={() => togglePlayTrack(song.id, song.url)}
                                  className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 transition ${
                                    isCurrent
                                      ? 'bg-orange-400 text-black shadow-[0_0_12px_rgba(249,115,22,0.5)]'
                                      : 'bg-[#2a3547] hover:bg-[#37455c] text-orange-300 border border-orange-400/40 shadow'
                                  }`}
                                >
                                  {isCurrent ? (
                                    <Pause className="w-4 h-4 fill-black" />
                                  ) : (
                                    <Play className="w-4 h-4 fill-orange-300 ml-0.5" />
                                  )}
                                </button>
                                <div className="min-w-0">
                                  <h4 className="text-xs font-black text-white truncate">{song.title}</h4>
                                  <p className="text-[10px] text-gray-400 truncate">By {song.artist}</p>
                                </div>
                              </div>

                              {/* Expiration & Auto-Renew Controls */}
                              <div className="flex items-center gap-2 flex-wrap">
                                {/* Expiration Badge */}
                                <div
                                  className={`flex items-center gap-1.5 px-2.5 py-1 rounded text-[10px] font-bold border ${
                                    isExpired
                                      ? 'bg-red-950/70 border-red-500/70 text-red-300'
                                      : daysLeft <= 3
                                      ? 'bg-amber-950/70 border-amber-500/70 text-amber-300'
                                      : 'bg-cyan-950/70 border-cyan-500/70 text-cyan-300'
                                  }`}
                                >
                                  <Clock className="w-3.5 h-3.5" />
                                  <span>{isExpired ? `Expired (${expDateStr})` : `Expires in ${daysLeft}d (${expDateStr})`}</span>
                                </div>

                                {/* Creator Auto-Renew Toggle Button */}
                                <button
                                  onClick={() => toggleAutoRenew(song.id)}
                                  className={`flex items-center gap-1.5 px-2.5 py-1 rounded text-[10px] font-black uppercase tracking-wider transition border ${
                                    song.autoRenew
                                      ? 'bg-emerald-950/80 border-emerald-500/80 text-emerald-300 shadow-[0_0_10px_rgba(16,185,129,0.3)]'
                                      : 'bg-[#18212e] border-[#323f54] text-gray-400 hover:text-white'
                                  }`}
                                  title="Toggle creator auto-renewal for this track"
                                >
                                  <RefreshCw
                                    className={`w-3.5 h-3.5 ${song.autoRenew ? 'animate-spin text-emerald-400' : 'text-gray-500'}`}
                                    style={{ animationDuration: '4s' }}
                                  />
                                  <span>Auto-Renew: {song.autoRenew ? 'ON' : 'OFF'}</span>
                                </button>
                              </div>
                            </div>

                            {/* Creator Utility & Extension Row */}
                            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#2a374a] text-[11px]">
                              <span className="text-[10px] text-gray-400">
                                <strong className="text-gray-300">Creator Media License:</strong>{' '}
                                {song.autoRenew ? 'Auto-renews at 0.0065 XMR / month ($1.00/mo)' : 'Manual renewal required'}
                              </span>

                              <div className="flex items-center gap-2">
                                <button
                                  onClick={() => {
                                    openXmrCheckout(
                                      {
                                        id: song.id,
                                        title: song.title,
                                        artist: song.artist,
                                        url: song.url,
                                        priceRights: song.priceRights || 0.0065,
                                        priceOutright: 0.0774,
                                        isBroadcast: false,
                                        sellerAddress: song.sellerAddress
                                      },
                                      'rights'
                                    )
                                  }}
                                  className="bg-[#1a2332] hover:bg-[#253247] border border-cyan-500/50 hover:border-cyan-400 text-cyan-300 text-xs font-bold px-3 py-1.5 rounded-lg transition flex items-center gap-1.5 shadow"
                                >
                                  <Calendar className="w-3.5 h-3.5 text-cyan-400" />
                                  <span>Extend 30 Days ($1.00 · 0.0065 XMR)</span>
                                </button>
                                <button
                                  onClick={() => handleDeleteRentedSong(song.id)}
                                  className="text-gray-500 hover:text-red-400 p-1.5 transition"
                                  title="Cancel & remove rental"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </div>
                          </div>
                        )
                      })}
                    </div>
                  )}
                </>
              )}
            </div>

            {/* ABOUT ME */}
            <div className="myspace-box rounded-lg overflow-hidden border border-stainless-steel">
              <div className="myspace-table-header flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span>{user.username}'s About Me</span>
                  {hasCustomTheme && <span className="rounded border border-purple-400 bg-purple-950 px-2 py-0.5 text-[9px] font-black text-purple-300">CUSTOM THEME</span>}
                </div>
                <div className="flex items-center gap-2">
                  <a href="https://www.pimp-my-profile.com/myspace-layouts/" target="_blank" rel="noreferrer"
                    className="flex items-center gap-1 rounded border border-cyan-400/40 bg-[#18212e] px-3 py-1 text-[10px] font-black uppercase tracking-wider text-cyan-200 hover:bg-[#222e40]">
                    <ExternalLink className="h-3 w-3" /> Open Pimp My Profile ↗
                  </a>
                  {!isEditingAboutMe && <button type="button" onClick={() => {
                    setAboutMeDraft(extractAboutMeText(aboutMe) || extractAboutMeText(customEmbedCode))
                    setEmbedCodeDraft(customEmbedCode)
                    setIsEditingAboutMe(true)
                  }} className="rounded bg-cyan-500 px-3 py-1 text-[10px] font-black uppercase text-black hover:bg-cyan-400">Edit</button>}
                </div>
              </div>

              {!isEditingAboutMe ? (
                <div className="min-h-20 bg-[#111620] p-4">
                  {visibleAboutMe ? <p className="whitespace-pre-wrap break-words text-sm leading-6 text-gray-200">{visibleAboutMe}</p> : <p className="text-sm text-gray-500">Add a little about yourself.</p>}
                  {aboutMeSaveStatus && <p role="status" aria-live="polite" className="mt-3 text-xs font-bold text-emerald-300">{aboutMeSaveStatus}</p>}
                </div>
              ) : (
                <div className="space-y-4 bg-[#111620] p-4">
                  <label className="block text-[11px] font-bold uppercase tracking-widest text-gray-400">
                    About Me
                    <textarea rows={4} maxLength={20000} value={aboutMeDraft} onChange={event => setAboutMeDraft(event.target.value)}
                      placeholder="Write about yourself, or paste your Pimp My Profile layout code here..." className="mt-2 w-full rounded-xl border border-[#2e3b4e] bg-[#0c1017] p-3 text-sm leading-relaxed text-white focus:border-cyan-400 focus:outline-none" />
                  </label>
                  <details className="rounded-lg border border-white/10 bg-black/20 p-3">
                    <summary className="cursor-pointer text-xs font-bold text-cyan-200">MySpace layout code</summary>
                    <p className="my-2 text-[10px] text-gray-500">Paste or edit the layout code here. It stays hidden when you view your Vault.</p>
                    <textarea rows={8} value={embedCodeDraft} onChange={event => setEmbedCodeDraft(event.target.value)}
                      placeholder="Paste your layout code from Pimp My Profile..." className="w-full rounded-xl border border-[#2e3b4e] bg-[#0c1017] p-3 font-mono text-xs text-cyan-200 focus:border-cyan-400 focus:outline-none" />
                  </details>
                  <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#2e3b4e] pt-3">
                    <div className="flex flex-wrap items-center gap-3">
                      <button type="button" onClick={() => {
                        setEmbedCodeDraft('')
                        setCustomEmbedCode('')
                        localStorage.removeItem(customEmbedStorageKey)
                        setAboutMeSaveStatus('Layout cleared.')
                      }} className="flex items-center gap-1 text-xs font-bold text-red-400 underline hover:text-red-300"><Trash2 className="h-3.5 w-3.5" /> Clear layout</button>
                      {aboutMeSaveStatus && <span className="text-xs font-bold text-emerald-400">{aboutMeSaveStatus}</span>}
                    </div>
                    <div className="flex gap-2">
                      <button type="button" onClick={() => setIsEditingAboutMe(false)} className="rounded px-4 py-2 text-xs font-bold text-gray-300 hover:bg-white/10">Cancel</button>
                      <button type="button" onClick={() => {
                        const pastedLayout = isPimpLayoutMarkup(aboutMeDraft) ? aboutMeDraft : ''
                        const layoutCode = pastedLayout || embedCodeDraft
                        const cleanAboutMe = pastedLayout ? extractAboutMeText(pastedLayout) : extractAboutMeText(aboutMeDraft)
                        setAboutMe(cleanAboutMe)
                        localStorage.setItem(aboutMeStorageKey, cleanAboutMe)
                        handleSaveEmbedCode(layoutCode)
                        setIsEditingAboutMe(false)
                        setAboutMeSaveStatus('About Me and layout saved.')
                      }} className="flex items-center gap-1.5 rounded bg-cyan-500 px-5 py-2 text-xs font-black uppercase text-black shadow hover:bg-cyan-400"><Check className="h-4 w-4" /> Save</button>
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* REAL FRIENDS SECTION */}
            <div className="myspace-box rounded-lg overflow-hidden border border-stainless-steel">
              <div className="myspace-table-header flex items-center justify-between">
                <span>{user.username}'s Friends ({friends.length})</span>
                <button
                  onClick={() => setShowAddFriendModal(true)}
                  className="bg-[#242d3a] hover:bg-[#323d4e] border border-cyan-400/50 text-cyan-300 text-[10px] font-black px-2.5 py-0.5 rounded uppercase tracking-wider transition flex items-center gap-1"
                >
                  <Plus className="w-3 h-3 text-cyan-400" />
                  <span>Add Friend</span>
                </button>
              </div>

              <div className="p-4 bg-[#111620]">
                {friends.length === 0 ? (
                  <div className="text-center py-6 bg-black/40 rounded-lg border border-[#2e3b4e]">
                    <UserPlus className="w-8 h-8 text-gray-500 mx-auto mb-2" />
                    <p className="text-xs text-gray-300 font-bold mb-1">No friends added yet.</p>
                    <p className="text-[10px] text-gray-400 mb-3">
                      Add your real friends by username or meet citizens live in the Gathering Grounds foyer.
                    </p>
                    <button
                      onClick={() => setShowAddFriendModal(true)}
                      className="bg-[#242d3a] hover:bg-[#323d4e] border border-cyan-400/50 text-cyan-300 text-xs font-black px-4 py-1.5 rounded uppercase transition"
                    >
                      + Add Friend
                    </button>
                  </div>
                ) : (
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    {friends.map(f => (
                      <div
                        key={f.id}
                        className="group text-center bg-[#151c27] border border-[#2e3b4e] hover:border-cyan-400 rounded p-2.5 transition relative"
                      >
                        <button
                          onClick={() => handleRemoveFriend(f.id)}
                          className="absolute top-1 right-1 text-gray-500 hover:text-red-400 text-xs"
                          title="Remove friend"
                        >
                          ✕
                        </button>
                        <p className="text-[11px] font-bold text-white group-hover:text-cyan-300 truncate mb-1">
                          {f.username}
                        </p>
                        <div className="w-16 h-16 mx-auto rounded overflow-hidden border border-[#2e3b4e] mb-1.5 bg-[#0a0e14]">
                          <img
                            src={f.avatar}
                            alt={f.username}
                            className="w-full h-full object-cover"
                          />
                        </div>
                        <p className="text-[9px] text-gray-400 font-mono truncate">{f.civicId}</p>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* UPLOADED VIDEOS SECTION (REPLACES COMMENT SECTION · PLAYS ON CIVICWATCH SCREENS & BUILDINGS) */}
            <div className="myspace-box rounded-lg overflow-hidden border border-stainless-steel">
              <div className="myspace-table-header flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Film className="w-4 h-4 text-cyan-400" />
                  <span>{user.username}'s Uploaded Videos & CivicWatch Broadcast</span>
                  <span className="text-[9px] font-mono bg-cyan-950/80 border border-cyan-400/60 text-cyan-300 px-2 py-0.5 rounded font-black uppercase">
                    HUD & Building Screens
                  </span>
                </div>

                <div className="flex items-center gap-2 flex-wrap">
                  {!globalSharing ? (
                    <span className="inline-flex items-center gap-1 text-[9px] bg-red-950/80 border border-red-500/60 text-red-300 font-bold px-2 py-0.5 rounded shadow">
                      Sharing: OFF
                    </span>
                  ) : (
                    <>
                      {myVideos.some(v => v.shareToCivicWatch) && (
                        <span className="hidden sm:inline-flex items-center gap-1 text-[9px] bg-cyan-950/80 border border-cyan-400 text-cyan-300 font-bold px-2 py-0.5 rounded shadow">
                          <Tv className="w-2.5 h-2.5" /> CivicWatch HUD Active
                        </span>
                      )}
                      {myVideos.some(v => v.shareToBillboards) && (
                        <span className="hidden sm:inline-flex items-center gap-1 text-[9px] bg-purple-950/80 border border-purple-400 text-purple-300 font-bold px-2 py-0.5 rounded shadow">
                          <Monitor className="w-2.5 h-2.5" /> Building Billboards Active
                        </span>
                      )}
                    </>
                  )}

                  <button
                    onClick={() => setShowAddVideoModal(true)}
                    className="bg-cyan-500 hover:bg-cyan-400 text-black text-[10px] font-black px-3 py-1 rounded uppercase tracking-wider transition flex items-center gap-1 shadow-md"
                  >
                    <Plus className="w-3.5 h-3.5 stroke-[3px]" />
                    <span>Upload Video</span>
                  </button>
                </div>
              </div>

              <div className="p-4 bg-[#111620]/70 backdrop-blur-sm">
                {myVideos.length === 0 ? (
                  <div className="text-center py-8 bg-black/40 rounded-lg border border-[#2e3b4e]">
                    <Video className="w-10 h-10 text-cyan-400/60 mx-auto mb-2" />
                    <p className="text-xs text-gray-200 font-bold mb-1">No videos uploaded yet.</p>
                    <button
                      onClick={() => setShowAddVideoModal(true)}
                      className="bg-cyan-500 hover:bg-cyan-400 text-black text-xs font-black px-5 py-2 rounded-xl uppercase tracking-wider transition shadow-md"
                    >
                      + Upload Your First Video
                    </button>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {myVideos.map(vid => {
                      const isBroadcastingCivicWatch = globalSharing && vid.shareToCivicWatch
                      const isBroadcastingBillboards = globalSharing && vid.shareToBillboards

                      return (
                        <div
                          key={vid.id}
                          className="bg-[#151c27]/70 border border-[#2e3b4e] rounded-xl overflow-hidden hover:border-cyan-400/60 transition group flex flex-col justify-between shadow-lg"
                        >
                          {/* Video Player Preview with click-to-expand */}
                          <div
                            className="relative bg-black aspect-video w-full flex items-center justify-center overflow-hidden cursor-pointer group/vid"
                            onClick={() => setPlayingVideo(vid)}
                            title="Click to expand player"
                          >
                            <video
                              src={vid.url}
                              className="w-full h-full object-contain pointer-events-none"
                              preload="metadata"
                            />
                            <div className="absolute inset-0 bg-black/30 group-hover/vid:bg-black/10 transition flex items-center justify-center">
                              <div className="w-10 h-10 rounded-full bg-cyan-500/90 text-black flex items-center justify-center shadow-lg transform group-hover/vid:scale-110 transition">
                                <Play className="w-5 h-5 fill-current ml-0.5" />
                              </div>
                            </div>

                            {/* Floating Active Badges */}
                            <div className="absolute top-2 left-2 flex gap-1 flex-wrap">
                              {isBroadcastingCivicWatch && (
                                <span className="bg-cyan-950/90 border border-cyan-400 text-cyan-300 text-[8.5px] font-black px-1.5 py-0.5 rounded shadow">
                                  HUD SCREEN
                                </span>
                              )}
                              {isBroadcastingBillboards && (
                                <span className="bg-purple-950/90 border border-purple-400 text-purple-300 text-[8.5px] font-black px-1.5 py-0.5 rounded shadow">
                                  BUILDINGS
                                </span>
                              )}
                            </div>
                          </div>

                          {/* Video Details & Broadcast Controls */}
                          <div className="p-3.5 flex-1 flex flex-col justify-between">
                            <div>
                              <div className="flex items-start justify-between gap-2 mb-1.5">
                                <h4
                                  onClick={() => setPlayingVideo(vid)}
                                  className="text-xs font-black text-white group-hover:text-cyan-300 transition line-clamp-1 cursor-pointer"
                                >
                                  {vid.title}
                                </h4>
                                <button
                                  onClick={() => openVideoSettings(vid)}
                                  className="text-gray-400 hover:text-cyan-300 p-1 rounded transition shrink-0"
                                  title="Open broadcast options & settings menu"
                                >
                                  <Settings className="w-3.5 h-3.5" />
                                </button>
                              </div>
                              {vid.description && (
                                <p className="text-[10px] text-gray-400 line-clamp-2 mb-2 leading-relaxed">
                                  {vid.description}
                                </p>
                              )}
                            </div>

                            {/* Broadcast Pipeline Toggles */}
                            <div className="pt-2 border-t border-[#2e3b4e]/80 space-y-2 mt-2">
                              <div className="flex flex-wrap items-center justify-between gap-1.5">
                                {/* CivicWatch Hub Toggle */}
                                <button
                                  onClick={() => handleToggleCivicWatch(vid.id)}
                                  className={`flex items-center gap-1.5 px-2.5 py-1 rounded text-[9px] font-black uppercase tracking-wider border transition ${
                                    vid.shareToCivicWatch
                                      ? 'bg-cyan-950/80 border-cyan-400 text-cyan-300 shadow-[0_0_8px_rgba(0,217,255,0.3)]'
                                      : 'bg-[#10151f] border-[#2e3b4e] text-gray-500 hover:text-gray-300'
                                  }`}
                                  title="Toggle broadcast to CivicWatch video tab in Media Hub"
                                >
                                  <Tv className="w-3 h-3" />
                                  <span>CivicWatch HUD: {vid.shareToCivicWatch ? 'ON' : 'OFF'}</span>
                                </button>

                                {/* City Billboards Toggle */}
                                <button
                                  onClick={() => handleToggleBillboards(vid.id)}
                                  className={`flex items-center gap-1.5 px-2.5 py-1 rounded text-[9px] font-black uppercase tracking-wider border transition ${
                                    vid.shareToBillboards
                                      ? 'bg-purple-950/80 border-purple-400 text-purple-300 shadow-[0_0_8px_rgba(191,0,255,0.3)]'
                                      : 'bg-[#10151f] border-[#2e3b4e] text-gray-500 hover:text-gray-300'
                                  }`}
                                  title="Toggle broadcast to in-game 3D city screens and billboards"
                                >
                                  <Monitor className="w-3 h-3" />
                                  <span>Buildings: {vid.shareToBillboards ? 'ON' : 'OFF'}</span>
                                </button>

                                {/* Delete button */}
                                <button
                                  onClick={() => handleDeleteVideo(vid.id)}
                                  className="text-gray-500 hover:text-red-400 p-1 transition ml-auto"
                                  title="Delete video"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </div>
                          </div>
                        </div>
                      )
                    })}
                  </div>
                )}
              </div>
            </div>

            {/* GALLERY ARTWORK UPLOADS (DISPLAYED IN THE FOYER GALLERY) */}
            <section className="myspace-box rounded-lg overflow-hidden border border-stainless-steel">
              <div className="myspace-table-header flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Images className="w-4 h-4 text-fuchsia-300" />
                  <span>{user.username}&apos;s Gallery Collection</span>
                  <span className="text-[9px] font-mono bg-fuchsia-950/80 border border-fuchsia-400/50 text-fuchsia-200 px-2 py-0.5 rounded font-black uppercase">
                    Foyer Gallery
                  </span>
                </div>
                <label className={`inline-flex items-center gap-1.5 rounded px-3 py-1 text-[10px] font-black uppercase tracking-wider transition ${
                  isGuestMode || isUploadingArtwork
                    ? 'cursor-not-allowed bg-[#303744] text-gray-400'
                    : 'cursor-pointer bg-fuchsia-400 text-slate-950 hover:bg-fuchsia-300'
                }`}>
                  <ImagePlus className="w-3.5 h-3.5" />
                  <span>{isUploadingArtwork ? 'Uploading…' : 'Upload Artwork'}</span>
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    onChange={event => void handleGalleryArtworkUpload(event)}
                    disabled={isGuestMode || isUploadingArtwork}
                    className="sr-only"
                    aria-label="Upload Gallery artwork"
                  />
                </label>
              </div>

              <div className="p-4 bg-[#111620]/70">
                <p className="mb-3 text-[11px] text-gray-400">
                  Upload JPG, PNG, or WebP artwork here. Your collection appears on the walls of the Foyer Gallery and in its visitor display.
                </p>
                {isGuestMode && (
                  <p className="mb-3 rounded border border-amber-400/20 bg-amber-950/20 px-3 py-2 text-[11px] text-amber-200">
                    Unlock your Civic ID to upload artwork.
                  </p>
                )}
                {galleryUploadError && (
                  <p role="alert" className="mb-3 rounded border border-rose-400/30 bg-rose-950/30 px-3 py-2 text-[11px] text-rose-200">
                    {galleryUploadError}
                  </p>
                )}
                {galleryLoadError && (
                  <div role="status" className="mb-3 rounded border border-amber-400/20 bg-amber-950/20 px-3 py-2 text-[11px] text-amber-200">
                    <p>{GALLERY_FEED_ERROR_COPY}</p>
                    <details className="mt-2 text-amber-200/70">
                      <summary className="cursor-pointer">Technical details</summary>
                      <p className="mt-1 break-words">{galleryLoadError}</p>
                    </details>
                  </div>
                )}
                {isGalleryLoading ? (
                  <p role="status" className="py-6 text-center text-xs text-gray-400">Loading your Gallery artwork…</p>
                ) : myGalleryArtworks.length ? (
                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                    {myGalleryArtworks.map(artwork => (
                      <figure key={artwork.id} className="overflow-hidden rounded-lg border border-[#354254] bg-[#0b111a]">
                        <div className="aspect-[4/3] bg-black/50">
                          <img src={artwork.imageUrl} alt={artwork.title} loading="lazy" className="h-full w-full object-contain" />
                        </div>
                        <figcaption className="truncate px-2.5 py-2 text-[11px] font-bold text-gray-200" title={artwork.title}>
                          {artwork.title}
                        </figcaption>
                      </figure>
                    ))}
                  </div>
                ) : (
                  <div className="rounded-lg border border-dashed border-[#354254] bg-black/20 py-7 text-center">
                    <Images className="mx-auto mb-2 h-7 w-7 text-fuchsia-300/70" />
                    <p className="text-xs font-bold text-gray-200">Your Gallery is ready for its first artwork.</p>
                    <p className="mt-1 text-[10px] text-gray-500">Uploaded images will be showcased in the Foyer.</p>
                  </div>
                )}
              </div>
            </section>
          </div>
        </div>
      </main>

      {/* ========================================================================= */}
      {/* MODAL 1: UPLOAD REAL AUDIO FILE / BROADCAST TO FOYER FM */}
      {/* ========================================================================= */}
      {vaultMediaError && (
        <div role="alert" className="fixed bottom-4 right-4 z-[220] max-w-lg rounded-lg border border-rose-400/50 bg-[#160d12] px-4 py-3 text-xs text-rose-200 shadow-xl">
          <div className="flex items-start gap-3">
            <span>{vaultMediaError}</span>
            <button type="button" onClick={() => setVaultMediaError('')} aria-label="Dismiss Vault media error" className="font-bold text-white">✕</button>
          </div>
        </div>
      )}
      {showAddSongModal && (
        <div className="fixed inset-0 z-[160] flex items-center justify-center p-4 bg-black/90 backdrop-blur-md">
          <div className="max-w-md w-full bg-stainless-steel-panel border-2 border-stainless-steel rounded-2xl p-6 relative shadow-[0_15px_50px_rgba(0,0,0,0.8)]">
            <button
              onClick={handleCloseAddSongModal}
              className="absolute top-4 right-4 text-gray-400 hover:text-white"
            >
              ✕
            </button>

            <h3 className="text-lg font-black uppercase tracking-tight mb-1 text-white flex items-center gap-2">
              <Upload className="text-cyan-400 w-5 h-5" /> Upload Audio Track
            </h3>
            <p className="text-xs text-gray-400 mb-4">
              Upload your real music file to play in your vault and broadcast live to Foyer FM.
            </p>

            <form onSubmit={handleAddSong} className="space-y-3">
              {/* File Upload Selector */}
              <div>
                <label className="text-[10px] font-bold uppercase text-gray-300 block mb-1">
                  Select Audio File (MP3, WAV, OGG, FLAC)
                </label>
                <input
                  type="file"
                  accept="audio/*"
                  onChange={handleAudioFileUpload}
                  className="w-full bg-[#0c1017] border border-[#2e3b4e] rounded px-3 py-2 text-xs text-gray-300 file:mr-3 file:py-1 file:px-3 file:rounded file:border-0 file:text-xs file:font-black file:bg-cyan-500 file:text-black hover:file:bg-cyan-400 cursor-pointer"
                />
                {uploadedFileName && (
                  <p className="text-[10px] text-cyan-300 font-mono mt-1 truncate">
                    Loaded: {uploadedFileName}
                  </p>
                )}
              </div>

              <div>
                <label className="text-[10px] font-bold uppercase text-gray-300 block mb-1">Track Title</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Midnight Mesh Runner"
                  value={newSongTitle}
                  onChange={e => setNewSongTitle(e.target.value)}
                  className="w-full bg-[#0c1017] border border-[#2e3b4e] rounded px-3 py-2 text-xs text-white focus:outline-none focus:border-cyan-400"
                />
              </div>

              <div>
                <label className="text-[10px] font-bold uppercase text-gray-300 block mb-1">Artist Name</label>
                <input
                  type="text"
                  value={newSongArtist}
                  onChange={e => setNewSongArtist(e.target.value)}
                  className="w-full bg-[#0c1017] border border-[#2e3b4e] rounded px-3 py-2 text-xs text-white focus:outline-none focus:border-cyan-400"
                />
              </div>

              {/* URL input (optional if file loaded) */}
              <div>
                <label className="text-[10px] font-bold uppercase text-gray-300 block mb-1">
                  Audio Stream / Direct URL (or Uploaded File Source)
                </label>
                <input
                  type="text"
                  required
                  placeholder="https://... or loaded from audio file"
                  value={newSongUrl}
                  onChange={e => handleSongUrlChange(e.target.value)}
                  className="w-full bg-[#0c1017] border border-[#2e3b4e] rounded px-3 py-2 text-xs text-white focus:outline-none focus:border-cyan-400 font-mono text-[11px]"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-[10px] font-bold uppercase text-gray-300 block mb-1">
                    Rent Rights ($1.00/mo)
                  </label>
                  <input
                    type="number"
                    step="0.0001"
                    min="0.0001"
                    value={newSongPriceRights}
                    onChange={e => setNewSongPriceRights(Number(e.target.value))}
                    className="w-full bg-[#0c1017] border border-[#2e3b4e] rounded px-3 py-2 text-xs text-white font-mono focus:outline-none focus:border-cyan-400"
                  />
                  <span className="text-[9px] text-gray-400 font-mono mt-0.5 block">≈ 0.0065 XMR</span>
                </div>
                <div>
                  <label className="text-[10px] font-bold uppercase text-gray-300 block mb-1">
                    Buy Outright ($12.00)
                  </label>
                  <input
                    type="number"
                    step="0.0001"
                    min="0.0001"
                    value={newSongPriceOutright}
                    onChange={e => setNewSongPriceOutright(Number(e.target.value))}
                    className="w-full bg-[#0c1017] border border-[#2e3b4e] rounded px-3 py-2 text-xs text-white font-mono focus:outline-none focus:border-cyan-400"
                  />
                  <span className="text-[9px] text-gray-400 font-mono mt-0.5 block">≈ 0.0774 XMR</span>
                </div>
              </div>

              <div className="flex items-center gap-2 pt-2">
                <input
                  type="checkbox"
                  id="broadcastCheck"
                  checked={newSongBroadcast}
                  onChange={e => setNewSongBroadcast(e.target.checked)}
                  className="w-4 h-4 rounded text-orange-500 focus:ring-0 bg-black border-[#2e3b4e]"
                />
                <label htmlFor="broadcastCheck" className="text-xs text-orange-200 font-bold cursor-pointer">
                  Broadcast this track to the Foyer FM channel in Gathering Grounds
                </label>
              </div>

              <div className="flex justify-end gap-2 pt-4">
                <button
                  type="button"
                  onClick={handleCloseAddSongModal}
                  className="px-4 py-2 text-xs font-bold text-gray-400 hover:text-white"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="bg-cyan-500 hover:bg-cyan-400 text-black font-black text-xs px-5 py-2 rounded uppercase tracking-wider transition"
                >
                  Save & Add Song
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL 3: OFFLINE WALLET-TO-WALLET MONERO (XMR) SETTLEMENT                 */}
      {/* USA 7% TAX + 1% COMMUNITY PROTOCOL MICRO-CONTRIBUTION (CIVICVERSE 0%)     */}
      {/* ========================================================================= */}
      {checkoutData && (
        <div className="fixed inset-0 z-[160] flex items-center justify-center p-4 bg-black/95 backdrop-blur-md">
          <div className="max-w-lg w-full bg-stainless-steel-panel border-2 border-stainless-steel rounded-2xl p-6 relative shadow-[0_20px_70px_rgba(0,0,0,0.9)] text-white">
            <button
              onClick={() => setCheckoutData(null)}
              className="absolute top-4 right-4 text-gray-400 hover:text-white"
            >
              ✕
            </button>

            <div className="flex items-center gap-2.5 mb-1">
              <Coins className="w-5 h-5 text-orange-400" />
              <h3 className="text-base font-black uppercase tracking-wider text-white">
                Wallet-to-Wallet Monero Settlement
              </h3>
            </div>
            <p className="text-[11px] text-gray-400 mb-4">
              Peer-to-peer settlement offline on the Monero blockchain.
            </p>

            <div className="bg-[#0c1017] border border-[#2e3b4e] rounded-xl p-3.5 space-y-2 mb-4 text-xs font-sans">
              <div className="flex justify-between">
                <span className="text-gray-400">Track:</span>
                <span className="font-bold text-white truncate max-w-[240px]">
                  {checkoutData.song.title} — {checkoutData.song.artist}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-gray-400">License Option:</span>
                <span className="font-bold text-cyan-400">
                  {checkoutData.type === 'rights' ? 'Renting Media Rights (1 Month · $1.00)' : 'Buy Outright (Permanent License · $12.00)'}
                </span>
              </div>
              <div className="flex justify-between border-t border-[#2e3b4e] pt-2 text-sm">
                <span className="font-bold text-gray-300">Total Monero to Send:</span>
                <div className="text-right">
                  <span className="font-mono font-black text-orange-400 text-base block">
                    {checkoutData.amount} XMR
                  </span>
                  <span className="text-[10px] text-gray-400 font-mono">({checkoutData.fiatAmount})</span>
                </div>
              </div>
            </div>

            {/* Seller Monero Wallet Send Address */}
            <div className="mb-4">
              <label className="text-[10px] font-bold uppercase text-gray-300 block mb-1">
                Seller Monero (XMR) Send Address:
              </label>
              <div className="bg-[#090d14] border border-[#2e3b4e] rounded-xl p-3 flex items-center justify-between gap-2">
                <span className="font-mono text-[11px] text-cyan-300 break-all select-all">
                  {checkoutData.sellerAddress}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard.writeText(checkoutData.sellerAddress)
                    setCopiedSellerAddress(true)
                    setTimeout(() => setCopiedSellerAddress(false), 2000)
                  }}
                  className="bg-[#242d3a] hover:bg-[#323d4e] border border-cyan-400/40 text-cyan-300 text-[10px] font-bold px-3 py-1 rounded shrink-0 transition"
                >
                  {copiedSellerAddress ? 'COPIED!' : 'COPY'}
                </button>
              </div>
            </div>

            {/* Automated Accounting: 92% Seller, 7% USA Tax, 1% Community Treasury (Civicverse Cut = 0) */}
            <div className="bg-[#090d14] border border-[#2e3b4e] rounded-xl p-3.5 mb-4 space-y-2 text-xs">
              <p className="text-[10px] font-black uppercase tracking-wider text-gray-400 border-b border-[#2e3b4e] pb-1">
                Wallet-to-Wallet Direct Distribution
              </p>
              <div className="flex justify-between text-gray-300">
                <span>Direct to Seller (92%):</span>
                <span className="font-mono font-bold text-white">
                  {(checkoutData.amount * 0.92).toFixed(4)} XMR
                </span>
              </div>
              <div className="flex justify-between text-purple-400">
                <span className="flex items-center gap-1">
                  <Landmark className="w-3.5 h-3.5" /> USA Sales Tax Collection (7% Tax):
                </span>
                <span className="font-mono font-bold">
                  +{(checkoutData.amount * 0.07).toFixed(4)} XMR
                </span>
              </div>
              <div className="flex justify-between text-emerald-400">
                <span className="flex items-center gap-1">
                  <Shield className="w-3.5 h-3.5" /> Community Treasury (1% Micro-contribution):
                </span>
                <span className="font-mono font-bold">
                  +{(checkoutData.amount * 0.01).toFixed(4)} XMR
                </span>
              </div>
              <div className="flex justify-between text-gray-500 pt-1 border-t border-[#2e3b4e]/50 font-mono text-[10px]">
                <span>Civicverse Platform Fee:</span>
                <span className="font-bold text-gray-400">0.00 XMR (0% Cut)</span>
              </div>
            </div>

            {/* Terms of Service Peer-to-Peer Notice */}
            <div className="bg-[#121926] border border-[#2e3b4e] rounded-xl p-3 mb-5 text-[10px] text-gray-400 leading-relaxed">
              <strong className="text-gray-200">⚖️ Peer-to-Peer Protocol Guarantee:</strong> Everything is wallet-to-wallet only. The Civicverse platform collects nothing nor takes a cut. Everything is voluntary by the TOS—you do not pay Civicverse directly; you pay each other and the community treasury directly.
            </div>

            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setCheckoutData(null)}
                className="flex-1 py-2.5 bg-[#18212e] hover:bg-[#222d3e] border border-[#323f54] text-xs font-bold uppercase rounded-xl transition text-gray-300"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmXmrSent}
                className="flex-1 py-2.5 bg-gradient-to-r from-orange-500 to-amber-600 hover:from-orange-400 hover:to-amber-500 text-black text-xs font-black uppercase tracking-wider rounded-xl transition shadow-lg"
              >
                Confirm XMR Sent From Wallet
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL 4: ADD REAL FRIEND */}
      {/* ========================================================================= */}
      {showAddFriendModal && (
        <div className="fixed inset-0 z-[160] flex items-center justify-center p-4 bg-black/90 backdrop-blur-md">
          <div className="max-w-md w-full bg-stainless-steel-panel border-2 border-stainless-steel rounded-2xl p-6 relative shadow-[0_15px_50px_rgba(0,0,0,0.8)]">
            <button
              onClick={() => setShowAddFriendModal(false)}
              className="absolute top-4 right-4 text-gray-400 hover:text-white"
            >
              ✕
            </button>

            <h3 className="text-lg font-black uppercase tracking-tight mb-1 text-white flex items-center gap-2">
              <UserPlus className="text-cyan-400 w-5 h-5" /> Add Real Friend
            </h3>
            <p className="text-xs text-gray-400 mb-4">
              Add a friend by their username or CivicID to pin them to your friends space.
            </p>

            <form onSubmit={handleAddFriend} className="space-y-3">
              <div>
                <label className="text-[10px] font-bold uppercase text-gray-300 block mb-1">Friend Username</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Alex"
                  value={newFriendUsername}
                  onChange={e => setNewFriendUsername(e.target.value)}
                  className="w-full bg-[#0c1017] border border-[#2e3b4e] rounded px-3 py-2 text-xs text-white focus:outline-none focus:border-cyan-400"
                />
              </div>

              <div>
                <label className="text-[10px] font-bold uppercase text-gray-300 block mb-1">CivicID (Optional)</label>
                <input
                  type="text"
                  placeholder="did:civic:..."
                  value={newFriendCivicId}
                  onChange={e => setNewFriendCivicId(e.target.value)}
                  className="w-full bg-[#0c1017] border border-[#2e3b4e] rounded px-3 py-2 text-xs text-white focus:outline-none focus:border-cyan-400 font-mono"
                />
              </div>

              <div className="flex justify-end gap-2 pt-4">
                <button
                  type="button"
                  onClick={() => setShowAddFriendModal(false)}
                  className="px-4 py-2 text-xs font-bold text-gray-400 hover:text-white"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="bg-cyan-500 hover:bg-cyan-400 text-black font-black text-xs px-5 py-2 rounded uppercase tracking-wider transition"
                >
                  Add Friend
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL 5: PoP HANDSHAKE VERIFICATION MODAL */}
      {/* ========================================================================= */}
      {verifying && (
        <div className="fixed inset-0 z-[160] flex items-center justify-center p-4 bg-black/95 backdrop-blur-md">
          <div className="max-w-md w-full bg-stainless-steel-panel border-2 border-stainless-steel rounded-2xl p-6 text-center relative shadow-[0_15px_50px_rgba(0,0,0,0.8)]">
            <button
              onClick={() => {
                setVerifying(false)
                setVerifStep(1)
              }}
              className="absolute top-4 right-4 text-gray-400 hover:text-white transition"
            >
              ✕
            </button>

            {verifStep === 1 && (
              <div className="animate-fade-in">
                <div className="mb-4 flex justify-center">
                  <div className="w-16 h-16 bg-[#141d2a] rounded-2xl flex items-center justify-center border border-cyan-500/40">
                    <QrCode className="w-8 h-8 text-cyan-400" />
                  </div>
                </div>
                <h3 className="text-lg font-black uppercase tracking-tight mb-1 text-white">
                  Proof of Personhood Challenge
                </h3>
                <p className="text-xs text-gray-400 mb-6 uppercase font-bold tracking-tight">
                  {user.attestationCount === 0
                    ? 'Meet Verified Person A'
                    : user.attestationCount === 1
                    ? 'Meet Verified Person B'
                    : 'Meet Verified Person C'}
                </p>

                <div className="bg-[#090d14] border-2 border-dashed border-cyan-500/60 rounded-xl p-6 mb-6">
                  <div className="text-4xl font-mono font-black tracking-[0.25em] text-cyan-400 mb-1">
                    {verifCode}
                  </div>
                  <p className="text-[9px] uppercase tracking-widest text-gray-400">
                    6-Digit Challenge Code
                  </p>
                </div>

                <button
                  className="w-full bg-cyan-500 hover:bg-cyan-400 text-black font-black text-xs py-3 rounded-xl uppercase tracking-wider transition shadow-md"
                  onClick={handleNextVerifStep}
                >
                  I've Shared My Code with Peer →
                </button>
              </div>
            )}

            {verifStep === 2 && (
              <div className="animate-fade-in">
                <div className="mb-4 flex justify-center">
                  <div className="w-16 h-16 bg-purple-950/40 rounded-2xl flex items-center justify-center border border-purple-500/40 text-purple-400">
                    <UserPlus className="w-8 h-8" />
                  </div>
                </div>
                <h3 className="text-lg font-black uppercase tracking-tight mb-1 text-white">
                  Peer Handshake Passcode
                </h3>
                <p className="text-xs text-gray-400 mb-6 uppercase font-bold tracking-tight">
                  Enter the 6-digit passcode provided by your physical peer.
                </p>

                <div className="space-y-3 mb-6">
                  <input
                    type="text"
                    maxLength={6}
                    className="w-full bg-[#090d14] border-2 border-purple-500/60 rounded-xl p-4 text-center text-3xl font-mono font-black tracking-[0.25em] text-purple-300 outline-none focus:border-purple-400 transition"
                    placeholder="000000"
                    value={peerPassInput}
                    onChange={e => setPeerPassInput(e.target.value.replace(/\D/g, ''))}
                  />
                  {verifError && (
                    <p className="text-pink-400 text-[10px] font-bold uppercase animate-pulse">
                      {verifError}
                    </p>
                  )}
                </div>

                <button
                  className="w-full bg-purple-600 hover:bg-purple-500 text-white font-black text-xs py-3 rounded-xl uppercase tracking-wider transition shadow-md"
                  onClick={handleNextVerifStep}
                >
                  {user.attestationCount < 2 ? 'Submit Attestation' : 'Finalize Purple Check PoP'}
                </button>
              </div>
            )}

            {verifStep === 3 && (
              <div className="animate-fade-in">
                <div className="mb-4 flex justify-center">
                  <div className="w-20 h-20 bg-purple-950/40 rounded-full flex items-center justify-center border-4 border-purple-400 shadow-[0_0_30px_rgba(191,0,255,0.4)] animate-bounce">
                    <Check className="w-10 h-10 text-purple-300 stroke-[4px]" />
                  </div>
                </div>
                <h3 className="text-xl font-black uppercase tracking-tight mb-2 text-purple-300">
                  Proof of Personhood Secured
                </h3>
                <div className="flex justify-center gap-2 mb-4 text-[10px] font-black">
                  <span className="text-emerald-400">GREEN X 1/3 ✓</span>
                  <span className="text-emerald-400">GREEN X 2/3 ✓</span>
                  <span className="text-purple-300">PURPLE CHECK ✓</span>
                </div>
                <p className="text-xs text-gray-300 mb-6 leading-relaxed">
                  Congratulations! You have completed all 3 physical peer attestations. Your ID is verified.
                </p>

                <button
                  className="w-full bg-purple-600 hover:bg-purple-500 text-white font-black text-xs py-3 rounded-xl uppercase tracking-wider transition shadow-md"
                  onClick={() => {
                    setVerifying(false)
                    setVerifStep(1)
                  }}
                >
                  Return to Vault
                </button>
              </div>
            )}

            <div className="mt-6 flex items-center gap-2 bg-white/5 border border-white/10 p-3 rounded-lg text-left">
              <AlertCircle className="w-4 h-4 text-gray-400 shrink-0" />
              <p className="text-[9px] text-gray-400 font-medium uppercase leading-relaxed">
                PoP requires real-world physical presence. Never share codes over public digital channels.
              </p>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL 6: UPLOAD VIDEO MODAL (CIVICWATCH & BUILDING SCREENS)               */}
      {/* ========================================================================= */}
      {showAddVideoModal && (
        <div className="fixed inset-0 z-[160] flex items-center justify-center p-4 bg-black/90 backdrop-blur-md animate-fade-in">
          <div className="max-w-lg w-full bg-stainless-steel-panel border-2 border-stainless-steel rounded-2xl p-6 relative shadow-[0_20px_60px_rgba(0,0,0,0.85)] text-white">
            <button
              onClick={handleCloseAddVideoModal}
              className="absolute top-4 right-4 text-gray-400 hover:text-white transition"
            >
              ✕
            </button>

            <div className="flex items-center gap-2 mb-1">
              <Film className="w-5 h-5 text-cyan-400" />
              <h3 className="text-base font-black uppercase tracking-tight text-white">
                Upload Video to CivicWatch
              </h3>
            </div>
            <p className="text-xs text-gray-300 mb-4">
              Upload your video file or provide a video stream to broadcast live on the game's{' '}
              <strong className="text-cyan-300">CivicWatch screens (HUD ▶ VIDEOS)</strong> and{' '}
              <strong className="text-purple-300">3D building jumbotrons</strong>.
            </p>

            <form onSubmit={handleAddVideo} className="space-y-3.5">
              {/* File Selector */}
              <div>
                <label className="text-[10px] font-bold uppercase text-gray-300 block mb-1">
                  Select Video File (MP4, WebM, OGG, MOV)
                </label>
                <input
                  type="file"
                  accept="video/*"
                  onChange={handleVideoFileUpload}
                  className="w-full bg-[#0c1017] border border-[#2e3b4e] rounded px-3 py-2 text-xs text-gray-300 file:mr-3 file:py-1 file:px-3 file:rounded file:border-0 file:text-xs file:font-black file:bg-cyan-500 file:text-black hover:file:bg-cyan-400 cursor-pointer"
                />
                {uploadedVideoFileName && (
                  <p className="text-[10px] text-cyan-300 font-mono mt-1 truncate">
                    Loaded: {uploadedVideoFileName}
                  </p>
                )}
              </div>

              {/* Title input */}
              <div>
                <label className="text-[10px] font-bold uppercase text-gray-300 block mb-1">Video Title</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Gathering Grounds Rooftop Patrol"
                  value={newVideoTitle}
                  onChange={e => setNewVideoTitle(e.target.value)}
                  className="w-full bg-[#0c1017] border border-[#2e3b4e] rounded px-3 py-2 text-xs text-white focus:outline-none focus:border-cyan-400"
                />
              </div>

              {/* Description input */}
              <div>
                <label className="text-[10px] font-bold uppercase text-gray-300 block mb-1">Description / Notes (Optional)</label>
                <textarea
                  rows={2}
                  placeholder="Brief report or commentary on this footage..."
                  value={newVideoDesc}
                  onChange={e => setNewVideoDesc(e.target.value)}
                  className="w-full bg-[#0c1017] border border-[#2e3b4e] rounded px-3 py-2 text-xs text-white focus:outline-none focus:border-cyan-400"
                />
              </div>

              {/* URL or Direct Source */}
              <div>
                <label className="text-[10px] font-bold uppercase text-gray-300 block mb-1">
                  Video Source URL (Auto-filled from file upload or paste link)
                </label>
                <input
                  type="text"
                  required
                  placeholder="https://... or loaded from local video file"
                  value={newVideoUrl}
                  onChange={e => handleVideoUrlChange(e.target.value)}
                  className="w-full bg-[#0c1017] border border-[#2e3b4e] rounded px-3 py-2 text-xs text-cyan-200 font-mono text-[10.5px] focus:outline-none focus:border-cyan-400"
                />
              </div>

              {/* Video Live Preview */}
              {newVideoUrl && (
                <div className="bg-black/80 rounded-lg p-2 border border-[#2e3b4e]">
                  <p className="text-[9px] uppercase tracking-wider text-gray-400 font-bold mb-1">Live Preview:</p>
                  <div className="aspect-video w-full max-h-36 bg-black rounded overflow-hidden flex items-center justify-center">
                    <video src={newVideoUrl} controls className="w-full h-full object-contain" />
                  </div>
                </div>
              )}

              {/* Broadcast Destinations */}
              <div className="bg-[#090d14] border border-[#2e3b4e] rounded-xl p-3 space-y-2">
                <p className="text-[10px] font-black uppercase tracking-wider text-gray-400 border-b border-[#2e3b4e] pb-1">
                  Broadcast Destinations
                </p>

                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={newVideoCivicWatch}
                    onChange={e => setNewVideoCivicWatch(e.target.checked)}
                    className="w-4 h-4 rounded text-cyan-500 bg-black border-[#2e3b4e] focus:ring-0"
                  />
                  <div className="text-xs">
                    <span className="font-bold text-cyan-300 flex items-center gap-1">
                      <Tv className="w-3.5 h-3.5" /> Broadcast to CivicWatch HUD Screen (▶ VIDEOS tab)
                    </span>
                    <p className="text-[9.5px] text-gray-400">Plays inside the in-game media player HUD for all citizens.</p>
                  </div>
                </label>

                <label className="flex items-center gap-2 cursor-pointer pt-1">
                  <input
                    type="checkbox"
                    checked={newVideoBillboards}
                    onChange={e => setNewVideoBillboards(e.target.checked)}
                    className="w-4 h-4 rounded text-purple-500 bg-black border-[#2e3b4e] focus:ring-0"
                  />
                  <div className="text-xs">
                    <span className="font-bold text-purple-300 flex items-center gap-1">
                      <Monitor className="w-3.5 h-3.5" /> Broadcast to In-Game City Building Billboards
                    </span>
                    <p className="text-[9.5px] text-gray-400">Streams live onto the 3D building jumbotrons in Gathering Grounds.</p>
                  </div>
                </label>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={handleCloseAddVideoModal}
                  className="px-4 py-2 text-xs font-bold text-gray-400 hover:text-white"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="bg-cyan-500 hover:bg-cyan-400 text-black font-black text-xs px-6 py-2 rounded-xl uppercase tracking-wider transition shadow-lg"
                >
                  Upload & Broadcast Live
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL 7: VIDEO SETTINGS / BROADCAST MENU MODAL                            */}
      {/* ========================================================================= */}
      {settingsVideo && (
        <div className="fixed inset-0 z-[160] flex items-center justify-center p-4 bg-black/90 backdrop-blur-md animate-fade-in">
          <div className="max-w-md w-full bg-stainless-steel-panel border-2 border-stainless-steel rounded-2xl p-6 relative shadow-[0_20px_60px_rgba(0,0,0,0.85)] text-white">
            <button
              onClick={() => setSettingsVideo(null)}
              className="absolute top-4 right-4 text-gray-400 hover:text-white transition"
            >
              ✕
            </button>

            <div className="flex items-center gap-2 mb-1">
              <Settings className="w-5 h-5 text-cyan-400" />
              <h3 className="text-base font-black uppercase tracking-tight text-white">
                Video Broadcast Settings
              </h3>
            </div>
            <p className="text-xs text-gray-300 mb-4">
              Configure where "{settingsVideo.title}" is broadcast across CivicWatch screens.
            </p>

            <form onSubmit={handleSaveVideoSettings} className="space-y-3.5">
              <div>
                <label className="text-[10px] font-bold uppercase text-gray-300 block mb-1">Title</label>
                <input
                  type="text"
                  required
                  value={editVideoTitle}
                  onChange={e => setEditVideoTitle(e.target.value)}
                  className="w-full bg-[#0c1017] border border-[#2e3b4e] rounded px-3 py-2 text-xs text-white focus:outline-none focus:border-cyan-400"
                />
              </div>

              <div>
                <label className="text-[10px] font-bold uppercase text-gray-300 block mb-1">Description</label>
                <textarea
                  rows={2}
                  value={editVideoDesc}
                  onChange={e => setEditVideoDesc(e.target.value)}
                  className="w-full bg-[#0c1017] border border-[#2e3b4e] rounded px-3 py-2 text-xs text-white focus:outline-none focus:border-cyan-400"
                />
              </div>

              <div className="bg-[#090d14] border border-[#2e3b4e] rounded-xl p-3 space-y-2">
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={editVideoCivicWatch}
                    onChange={e => setEditVideoCivicWatch(e.target.checked)}
                    className="w-4 h-4 rounded text-cyan-500 bg-black border-[#2e3b4e] focus:ring-0"
                  />
                  <span className="text-xs font-bold text-cyan-300 flex items-center gap-1">
                    <Tv className="w-3.5 h-3.5" /> CivicWatch HUD Video Screen
                  </span>
                </label>

                <label className="flex items-center gap-2 cursor-pointer pt-1">
                  <input
                    type="checkbox"
                    checked={editVideoBillboards}
                    onChange={e => setEditVideoBillboards(e.target.checked)}
                    className="w-4 h-4 rounded text-purple-500 bg-black border-[#2e3b4e] focus:ring-0"
                  />
                  <span className="text-xs font-bold text-purple-300 flex items-center gap-1">
                    <Monitor className="w-3.5 h-3.5" /> 3D City Building Screens & Billboards
                  </span>
                </label>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setSettingsVideo(null)}
                  className="px-4 py-2 text-xs font-bold text-gray-400 hover:text-white"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="bg-cyan-500 hover:bg-cyan-400 text-black font-black text-xs px-5 py-2 rounded-xl uppercase tracking-wider transition"
                >
                  Save Settings
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL 8: FULLSCREEN VIDEO PREVIEW PLAYER MODAL                            */}
      {/* ========================================================================= */}
      {playingVideo && (
        <div className="fixed inset-0 z-[170] flex items-center justify-center p-4 bg-black/95 backdrop-blur-lg animate-fade-in">
          <div className="max-w-3xl w-full bg-[#0b0e14] border border-cyan-500/40 rounded-2xl overflow-hidden relative shadow-[0_25px_70px_rgba(0,0,0,0.9)] text-white">
            <div className="p-3 bg-[#131924] border-b border-[#2e3b4e] flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Film className="w-4 h-4 text-cyan-400" />
                <h4 className="text-sm font-bold text-white truncate max-w-md">{playingVideo.title}</h4>
              </div>
              <button
                onClick={() => setPlayingVideo(null)}
                className="text-gray-400 hover:text-white p-1 rounded transition text-sm"
              >
                ✕
              </button>
            </div>

            <div className="relative bg-black aspect-video w-full flex items-center justify-center">
              <video
                src={playingVideo.url}
                controls
                autoPlay
                className="w-full h-full object-contain"
              />
            </div>

            <div className="p-4 bg-[#0d121b] flex flex-wrap items-center justify-between gap-3 text-xs">
              <div>
                <p className="text-[11px] text-gray-300 font-medium">{playingVideo.description || 'No description provided.'}</p>
                <p className="text-[9px] text-gray-500 font-mono mt-1">Creator: {playingVideo.creatorUsername} ({playingVideo.creatorCivicId})</p>
              </div>
              <div className="flex items-center gap-2">
                {playingVideo.shareToCivicWatch && (
                  <span className="text-[9px] bg-cyan-950/80 border border-cyan-400 text-cyan-300 px-2 py-0.5 rounded font-bold">
                    📺 ON CIVICWATCH HUD
                  </span>
                )}
                {playingVideo.shareToBillboards && (
                  <span className="text-[9px] bg-purple-950/80 border border-purple-400 text-purple-300 px-2 py-0.5 rounded font-bold">
                    🏙️ ON BUILDINGS
                  </span>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL 9: QUICK VAULT BROADCAST SETTINGS MODAL                             */}
      {/* ========================================================================= */}
      {showSettingsModal && (
        <div className="fixed inset-0 z-[160] flex items-center justify-center p-4 bg-black/90 backdrop-blur-md animate-fade-in">
          <div className="max-w-md w-full bg-stainless-steel-panel border-2 border-stainless-steel rounded-2xl p-6 relative shadow-[0_20px_60px_rgba(0,0,0,0.85)] text-white">
            <button
              onClick={() => setShowSettingsModal(false)}
              className="absolute top-4 right-4 text-gray-400 hover:text-white transition"
            >
              ✕
            </button>

            <div className="flex items-center gap-2 mb-1">
              <Settings className="w-5 h-5 text-cyan-400" />
              <h3 className="text-base font-black uppercase tracking-tight text-white">
                Vault Broadcast & Privacy Settings
              </h3>
            </div>
            <p className="text-xs text-gray-300 mb-4">
              Control media sharing across in-game CivicWatch screens and the Foyer FM radio broadcast.
            </p>

            <div className="space-y-3 mb-5">
              {/* Public Sharing */}
              <div className="bg-[#0e131b]/70 border border-[#2e3b4e] rounded-xl p-3.5 flex items-center justify-between gap-3">
                <div>
                  <span className="text-xs font-bold text-white flex items-center gap-1.5">
                    <Share2 className="w-3.5 h-3.5 text-cyan-400" /> Public Media Sharing
                  </span>
                  <p className="text-[10px] text-gray-400 mt-0.5">
                    Toggle all video streaming to CivicWatch screens & city billboards.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => handleToggleGlobalSharing()}
                  className={`px-3 py-1.5 rounded text-xs font-black uppercase tracking-wider transition shrink-0 ${
                    globalSharing
                      ? 'bg-emerald-500 hover:bg-emerald-400 text-black shadow-[0_0_10px_rgba(16,185,129,0.4)]'
                      : 'bg-[#1e2736] hover:bg-[#2a374b] text-gray-300 border border-[#3e4f68]'
                  }`}
                >
                  {globalSharing ? 'ON' : 'OFF'}
                </button>
              </div>

              {/* Foyer FM Broadcast */}
              <div className="bg-[#0e131b]/70 border border-[#2e3b4e] rounded-xl p-3.5 flex items-center justify-between gap-3">
                <div>
                  <span className="text-xs font-bold text-white flex items-center gap-1.5">
                    <Radio className="w-3.5 h-3.5 text-orange-400" /> Music to Foyer FM Broadcast
                  </span>
                  <p className="text-[10px] text-gray-400 mt-0.5">
                    Broadcast your vault music live across Gathering Grounds on Foyer FM.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => handleToggleFoyerFmSharing()}
                  className={`px-3 py-1.5 rounded text-xs font-black uppercase tracking-wider transition shrink-0 ${
                    foyerFmSharing
                      ? 'bg-orange-500 hover:bg-orange-400 text-black shadow-[0_0_10px_rgba(249,115,22,0.4)]'
                      : 'bg-[#1e2736] hover:bg-[#2a374b] text-gray-300 border border-[#3e4f68]'
                  }`}
                >
                  {foyerFmSharing ? 'ON' : 'OFF'}
                </button>
              </div>
            </div>

            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => setShowSettingsModal(false)}
                className="bg-cyan-500 hover:bg-cyan-400 text-black font-black text-xs px-5 py-2 rounded-xl uppercase tracking-wider transition"
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
