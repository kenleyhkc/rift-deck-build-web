import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  FileText,
  Minus,
  Plus,
  RotateCcw,
  Search,
  Sparkles,
  Wand2,
  X,
} from 'lucide-react';
import {
  DeckEntry,
  DeckFormat,
  Domain,
  Locale,
  RiftCard,
  Top4MetaDataset,
} from '../types/riftbound';
import {
  buildDeckRecommendations,
  deduplicateWizardCards,
  getMatchingChampions,
  RecommendedCardItem,
} from '../utils/recommendations';
import { getCanonicalName, parseDecklistText } from '../utils/rules';
import { t } from '../utils/i18n';
import { CostBadges, DomainPip, RiftRulesText } from './DomainBadge';
import { NativeDialog } from './NativeDialog';

export interface CreateDeckResult {
  name: string;
  format: DeckFormat;
  legendId: string | null;
  legendIds: string[];
  championId: string | null;
  main: DeckEntry[];
  runes: DeckEntry[];
  battlefields: DeckEntry[];
  importText: string;
}

type WizardStep = 1 | 2 | 3;
type RecFilter = 'all' | 'signature' | 'synergy' | 'essential' | 'bf_rune';

const ALL_DOMAINS: Domain[] = ['Fury', 'Calm', 'Mind', 'Body', 'Chaos', 'Order'];

