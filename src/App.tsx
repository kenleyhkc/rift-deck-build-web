import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  BookOpen,
  Check,
  CheckCircle2,
  Compass,
  CopyPlus,
  Download,
  FileCode2,
  FolderOpen,
  Globe,
  Loader2,
  LogIn,
  LogOut,
  Monitor,
  Moon,
  Play,
  Plus,
  Save,
  Search,
  Smartphone,
  Sparkles,
  Sun,
  BarChart3,
} from 'lucide-react';
import {
  CardType,
  Deck,
  DeckEntry,
  DeckFormat,
  DeckZone,
  GroupByOption,
  Locale,
  RiftCard,
  SortByOption,
  Top4MetaDataset,
  ViewMode,
} from './types/riftbound';
import {
  getDeckDomainIdentity,
  getPrimaryPrintingScore,
  parseDecklistText,
  validateDeck,
} from './utils/rules';
import { t } from './utils/i18n';
import { DomainPip } from './components/DomainBadge';
import { CardPreviewPane } from './components/CardPreviewPane';
import { QuickAddBar } from './components/QuickAddBar';
import { InlineCardFinder } from './components/InlineCardFinder';
import { DeckWorkspace } from './components/DeckWorkspace';
import { StatsView } from './components/StatsView';
import { PrimerView } from './components/PrimerView';
import { PlaytestView } from './components/PlaytestView';
import {
  BulkEditDialog,
  CardBrowserDialog,
  CardPreviewDialog,
  CreateDeckDialog,
  CreateDeckResult,
  ExportDeckDialog,
  SyntaxHelpDialog,
  TagEditorDialog,
} from './components/DeckModals';
import { MyDecksView, isSampleDeck } from './components/MyDecksView';
import { AuthDialog } from './components/AuthDialog';
import { DeckAnalysisDialog } from './components/DeckAnalysisDialog';
import type { SuggestedCardAction } from './utils/deckAnalysis';
import {
  AuthUser,
  getCurrentUser,
  isCloudUserId,
  loadActiveDeckIdForUser,
  loadDecksForUser,
  logoutUser,
  saveActiveDeckIdForUser,
  saveDecksForUser,
} from './utils/auth';
import {
  consumeOAuthGuestImportFlag,
  getSupabaseClient,
  loadCloudDecks,
  mapSupabaseUser,
  saveCloudDecks,
} from './lib/supabase';
import {
  formatSavedClock,
  persistDeckChangesNow,
  SaveStatus,
} from './utils/deckSave';

const STORAGE_LOCALE_KEY = 'riftfield-locale-v1';
const STORAGE_THEME_KEY = 'riftfield-color-scheme';

type ThemePref = 'system' | 'light' | 'dark';
type ActiveTab = 'decklist' | 'stats' | 'primer' | 'playtest';
type PageView = 'builder' | 'my-decks';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

