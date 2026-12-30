import React, { useMemo, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Grid,
  List,
  Minus,
  Plus,
  RotateCcw,
  Search,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import {
  Deck,
  DeckZone,
  Domain,
  Locale,
  RiftCard,
  Top4MetaDataset,
} from '../types/riftbound';
import {
  cardMatchesDomains,
  deduplicateCanonicalCards,
  getCanonicalName,
} from '../utils/rules';
import { getTop4Inclusion } from '../utils/recommendations';
import { matchesSearchQuery, rankCardResults } from '../utils/searchParser';
import { DOMAIN_META, t } from '../utils/i18n';
import { CostBadges, DomainPip } from './DomainBadge';

interface InlineCardFinderProps {
  open: boolean;
  onToggleOpen: () => void;
  allCards: RiftCard[];
  top4Meta: Top4MetaDataset | null;
  activeLegend: RiftCard | null;
  deck: Deck;
  cardMap: Map<string, RiftCard>;
  allowedDomains: Domain[];
  legendTags: string[];
  locale: Locale;
  onAddCard: (card: RiftCard, zone: DeckZone) => void;
  onAdjustEntry: (
    zone: 'main' | 'rune' | 'battlefield' | 'sideboard' | 'considering',
    cardId: string,
    delta: number
  ) => void;
  onHoverCard: (card: RiftCard, zone?: DeckZone, qty?: number) => void;
  onTapCard: (card: RiftCard, zone?: DeckZone, qty?: number) => void;
}

type TypeChip =
  | 'All'
  | 'Unit'
  | 'Champion'
  | 'Spell'
  | 'Gear'
  | 'Legend'
  | 'Rune'
  | 'Battlefield';

type DomainChip = 'Deck' | 'All' | Domain;
type EnergyChip = 'All' | '0' | '1' | '2' | '3' | '4' | '5' | '6+';

export const InlineCardFinder: React.FC<InlineCardFinderProps> = ({
  open,
  onToggleOpen,
  allCards,
  top4Meta,
  activeLegend,
  deck,
  cardMap,
  allowedDomains,
  legendTags,
  locale,
  onAddCard,
  onAdjustEntry,
  onHoverCard,
  onTapCard,
}) => {
  const zh = locale === 'zh-Hant';
  const [query, setQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState<TypeChip>('All');
  const [domainFilter, setDomainFilter] = useState<DomainChip>(
    allowedDomains.length > 0 ? 'Deck' : 'All'
  );
  const [energyFilter, setEnergyFilter] = useState<EnergyChip>('All');
  const [setFilter, setSetFilter] = useState<string>('All');
  const [hideAltArts, setHideAltArts] = useState(true);
  const [targetZone, setTargetZone] = useState<'main' | 'sideboard' | 'considering'>('main');
  const [displayMode, setDisplayMode] = useState<'grid' | 'list'>('grid');
  const [sortBy, setSortBy] = useState<'top4' | 'energy' | 'name'>('top4');
  const [top4Only, setTop4Only] = useState(false);
  const [limit, setLimit] = useState(48);

  // When Legend changes from none -> has domains, auto-default domain filter to 'Deck' if user hasn't picked a specific domain
  React.useEffect(() => {
    if (allowedDomains.length > 0 && domainFilter === 'All' && !query && typeFilter === 'All') {
      setDomainFilter('Deck');
    } else if (allowedDomains.length === 0 && domainFilter === 'Deck') {
      setDomainFilter('All');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [allowedDomains.join(',')]);

  const availableSets = useMemo(() => {
    const map = new Map<string, string>();
    for (const c of allCards) {
      if (c.setId && !map.has(c.setId)) {
        map.set(c.setId, c.setName || c.setId);
      }
    }
    return Array.from(map.entries()).sort((a, b) => a[0].localeCompare(b[0]));
  }, [allCards]);

  // Build quick lookup of card quantities already in the deck (by canonical name & exact id)
  const deckCounts = useMemo(() => {
    const byId = new Map<string, { qty: number; zone: DeckZone }>();
    const byCanon = new Map<string, number>();

    const addCanon = (cardId: string, qty: number) => {
      const c = cardMap.get(cardId);
      if (!c) return;
      const key = `${c.type}:${getCanonicalName(c.name).toLowerCase()}`;
      byCanon.set(key, (byCanon.get(key) ?? 0) + qty);
    };

    if (deck.legendId) {
      byId.set(deck.legendId, { qty: 1, zone: 'legend' });
      addCanon(deck.legendId, 1);
    }
    if (deck.championId) {
      byId.set(deck.championId, { qty: 1, zone: 'champion' });
      addCanon(deck.championId, 1);
    }
    for (const e of deck.runes) {
      byId.set(e.cardId, { qty: e.qty, zone: 'rune' });
      addCanon(e.cardId, e.qty);
    }
    for (const e of deck.battlefields) {
      byId.set(e.cardId, { qty: e.qty, zone: 'battlefield' });
      addCanon(e.cardId, e.qty);
    }
    const targetList = deck[targetZone];
    for (const e of targetList) {
      byId.set(e.cardId, { qty: e.qty, zone: targetZone });
    }
    for (const e of deck.main) addCanon(e.cardId, e.qty);
    for (const e of deck.sideboard) addCanon(e.cardId, e.qty);

    return { byId, byCanon };
  }, [deck, cardMap, targetZone]);

  const pool = useMemo(
    () => (hideAltArts ? deduplicateCanonicalCards(allCards) : allCards),
    [allCards, hideAltArts]
  );

  const activeLegends = useMemo(
    () => (activeLegend ? [activeLegend] : []),
    [activeLegend]
  );

  const filteredCards = useMemo(() => {
    let list = pool.filter((c) => {
      if (c.supertype === 'Token') return false;

      if (typeFilter === 'Champion') {
        if (c.type !== 'Unit' || c.supertype !== 'Champion') return false;
      } else if (typeFilter !== 'All') {
        if (c.type !== typeFilter) return false;
      }

      if (
        domainFilter === 'Deck' &&
        allowedDomains.length > 0 &&
        typeFilter !== 'Legend' &&
        typeFilter !== 'Battlefield'
      ) {
        if (!cardMatchesDomains(c, allowedDomains)) return false;
      } else if (domainFilter !== 'All' && domainFilter !== 'Deck') {
        if (!c.domains.includes(domainFilter)) return false;
      }

      if (energyFilter !== 'All') {
        if (c.energy === null || c.energy === undefined) return false;
        if (energyFilter === '6+') {
          if (c.energy < 6) return false;
        } else if (c.energy !== Number(energyFilter)) {
          return false;
        }
      }

      if (setFilter !== 'All' && c.setId !== setFilter) {
        return false;
      }

      if (top4Only && top4Meta) {
        const t4 = getTop4Inclusion(c, activeLegends, allowedDomains, top4Meta);
        if (!t4 || t4.pct < 15) return false;
      }

      return matchesSearchQuery(c, query, { hideTokens: true });
    });

    if (query.trim()) {
      list = rankCardResults(list, query);
    } else {
      list = [...list].sort((a, b) => {
        if (typeFilter === 'Champion' && legendTags.length > 0) {
          const am = a.tags.some((tg) => legendTags.includes(tg)) ? 0 : 1;
          const bm = b.tags.some((tg) => legendTags.includes(tg)) ? 0 : 1;
          if (am !== bm) return am - bm;
        }
        if (sortBy === 'top4' && top4Meta) {
          const ta = getTop4Inclusion(a, activeLegends, allowedDomains, top4Meta);
          const tb = getTop4Inclusion(b, activeLegends, allowedDomains, top4Meta);
          const pa = ta ? (ta.scope === 'legend' ? ta.pct + 1000 : ta.pct) : -1;
          const pb = tb ? (tb.scope === 'legend' ? tb.pct + 1000 : tb.pct) : -1;
          if (pb !== pa) return pb - pa;
        }
        if (sortBy === 'energy' || sortBy === 'top4') {
          const ea = a.energy ?? 99;
          const eb = b.energy ?? 99;
          if (ea !== eb) return ea - eb;
        }
        return a.name.localeCompare(b.name);
      });
    }

    return list;
  }, [
    pool,
    typeFilter,
    domainFilter,
    energyFilter,
    setFilter,
    top4Only,
    top4Meta,
    activeLegends,
    sortBy,
    allowedDomains,
    query,
    legendTags,
  ]);

  const visibleCards = useMemo(
    () => filteredCards.slice(0, limit),
    [filteredCards, limit]
  );

  const resolveAutoZone = (card: RiftCard): DeckZone => {
    if (card.type === 'Legend') return 'legend';
    if (card.type === 'Rune') return 'rune';
    if (card.type === 'Battlefield') return 'battlefield';
    return targetZone;
  };

  const getQtyInfo = (card: RiftCard) => {
    const canonKey = `${card.type}:${getCanonicalName(card.name).toLowerCase()}`;
    const totalCanonQty = deckCounts.byCanon.get(canonKey) ?? 0;

    if (card.type === 'Legend') {
      const active = deck.legendId === card.id;
      return { inTarget: active ? 1 : 0, total: active ? 1 : 0, zone: 'legend' as DeckZone };
    }
    if (card.type === 'Rune') {
      const found = deck.runes.find((e) => e.cardId === card.id);
      return { inTarget: found?.qty ?? 0, total: totalCanonQty, zone: 'rune' as DeckZone };
    }
    if (card.type === 'Battlefield') {
      const found = deck.battlefields.find((e) => e.cardId === card.id);
      return { inTarget: found?.qty ?? 0, total: totalCanonQty, zone: 'battlefield' as DeckZone };
    }

    const found = deck[targetZone].find((e) => e.cardId === card.id);
    return {
      inTarget: found?.qty ?? 0,
      total: totalCanonQty,
      zone: targetZone as DeckZone,
    };
  };

  const hasActiveFilters =
    query.trim() !== '' ||
    typeFilter !== 'All' ||
    energyFilter !== 'All' ||
    setFilter !== 'All' ||
    top4Only ||
    (allowedDomains.length > 0 ? domainFilter !== 'Deck' : domainFilter !== 'All');

  const resetFilters = () => {
    setQuery('');
    setTypeFilter('All');
    setDomainFilter(allowedDomains.length > 0 ? 'Deck' : 'All');
    setEnergyFilter('All');
    setSetFilter('All');
    setTop4Only(false);
    setLimit(48);
  };

  const typeChips: { id: TypeChip; label: string }[] = [
    { id: 'All', label: zh ? '全部' : 'All' },
    { id: 'Unit', label: zh ? '單位' : 'Unit' },
    { id: 'Champion', label: zh ? '英雄' : 'Champion' },
    { id: 'Spell', label: zh ? '法術' : 'Spell' },
    { id: 'Gear', label: zh ? '裝備' : 'Gear' },
    { id: 'Legend', label: 'Legend' },
    { id: 'Rune', label: zh ? '符文' : 'Rune' },
    { id: 'Battlefield', label: zh ? '戰場' : 'Battlefield' },
  ];

  const domainList: Domain[] = ['Fury', 'Calm', 'Mind', 'Body', 'Chaos', 'Order', 'Colorless'];
  const energyList: EnergyChip[] = ['All', '0', '1', '2', '3', '4', '5', '6+'];

  if (!open) {
    return (
      <div id="inline-card-finder" className="finder-collapsed-bar">
        <button
          type="button"
          className="finder-collapsed-btn"
          onClick={onToggleOpen}
        >
          <SlidersHorizontal size={15} />
          <span>{t(locale, 'finderOpenPanel')}</span>
          <span className="finder-count-pill">{filteredCards.length}</span>
          <ChevronDown size={15} />
        </button>
      </div>
    );
  }

  return (
    <section id="inline-card-finder" className="finder-panel" aria-label={t(locale, 'finderTitle')}>
      {/* Header */}
      <header className="finder-header">
        <div className="finder-header__left">
          <SlidersHorizontal size={15} />
          <h2 className="finder-title">{t(locale, 'finderTitle')}</h2>
          <span className="finder-count-pill">{filteredCards.length}</span>
        </div>

        <div className="finder-header__right">
          <label className="finder-target-select">
            <span>{t(locale, 'finderAddTo')}</span>
            <select
              value={targetZone}
              onChange={(e) =>
                setTargetZone(e.target.value as 'main' | 'sideboard' | 'considering')
              }
            >
              <option value="main">{zh ? '主牌 Main' : 'Main Deck'}</option>
              <option value="sideboard">{zh ? '備牌 Sideboard' : 'Sideboard'}</option>
              <option value="considering">{zh ? '考慮區 Considering' : 'Considering'}</option>
            </select>
          </label>

          <div className="segmented-group" role="group" aria-label="Finder View">
            <button
              type="button"
              className={`seg-btn ${displayMode === 'grid' ? 'is-active' : ''}`}
              onClick={() => setDisplayMode('grid')}
              title={zh ? '卡圖模式' : 'Card Grid'}
            >
              <Grid size={13} />
            </button>
            <button
              type="button"
              className={`seg-btn ${displayMode === 'list' ? 'is-active' : ''}`}
              onClick={() => setDisplayMode('list')}
              title={zh ? '列表模式' : 'Compact List'}
            >
              <List size={13} />
            </button>
          </div>

          <button
            type="button"
            className="btn btn--ghost btn--xs"
            onClick={onToggleOpen}
            title={t(locale, 'finderCollapse')}
          >
            <ChevronUp size={15} />
            <span>{t(locale, 'finderCollapse')}</span>
          </button>
        </div>
      </header>

      {/* Search + Set + Toggles */}
      <div className="finder-search-row">
        <div className="finder-search-box">
          <Search size={15} className="quick-add-icon" aria-hidden="true" />
          <input
            type="search"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setLimit(48);
            }}
            placeholder={t(locale, 'finderSearchPlaceholder')}
            aria-label={t(locale, 'finderSearchPlaceholder')}
          />
          {query && (
            <button
              type="button"
              className="btn-icon-xs"
              onClick={() => setQuery('')}
              aria-label="Clear filter search"
            >
              <X size={13} />
            </button>
          )}
        </div>

        <select
          className="finder-set-select"
          aria-label="Set filter"
          value={setFilter}
          onChange={(e) => {
            setSetFilter(e.target.value);
            setLimit(48);
          }}
        >
          <option value="All">{zh ? '全部系列' : 'All Sets'}</option>
          {availableSets.map(([id, label]) => (
            <option key={id} value={id}>
              {id} — {label}
            </option>
          ))}
        </select>

        <select
          className="finder-set-select"
          aria-label="Sort cards"
          value={sortBy}
          onChange={(e) => setSortBy(e.target.value as 'top4' | 'energy' | 'name')}
        >
          {top4Meta && <option value="top4">{t(locale, 'finderSortTop4')}</option>}
          <option value="energy">{t(locale, 'finderSortEnergy')}</option>
          <option value="name">{t(locale, 'finderSortName')}</option>
        </select>

        {top4Meta && (
          <button
            type="button"
            className={`filter-pill ${top4Only ? 'is-active' : ''}`}
            onClick={() => {
              setTop4Only((v) => !v);
              setLimit(48);
            }}
          >
            {t(locale, 'top4OnlyChip')}
          </button>
        )}

        <label className="chip-toggle">
          <input
            type="checkbox"
            checked={hideAltArts}
            onChange={(e) => setHideAltArts(e.target.checked)}
          />
          <span>{t(locale, 'hideAltArts')}</span>
        </label>

        {hasActiveFilters && (
          <button
            type="button"
            className="btn btn--ghost btn--xs"
            onClick={resetFilters}
          >
            <RotateCcw size={12} />
            <span>{t(locale, 'finderReset')}</span>
          </button>
        )}
      </div>

      {/* Filter Chips: Type, Domain, Energy */}
      <div className="finder-filters">
        <div className="finder-chip-row" role="group" aria-label="Type filter">
          <span className="finder-chip-label">{zh ? '類型' : 'Type'}</span>
          {typeChips.map((chip) => (
            <button
              key={chip.id}
              type="button"
              className={`filter-pill ${typeFilter === chip.id ? 'is-active' : ''}`}
              onClick={() => {
                setTypeFilter(chip.id);
                setLimit(48);
              }}
            >
              {chip.label}
            </button>
          ))}
        </div>

        <div className="finder-chip-row" role="group" aria-label="Domain filter">
          <span className="finder-chip-label">{zh ? '領域' : 'Domain'}</span>
          {allowedDomains.length > 0 && (
            <button
              type="button"
              className={`filter-pill ${domainFilter === 'Deck' ? 'is-active' : ''}`}
              onClick={() => {
                setDomainFilter('Deck');
                setLimit(48);
              }}
            >
              {zh ? '牌組領域' : 'Deck'} ({allowedDomains.join('/')})
            </button>
          )}
          <button
            type="button"
            className={`filter-pill ${domainFilter === 'All' ? 'is-active' : ''}`}
            onClick={() => {
              setDomainFilter('All');
              setLimit(48);
            }}
          >
            {zh ? '全部' : 'All'}
          </button>
          {domainList.map((dm) => {
            const meta = DOMAIN_META[dm];
            return (
              <button
                key={dm}
                type="button"
                className={`filter-pill filter-pill--domain ${domainFilter === dm ? 'is-active' : ''}`}
                style={{ ['--dom-color' as string]: meta.color }}
                onClick={() => {
                  setDomainFilter(dm);
                  setLimit(48);
                }}
              >
                <span className="domain-pip__dot" aria-hidden="true" />
                <span>{dm}</span>
              </button>
            );
          })}
        </div>

        <div className="finder-chip-row" role="group" aria-label="Energy cost filter">
          <span className="finder-chip-label">{zh ? '能量' : 'Energy'}</span>
          {energyList.map((en) => (
            <button
              key={en}
              type="button"
              className={`filter-pill ${energyFilter === en ? 'is-active' : ''}`}
              onClick={() => {
                setEnergyFilter(en);
                setLimit(48);
              }}
            >
              {en === 'All' ? (zh ? '全部' : 'All') : en}
            </button>
          ))}
        </div>
      </div>

      {/* Results */}
      <div className="finder-results">
        {visibleCards.length === 0 ? (
          <div className="finder-empty">
            <p>{zh ? '找不到符合條件的卡牌' : 'No cards match these filters'}</p>
            {hasActiveFilters && (
              <button
                type="button"
                className="btn btn--secondary btn--xs"
                onClick={resetFilters}
              >
                {t(locale, 'finderReset')}
              </button>
            )}
          </div>
        ) : displayMode === 'grid' ? (
          <div className="finder-grid">
            {visibleCards.map((card) => {
              const info = getQtyInfo(card);
              const target = resolveAutoZone(card);
              const isLegendOrChamp = target === 'legend';
              const isBattlefield = target === 'battlefield';
              const isMaxed =
                (isBattlefield && info.total >= 1) ||
                (!isLegendOrChamp && target !== 'rune' && target !== 'considering' && info.total >= 3);
              const top4 = getTop4Inclusion(card, activeLegends, allowedDomains, top4Meta);
              const top4Tier = top4
                ? top4.pct >= 75
                  ? 'high'
                  : top4.pct >= 40
                    ? 'mid'
                    : 'low'
                : null;

              return (
                <div
                  key={card.id}
                  className={`finder-card ${info.total > 0 ? 'has-copies' : ''}`}
                  onMouseEnter={() => onHoverCard(card, info.total > 0 ? info.zone : undefined, info.inTarget || undefined)}
                  onClick={() => onTapCard(card, info.total > 0 ? info.zone : undefined, info.inTarget || undefined)}
                >
                  <div className="finder-card__art">
                    {card.imageUrl ? (
                      <img src={card.imageUrl} alt={card.name} loading="lazy" />
                    ) : (
                      <div className="finder-card__fallback">{card.name}</div>
                    )}
                    {top4 && top4Tier && (
                      <span
                        className={`finder-card__top4 top4-badge--${top4Tier}`}
                        title={`${top4.pct}% (${top4.count}/${top4.sampleSize} ${
                          top4.scope === 'domain' ? `${top4.scopeLabel} ` : ''
                        }Top 4s · avg ${top4.avgQty}x)`}
                      >
                        {top4.pct}%{top4.scope === 'domain' ? ' Dom' : ' T4'}
                      </span>
                    )}
                    {info.total > 0 && (
                      <span className="finder-card__qty-badge">
                        {card.type === 'Legend' ? 'Legend' : `${info.total}x`}
                      </span>
                    )}
                  </div>

                  <div className="finder-card__body">
                    <div className="finder-card__name" title={card.name}>
                      {card.name}
                    </div>
                    <div className="finder-card__meta">
                      <div className="finder-card__doms">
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
                    <div
                      className="finder-card__actions"
                      onClick={(e) => e.stopPropagation()}
                    >
                      {info.inTarget > 0 &&
                        target !== 'legend' &&
                        target !== 'champion' && (
                          <button
                            type="button"
                            className="btn btn--secondary btn--xs finder-step-btn"
                            aria-label={`Remove 1 ${card.name}`}
                            onClick={() =>
                              onAdjustEntry(
                                target as
                                  | 'main'
                                  | 'rune'
                                  | 'battlefield'
                                  | 'sideboard'
                                  | 'considering',
                                card.id,
                                -1
                              )
                            }
                          >
                            <Minus size={13} />
                          </button>
                        )}
                      <button
                        type="button"
                        className={`btn btn--xs finder-add-btn ${
                          isMaxed ? 'btn--secondary' : 'btn--primary'
                        }`}
                        onClick={() => onAddCard(card, target)}
                        aria-label={`Add ${card.name}`}
                      >
                        <Plus size={13} />
                        <span>
                          {target === 'legend'
                            ? info.inTarget > 0
                              ? '✓ Legend'
                              : 'Legend'
                            : target === 'rune'
                              ? zh
                                ? '符文'
                                : 'Rune'
                              : target === 'battlefield'
                                ? zh
                                  ? '戰場'
                                  : 'BF'
                                : zh
                                  ? '加入'
                                  : 'Add'}
                        </span>
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="finder-list">
            {visibleCards.map((card) => {
              const info = getQtyInfo(card);
              const target = resolveAutoZone(card);
              const top4 = getTop4Inclusion(card, activeLegends, allowedDomains, top4Meta);
              const top4Tier = top4
                ? top4.pct >= 75
                  ? 'high'
                  : top4.pct >= 40
                    ? 'mid'
                    : 'low'
                : null;
              return (
                <div
                  key={card.id}
                  className={`finder-list-row ${info.total > 0 ? 'has-copies' : ''}`}
                  onMouseEnter={() => onHoverCard(card, info.total > 0 ? info.zone : undefined, info.inTarget || undefined)}
                  onClick={() => onTapCard(card, info.total > 0 ? info.zone : undefined, info.inTarget || undefined)}
                >
                  <div className="finder-list-row__left">
                    <div className="finder-card__doms">
                      {card.domains.map((d) => (
                        <DomainPip key={d} domain={d} size="sm" locale={locale} />
                      ))}
                    </div>
                    <span className="finder-list-row__name" title={card.name}>
                      {card.name}
                    </span>
                    {top4 && top4Tier && (
                      <span
                        className={`top4-inline-pill top4-badge--${top4Tier}`}
                        title={`${top4.count}/${top4.sampleSize} Top 4s · avg ${top4.avgQty}x`}
                      >
                        {top4.pct}% {top4.scope === 'domain' ? `${top4.scopeLabel} T4` : 'Top 4'}
                      </span>
                    )}
                    <span className="muted-text">{card.type}</span>
                  </div>

                  <div
                    className="finder-list-row__right"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <CostBadges
                      energy={card.energy}
                      power={card.power}
                      might={card.might}
                      compact
                    />
                    {info.inTarget > 0 && target !== 'legend' && target !== 'champion' && (
                      <button
                        type="button"
                        className="step-btn"
                        aria-label={`Remove 1 ${card.name}`}
                        onClick={() =>
                          onAdjustEntry(
                            target as
                              | 'main'
                              | 'rune'
                              | 'battlefield'
                              | 'sideboard'
                              | 'considering',
                            card.id,
                            -1
                          )
                        }
                      >
                        <Minus size={12} />
                      </button>
                    )}
                    {info.total > 0 && (
                      <span className="finder-list-qty">{info.total}x</span>
                    )}
                    <button
                      type="button"
                      className="btn btn--primary btn--xs"
                      aria-label={`Add ${card.name}`}
                      onClick={() => onAddCard(card, target)}
                    >
                      <Plus size={13} />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {filteredCards.length > visibleCards.length && (
          <div className="finder-load-more">
            <button
              type="button"
              className="btn btn--secondary btn--sm"
              onClick={() => setLimit((n) => n + 48)}
            >
              {zh
                ? `顯示更多（尚有 ${filteredCards.length - visibleCards.length} 張）`
                : `Show More (${filteredCards.length - visibleCards.length} more)`}
            </button>
          </div>
        )}
      </div>
    </section>
  );
};