export const CreateDeckDialog: React.FC<{
  open: boolean;
  onClose: () => void;
  allCards: RiftCard[];
  top4Meta: Top4MetaDataset | null;
  locale: Locale;
  onCreate: (opts: CreateDeckResult) => void;
}> = ({ open, onClose, allCards, top4Meta, locale, onCreate }) => {
  const zh = locale === 'zh-Hant';

  const [step, setStep] = useState<WizardStep>(1);
  const [importMode, setImportMode] = useState(false);

  const [name, setName] = useState('');
  const [autoNamedFrom, setAutoNamedFrom] = useState<string>('');
  const [format, setFormat] = useState<DeckFormat>('Constructed');

  // Step 1 state (supports multi-select Legends)
  const [legendSearch, setLegendSearch] = useState('');
  const [legendDomain, setLegendDomain] = useState<Domain | 'All'>('All');
  const [selectedLegendIds, setSelectedLegendIds] = useState<string[]>([]);

  // Step 2 state
  const [selectedChampionId, setSelectedChampionId] = useState<string | null>(null);
  const [showOtherChamps, setShowOtherChamps] = useState(false);

  // Step 3 state: map of card.id -> qty
  const [mainQtyMap, setMainQtyMap] = useState<Record<string, number>>({});
  const [runeQtyMap, setRuneQtyMap] = useState<Record<string, number>>({});
  const [bfQtyMap, setBfQtyMap] = useState<Record<string, number>>({});
  const [recFilter, setRecFilter] = useState<RecFilter>('all');
  const [recSearch, setRecSearch] = useState('');
  const [inspectedCard, setInspectedCard] = useState<RiftCard | null>(null);

  // Import text state
  const [importText, setImportText] = useState('');

  const pool = useMemo(() => deduplicateWizardCards(allCards), [allCards]);
  const poolMap = useMemo(() => {
    const m = new Map<string, RiftCard>();
    for (const c of pool) m.set(c.id, c);
    return m;
  }, [pool]);

  const legends = useMemo(() => {
    const base = pool.filter((c) => c.type === 'Legend');
    return base.filter((c) => {
      if (legendDomain !== 'All' && !c.domains.includes(legendDomain)) return false;
      if (!legendSearch.trim()) return true;
      const q = legendSearch.toLowerCase();
      return `${c.name} ${c.domains.join(' ')} ${c.text}`.toLowerCase().includes(q);
    });
  }, [pool, legendSearch, legendDomain]);

  const selectedLegends = useMemo(
    () =>
      selectedLegendIds
        .map((id) => poolMap.get(id))
        .filter((c): c is RiftCard => Boolean(c)),
    [selectedLegendIds, poolMap]
  );
  const selectedChampion = selectedChampionId ? poolMap.get(selectedChampionId) ?? null : null;

  const championGroups = useMemo(() => {
    if (selectedLegends.length === 0) return { matching: [], domainOnly: [] };
    return getMatchingChampions(selectedLegends, pool);
  }, [selectedLegends, pool]);

  const recommendations = useMemo(() => {
    if (selectedLegends.length === 0 && !selectedChampion) {
      return {
        signaturesAndChamps: [],
        synergyCards: [],
        essentialCards: [],
        battlefields: [],
        runes: [],
        detectedThemes: [],
        top4LegendSamples: 0,
        top4TotalDecks: 0,
      };
    }
    return buildDeckRecommendations(
      selectedLegends,
      selectedChampion,
      pool,
      locale,
      top4Meta
    );
  }, [selectedLegends, selectedChampion, pool, locale, top4Meta]);

  const parsedImport = useMemo(
    () => (importText.trim() ? parseDecklistText(importText, allCards) : null),
    [importText, allCards]
  );

  const resetWizard = () => {
    setStep(1);
    setImportMode(false);
    setName('');
    setAutoNamedFrom('');
    setFormat('Constructed');
    setLegendSearch('');
    setLegendDomain('All');
    setSelectedLegendIds([]);
    setSelectedChampionId(null);
    setShowOtherChamps(false);
    setMainQtyMap({});
    setRuneQtyMap({});
    setBfQtyMap({});
    setRecFilter('all');
    setRecSearch('');
    setInspectedCard(null);
    setImportText('');
  };

  const handleToggleLegend = (leg: RiftCard) => {
    const exists = selectedLegendIds.includes(leg.id);
    const nextIds = exists
      ? selectedLegendIds.filter((id) => id !== leg.id)
      : [...selectedLegendIds, leg.id];

    setSelectedLegendIds(nextIds);
    setInspectedCard(leg);

    const nextLegends = nextIds
      .map((id) => poolMap.get(id))
      .filter((c): c is RiftCard => Boolean(c));

    // Update auto-suggested deck name if user hasn't manually customized it
    const suggestedName =
      nextLegends.length === 1
        ? getCanonicalName(nextLegends[0].name)
        : nextLegends.length > 1
          ? nextLegends
              .map((l) => getCanonicalName(l.name).split(' - ')[0])
              .slice(0, 3)
              .join(' / ')
          : '';

    if (!name.trim() || name === autoNamedFrom) {
      setName(suggestedName);
      setAutoNamedFrom(suggestedName);
    }

    // Reset downstream picks when changing Legends
    setSelectedChampionId(null);
    setMainQtyMap({});
    setRuneQtyMap({});
    setBfQtyMap({});
  };

  const handleAdvanceToStep2 = () => {
    if (selectedLegends.length === 0) return;
    // Pre-select if there is only 1 matching Champion, or keep user's current choice
    if (!selectedChampionId && championGroups.matching.length === 1) {
      setSelectedChampionId(championGroups.matching[0].id);
      setInspectedCard(championGroups.matching[0]);
    }
    setStep(2);
  };

  const handleSelectChampion = (champ: RiftCard) => {
    setSelectedChampionId(champ.id);
    setInspectedCard(champ);
  };

  const handleAdvanceToStep3 = () => {
    // Seed default runes if none selected yet so user starts with a helpful rune base
    if (Object.keys(runeQtyMap).length === 0 && recommendations.runes.length > 0) {
      const nextRunes: Record<string, number> = {};
      let remaining = 12;
      recommendations.runes.forEach((r, idx) => {
        const isLast = idx === recommendations.runes.length - 1;
        const qty = isLast ? remaining : Math.floor(12 / recommendations.runes.length);
        nextRunes[r.card.id] = qty;
        remaining -= qty;
      });
      setRuneQtyMap(nextRunes);
    }
    setStep(3);
  };

  const adjustMainQty = (item: RecommendedCardItem, delta: number) => {
    setMainQtyMap((prev) => {
      const curr = prev[item.card.id] ?? 0;
      const next = Math.max(0, Math.min(item.maxQty, curr + delta));
      if (next === 0) {
        const copy = { ...prev };
        delete copy[item.card.id];
        return copy;
      }
      return { ...prev, [item.card.id]: next };
    });
  };

  const adjustRuneQty = (cardId: string, delta: number) => {
    setRuneQtyMap((prev) => {
      const curr = prev[cardId] ?? 0;
      const next = Math.max(0, Math.min(12, curr + delta));
      if (next === 0) {
        const copy = { ...prev };
        delete copy[cardId];
        return copy;
      }
      return { ...prev, [cardId]: next };
    });
  };

  const toggleBattlefield = (cardId: string) => {
    setBfQtyMap((prev) => {
      if (prev[cardId]) {
        const copy = { ...prev };
        delete copy[cardId];
        return copy;
      }
      return { ...prev, [cardId]: 1 };
    });
  };

  const totalMainSelected = Object.values(mainQtyMap).reduce((s, n) => s + n, 0);
  const totalRunesSelected = Object.values(runeQtyMap).reduce((s, n) => s + n, 0);
  const totalBfsSelected = Object.values(bfQtyMap).reduce((s, n) => s + n, 0);

  const handleAutoPickRecommended = () => {
    const targetMain = selectedChampion ? 39 : 40;
    const nextMain: Record<string, number> = {};
    let mainCount = 0;

    const orderedCandidates = [
      ...recommendations.signaturesAndChamps,
      ...recommendations.synergyCards,
      ...recommendations.essentialCards,
    ];

    for (const item of orderedCandidates) {
      if (mainCount >= targetMain) break;
      const room = targetMain - mainCount;
      const take = Math.min(item.suggestedQty, item.maxQty, room);
      if (take > 0) {
        nextMain[item.card.id] = take;
        mainCount += take;
      }
    }

    const nextRunes: Record<string, number> = {};
    if (recommendations.runes.length > 0) {
      let rem = 12;
      recommendations.runes.forEach((r, idx) => {
        const isLast = idx === recommendations.runes.length - 1;
        const qty = isLast ? rem : Math.floor(12 / recommendations.runes.length);
        if (qty > 0) nextRunes[r.card.id] = qty;
        rem -= qty;
      });
    }

    const nextBfs: Record<string, number> = {};
    for (const bf of recommendations.battlefields.slice(0, 3)) {
      nextBfs[bf.card.id] = 1;
    }

    setMainQtyMap(nextMain);
    setRuneQtyMap(nextRunes);
    setBfQtyMap(nextBfs);
  };

  const handleClearPicks = () => {
    setMainQtyMap({});
    setRuneQtyMap({});
    setBfQtyMap({});
  };

  const toEntries = (map: Record<string, number>): DeckEntry[] =>
    Object.entries(map)
      .filter(([, qty]) => qty > 0)
      .map(([cardId, qty]) => ({ cardId, qty }));

  const finishCreation = (skipRecommendations = false) => {
    onCreate({
      name: name.trim() || (zh ? '新牌組' : 'New Deck'),
      format,
      legendId: selectedLegendIds[0] ?? null,
      legendIds: selectedLegendIds,
      championId: selectedChampionId,
      main: skipRecommendations ? [] : toEntries(mainQtyMap),
      runes: skipRecommendations ? [] : toEntries(runeQtyMap),
      battlefields: skipRecommendations ? [] : toEntries(bfQtyMap),
      importText: importMode ? importText : '',
    });
    resetWizard();
    onClose();
  };

  const filterItemBySearch = (item: RecommendedCardItem) => {
    if (!recSearch.trim()) return true;
    const q = recSearch.toLowerCase();
    return `${item.card.name} ${item.card.text} ${item.reasons.join(' ')}`
      .toLowerCase()
      .includes(q);
  };

  const renderRecCard = (item: RecommendedCardItem) => {
    const { card, category, reasons, top4 } = item;
    const qty =
      category === 'rune'
        ? runeQtyMap[card.id] ?? 0
        : category === 'battlefield'
          ? bfQtyMap[card.id] ?? 0
          : mainQtyMap[card.id] ?? 0;

    const top4Tier = top4
      ? top4.pct >= 75
        ? 'high'
        : top4.pct >= 40
          ? 'mid'
          : 'low'
      : null;

    return (
      <div
        key={`${category}-${card.id}`}
        className={`wizard-rec-card ${qty > 0 ? 'is-picked' : ''}`}
        onMouseEnter={() => setInspectedCard(card)}
      >
        <div className="wizard-rec-card__top">
          {card.imageUrl && (
            <img
              src={card.imageUrl}
              alt={card.name}
              className="wizard-rec-card__thumb"
              loading="lazy"
            />
          )}
          <div className="wizard-rec-card__info">
            <div className="wizard-rec-card__title" title={card.name}>
              {card.name}
            </div>
            <div className="wizard-rec-card__meta">
              <div className="wizard-rec-card__doms">
                {card.domains.map((d) => (
                  <DomainPip key={d} domain={d} size="sm" locale={locale} />
                ))}
              </div>
              <CostBadges
                energy={card.energy}
                power={card.power}
                might={card.might}
                compact
              />
            </div>

            {top4 && top4Tier && (
              <div
                className={`top4-stat-row top4-badge--${top4Tier}`}
                title={`${top4.count}/${top4.sampleSize} Top 4 decks · avg ${top4.avgQty}x`}
              >
                <div className="top4-stat-row__head">
                  <span className="top4-pct-label">
                    <strong>{top4.pct}%</strong>{' '}
                    {top4.scope === 'legend'
                      ? 'Top 4'
                      : top4.scope === 'domain'
                        ? `${top4.scopeLabel} Top 4`
                        : 'Meta Top 4'}
                  </span>
                  <span className="top4-avg-qty">
                    {top4.count}/{top4.sampleSize} · avg {top4.avgQty}x
                  </span>
                </div>
                <div className="top4-bar" aria-hidden="true">
                  <div
                    className="top4-bar__fill"
                    style={{ inlineSize: `${Math.min(100, Math.max(4, top4.pct))}%` }}
                  />
                </div>
              </div>
            )}

            <div className="wizard-rec-card__reasons">
              {reasons.map((r) => (
                <span key={r} className="wizard-reason-pill">
                  {r}
                </span>
              ))}
            </div>
          </div>
        </div>

        <div className="wizard-rec-card__controls">
          {category === 'battlefield' ? (
            <button
              type="button"
              className={`btn btn--xs ${qty > 0 ? 'btn--primary' : 'btn--secondary'}`}
              onClick={() => toggleBattlefield(card.id)}
            >
              {qty > 0 ? (
                <>
                  <Check size={12} />
                  <span>{zh ? '已選戰場' : 'Selected'}</span>
                </>
              ) : (
                <>
                  <Plus size={12} />
                  <span>{zh ? '加入戰場 (1)' : 'Add Battlefield'}</span>
                </>
              )}
            </button>
          ) : (
            <div className="wizard-qty-bar">
              <div className="deck-row__stepper">
                <button
                  type="button"
                  className="step-btn"
                  aria-label={`Remove 1 ${card.name}`}
                  onClick={() =>
                    category === 'rune'
                      ? adjustRuneQty(card.id, -1)
                      : adjustMainQty(item, -1)
                  }
                >
                  <Minus size={11} />
                </button>
                <span className="deck-row__qty">{qty}</span>
                <button
                  type="button"
                  className="step-btn"
                  aria-label={`Add 1 ${card.name}`}
                  onClick={() =>
                    category === 'rune'
                      ? adjustRuneQty(card.id, 1)
                      : adjustMainQty(item, 1)
                  }
                >
                  <Plus size={11} />
                </button>
              </div>
              <button
                type="button"
                className="btn btn--ghost btn--xs"
                onClick={() => {
                  if (category === 'rune') {
                    adjustRuneQty(card.id, item.suggestedQty - qty);
                  } else {
                    adjustMainQty(item, item.suggestedQty - qty);
                  }
                }}
              >
                {zh ? `推薦 ${item.suggestedQty} 張` : `Rec ${item.suggestedQty}x`}
              </button>
            </div>
          )}
        </div>
      </div>
    );
  };

  return (
    <NativeDialog
      open={open}
      onClose={() => {
        resetWizard();
        onClose();
      }}
      title={t(locale, 'createDeckTitle')}
      maxWidth="1040px"
    >
      <div className="wizard-shell">
        {/* Top Meta Bar: Name, Format, Quick Import toggle */}
        <div className="wizard-meta-bar">
          <label className="wizard-meta-field wizard-meta-field--grow">
            <span>{t(locale, 'deckNameLabel')}</span>
            <input
              type="text"
              value={name}
              autoFocus
              onChange={(e) => setName(e.target.value)}
              placeholder={zh ? '例：Jinx 棄牌快攻' : 'e.g. Jinx Discard Aggro'}
            />
          </label>
          <label className="wizard-meta-field">
            <span>{t(locale, 'formatLabel')}</span>
            <select value={format} onChange={(e) => setFormat(e.target.value as DeckFormat)}>
              <option value="Constructed">Constructed (40 + 12 + 3)</option>
              <option value="Best-of-3">Best-of-3 (w/ Sideboard)</option>
              <option value="Casual">Casual / Freeform</option>
            </select>
          </label>
          <button
            type="button"
            className={`btn btn--sm ${importMode ? 'btn--primary' : 'btn--secondary'}`}
            onClick={() => setImportMode((m) => !m)}
          >
            <FileText size={14} />
            <span>{importMode ? t(locale, 'wizardBackToGuide') : t(locale, 'wizardPasteImport')}</span>
          </button>
        </div>

        {importMode ? (
          <div className="wizard-import-panel">
            <label className="form-field">
              <span>{t(locale, 'pasteOptionalLabel')}</span>
              <textarea
                rows={10}
                value={importText}
                onChange={(e) => setImportText(e.target.value)}
                placeholder={`// Legend\n1 Jinx - Loose Cannon\n\n// Main Deck\n3 Pouty Poro\n3 Hextech Ray\n6 Fury Rune\n6 Chaos Rune`}
              />
            </label>
            {parsedImport && (
              <div className="bulk-status">
                <span>
                  {zh
                    ? `已辨識 ${parsedImport.matchedCount} 張卡牌`
                    : `Parsed ${parsedImport.matchedCount} cards`}
                </span>
              </div>
            )}
            <div className="modal-actions">
              <button
                type="button"
                className="btn btn--ghost"
                onClick={() => {
                  resetWizard();
                  onClose();
                }}
              >
                {t(locale, 'cancel')}
              </button>
              <button
                type="button"
                className="btn btn--primary"
                onClick={() => finishCreation(true)}
              >
                {t(locale, 'createBlankBtn')}
              </button>
            </div>
          </div>
        ) : (
          <>
            {/* 3-Step Guided Stepper */}
            <nav className="wizard-stepper" aria-label="Deck creation steps">
              <button
                type="button"
                className={`wizard-step ${step === 1 ? 'is-active' : ''} ${selectedLegends.length > 0 ? 'is-done' : ''}`}
                onClick={() => setStep(1)}
              >
                <span className="wizard-step__num">{selectedLegends.length > 0 && step > 1 ? '✓' : '1'}</span>
                <span className="wizard-step__text">
                  <strong>{t(locale, 'wizardStep1Title')}</strong>
                  <small>
                    {selectedLegends.length === 1
                      ? getCanonicalName(selectedLegends[0].name)
                      : selectedLegends.length > 1
                        ? zh
                          ? `已選 ${selectedLegends.length} 位 Legend`
                          : `${selectedLegends.length} Legends selected`
                        : t(locale, 'wizardStep1Sub')}
                  </small>
                </span>
              </button>

              <button
                type="button"
                className={`wizard-step ${step === 2 ? 'is-active' : ''} ${selectedChampion ? 'is-done' : ''}`}
                disabled={selectedLegends.length === 0}
                onClick={() => selectedLegends.length > 0 && setStep(2)}
              >
                <span className="wizard-step__num">{selectedChampion && step > 2 ? '✓' : '2'}</span>
                <span className="wizard-step__text">
                  <strong>{t(locale, 'wizardStep2Title')}</strong>
                  <small>{selectedChampion ? getCanonicalName(selectedChampion.name) : t(locale, 'wizardStep2Sub')}</small>
                </span>
              </button>

              <button
                type="button"
                className={`wizard-step ${step === 3 ? 'is-active' : ''}`}
                disabled={selectedLegends.length === 0}
                onClick={() => selectedLegends.length > 0 && handleAdvanceToStep3()}
              >
                <span className="wizard-step__num">3</span>
                <span className="wizard-step__text">
                  <strong>{t(locale, 'wizardStep3Title')}</strong>
                  <small>
                    {totalMainSelected + totalRunesSelected + totalBfsSelected > 0
                      ? zh
                        ? `主牌 ${totalMainSelected} · 符文 ${totalRunesSelected} · 戰場 ${totalBfsSelected}`
                        : `${totalMainSelected} Main · ${totalRunesSelected} Runes · ${totalBfsSelected} BF`
                      : t(locale, 'wizardStep3Sub')}
                  </small>
                </span>
              </button>
            </nav>

            {/* STEP 1: SELECT LEGEND */}
            {step === 1 && (
              <div className="wizard-body">
                <div className="wizard-filter-bar">
                  <div className="quick-add-input-box">
                    <Search size={15} className="quick-add-icon" />
                    <input
                      type="search"
                      className="quick-add-input"
                      value={legendSearch}
                      onChange={(e) => setLegendSearch(e.target.value)}
                      placeholder={t(locale, 'wizardSearchLegend')}
                    />
                  </div>
                  <div className="wizard-domain-pills" role="group" aria-label="Filter Legends by Domain">
                    <button
                      type="button"
                      className={`domain-filter-pill ${legendDomain === 'All' ? 'is-active' : ''}`}
                      onClick={() => setLegendDomain('All')}
                    >
                      {zh ? '全部領域' : 'All'}
                    </button>
                    {ALL_DOMAINS.map((dom) => (
                      <button
                        key={dom}
                        type="button"
                        className={`domain-filter-pill ${legendDomain === dom ? 'is-active' : ''}`}
                        onClick={() => setLegendDomain(legendDomain === dom ? 'All' : dom)}
                      >
                        <DomainPip domain={dom} size="sm" locale={locale} />
                      </button>
                    ))}
                  </div>
                </div>

                {selectedLegends.length > 0 && (
                  <div className="wizard-selected-legends">
                    <span className="wizard-selected-legends__label">
                      {zh
                        ? `已選 Legend (${selectedLegends.length}，可多選)：`
                        : `Selected Legends (${selectedLegends.length}, multi-select):`}
                    </span>
                    <div className="wizard-selected-legends__chips">
                      {selectedLegends.map((leg, idx) => (
                        <span key={leg.id} className="anchor-chip anchor-chip--removable">
                          {idx === 0 && selectedLegends.length > 1 && (
                            <span className="anchor-chip__badge">{zh ? '主' : '1st'}</span>
                          )}
                          <span>{getCanonicalName(leg.name)}</span>
                          <button
                            type="button"
                            className="anchor-chip__remove"
                            aria-label={`Remove ${leg.name}`}
                            onClick={() => handleToggleLegend(leg)}
                          >
                            <X size={11} />
                          </button>
                        </span>
                      ))}
                    </div>
                  </div>
                )}

                <div className="wizard-split-grid">
                  <div className="wizard-legend-grid">
                    {legends.map((leg) => {
                      const active = selectedLegendIds.includes(leg.id);
                      return (
                        <button
                          key={leg.id}
                          type="button"
                          aria-pressed={active}
                          className={`legend-card-tile ${active ? 'is-selected' : ''}`}
                          onClick={() => handleToggleLegend(leg)}
                          onMouseEnter={() => setInspectedCard(leg)}
                        >
                          {leg.imageUrl && <img src={leg.imageUrl} alt={leg.name} loading="lazy" />}
                          <div className="legend-card-tile__meta">
                            <span className="legend-card-tile__name">{leg.name}</span>
                            <div className="legend-card-tile__doms">
                              {leg.domains.map((d) => (
                                <DomainPip key={d} domain={d} size="sm" showLabel locale={locale} />
                              ))}
                            </div>
                          </div>
                          {active && (
                            <span className="legend-card-tile__check" aria-hidden="true">
                              <Check size={12} />
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>

                  <aside className="wizard-preview-box">
                    {inspectedCard ? (
                      <>
                        {inspectedCard.imageUrl && (
                          <img
                            src={inspectedCard.imageUrl}
                            alt={inspectedCard.name}
                            className="wizard-preview-box__img"
                          />
                        )}
                        <div className="wizard-preview-box__name">{inspectedCard.name}</div>
                        <div className="wizard-preview-box__doms">
                          {inspectedCard.domains.map((d) => (
                            <DomainPip key={d} domain={d} size="sm" showLabel locale={locale} />
                          ))}
                        </div>
                        <div className="wizard-preview-box__text">
                          <RiftRulesText text={inspectedCard.text} />
                        </div>
                      </>
                    ) : (
                      <div className="wizard-preview-box__empty">
                        <Sparkles size={24} />
                        <p>{t(locale, 'wizardSelectLegendHint')}</p>
                      </div>
                    )}
                  </aside>
                </div>

                <div className="wizard-footer">
                  <button
                    type="button"
                    className="btn btn--ghost"
                    onClick={() => finishCreation(true)}
                  >
                    {t(locale, 'wizardSkipBlank')}
                  </button>
                  <div className="wizard-footer__right">
                    <button
                      type="button"
                      className="btn btn--ghost"
                      onClick={() => {
                        resetWizard();
                        onClose();
                      }}
                    >
                      {t(locale, 'cancel')}
                    </button>
                    <button
                      type="button"
                      className="btn btn--primary"
                      disabled={selectedLegends.length === 0}
                      onClick={handleAdvanceToStep2}
                    >
                      <span>{t(locale, 'wizardNextChampion')}</span>
                      <ArrowRight size={15} />
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* STEP 2: GUIDED CHAMPION SELECTION */}
            {step === 2 && selectedLegends.length > 0 && (
              <div className="wizard-body">
                <div className="wizard-anchor-banner">
                  {selectedLegends[0].imageUrl && (
                    <img src={selectedLegends[0].imageUrl} alt={selectedLegends[0].name} />
                  )}
                  <div className="wizard-anchor-banner__info">
                    <div className="wizard-anchor-banner__eyebrow">
                      {zh
                        ? `已選擇 Legend (${selectedLegends.length})`
                        : `Selected Legend${selectedLegends.length > 1 ? 's' : ''} (${selectedLegends.length})`}
                    </div>
                    <div className="wizard-anchor-banner__title">
                      <strong>
                        {selectedLegends.map((l) => getCanonicalName(l.name)).join(' / ')}
                      </strong>
                      {Array.from(
                        new Set(
                          selectedLegends.flatMap((l) => l.domains.filter((d) => d !== 'Colorless'))
                        )
                      ).map((d) => (
                        <DomainPip key={d} domain={d} size="sm" showLabel locale={locale} />
                      ))}
                    </div>
                    <div className="wizard-anchor-banner__rules">
                      {selectedLegends.length === 1 ? (
                        <RiftRulesText text={selectedLegends[0].text} />
                      ) : (
                        <span>
                          {zh
                            ? `已整合 ${selectedLegends.length} 位 Legend 的領域與推薦池（第一位為主 Legend，其餘會加入考慮區方便切換）。`
                            : `Combined domains & recommendations from ${selectedLegends.length} Legends (first is primary; others saved to Considering).`}
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                <div className="wizard-section-head">
                  <div>
                    <h2 className="wizard-section-title">
                      {zh
                        ? `推薦搭配的 Chosen Champion（對應 ${Array.from(new Set(selectedLegends.flatMap((l) => l.tags))).join(' / ')}）`
                        : `Recommended Champions for ${Array.from(new Set(selectedLegends.flatMap((l) => l.tags))).join(' / ')}`}
                    </h2>
                    <p className="muted-text">{t(locale, 'wizardChampionGuide')}</p>
                  </div>
                  {championGroups.domainOnly.length > 0 && (
                    <button
                      type="button"
                      className="btn btn--ghost btn--xs"
                      onClick={() => setShowOtherChamps((s) => !s)}
                    >
                      {showOtherChamps
                        ? zh
                          ? '隱藏其他同領域 Champion'
                          : 'Hide other domain Champions'
                        : zh
                          ? `顯示其他同領域 Champion (${championGroups.domainOnly.length})`
                          : `Show other domain Champions (${championGroups.domainOnly.length})`}
                    </button>
                  )}
                </div>

                <div className="wizard-split-grid">
                  <div className="wizard-champion-list">
                    {championGroups.matching.map((champ) => {
                      const active = selectedChampionId === champ.id;
                      return (
                        <button
                          key={champ.id}
                          type="button"
                          className={`champion-choice-card ${active ? 'is-selected' : ''}`}
                          onClick={() => handleSelectChampion(champ)}
                          onMouseEnter={() => setInspectedCard(champ)}
                        >
                          <div className="champion-choice-card__art">
                            {champ.imageUrl && <img src={champ.imageUrl} alt={champ.name} />}
                            <span className="recommended-badge">
                              {zh ? 'Legend 匹配' : 'Match'}
                            </span>
                          </div>
                          <div className="champion-choice-card__body">
                            <div className="champion-choice-card__head">
                              <strong>{champ.name}</strong>
                              <CostBadges
                                energy={champ.energy}
                                power={champ.power}
                                might={champ.might}
                                compact
                              />
                            </div>
                            <div className="champion-choice-card__doms">
                              {champ.domains.map((d) => (
                                <DomainPip key={d} domain={d} size="sm" showLabel locale={locale} />
                              ))}
                            </div>
                            <div className="champion-choice-card__text">
                              <RiftRulesText text={champ.text} />
                            </div>
                          </div>
                        </button>
                      );
                    })}

                    {showOtherChamps &&
                      championGroups.domainOnly.map((champ) => {
                        const active = selectedChampionId === champ.id;
                        return (
                          <button
                            key={champ.id}
                            type="button"
                            className={`champion-choice-card champion-choice-card--secondary ${active ? 'is-selected' : ''}`}
                            onClick={() => handleSelectChampion(champ)}
                            onMouseEnter={() => setInspectedCard(champ)}
                          >
                            <div className="champion-choice-card__art">
                              {champ.imageUrl && <img src={champ.imageUrl} alt={champ.name} />}
                            </div>
                            <div className="champion-choice-card__body">
                              <div className="champion-choice-card__head">
                                <strong>{champ.name}</strong>
                                <CostBadges
                                  energy={champ.energy}
                                  power={champ.power}
                                  might={champ.might}
                                  compact
                                />
                              </div>
                              <div className="champion-choice-card__doms">
                                {champ.domains.map((d) => (
                                  <DomainPip key={d} domain={d} size="sm" locale={locale} />
                                ))}
                                <span className="muted-text">
                                  {zh ? '（僅領域相符，非對應英雄）' : '(Domain only)'}
                                </span>
                              </div>
                              <div className="champion-choice-card__text">
                                <RiftRulesText text={champ.text} />
                              </div>
                            </div>
                          </button>
                        );
                      })}
                  </div>

                  <aside className="wizard-preview-box">
                    {inspectedCard ? (
                      <>
                        {inspectedCard.imageUrl && (
                          <img
                            src={inspectedCard.imageUrl}
                            alt={inspectedCard.name}
                            className="wizard-preview-box__img"
                          />
                        )}
                        <div className="wizard-preview-box__name">{inspectedCard.name}</div>
                        <div className="wizard-preview-box__doms">
                          <CostBadges
                            energy={inspectedCard.energy}
                            power={inspectedCard.power}
                            might={inspectedCard.might}
                            compact
                          />
                        </div>
                        <div className="wizard-preview-box__text">
                          <RiftRulesText text={inspectedCard.text} />
                        </div>
                      </>
                    ) : (
                      <div className="wizard-preview-box__empty">
                        <Sparkles size={24} />
                        <p>{t(locale, 'wizardChampionGuide')}</p>
                      </div>
                    )}
                  </aside>
                </div>

                <div className="wizard-footer">
                  <button type="button" className="btn btn--ghost" onClick={() => setStep(1)}>
                    <ArrowLeft size={15} />
                    <span>{t(locale, 'wizardPrevStep')}</span>
                  </button>
                  <div className="wizard-footer__right">
                    <button
                      type="button"
                      className="btn btn--secondary"
                      onClick={handleAdvanceToStep3}
                    >
                      <span>{t(locale, 'wizardSkipToRecs')}</span>
                    </button>
                    <button
                      type="button"
                      className="btn btn--primary"
                      disabled={!selectedChampion}
                      onClick={handleAdvanceToStep3}
                    >
                      <span>{t(locale, 'wizardNextRecs')}</span>
                      <ArrowRight size={15} />
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* STEP 3: RECOMMENDED CARDS */}
            {step === 3 && (
              <div className="wizard-body">
                <div className="wizard-rec-summary">
                  <div className="wizard-rec-summary__anchors">
                    {selectedLegends.map((leg, idx) => (
                      <span key={leg.id} className="anchor-chip">
                        <strong>{idx === 0 ? 'Legend:' : 'Alt Legend:'}</strong>{' '}
                        {getCanonicalName(leg.name)}
                      </span>
                    ))}
                    {selectedChampion && (
                      <span className="anchor-chip">
                        <strong>Champion:</strong> {getCanonicalName(selectedChampion.name)}
                      </span>
                    )}
                    {recommendations.detectedThemes.slice(0, 4).map((theme) => (
                      <span key={theme} className="theme-chip">
                        <Sparkles size={11} />
                        {theme}
                      </span>
                    ))}
                    {recommendations.top4TotalDecks > 0 && (
                      <span className="theme-chip">
                        {recommendations.top4LegendSamples >= 3
                          ? zh
                            ? `Top 4 數據：${recommendations.top4LegendSamples} 副實戰牌表`
                            : `Top 4 Data: ${recommendations.top4LegendSamples} lists`
                          : zh
                            ? `領域 Top 4 回退統計（共 ${recommendations.top4TotalDecks} 副賽事 Top 4）`
                            : `Domain Top 4 Fallback (${recommendations.top4TotalDecks} Top 4 lists)`}
                      </span>
                    )}
                  </div>

                  <div className="wizard-rec-summary__actions">
                    <span className="wizard-counts-pill">
                      {zh
                        ? `主牌 ${totalMainSelected}${selectedChampion ? '+1' : ''}/40 · 符文 ${totalRunesSelected}/12 · 戰場 ${totalBfsSelected}/3`
                        : `Main ${totalMainSelected}${selectedChampion ? '+1' : ''}/40 · Runes ${totalRunesSelected}/12 · BF ${totalBfsSelected}/3`}
                    </span>
                    <button
                      type="button"
                      className="btn btn--accent btn--xs"
                      onClick={handleAutoPickRecommended}
                    >
                      <Wand2 size={13} />
                      <span>{t(locale, 'wizardAutoPick')}</span>
                    </button>
                    <button
                      type="button"
                      className="btn btn--ghost btn--xs"
                      onClick={handleClearPicks}
                    >
                      <RotateCcw size={13} />
                      <span>{t(locale, 'wizardClearPicks')}</span>
                    </button>
                  </div>
                </div>

                <div className="wizard-filter-bar">
                  <div className="segmented-group" role="tablist" aria-label="Recommendation categories">
                    <button
                      type="button"
                      className={`seg-btn ${recFilter === 'all' ? 'is-active' : ''}`}
                      onClick={() => setRecFilter('all')}
                    >
                      {zh ? '全部推薦' : 'All'}
                    </button>
                    <button
                      type="button"
                      className={`seg-btn ${recFilter === 'signature' ? 'is-active' : ''}`}
                      onClick={() => setRecFilter('signature')}
                    >
                      {zh ? '專屬 & 英雄' : 'Signature & Champs'}
                    </button>
                    <button
                      type="button"
                      className={`seg-btn ${recFilter === 'synergy' ? 'is-active' : ''}`}
                      onClick={() => setRecFilter('synergy')}
                    >
                      {zh ? '主題協同' : 'Synergy'}
                    </button>
                    <button
                      type="button"
                      className={`seg-btn ${recFilter === 'essential' ? 'is-active' : ''}`}
                      onClick={() => setRecFilter('essential')}
                    >
                      {zh ? '曲線 & 解牌' : 'Curve & Staples'}
                    </button>
                    <button
                      type="button"
                      className={`seg-btn ${recFilter === 'bf_rune' ? 'is-active' : ''}`}
                      onClick={() => setRecFilter('bf_rune')}
                    >
                      {zh ? '符文 & 戰場' : 'Runes & BF'}
                    </button>
                  </div>

                  <div className="quick-add-input-box wizard-rec-search">
                    <Search size={14} className="quick-add-icon" />
                    <input
                      type="search"
                      className="quick-add-input"
                      value={recSearch}
                      onChange={(e) => setRecSearch(e.target.value)}
                      placeholder={t(locale, 'searchPlaceholder')}
                    />
                  </div>
                </div>

                <div className="wizard-split-grid">
                  <div className="wizard-rec-sections">
                    {(recFilter === 'all' || recFilter === 'signature') &&
                      recommendations.signaturesAndChamps.filter(filterItemBySearch).length > 0 && (
                        <section className="wizard-rec-group">
                          <h3 className="wizard-rec-group__title">
                            {zh ? '專屬卡牌與核心英雄 (Signature & Champions)' : 'Signature & Core Champions'}
                          </h3>
                          <div className="wizard-rec-grid">
                            {recommendations.signaturesAndChamps
                              .filter(filterItemBySearch)
                              .map(renderRecCard)}
                          </div>
                        </section>
                      )}

                    {(recFilter === 'all' || recFilter === 'synergy') &&
                      recommendations.synergyCards.filter(filterItemBySearch).length > 0 && (
                        <section className="wizard-rec-group">
                          <h3 className="wizard-rec-group__title">
                            {zh ? '機制與標籤協同推薦 (Synergy Picks)' : 'Synergy Picks'}
                          </h3>
                          <div className="wizard-rec-grid">
                            {recommendations.synergyCards
                              .filter(filterItemBySearch)
                              .map(renderRecCard)}
                          </div>
                        </section>
                      )}

                    {(recFilter === 'all' || recFilter === 'essential') &&
                      recommendations.essentialCards.filter(filterItemBySearch).length > 0 && (
                        <section className="wizard-rec-group">
                          <h3 className="wizard-rec-group__title">
                            {zh ? '曲線與功能解牌推薦 (Curve & Staples)' : 'Curve & Utility Staples'}
                          </h3>
                          <div className="wizard-rec-grid">
                            {recommendations.essentialCards
                              .filter(filterItemBySearch)
                              .map(renderRecCard)}
                          </div>
                        </section>
                      )}

                    {(recFilter === 'all' || recFilter === 'bf_rune') && (
                      <>
                        {recommendations.runes.filter(filterItemBySearch).length > 0 && (
                          <section className="wizard-rec-group">
                            <h3 className="wizard-rec-group__title">
                              {zh ? '推薦符文 (Rune Deck · 目標 12 張)' : 'Recommended Runes (Target 12)'}
                            </h3>
                            <div className="wizard-rec-grid">
                              {recommendations.runes
                                .filter(filterItemBySearch)
                                .map(renderRecCard)}
                            </div>
                          </section>
                        )}
                        {recommendations.battlefields.filter(filterItemBySearch).length > 0 && (
                          <section className="wizard-rec-group">
                            <h3 className="wizard-rec-group__title">
                              {zh ? '推薦戰場 (Battlefields · 目標 3 張)' : 'Recommended Battlefields (Target 3)'}
                            </h3>
                            <div className="wizard-rec-grid">
                              {recommendations.battlefields
                                .filter(filterItemBySearch)
                                .map(renderRecCard)}
                            </div>
                          </section>
                        )}
                      </>
                    )}
                  </div>

                  <aside className="wizard-preview-box">
                    {inspectedCard ? (
                      <>
                        {inspectedCard.imageUrl && (
                          <img
                            src={inspectedCard.imageUrl}
                            alt={inspectedCard.name}
                            className="wizard-preview-box__img"
                          />
                        )}
                        <div className="wizard-preview-box__name">{inspectedCard.name}</div>
                        <div className="wizard-preview-box__doms">
                          {inspectedCard.domains.map((d) => (
                            <DomainPip key={d} domain={d} size="sm" locale={locale} />
                          ))}
                          <CostBadges
                            energy={inspectedCard.energy}
                            power={inspectedCard.power}
                            might={inspectedCard.might}
                            compact
                          />
                        </div>
                        <div className="wizard-preview-box__text">
                          <RiftRulesText text={inspectedCard.text} />
                        </div>
                      </>
                    ) : (
                      <div className="wizard-preview-box__empty">
                        <Sparkles size={24} />
                        <p>{t(locale, 'hoverHint')}</p>
                      </div>
                    )}
                  </aside>
                </div>

                <div className="wizard-footer">
                  <button type="button" className="btn btn--ghost" onClick={() => setStep(2)}>
                    <ArrowLeft size={15} />
                    <span>{t(locale, 'wizardPrevStep')}</span>
                  </button>
                  <div className="wizard-footer__right">
                    <button
                      type="button"
                      className="btn btn--secondary"
                      onClick={() => finishCreation(true)}
                    >
                      {t(locale, 'wizardSkipCards')}
                    </button>
                    <button
                      type="button"
                      className="btn btn--primary"
                      onClick={() => finishCreation(false)}
                    >
                      <Check size={15} />
                      <span>
                        {zh
                          ? `建立牌組 (${totalMainSelected + totalRunesSelected + totalBfsSelected + (selectedLegends.length > 0 ? 1 : 0) + (selectedChampion ? 1 : 0)} 張)`
                          : `Create Deck (${totalMainSelected + totalRunesSelected + totalBfsSelected + (selectedLegends.length > 0 ? 1 : 0) + (selectedChampion ? 1 : 0)} cards)`}
                      </span>
                    </button>
                  </div>
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </NativeDialog>
  );
};