export function App() {
  const [cards, setCards] = useState<RiftCard[]>([]);
  const [top4Meta, setTop4Meta] = useState<Top4MetaDataset | null>(null);
  const [loadingCards, setLoadingCards] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [currentUser, setCurrentUser] = useState<AuthUser | null>(getCurrentUser);
  const [oauthError, setOauthError] = useState<string | null>(null);
  const [avatarFailed, setAvatarFailed] = useState(false);
  const currentUserRef = useRef<AuthUser | null>(currentUser);
  currentUserRef.current = currentUser;
  const [decks, setDecks] = useState<Deck[]>(() =>
    loadDecksForUser(getCurrentUser()?.id ?? null)
  );
  const [activeDeckId, setActiveDeckId] = useState<string>(() => {
    const uid = getCurrentUser()?.id ?? null;
    const initialDecks = loadDecksForUser(uid);
    return loadActiveDeckIdForUser(uid, initialDecks);
  });
  const [saveStatus, setSaveStatus] = useState<SaveStatus>('saved');
  const [lastSavedAt, setLastSavedAt] = useState<string | null>(null);
  const decksRef = useRef<Deck[]>(decks);
  decksRef.current = decks;
  const activeDeckIdRef = useRef<string>(activeDeckId);
  activeDeckIdRef.current = activeDeckId;
  const cloudDebounceRef = useRef<number | null>(null);

  const [locale, setLocale] = useState<Locale>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_LOCALE_KEY);
      if (saved === 'en' || saved === 'zh-Hant') return saved;
    } catch {
      // ignore
    }
    return 'zh-Hant';
  });

  const [theme, setTheme] = useState<ThemePref>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_THEME_KEY);
      if (saved === 'light' || saved === 'dark') return saved;
    } catch {
      // ignore
    }
    return 'system';
  });
  const localeRef = useRef<Locale>(locale);
  localeRef.current = locale;

  const [pageView, setPageView] = useState<PageView>('builder');
  const [activeTab, setActiveTab] = useState<ActiveTab>('decklist');
  const [viewMode, setViewMode] = useState<ViewMode>('text');
  const [groupBy, setGroupBy] = useState<GroupByOption>('type');
  const [sortBy, setSortBy] = useState<SortByOption>('energy');

  // Preview state
  const [previewState, setPreviewState] = useState<{
    card: RiftCard | null;
    zone?: DeckZone;
    qty?: number;
    tag?: string;
  }>({ card: null });

  // Modals & Popovers
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [showAuthModal, setShowAuthModal] = useState(false);
  const [showAnalysisModal, setShowAnalysisModal] = useState(false);
  const [showBulkModal, setShowBulkModal] = useState(false);
  const [showInlineFinder, setShowInlineFinder] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem('riftfield-show-finder-v1');
      if (saved !== null) return saved === '1';
    } catch {
      // ignore
    }
    return true;
  });
  const [exportDeckId, setExportDeckId] = useState<string | null>(null);
  const [showPreviewModal, setShowPreviewModal] = useState(false);
  const [showSyntaxModal, setShowSyntaxModal] = useState(false);
  const [showLegalityDetails, setShowLegalityDetails] = useState(false);
  const [browserConfig, setBrowserConfig] = useState<{
    open: boolean;
    filterType: CardType | 'All' | 'Champion';
    targetZone: DeckZone;
  }>({ open: false, filterType: 'All', targetZone: 'main' });
  const [tagDialog, setTagDialog] = useState<{
    open: boolean;
    cardId: string;
    currentTag: string;
  }>({ open: false, cardId: '', currentTag: '' });

  const [toast, setToast] = useState<string | null>(null);
  const [deferredInstallPrompt, setDeferredInstallPrompt] =
    useState<BeforeInstallPromptEvent | null>(null);
  const [isInstalling, setIsInstalling] = useState(false);
  const supportsWebInstall =
    typeof Navigator !== 'undefined' &&
    typeof (Navigator.prototype as Navigator & { install?: () => Promise<void> }).install ===
      'function';

  useEffect(() => {
    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      setDeferredInstallPrompt(e as BeforeInstallPromptEvent);
    };
    const onAppInstalled = () => {
      setDeferredInstallPrompt(null);
    };
    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    window.addEventListener('appinstalled', onAppInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
      window.removeEventListener('appinstalled', onAppInstalled);
    };
  }, []);

  const handleInstallClick = async () => {
    if (isInstalling) return;
    setIsInstalling(true);
    try {
      const nav = navigator as Navigator & { install?: () => Promise<void> };
      if (supportsWebInstall && nav.install) {
        await nav.install();
        showToast(t(locale, 'installSuccess'));
      } else if (deferredInstallPrompt) {
        const promptEvent = deferredInstallPrompt;
        setDeferredInstallPrompt(null);
        await promptEvent.prompt();
        const { outcome } = await promptEvent.userChoice;
        showToast(
          outcome === 'accepted' ? t(locale, 'installSuccess') : t(locale, 'installCanceled')
        );
      }
    } catch (err) {
      if ((err as Error)?.name === 'AbortError') {
        showToast(t(locale, 'installCanceled'));
      } else {
        console.error('PWA install error:', err);
      }
    } finally {
      setIsInstalling(false);
    }
  };

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => {
      setToast((curr) => (curr === msg ? null : curr));
    }, 2200);
  };

  // Load cards catalog and Top 4 tournament meta stats
  useEffect(() => {
    fetch(`${import.meta.env.BASE_URL}data/cards.json`)
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.json();
      })
      .then((data: RiftCard[]) => {
        setCards(data);
        setLoadingCards(false);
      })
      .catch((err) => {
        setLoadError(err.message);
        setLoadingCards(false);
      });

    fetch(`${import.meta.env.BASE_URL}data/top4-meta.json`)
      .then((res) => (res.ok ? res.json() : null))
      .then((meta: Top4MetaDataset | null) => {
        if (meta) setTop4Meta(meta);
      })
      .catch(() => {
        // Non-fatal: app works gracefully without meta stats
      });
  }, []);

  // Persist decks locally immediately and sync to Supabase Cloud with flush support
  useEffect(() => {
    saveDecksForUser(currentUser?.id ?? null, decks);
    saveActiveDeckIdForUser(currentUser?.id ?? null, activeDeckId);

    const uid = currentUser?.id;
    if (!isCloudUserId(uid) || !uid) {
      setSaveStatus('saved');
      setLastSavedAt(new Date().toISOString());
      return;
    }

    if (cloudDebounceRef.current !== null) {
      window.clearTimeout(cloudDebounceRef.current);
    }
    cloudDebounceRef.current = window.setTimeout(() => {
      cloudDebounceRef.current = null;
      setSaveStatus('saving');
      void saveCloudDecks(uid, decksRef.current, activeDeckIdRef.current).then((ok) => {
        setSaveStatus(ok ? 'saved' : 'error');
        if (ok) setLastSavedAt(new Date().toISOString());
      });
    }, 450);

    return () => {
      if (cloudDebounceRef.current !== null) {
        window.clearTimeout(cloudDebounceRef.current);
        cloudDebounceRef.current = null;
      }
    };
  }, [decks, activeDeckId, currentUser]);

  // Flush unsaved/debounced cloud changes if user hides or leaves the page
  useEffect(() => {
    const flushOnLeave = () => {
      const uid = currentUserRef.current?.id ?? null;
      saveDecksForUser(uid, decksRef.current);
      saveActiveDeckIdForUser(uid, activeDeckIdRef.current);
      if (isCloudUserId(uid) && uid) {
        if (cloudDebounceRef.current !== null) {
          window.clearTimeout(cloudDebounceRef.current);
          cloudDebounceRef.current = null;
        }
        void saveCloudDecks(uid, decksRef.current, activeDeckIdRef.current);
      }
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'hidden') flushOnLeave();
    };
    window.addEventListener('pagehide', flushOnLeave);
    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => {
      window.removeEventListener('pagehide', flushOnLeave);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, []);

  // Sync OAuth session (Google / Discord via Supabase Auth)
  useEffect(() => {
    let active = true;
    const supabase = getSupabaseClient();

    const searchParams = new URLSearchParams(window.location.search);
    const hashParams = new URLSearchParams(window.location.hash.replace(/^#/, ''));
    const hadOAuthCode =
      searchParams.has('code') || hashParams.has('access_token');
    const urlErrorDesc =
      searchParams.get('error_description') ||
      hashParams.get('error_description') ||
      searchParams.get('error') ||
      hashParams.get('error');

    if (urlErrorDesc) {
      setOauthError(urlErrorDesc);
      setShowAuthModal(true);
      window.history.replaceState(null, '', window.location.pathname);
    }

    const applyCloudSession = async (
      mappedUser: AuthUser,
      isFreshSignIn: boolean
    ) => {
      if (!active) return;
      const alreadyActive = currentUserRef.current?.id === mappedUser.id;
      if (alreadyActive && !isFreshSignIn) return;

      const importGuest = consumeOAuthGuestImportFlag();
      const localUserDecks = loadDecksForUser(mappedUser.id);
      const cloudData = await loadCloudDecks(mappedUser.id);
      if (!active) return;

      let nextDecks =
        cloudData && cloudData.decks.length > 0 ? cloudData.decks : localUserDecks;

      if (importGuest) {
        const guestCreated = loadDecksForUser(null).filter((d) => !isSampleDeck(d));
        if (guestCreated.length > 0) {
          const existingIds = new Set(nextDecks.map((d) => d.id));
          const toAdd = guestCreated.filter((d) => !existingIds.has(d.id));
          if (toAdd.length > 0) {
            nextDecks = [...toAdd, ...nextDecks];
          }
        }
      }

      const nextActiveId =
        cloudData?.activeDeckId && nextDecks.some((d) => d.id === cloudData.activeDeckId)
          ? cloudData.activeDeckId
          : loadActiveDeckIdForUser(mappedUser.id, nextDecks);

      saveDecksForUser(mappedUser.id, nextDecks);
      saveActiveDeckIdForUser(mappedUser.id, nextActiveId);
      if (importGuest || (!cloudData && nextDecks.some((d) => !isSampleDeck(d)))) {
        void saveCloudDecks(mappedUser.id, nextDecks, nextActiveId);
      }

      setCurrentUser(mappedUser);
      setAvatarFailed(false);
      setDecks(nextDecks);
      setActiveDeckId(nextActiveId);
      setPreviewState({ card: null });
      setOauthError(null);
      setShowAuthModal(false);

      if (
        window.location.search.includes('code=') ||
        window.location.hash.includes('access_token=')
      ) {
        window.history.replaceState(null, '', window.location.pathname);
      }

      if (isFreshSignIn || hadOAuthCode) {
        const providerName =
          mappedUser.provider === 'google'
            ? 'Google'
            : mappedUser.provider === 'discord'
              ? 'Discord'
              : 'Riftfield';
        const isZh = localeRef.current === 'zh-Hant';
        const msg = isZh
          ? `已透過 ${providerName} 登入：${mappedUser.displayName}`
          : `Signed in via ${providerName} as ${mappedUser.displayName}`;
        setToast(msg);
        window.setTimeout(() => {
          setToast((curr) => (curr === msg ? null : curr));
        }, 2500);
      }
    };

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, session) => {
      if (!active) return;
      if (session?.user) {
        const mapped = mapSupabaseUser(session.user);
        void applyCloudSession(mapped, event === 'SIGNED_IN');
      } else if (event === 'SIGNED_OUT' && isCloudUserId(currentUserRef.current?.id)) {
        const guestDecks = loadDecksForUser(null);
        const guestActive = loadActiveDeckIdForUser(null, guestDecks);
        setCurrentUser(null);
        setAvatarFailed(false);
        setDecks(guestDecks);
        setActiveDeckId(guestActive);
        setPreviewState({ card: null });
      }
    });

    void supabase.auth.getSession().then(({ data }) => {
      if (!active || !data.session?.user) return;
      void applyCloudSession(mapSupabaseUser(data.session.user), hadOAuthCode);
    });

    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, []);

  // Debounced cloud backup handled in unified persistence effect above

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_LOCALE_KEY, locale);
    } catch {
      // ignore
    }
  }, [locale]);

  useEffect(() => {
    const meta = document.querySelector('meta[name="color-scheme"]');
    if (meta) {
      meta.setAttribute('content', theme === 'system' ? 'light dark' : theme);
    }
    try {
      if (theme === 'system') localStorage.removeItem(STORAGE_THEME_KEY);
      else localStorage.setItem(STORAGE_THEME_KEY, theme);
    } catch {
      // ignore
    }
  }, [theme]);

  useEffect(() => {
    try {
      localStorage.setItem('riftfield-show-finder-v1', showInlineFinder ? '1' : '0');
    } catch {
      // ignore
    }
  }, [showInlineFinder]);

  const cardMap = useMemo(() => {
    const map = new Map<string, RiftCard>();
    for (const c of cards) map.set(c.id, c);
    return map;
  }, [cards]);

  const activeDeck = useMemo(() => {
    return decks.find((d) => d.id === activeDeckId) ?? decks[0];
  }, [decks, activeDeckId]);

  // Seed initial preview to deck Legend or Chosen Champion when cards load
  useEffect(() => {
    if (!previewState.card && cards.length > 0 && activeDeck) {
      const initial =
        (activeDeck.legendId && cardMap.get(activeDeck.legendId)) ||
        (activeDeck.championId && cardMap.get(activeDeck.championId)) ||
        null;
      if (initial) {
        setPreviewState({
          card: initial,
          zone: activeDeck.legendId ? 'legend' : 'champion',
          qty: 1,
        });
      }
    }
  }, [cards.length, activeDeck, cardMap, previewState.card]);

  const allowedDomains = useMemo(
    () => (activeDeck ? getDeckDomainIdentity(activeDeck, cardMap) : []),
    [activeDeck, cardMap]
  );

  const legendCard = activeDeck?.legendId ? cardMap.get(activeDeck.legendId) : undefined;

  const legality = useMemo(
    () =>
      activeDeck
        ? validateDeck(activeDeck, cardMap, locale)
        : {
            isLegal: false,
            checks: [],
            violationsByCardName: {},
            mainCount: 0,
            runeCount: 0,
            battlefieldCount: 0,
            sideboardCount: 0,
            totalDeckCards: 0,
          },
    [activeDeck, cardMap, locale]
  );

  const updateActiveDeck = (updater: (d: Deck) => Deck) => {
    if (!activeDeck) return;
    if (isCloudUserId(currentUserRef.current?.id)) {
      setSaveStatus('dirty');
    }
    setDecks((prev) =>
      prev.map((d) =>
        d.id === activeDeck.id
          ? { ...updater(d), updatedAt: new Date().toISOString() }
          : d
      )
    );
  };

  const flushCurrentSave = async (opts?: {
    nextDecks?: Deck[];
    nextActiveDeckId?: string;
    showToastFeedback?: boolean;
    deckLabel?: string;
  }) => {
    if (cloudDebounceRef.current !== null) {
      window.clearTimeout(cloudDebounceRef.current);
      cloudDebounceRef.current = null;
    }
    const uid = currentUserRef.current?.id ?? null;
    const targetDecks = opts?.nextDecks ?? decksRef.current;
    const targetActiveId = opts?.nextActiveDeckId ?? activeDeckIdRef.current;

    if (isCloudUserId(uid)) {
      setSaveStatus('saving');
    }
    const result = await persistDeckChangesNow({
      userId: uid,
      decks: targetDecks,
      activeDeckId: targetActiveId,
      saveLocal: saveDecksForUser,
      saveActiveLocal: saveActiveDeckIdForUser,
      saveCloud: saveCloudDecks,
    });
    setSaveStatus(result.ok ? 'saved' : 'error');
    if (result.ok) {
      setLastSavedAt(result.savedAt);
    }

    if (opts?.showToastFeedback) {
      const name = opts.deckLabel || activeDeck?.name || 'Deck';
      showToast(
        locale === 'zh-Hant'
          ? result.syncedCloud
            ? `已儲存「${name}」並同步雲端`
            : `已儲存「${name}」`
          : result.syncedCloud
            ? `Saved "${name}" & synced to cloud`
            : `Saved "${name}"`
      );
    }
  };

  const handleManualSaveDeck = async () => {
    if (!activeDeck) return;
    const now = new Date().toISOString();
    const nextDecks = decksRef.current.map((d) =>
      d.id === activeDeck.id ? { ...d, updatedAt: now } : d
    );
    decksRef.current = nextDecks;
    setDecks(nextDecks);
    await flushCurrentSave({
      nextDecks,
      nextActiveDeckId: activeDeck.id,
      showToastFeedback: true,
      deckLabel: activeDeck.name,
    });
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') {
        if (pageView === 'builder' && activeDeck) {
          e.preventDefault();
          void handleManualSaveDeck();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  const adjustZoneList = (
    list: DeckEntry[],
    cardId: string,
    delta: number,
    maxPerCard?: number
  ): DeckEntry[] => {
    const idx = list.findIndex((e) => e.cardId === cardId);
    if (idx === -1) {
      if (delta <= 0) return list;
      const qty = maxPerCard ? Math.min(delta, maxPerCard) : delta;
      return [...list, { cardId, qty }];
    }
    const nextQty = list[idx].qty + delta;
    if (nextQty <= 0) {
      return list.filter((_, i) => i !== idx);
    }
    const clamped = maxPerCard ? Math.min(nextQty, maxPerCard) : nextQty;
    return list.map((e, i) => (i === idx ? { ...e, qty: clamped } : e));
  };

  const handleAddCard = (card: RiftCard, requestedZone: DeckZone) => {
    let zone = requestedZone;
    if (card.type === 'Legend') zone = 'legend';
    else if (card.type === 'Rune') zone = 'rune';
    else if (card.type === 'Battlefield') zone = 'battlefield';

    updateActiveDeck((d) => {
      if (zone === 'legend') return { ...d, legendId: card.id };
      if (zone === 'champion') return { ...d, championId: card.id };
      if (zone === 'rune') return { ...d, runes: adjustZoneList(d.runes, card.id, 1, 12) };
      if (zone === 'battlefield') {
        return { ...d, battlefields: adjustZoneList(d.battlefields, card.id, 1, 1) };
      }
      if (zone === 'sideboard') {
        return { ...d, sideboard: adjustZoneList(d.sideboard, card.id, 1, 3) };
      }
      if (zone === 'considering') {
        return { ...d, considering: adjustZoneList(d.considering, card.id, 1) };
      }
      return { ...d, main: adjustZoneList(d.main, card.id, 1, 3) };
    });

    showToast(`+1 ${card.name} → ${zone}`);
  };

  const handleTapCard = (
    card: RiftCard,
    zone?: DeckZone,
    qty?: number,
    tag?: string,
    forceModal = false
  ) => {
    setPreviewState({ card, zone, qty, tag });
    if (
      forceModal ||
      (typeof window !== 'undefined' && window.matchMedia('(max-width: 740px)').matches)
    ) {
      setShowPreviewModal(true);
    }
  };

  // Keep preview qty & tag synced with live deck state
  const livePreviewEntry = useMemo(() => {
    const c = previewState.card;
    const z = previewState.zone;
    if (!c || !z || !activeDeck) return null;
    if (z === 'legend') return activeDeck.legendId === c.id ? { qty: 1, tag: undefined } : { qty: 0, tag: undefined };
    if (z === 'champion') return activeDeck.championId === c.id ? { qty: 1, tag: undefined } : { qty: 0, tag: undefined };
    const list =
      z === 'rune'
        ? activeDeck.runes
        : z === 'battlefield'
          ? activeDeck.battlefields
          : activeDeck[z];
    const found = list.find((e) => e.cardId === c.id);
    return found ? { qty: found.qty, tag: found.customTag } : { qty: 0, tag: undefined };
  }, [previewState.card, previewState.zone, activeDeck]);

  const effectivePreviewQty =
    livePreviewEntry !== null ? livePreviewEntry.qty : previewState.qty;
  const effectivePreviewTag =
    livePreviewEntry !== null ? livePreviewEntry.tag : previewState.tag;

  const handleAdjustEntry = (
    zone: 'main' | 'rune' | 'battlefield' | 'sideboard' | 'considering',
    cardId: string,
    delta: number
  ) => {
    updateActiveDeck((d) => {
      if (zone === 'main') return { ...d, main: adjustZoneList(d.main, cardId, delta) };
      if (zone === 'rune') return { ...d, runes: adjustZoneList(d.runes, cardId, delta, 12) };
      if (zone === 'battlefield') {
        return { ...d, battlefields: adjustZoneList(d.battlefields, cardId, delta, 1) };
      }
      if (zone === 'sideboard') {
        return { ...d, sideboard: adjustZoneList(d.sideboard, cardId, delta) };
      }
      return { ...d, considering: adjustZoneList(d.considering, cardId, delta) };
    });
  };

  const handleMoveEntry = (
    fromZone: 'main' | 'sideboard' | 'considering',
    toZone: 'main' | 'sideboard' | 'considering',
    cardId: string
  ) => {
    if (fromZone === toZone || !activeDeck) return;
    const existing = activeDeck[fromZone].find((e) => e.cardId === cardId);
    if (!existing) return;

    updateActiveDeck((d) => {
      const fromList = d[fromZone];
      const entry = fromList.find((e) => e.cardId === cardId);
      if (!entry) return d;
      const nextFrom = adjustZoneList(fromList, cardId, -1);
      const nextTo = adjustZoneList(d[toZone], cardId, 1);
      return { ...d, [fromZone]: nextFrom, [toZone]: nextTo };
    });

    if (
      previewState.card?.id === cardId &&
      previewState.zone === fromZone &&
      existing.qty <= 1
    ) {
      setPreviewState((prev) => ({ ...prev, zone: toZone }));
    }

    const movedCard = cardMap.get(cardId);
    if (movedCard) {
      const zoneLabel =
        toZone === 'main'
          ? t(locale, 'mainZone')
          : toZone === 'sideboard'
            ? t(locale, 'sideboardZone')
            : t(locale, 'consideringZone');
      showToast(`1x ${movedCard.name} → ${zoneLabel}`);
    }
  };

  const handleAutoFillRunes = () => {
    if (allowedDomains.length === 0) return;
    const runeCards: RiftCard[] = [];
    for (const dom of allowedDomains) {
      const candidates = cards
        .filter((c) => c.type === 'Rune' && c.domains.includes(dom))
        .sort((a, b) => getPrimaryPrintingScore(a) - getPrimaryPrintingScore(b));
      if (candidates[0]) runeCards.push(candidates[0]);
    }
    if (runeCards.length === 0) return;

    const totalTarget = 12;
    const baseEach = Math.floor(totalTarget / runeCards.length);
    let rem = totalTarget - baseEach * runeCards.length;
    const nextRunes: DeckEntry[] = runeCards.map((rc) => {
      const extra = rem > 0 ? 1 : 0;
      if (rem > 0) rem--;
      return { cardId: rc.id, qty: baseEach + extra };
    });

    updateActiveDeck((d) => ({ ...d, runes: nextRunes }));
    showToast(
      locale === 'zh-Hant' ? '已自動補滿 12 張符文！' : 'Auto-filled 12 Runes!'
    );
  };

  const handleSwapPrinting = (newCardId: string) => {
    const oldCard = previewState.card;
    const zone = previewState.zone;
    if (!oldCard || !zone) return;
    const nextCard = cardMap.get(newCardId);
    if (!nextCard) return;

    updateActiveDeck((d) => {
      if (zone === 'legend') return { ...d, legendId: newCardId };
      if (zone === 'champion') return { ...d, championId: newCardId };
      const mapKey =
        zone === 'rune'
          ? 'runes'
          : zone === 'battlefield'
            ? 'battlefields'
            : zone;
      const list = d[mapKey];
      const existing = list.find((e) => e.cardId === oldCard.id);
      if (!existing) return d;
      return {
        ...d,
        [mapKey]: list.map((e) =>
          e.cardId === oldCard.id ? { ...e, cardId: newCardId } : e
        ),
      };
    });

    setPreviewState((prev) => ({ ...prev, card: nextCard }));
  };

  const handleCreateDeck = (opts: CreateDeckResult) => {
    const now = new Date().toISOString();
    const parsed = opts.importText.trim()
      ? parseDecklistText(opts.importText, cards)
      : null;

    const legendId = parsed?.legendId ?? opts.legendId;
    const championId = parsed?.championId ?? opts.championId;
    const extraLegends: DeckEntry[] =
      !parsed && opts.legendIds.length > 1
        ? opts.legendIds.slice(1).map((id) => ({ cardId: id, qty: 1 }))
        : [];

    const newDeck: Deck = {
      id: `deck-${Date.now()}`,
      name: opts.name,
      format: opts.format,
      description: '',
      primer: '',
      legendId,
      championId,
      main: parsed?.main ?? opts.main,
      runes: parsed?.runes ?? opts.runes,
      battlefields: parsed?.battlefields ?? opts.battlefields,
      sideboard: parsed?.sideboard ?? [],
      considering: parsed?.considering ?? extraLegends,
      createdAt: now,
      updatedAt: now,
    };

    setDecks((prev) => [newDeck, ...prev]);
    setActiveDeckId(newDeck.id);
    setActiveTab('decklist');
    setPageView('builder');

    const previewTarget =
      (legendId && cardMap.get(legendId)) ||
      (championId && cardMap.get(championId)) ||
      null;
    if (previewTarget) {
      setPreviewState({
        card: previewTarget,
        zone: legendId ? 'legend' : 'champion',
        qty: 1,
      });
    }

    showToast(locale === 'zh-Hant' ? `已建立「${newDeck.name}」` : `Created "${newDeck.name}"`);
  };

  const handleOpenDeck = (id: string) => {
    const target = decks.find((d) => d.id === id);
    void flushCurrentSave({ nextActiveDeckId: id });
    setActiveDeckId(id);
    setPageView('builder');
    setActiveTab('decklist');
    if (target) {
      const previewTarget =
        (target.legendId && cardMap.get(target.legendId)) ||
        (target.championId && cardMap.get(target.championId)) ||
        null;
      setPreviewState(
        previewTarget
          ? {
              card: previewTarget,
              zone: target.legendId ? 'legend' : 'champion',
              qty: 1,
            }
          : { card: null }
      );
    }
  };

  const userCreatedDeckCount = useMemo(
    () => decks.filter((d) => !isSampleDeck(d)).length,
    [decks]
  );

  const handleAuthSuccess = (
    user: AuthUser,
    opts: { importGuestDecks: boolean; mode: 'login' | 'register' }
  ) => {
    let nextDecks = loadDecksForUser(user.id);
    if (opts.importGuestDecks && !currentUser) {
      const guestCreated = decks.filter((d) => !isSampleDeck(d));
      if (guestCreated.length > 0) {
        const existingIds = new Set(nextDecks.map((d) => d.id));
        const toAdd = guestCreated.filter((d) => !existingIds.has(d.id));
        nextDecks = [...toAdd, ...nextDecks];
        saveDecksForUser(user.id, nextDecks);
      }
    }
    const nextActiveId = loadActiveDeckIdForUser(user.id, nextDecks);
    setCurrentUser(user);
    setDecks(nextDecks);
    setActiveDeckId(nextActiveId);
    setPreviewState({ card: null });
    showToast(
      locale === 'zh-Hant'
        ? opts.mode === 'register'
          ? `歡迎加入，${user.displayName}！`
          : `已登入為 ${user.displayName}`
        : opts.mode === 'register'
          ? `Welcome, ${user.displayName}!`
          : `Signed in as ${user.displayName}`
    );
  };

  const handleLogout = async () => {
    const wasCloud = isCloudUserId(currentUser?.id);
    if (wasCloud) {
      await flushCurrentSave();
    }
    logoutUser();
    if (wasCloud) {
      try {
        await getSupabaseClient().auth.signOut({ scope: 'local' });
      } catch {
        // ignore network sign-out errors
      }
    }
    const guestDecks = loadDecksForUser(null);
    const guestActive = loadActiveDeckIdForUser(null, guestDecks);
    setCurrentUser(null);
    setAvatarFailed(false);
    setDecks(guestDecks);
    setActiveDeckId(guestActive);
    setPreviewState({ card: null });
    showToast(locale === 'zh-Hant' ? '已登出，切換回訪客模式' : 'Signed out (Guest mode)');
  };

  const handleDuplicateDeck = (id: string) => {
    const src = decks.find((d) => d.id === id);
    if (!src) return;
    const now = new Date().toISOString();
    const copy: Deck = {
      ...src,
      id: `deck-${Date.now()}`,
      name: `${src.name} (Copy)`,
      createdAt: now,
      updatedAt: now,
    };
    setDecks((prev) => [copy, ...prev]);
    setActiveDeckId(copy.id);
    showToast(
      locale === 'zh-Hant' ? `已複製「${copy.name}」` : `Duplicated "${copy.name}"`
    );
  };

  const handleDeleteDeck = (id: string) => {
    setDecks((prev) => {
      const next = prev.filter((d) => d.id !== id);
      if (activeDeckId === id && next[0]) {
        setActiveDeckId(next[0].id);
      }
      return next;
    });
  };

  const cycleTheme = () => {
    setTheme((prev) =>
      prev === 'system' ? 'dark' : prev === 'dark' ? 'light' : 'system'
    );
  };

  if (loadingCards) {
    return (
      <div className="loading-screen">
        <div className="loading-spinner" />
        <p>Loading Riftbound card database...</p>
      </div>
    );
  }

  if (loadError) {
    return (
      <div className="loading-screen">
        <p>Failed to load card database: {loadError}</p>
      </div>
    );
  }

  return (
    <div className="app-shell">
      {/* Global Sticky Top Navigation */}
      <header className="top-nav">
        <div className="top-nav__inner">
          <div className="top-nav__left">
            <div className="brand">
              <span className="brand__mark">R</span>
              <span className="brand__name">{t(locale, 'appName')}</span>
              <span className="brand__badge">Riftbound</span>
            </div>

            <button
              type="button"
              className={`btn btn--ghost btn--sm ${pageView === 'my-decks' ? 'is-nav-active' : ''}`}
              aria-current={pageView === 'my-decks' ? 'page' : undefined}
              onClick={() => {
                if (pageView === 'builder') {
                  void flushCurrentSave();
                }
                setPageView((v) => (v === 'my-decks' ? 'builder' : 'my-decks'));
              }}
            >
              <FolderOpen size={15} />
              <span>
                {t(locale, 'myDecks')} ({userCreatedDeckCount})
              </span>
            </button>

            <button
              type="button"
              className="btn btn--primary btn--sm"
              onClick={() => setShowCreateModal(true)}
            >
              <Plus size={15} />
              <span>{t(locale, 'newDeck')}</span>
            </button>

            <button
              type="button"
              className="btn btn--ghost btn--sm"
              onClick={() =>
                setBrowserConfig({ open: true, filterType: 'All', targetZone: 'main' })
              }
            >
              <Search size={15} />
              <span>{t(locale, 'browseCards')}</span>
            </button>
          </div>

          <div className="top-nav__right">
            {(supportsWebInstall || deferredInstallPrompt) && (
              <button
                type="button"
                className="btn btn--accent btn--sm"
                aria-disabled={isInstalling ? 'true' : undefined}
                onClick={handleInstallClick}
              >
                <Smartphone size={15} />
                <span>{t(locale, 'installApp')}</span>
              </button>
            )}
            {currentUser ? (
              <div className="nav-user-group">
                <button
                  type="button"
                  className="nav-user-chip"
                  onClick={() => setPageView('my-decks')}
                  title={
                    currentUser.provider === 'google'
                      ? `Google · ${currentUser.email || currentUser.username}`
                      : currentUser.provider === 'discord'
                        ? `Discord · ${currentUser.username}`
                        : `@${currentUser.username}`
                  }
                >
                  <span className="nav-user-chip__avatar">
                    {currentUser.avatarUrl && !avatarFailed ? (
                      <img
                        src={currentUser.avatarUrl}
                        alt=""
                        className="nav-user-chip__avatar-img"
                        referrerPolicy="no-referrer"
                        onError={() => setAvatarFailed(true)}
                      />
                    ) : (
                      currentUser.displayName.slice(0, 1).toUpperCase()
                    )}
                  </span>
                  <span className="nav-user-chip__name">{currentUser.displayName}</span>
                </button>
                <button
                  type="button"
                  className="btn btn--ghost btn--sm"
                  onClick={handleLogout}
                  title={t(locale, 'authLogout')}
                >
                  <LogOut size={15} />
                  <span>{t(locale, 'authLogout')}</span>
                </button>
              </div>
            ) : (
              <button
                type="button"
                className="btn btn--secondary btn--sm"
                onClick={() => setShowAuthModal(true)}
              >
                <LogIn size={15} />
                <span>{t(locale, 'authLoginRegister')}</span>
              </button>
            )}

            <button
              type="button"
              className="btn btn--ghost btn--sm"
              onClick={() => setLocale((l) => (l === 'zh-Hant' ? 'en' : 'zh-Hant'))}
              title="Switch Language"
            >
              <Globe size={15} />
              <span>{locale === 'zh-Hant' ? '繁中' : 'EN'}</span>
            </button>

            <button
              type="button"
              className="btn btn--ghost btn--sm"
              onClick={cycleTheme}
              title={`Theme: ${theme}`}
            >
              {theme === 'light' ? (
                <Sun size={15} />
              ) : theme === 'dark' ? (
                <Moon size={15} />
              ) : (
                <Monitor size={15} />
              )}
              <span>
                {theme === 'light'
                  ? t(locale, 'themeLight')
                  : theme === 'dark'
                    ? t(locale, 'themeDark')
                    : t(locale, 'themeSystem')}
              </span>
            </button>
          </div>
        </div>
      </header>

      {pageView === 'my-decks' ? (
        <MyDecksView
          decks={decks}
          activeDeckId={activeDeck?.id ?? ''}
          cardMap={cardMap}
          locale={locale}
          currentUser={currentUser}
          onOpenAuth={() => setShowAuthModal(true)}
          onOpenDeck={handleOpenDeck}
          onExportDeck={(id) => setExportDeckId(id)}
          onDuplicateDeck={handleDuplicateDeck}
          onDeleteDeck={handleDeleteDeck}
          onNewDeck={() => setShowCreateModal(true)}
          onBackToBuilder={() => setPageView('builder')}
          onUpdateEnvTags={(id, tags) =>
            setDecks((prev) =>
              prev.map((d) =>
                d.id === id
                  ? { ...d, envTags: tags, updatedAt: new Date().toISOString() }
                  : d
              )
            )
          }
        />
      ) : (
        <>
      {/* Moxfield-style Deck Header Banner */}
      {activeDeck && (
        <section className="deck-banner">
          <div className="deck-banner__inner">
            <div className="deck-banner__top">
              <div className="deck-identity">
                <div className="deck-identity__title-row">
                  <input
                    type="text"
                    className="deck-title-input"
                    value={activeDeck.name}
                    placeholder={t(locale, 'deckTitlePlaceholder')}
                    aria-label="Deck Name"
                    onChange={(e) =>
                      updateActiveDeck((d) => ({ ...d, name: e.target.value }))
                    }
                  />
                  <div className="deck-identity__pips">
                    {allowedDomains.map((dm) => (
                      <DomainPip key={dm} domain={dm} size="md" showLabel locale={locale} />
                    ))}
                  </div>
                </div>

                <div className="deck-identity__meta">
                  <select
                    className="format-select"
                    aria-label={t(locale, 'formatLabel')}
                    value={activeDeck.format}
                    onChange={(e) =>
                      updateActiveDeck((d) => ({
                        ...d,
                        format: e.target.value as DeckFormat,
                      }))
                    }
                  >
                    <option value="Constructed">Constructed</option>
                    <option value="Best-of-3">Best-of-3</option>
                    <option value="Casual">Casual</option>
                  </select>

                  <div className="legality-dropdown-wrap">
                    <button
                      type="button"
                      className={`legality-btn ${legality.isLegal ? 'is-legal' : 'is-illegal'}`}
                      aria-expanded={showLegalityDetails}
                      onClick={() => setShowLegalityDetails((s) => !s)}
                    >
                      {legality.isLegal ? (
                        <CheckCircle2 size={14} />
                      ) : (
                        <AlertCircle size={14} />
                      )}
                      <span>
                        {legality.isLegal ? t(locale, 'legal') : t(locale, 'illegal')}
                      </span>
                      <span className="legality-btn__counts">
                        ({legality.totalDeckCards}/40 · {legality.runeCount}/12 ·{' '}
                        {legality.battlefieldCount}/3)
                      </span>
                    </button>

                    {showLegalityDetails && (
                      <div className="legality-popover">
                        <div className="legality-popover__head">
                          <strong>Riftbound Deck Rules</strong>
                          <button
                            type="button"
                            className="btn-icon-xs"
                            onClick={() => setShowLegalityDetails(false)}
                          >
                            ✕
                          </button>
                        </div>
                        <ul className="legality-checklist">
                          {legality.checks.map((chk) => (
                            <li
                              key={chk.id}
                              className={chk.passed ? 'is-pass' : 'is-fail'}
                            >
                              <span>{chk.passed ? '✓' : '✕'}</span>
                              <span className="chk-label">{chk.label}</span>
                              <span className="chk-detail">{chk.detail}</span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </div>

                  <span
                    className={`save-status-pill is-${saveStatus}`}
                    title={lastSavedAt ? `Last saved ${lastSavedAt}` : undefined}
                  >
                    {saveStatus === 'saving' ? (
                      <Loader2 size={12} className="spin-icon" />
                    ) : (
                      <Check size={12} />
                    )}
                    <span>
                      {saveStatus === 'saving'
                        ? t(locale, 'saveStatusSaving')
                        : saveStatus === 'dirty'
                          ? t(locale, 'saveStatusDirty')
                          : saveStatus === 'error'
                            ? t(locale, 'saveStatusOffline')
                            : isCloudUserId(currentUser?.id)
                              ? t(locale, 'saveStatusCloudSynced')
                              : t(locale, 'saveStatusSaved')}
                      {saveStatus === 'saved' && lastSavedAt
                        ? ` · ${formatSavedClock(lastSavedAt)}`
                        : ''}
                    </span>
                  </span>
                </div>
              </div>

              <div className="deck-banner__actions">
                <button
                  type="button"
                  className={`btn btn--sm ${
                    saveStatus === 'dirty' || saveStatus === 'error'
                      ? 'btn--primary'
                      : 'btn--secondary'
                  }`}
                  disabled={saveStatus === 'saving'}
                  onClick={() => void handleManualSaveDeck()}
                  title={locale === 'zh-Hant' ? '立即儲存 (Ctrl/Cmd + S)' : 'Save now (Ctrl/Cmd + S)'}
                >
                  {saveStatus === 'saving' ? (
                    <Loader2 size={15} className="spin-icon" />
                  ) : saveStatus === 'dirty' || saveStatus === 'error' ? (
                    <Save size={15} />
                  ) : (
                    <Check size={15} />
                  )}
                  <span>
                    {saveStatus === 'saving'
                      ? t(locale, 'saveDeckSavingBtn')
                      : saveStatus === 'dirty' || saveStatus === 'error'
                        ? t(locale, 'saveDeckBtn')
                        : t(locale, 'saveDeckSavedBtn')}
                  </span>
                </button>
                <button
                  type="button"
                  className="btn btn--secondary btn--sm"
                  onClick={() => setExportDeckId(activeDeck.id)}
                >
                  <Download size={15} />
                  <span>{t(locale, 'exportDeck')}</span>
                </button>
                <button
                  type="button"
                  className="btn btn--secondary btn--sm"
                  onClick={() => setShowBulkModal(true)}
                >
                  <FileCode2 size={15} />
                  <span>{t(locale, 'bulkEdit')}</span>
                </button>
                <button
                  type="button"
                  className="btn btn--secondary btn--sm"
                  onClick={() => handleDuplicateDeck(activeDeck.id)}
                >
                  <CopyPlus size={15} />
                  <span>{t(locale, 'duplicateDeck')}</span>
                </button>
                <button
                  type="button"
                  className="btn btn--accent btn--sm"
                  onClick={() => setShowAnalysisModal(true)}
                >
                  <Sparkles size={15} />
                  <span>{t(locale, 'aiAnalysisBtn')}</span>
                </button>
              </div>
            </div>

            {/* Sub-Navigation Tabs */}
            <div className="deck-tabs" role="tablist" aria-label="Deck views">
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'decklist'}
                className="deck-tab"
                onClick={() => setActiveTab('decklist')}
              >
                <Compass size={15} />
                <span>{t(locale, 'tabDecklist')}</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'stats'}
                className="deck-tab"
                onClick={() => setActiveTab('stats')}
              >
                <BarChart3 size={15} />
                <span>{t(locale, 'tabStats')}</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'primer'}
                className="deck-tab"
                onClick={() => setActiveTab('primer')}
              >
                <BookOpen size={15} />
                <span>{t(locale, 'tabPrimer')}</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'playtest'}
                className="deck-tab"
                onClick={() => setActiveTab('playtest')}
              >
                <Play size={15} />
                <span>{t(locale, 'tabPlaytest')}</span>
              </button>
            </div>
          </div>
        </section>
      )}

      {/* Main Content Area */}
      {activeDeck && (
        <main className="main-shell">
          {activeTab === 'decklist' && (
            <>
              <QuickAddBar
                allCards={cards}
                allowedDomains={allowedDomains}
                locale={locale}
                onAddCard={handleAddCard}
                onHoverCard={(c) => setPreviewState({ card: c })}
                onOpenSyntaxHelp={() => setShowSyntaxModal(true)}
              />

              <div className={`moxfield-split ${showInlineFinder ? 'moxfield-split--with-finder' : ''}`}>
                <div className="moxfield-split__preview">
                  <CardPreviewPane
                    card={previewState.card}
                    allCards={cards}
                    locale={locale}
                    activeZone={previewState.zone}
                    qtyInZone={effectivePreviewQty}
                    customTag={effectivePreviewTag}
                    onSwapPrinting={handleSwapPrinting}
                    onQuickAdd={handleAddCard}
                    onExpandPreview={() => setShowPreviewModal(true)}
                    onMoveZone={
                      previewState.card &&
                      (previewState.zone === 'main' ||
                        previewState.zone === 'sideboard' ||
                        previewState.zone === 'considering')
                        ? (toZone) =>
                            handleMoveEntry(
                              previewState.zone as 'main' | 'sideboard' | 'considering',
                              toZone,
                              previewState.card!.id
                            )
                        : undefined
                    }
                    onAdjustQty={
                      previewState.card &&
                      previewState.zone &&
                      previewState.zone !== 'legend' &&
                      previewState.zone !== 'champion'
                        ? (delta) =>
                            handleAdjustEntry(
                              previewState.zone as
                                | 'main'
                                | 'rune'
                                | 'battlefield'
                                | 'sideboard'
                                | 'considering',
                              previewState.card!.id,
                              delta
                            )
                        : undefined
                    }
                    onEditTag={
                      previewState.card && previewState.zone === 'main'
                        ? () =>
                            setTagDialog({
                              open: true,
                              cardId: previewState.card!.id,
                              currentTag: effectivePreviewTag ?? '',
                            })
                        : undefined
                    }
                  />
                </div>

                <div className="moxfield-split__finder">
                  <InlineCardFinder
                    open={showInlineFinder}
                    onToggleOpen={() => setShowInlineFinder((v) => !v)}
                    allCards={cards}
                    top4Meta={top4Meta}
                    activeLegend={legendCard ?? null}
                    deck={activeDeck}
                    cardMap={cardMap}
                    allowedDomains={allowedDomains}
                    legendTags={legendCard?.tags ?? []}
                    locale={locale}
                    onAddCard={handleAddCard}
                    onAdjustEntry={handleAdjustEntry}
                    onHoverCard={(card, zone, qty) =>
                      setPreviewState({ card, zone, qty })
                    }
                    onTapCard={(card, zone, qty) => handleTapCard(card, zone, qty)}
                  />
                </div>

                <div className="moxfield-split__canvas">
                  <DeckWorkspace
                    deck={activeDeck}
                    cardMap={cardMap}
                    legality={legality}
                    allowedDomains={allowedDomains}
                    locale={locale}
                    viewMode={viewMode}
                    groupBy={groupBy}
                    sortBy={sortBy}
                    onChangeViewMode={setViewMode}
                    onChangeGroupBy={setGroupBy}
                    onChangeSortBy={setSortBy}
                    selectedCardId={previewState.card?.id ?? null}
                    onHoverCard={(card, zone, qty, tag) =>
                      setPreviewState({ card, zone, qty, tag })
                    }
                    onTapCard={handleTapCard}
                    onAdjustEntry={handleAdjustEntry}
                    onMoveEntry={handleMoveEntry}
                    onEditTag={(cardId, currentTag) =>
                      setTagDialog({
                        open: true,
                        cardId,
                        currentTag: currentTag ?? '',
                      })
                    }
                    onClearZoneSlot={(z) =>
                      updateActiveDeck((d) =>
                        z === 'legend'
                          ? { ...d, legendId: null }
                          : { ...d, championId: null }
                      )
                    }
                    onOpenZonePicker={(target) => {
                      const filterType: CardType | 'All' | 'Champion' =
                        target === 'legend'
                          ? 'Legend'
                          : target === 'champion'
                            ? 'Champion'
                            : target === 'rune'
                              ? 'Rune'
                              : 'Battlefield';
                      setBrowserConfig({
                        open: true,
                        filterType,
                        targetZone: target,
                      });
                    }}
                    onAutoFillRunes={handleAutoFillRunes}
                    showFinder={showInlineFinder}
                    onJumpToFinder={() => {
                      if (!showInlineFinder) setShowInlineFinder(true);
                      requestAnimationFrame(() => {
                        document
                          .getElementById('inline-card-finder')
                          ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                      });
                    }}
                  />
                </div>
              </div>
            </>
          )}

          {activeTab === 'stats' && (
            <StatsView deck={activeDeck} cardMap={cardMap} locale={locale} />
          )}

          {activeTab === 'primer' && (
            <PrimerView
              primer={activeDeck.primer}
              locale={locale}
              onChangePrimer={(next) =>
                updateActiveDeck((d) => ({ ...d, primer: next }))
              }
            />
          )}

          {activeTab === 'playtest' && (
            <div className="moxfield-split">
              <div className="moxfield-split__preview">
                <CardPreviewPane
                  card={previewState.card}
                  allCards={cards}
                  locale={locale}
                  onExpandPreview={() => setShowPreviewModal(true)}
                />
              </div>
              <div className="moxfield-split__canvas">
                <PlaytestView
                  deck={activeDeck}
                  cardMap={cardMap}
                  locale={locale}
                  onHoverCard={(c) => handleTapCard(c)}
                />
              </div>
            </div>
          )}
        </main>
      )}
        </>
      )}

      {/* Dialogs */}
      <AuthDialog
        open={showAuthModal}
        onClose={() => {
          setShowAuthModal(false);
          setOauthError(null);
        }}
        locale={locale}
        guestCreatedDeckCount={currentUser ? 0 : userCreatedDeckCount}
        oauthError={oauthError}
        onClearOAuthError={() => setOauthError(null)}
        onAuthSuccess={handleAuthSuccess}
      />

      <CreateDeckDialog
        open={showCreateModal}
        onClose={() => setShowCreateModal(false)}
        allCards={cards}
        top4Meta={top4Meta}
        locale={locale}
        onCreate={handleCreateDeck}
      />

      {(() => {
        const exportTarget = exportDeckId
          ? decks.find((d) => d.id === exportDeckId) ?? null
          : null;
        return (
          exportTarget && (
            <ExportDeckDialog
              open={Boolean(exportTarget)}
              onClose={() => setExportDeckId(null)}
              deck={exportTarget}
              cardMap={cardMap}
              locale={locale}
              onCopied={(msg) => showToast(msg)}
            />
          )
        );
      })()}

      {activeDeck && (
        <>
          <DeckAnalysisDialog
            open={showAnalysisModal}
            onClose={() => setShowAnalysisModal(false)}
            deck={activeDeck}
            allCards={cards}
            cardMap={cardMap}
            allowedDomains={allowedDomains}
            top4Meta={top4Meta}
            locale={locale}
            isCloudSignedIn={isCloudUserId(currentUser?.id)}
            onOpenAuth={() => {
              setShowAnalysisModal(false);
              setShowAuthModal(true);
            }}
            onApplyRuneSplit={(entries) => {
              updateActiveDeck((d) => ({ ...d, runes: entries }));
              showToast(
                locale === 'zh-Hant'
                  ? '已更新 12 張符文配置'
                  : 'Updated 12-Rune split'
              );
            }}
            onApplySuggestedCard={(action: SuggestedCardAction) => {
              if (action.targetZone === 'champion') {
                handleAddCard(action.card, 'champion');
                return;
              }
              if (action.delta < 0) {
                const targetZone =
                  action.targetZone === 'sideboard' ? 'sideboard' : 'main';
                handleAdjustEntry(targetZone, action.card.id, action.delta);
                showToast(`-1 ${action.card.name}`);
              } else {
                handleAddCard(action.card, action.targetZone);
              }
            }}
          />

          <BulkEditDialog
            open={showBulkModal}
            onClose={() => setShowBulkModal(false)}
            deck={activeDeck}
            allCards={cards}
            cardMap={cardMap}
            locale={locale}
            onApplyBulkText={(parsed) =>
              updateActiveDeck((d) => ({
                ...d,
                legendId: parsed.legendId ?? d.legendId,
                championId: parsed.championId ?? d.championId,
                main: parsed.main,
                runes: parsed.runes,
                battlefields: parsed.battlefields,
                sideboard: parsed.sideboard,
                considering: parsed.considering,
              }))
            }
          />

          <CardBrowserDialog
            open={browserConfig.open}
            onClose={() => setBrowserConfig((c) => ({ ...c, open: false }))}
            allCards={cards}
            allowedDomains={allowedDomains}
            legendTags={legendCard?.tags ?? []}
            initialFilterType={browserConfig.filterType}
            targetZone={browserConfig.targetZone}
            locale={locale}
            onAddCard={handleAddCard}
            onHoverCard={(c) => setPreviewState({ card: c })}
          />

          <TagEditorDialog
            open={tagDialog.open}
            onClose={() => setTagDialog((s) => ({ ...s, open: false }))}
            initialTag={tagDialog.currentTag}
            cardName={cardMap.get(tagDialog.cardId)?.name ?? ''}
            locale={locale}
            onSaveTag={(nextTag) => {
              updateActiveDeck((d) => ({
                ...d,
                main: d.main.map((e) =>
                  e.cardId === tagDialog.cardId
                    ? { ...e, customTag: nextTag || undefined }
                    : e
                ),
              }));
            }}
          />
        </>
      )}

      <CardPreviewDialog
        open={showPreviewModal}
        onClose={() => setShowPreviewModal(false)}
        card={previewState.card}
        allCards={cards}
        locale={locale}
        activeZone={previewState.zone}
        qtyInZone={effectivePreviewQty}
        customTag={effectivePreviewTag}
        onSwapPrinting={handleSwapPrinting}
        onQuickAdd={handleAddCard}
        onMoveZone={
          previewState.card &&
          (previewState.zone === 'main' ||
            previewState.zone === 'sideboard' ||
            previewState.zone === 'considering')
            ? (toZone) =>
                handleMoveEntry(
                  previewState.zone as 'main' | 'sideboard' | 'considering',
                  toZone,
                  previewState.card!.id
                )
            : undefined
        }
        onAdjustQty={
          previewState.card &&
          previewState.zone &&
          previewState.zone !== 'legend' &&
          previewState.zone !== 'champion'
            ? (delta) =>
                handleAdjustEntry(
                  previewState.zone as
                    | 'main'
                    | 'rune'
                    | 'battlefield'
                    | 'sideboard'
                    | 'considering',
                  previewState.card!.id,
                  delta
                )
            : undefined
        }
        onEditTag={
          previewState.card && previewState.zone === 'main'
            ? () => {
                setShowPreviewModal(false);
                setTagDialog({
                  open: true,
                  cardId: previewState.card!.id,
                  currentTag: effectivePreviewTag ?? '',
                });
              }
            : undefined
        }
      />

      {activeDeck &&
        pageView === 'builder' &&
        (activeTab === 'decklist' || activeTab === 'playtest') &&
        previewState.card && (
          <button
            type="button"
            className="mobile-preview-bar"
            onClick={() => setShowPreviewModal(true)}
          >
            {previewState.card.imageUrl && (
              <img
                src={previewState.card.imageUrl}
                alt=""
                className="mobile-preview-bar__thumb"
              />
            )}
            <span className="mobile-preview-bar__text">
              <strong>{previewState.card.name}</strong>
              <span>
                {locale === 'zh-Hant' ? '點擊查看完整卡圖與規則' : 'Tap to preview card'}
              </span>
            </span>
          </button>
        )}

      <SyntaxHelpDialog
        open={showSyntaxModal}
        onClose={() => setShowSyntaxModal(false)}
        locale={locale}
      />

      {toast && (
        <div className="toast-pill" role="status" aria-live="polite">
          {toast}
        </div>
      )}
    </div>
  );
}

export default App;
