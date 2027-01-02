import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRightLeft,
  Columns,
  Eye,
  Grid,
  Layers,
  Minus,
  Plus,
  SlidersHorizontal,
  Sparkles,
  Table as TableIcon,
  Tag,
  Trash2,
  Wand2,
} from 'lucide-react';
import {
  Deck,
  DeckEntry,
  DeckLegalityReport,
  DeckZone,
  Domain,
  GroupByOption,
  Locale,
  RiftCard,
  SortByOption,
  ViewMode,
} from '../types/riftbound';
import {
  getCanonicalName,
  groupResolvedItems,
  ResolvedDeckItem,
  sumQty,
} from '../utils/rules';
import { t } from '../utils/i18n';
import { CostBadges, DomainPip } from './DomainBadge';

interface DeckWorkspaceProps {
  deck: Deck;
  cardMap: Map<string, RiftCard>;
  legality: DeckLegalityReport;
  allowedDomains: Domain[];
  locale: Locale;
  viewMode: ViewMode;
  groupBy: GroupByOption;
  sortBy: SortByOption;
  onChangeViewMode: (v: ViewMode) => void;
  onChangeGroupBy: (g: GroupByOption) => void;
  onChangeSortBy: (s: SortByOption) => void;
  selectedCardId?: string | null;
  onHoverCard: (card: RiftCard, zone?: DeckZone, qty?: number, tag?: string) => void;
  onTapCard: (
    card: RiftCard,
    zone?: DeckZone,
    qty?: number,
    tag?: string,
    forceModal?: boolean
  ) => void;
  onAdjustEntry: (zone: 'main' | 'rune' | 'battlefield' | 'sideboard' | 'considering', cardId: string, delta: number) => void;
  onMoveEntry: (fromZone: 'main' | 'sideboard' | 'considering', toZone: 'main' | 'sideboard' | 'considering', cardId: string) => void;
  onEditTag: (cardId: string, currentTag?: string) => void;
  onClearZoneSlot: (zone: 'legend' | 'champion') => void;
  onOpenZonePicker: (target: 'legend' | 'champion' | 'battlefield' | 'rune') => void;
  onAutoFillRunes: () => void;
  showFinder?: boolean;
  onJumpToFinder?: () => void;
}

export const DeckWorkspace: React.FC<DeckWorkspaceProps> = ({
  deck,
  cardMap,
  legality,
  allowedDomains,
  locale,
  viewMode,
  groupBy,
  sortBy,
  onChangeViewMode,
  onChangeGroupBy,
  onChangeSortBy,
  selectedCardId,
  onHoverCard,
  onTapCard,
  onAdjustEntry,
  onMoveEntry,
  onEditTag,
  onClearZoneSlot,
  onOpenZonePicker,
  onAutoFillRunes,
  showFinder,
  onJumpToFinder,
}) => {
  const [showSideboard, setShowSideboard] = useState(true);
  const [showConsidering, setShowConsidering] = useState(true);

  const legend = deck.legendId ? cardMap.get(deck.legendId) : undefined;
  const champion = deck.championId ? cardMap.get(deck.championId) : undefined;

  const resolveEntries = (entries: DeckEntry[], zone: DeckZone): ResolvedDeckItem[] => {
    const out: ResolvedDeckItem[] = [];
    for (const entry of entries) {
      const card = cardMap.get(entry.cardId);
      if (card) out.push({ entry, card, zone });
    }
    return out;
  };

  const mainItems = useMemo(() => resolveEntries(deck.main, 'main'), [deck.main, cardMap]);
  const runeItems = useMemo(() => resolveEntries(deck.runes, 'rune'), [deck.runes, cardMap]);
  const bfItems = useMemo(
    () => resolveEntries(deck.battlefields, 'battlefield'),
    [deck.battlefields, cardMap]
  );
  const sideItems = useMemo(
    () => resolveEntries(deck.sideboard, 'sideboard'),
    [deck.sideboard, cardMap]
  );
  const considerItems = useMemo(
    () => resolveEntries(deck.considering, 'considering'),
    [deck.considering, cardMap]
  );

  const groupedMain = useMemo(
    () => groupResolvedItems(mainItems, groupBy, sortBy, locale),
    [mainItems, groupBy, sortBy, locale]
  );

  const getViolations = (card: RiftCard): string[] => {
    return legality.violationsByCardName[getCanonicalName(card.name)] ?? [];
  };

  const renderCardRow = (
    item: ResolvedDeckItem,
    zone: 'main' | 'sideboard' | 'considering'
  ) => {
    const { card, entry } = item;
    const violations = getViolations(card);
    const isPreviewing = selectedCardId === card.id;

    return (
      <div
        key={`${zone}-${card.id}`}
        className={`deck-row ${violations.length > 0 ? 'deck-row--invalid' : ''} ${
          isPreviewing ? 'is-previewing' : ''
        }`}
        tabIndex={0}
        onMouseEnter={() => onHoverCard(card, zone, entry.qty, entry.customTag)}
        onFocus={() => onHoverCard(card, zone, entry.qty, entry.customTag)}
        onClick={() => onTapCard(card, zone, entry.qty, entry.customTag)}
      >
        <div className="deck-row__stepper">
          <button
            type="button"
            className="step-btn"
            aria-label={`Remove 1 ${card.name}`}
            onClick={(e) => {
              e.stopPropagation();
              onAdjustEntry(zone, card.id, -1);
            }}
          >
            <Minus size={11} />
          </button>
          <span className="deck-row__qty">{entry.qty}</span>
          <button
            type="button"
            className="step-btn"
            aria-label={`Add 1 ${card.name}`}
            onClick={(e) => {
              e.stopPropagation();
              onAdjustEntry(zone, card.id, 1);
            }}
          >
            <Plus size={11} />
          </button>
        </div>

        <div className="deck-row__domains">
          {card.domains.map((d) => (
            <DomainPip key={d} domain={d} size="sm" locale={locale} />
          ))}
        </div>

        <span className="deck-row__name" title={card.name}>
          {card.name}
        </span>

        {entry.customTag && (
          <span className="tag-chip" title={entry.customTag}>
            {entry.customTag}
          </span>
        )}

        {violations.length > 0 && (
          <span className="violation-icon" title={violations.join(' | ')}>
            <AlertTriangle size={14} />
          </span>
        )}

        <CostBadges energy={card.energy} power={card.power} might={card.might} compact />

        <div className="deck-row__hover-actions" onClick={(e) => e.stopPropagation()}>
          <button
            type="button"
            className="btn-icon-xs"
            title={locale === 'zh-Hant' ? '預覽卡牌' : 'Preview card'}
            aria-label={locale === 'zh-Hant' ? `預覽 ${card.name}` : `Preview ${card.name}`}
            onClick={(e) => {
              e.stopPropagation();
              onTapCard(card, zone, entry.qty, entry.customTag, true);
            }}
          >
            <Eye size={12} />
          </button>
          {zone === 'main' && (
            <button
              type="button"
              className="btn-icon-xs"
              title={t(locale, 'editTag')}
              onClick={(e) => {
                e.stopPropagation();
                onEditTag(card.id, entry.customTag);
              }}
            >
              <Tag size={12} />
            </button>
          )}
          {zone !== 'sideboard' && (
            <button
              type="button"
              className="btn-icon-xs"
              title={t(locale, 'moveToSide')}
              onClick={(e) => {
                e.stopPropagation();
                onMoveEntry(zone, 'sideboard', card.id);
              }}
            >
              <ArrowRightLeft size={12} />
            </button>
          )}
          {zone !== 'main' && (
            <button
              type="button"
              className="btn-icon-xs"
              title={t(locale, 'moveToMain')}
              onClick={(e) => {
                e.stopPropagation();
                onMoveEntry(zone, 'main', card.id);
              }}
            >
              <Plus size={12} />
            </button>
          )}
          {zone !== 'considering' && (
            <button
              type="button"
              className="btn-icon-xs"
              title={t(locale, 'moveToConsider')}
              aria-label={`${t(locale, 'moveToConsider')} (${card.name})`}
              onClick={(e) => {
                e.stopPropagation();
                onMoveEntry(zone, 'considering', card.id);
              }}
            >
              <Sparkles size={12} />
            </button>
          )}
          <button
            type="button"
            className="btn-icon-xs btn-icon-xs--danger"
            title="Remove all"
            onClick={(e) => {
              e.stopPropagation();
              onAdjustEntry(zone, card.id, -entry.qty);
            }}
          >
            <Trash2 size={12} />
          </button>
        </div>
      </div>
    );
  };

  return (
    <div className="deck-canvas">
      {/* Top Spotlight: Legend, Chosen Champion, Rune Deck, Battlefields */}
      <section className="spotlight-grid" aria-label="Core Deck Structure">
        {/* Legend Slot */}
        <div
          className={`spotlight-card ${!legend ? 'spotlight-card--empty' : ''} ${
            legend && selectedCardId === legend.id ? 'is-previewing' : ''
          }`}
          onMouseEnter={() => legend && onHoverCard(legend, 'legend', 1)}
          onClick={() => legend && onTapCard(legend, 'legend', 1)}
        >
          <div className="spotlight-card__header" onClick={(e) => e.stopPropagation()}>
            <span className="spotlight-card__label">{t(locale, 'legendZone')} (1)</span>
            <div className="spotlight-card__btns">
              <button
                type="button"
                className="btn btn--ghost btn--xs"
                onClick={() => onOpenZonePicker('legend')}
              >
                {legend ? 'Change' : t(locale, 'pickLegendBtn')}
              </button>
              {legend && (
                <button
                  type="button"
                  className="btn-icon-xs"
                  onClick={() => onClearZoneSlot('legend')}
                  aria-label="Clear Legend"
                >
                  <Trash2 size={12} />
                </button>
              )}
            </div>
          </div>

          {legend ? (
            <div className="spotlight-card__content">
              {legend.imageUrl && (
                <img src={legend.imageUrl} alt={legend.name} className="spotlight-thumb" />
              )}
              <div className="spotlight-info">
                <div className="spotlight-name">{legend.name}</div>
                <div className="spotlight-domains">
                  {legend.domains.map((d) => (
                    <DomainPip key={d} domain={d} size="sm" showLabel locale={locale} />
                  ))}
                </div>
              </div>
            </div>
          ) : (
            <button
              type="button"
              className="spotlight-empty-cta"
              onClick={() => onOpenZonePicker('legend')}
            >
              {t(locale, 'noLegend')}
            </button>
          )}
        </div>

        {/* Chosen Champion Slot */}
        <div
          className={`spotlight-card ${!champion ? 'spotlight-card--empty' : ''} ${
            champion && selectedCardId === champion.id ? 'is-previewing' : ''
          }`}
          onMouseEnter={() => champion && onHoverCard(champion, 'champion', 1)}
          onClick={() => champion && onTapCard(champion, 'champion', 1)}
        >
          <div className="spotlight-card__header" onClick={(e) => e.stopPropagation()}>
            <span className="spotlight-card__label">{t(locale, 'championZone')} (1)</span>
            <div className="spotlight-card__btns">
              <button
                type="button"
                className="btn btn--ghost btn--xs"
                onClick={() => onOpenZonePicker('champion')}
              >
                {champion ? 'Change' : t(locale, 'pickChampionBtn')}
              </button>
              {champion && (
                <button
                  type="button"
                  className="btn-icon-xs"
                  onClick={() => onClearZoneSlot('champion')}
                  aria-label="Clear Chosen Champion"
                >
                  <Trash2 size={12} />
                </button>
              )}
            </div>
          </div>

          {champion ? (
            <div className="spotlight-card__content">
              {champion.imageUrl && (
                <img src={champion.imageUrl} alt={champion.name} className="spotlight-thumb" />
              )}
              <div className="spotlight-info">
                <div className="spotlight-name">{champion.name}</div>
                <div className="spotlight-sub">
                  {champion.domains.map((d) => (
                    <DomainPip key={d} domain={d} size="sm" locale={locale} />
                  ))}
                  <CostBadges
                    energy={champion.energy}
                    power={champion.power}
                    might={champion.might}
                    compact
                  />
                </div>
                {getViolations(champion).length > 0 && (
                  <div className="spotlight-error">
                    <AlertTriangle size={12} />
                    <span>{getViolations(champion)[0]}</span>
                  </div>
                )}
              </div>
            </div>
          ) : (
            <button
              type="button"
              className="spotlight-empty-cta"
              onClick={() => onOpenZonePicker('champion')}
            >
              {t(locale, 'noChampion')}
            </button>
          )}
        </div>

        {/* Rune Deck Compact Card */}
        <div className="spotlight-card">
          <div className="spotlight-card__header">
            <span className="spotlight-card__label">
              {t(locale, 'runeZone')} ({sumQty(deck.runes)}/12)
            </span>
            <div className="spotlight-card__btns">
              {allowedDomains.length > 0 && (
                <button
                  type="button"
                  className="btn btn--accent btn--xs"
                  onClick={onAutoFillRunes}
                  title={t(locale, 'autoFillRunes')}
                >
                  <Wand2 size={12} />
                  <span>{t(locale, 'autoFillRunes')}</span>
                </button>
              )}
              <button
                type="button"
                className="btn btn--ghost btn--xs"
                onClick={() => onOpenZonePicker('rune')}
              >
                <Plus size={12} />
              </button>
            </div>
          </div>
          <div className="compact-slot-list">
            {runeItems.length === 0 ? (
              <div className="compact-slot-empty">
                {locale === 'zh-Hant' ? '尚未加入符文 (需 12 張)' : 'No Runes added (need 12)'}
              </div>
            ) : (
              runeItems.map(({ entry, card }) => (
                <div
                  key={card.id}
                  className={`compact-slot-row ${selectedCardId === card.id ? 'is-previewing' : ''}`}
                  onMouseEnter={() => onHoverCard(card, 'rune', entry.qty)}
                  onClick={() => onTapCard(card, 'rune', entry.qty)}
                >
                  <div className="compact-slot-row__left">
                    {card.domains.map((d) => (
                      <DomainPip key={d} domain={d} size="sm" locale={locale} />
                    ))}
                    <span>{card.name}</span>
                  </div>
                  <div className="deck-row__stepper" onClick={(e) => e.stopPropagation()}>
                    <button
                      type="button"
                      className="step-btn"
                      onClick={() => onAdjustEntry('rune', card.id, -1)}
                    >
                      <Minus size={11} />
                    </button>
                    <span className="deck-row__qty">{entry.qty}</span>
                    <button
                      type="button"
                      className="step-btn"
                      onClick={() => onAdjustEntry('rune', card.id, 1)}
                    >
                      <Plus size={11} />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

        {/* Battlefields Compact Card */}
        <div className="spotlight-card">
          <div className="spotlight-card__header">
            <span className="spotlight-card__label">
              {t(locale, 'battlefieldZone')} ({sumQty(deck.battlefields)}/3)
            </span>
            <button
              type="button"
              className="btn btn--ghost btn--xs"
              onClick={() => onOpenZonePicker('battlefield')}
            >
              <Plus size={12} />
              <span>{t(locale, 'pickBattlefieldBtn')}</span>
            </button>
          </div>
          <div className="compact-slot-list">
            {bfItems.length === 0 ? (
              <div className="compact-slot-empty">
                {locale === 'zh-Hant' ? '尚未選擇戰場 (需 3 張)' : 'No Battlefields selected (need 3)'}
              </div>
            ) : (
              bfItems.map(({ entry, card }) => (
                <div
                  key={card.id}
                  className={`compact-slot-row ${selectedCardId === card.id ? 'is-previewing' : ''}`}
                  onMouseEnter={() => onHoverCard(card, 'battlefield', entry.qty)}
                  onClick={() => onTapCard(card, 'battlefield', entry.qty)}
                >
                  <span className="compact-slot-row__name">{card.name}</span>
                  <div className="deck-row__stepper" onClick={(e) => e.stopPropagation()}>
                    <span className="deck-row__qty">{entry.qty}x</span>
                    <button
                      type="button"
                      className="btn-icon-xs btn-icon-xs--danger"
                      onClick={() => onAdjustEntry('battlefield', card.id, -entry.qty)}
                      aria-label={`Remove ${card.name}`}
                    >
                      <Trash2 size={11} />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </section>

      {/* Moxfield View / Group / Sort Toolbar */}
      <div className="deck-toolbar">
        <div className="deck-toolbar__title">
          <h2>
            {t(locale, 'mainZone')} ({legality.mainCount}
            {champion ? ' + 1' : ''} = {legality.totalDeckCards}/40)
          </h2>
        </div>

        <div className="deck-toolbar__controls">
          {onJumpToFinder && (
            <button
              type="button"
              className={`btn btn--xs ${showFinder ? 'btn--accent' : 'btn--primary'}`}
              onClick={onJumpToFinder}
            >
              <SlidersHorizontal size={13} />
              <span>
                {locale === 'zh-Hant'
                  ? showFinder
                    ? '搜卡篩選'
                    : '展開搜卡篩選'
                  : showFinder
                    ? 'Filters'
                    : 'Open Filters'}
              </span>
            </button>
          )}
          <div className="segmented-group" role="group" aria-label={t(locale, 'viewMode')}>
            <button
              type="button"
              className={`seg-btn ${viewMode === 'text' ? 'is-active' : ''}`}
              onClick={() => onChangeViewMode('text')}
              title={t(locale, 'viewText')}
            >
              <Columns size={14} />
              <span>{t(locale, 'viewText')}</span>
            </button>
            <button
              type="button"
              className={`seg-btn ${viewMode === 'condensed' ? 'is-active' : ''}`}
              onClick={() => onChangeViewMode('condensed')}
              title={t(locale, 'viewCondensed')}
            >
              <TableIcon size={14} />
              <span>{t(locale, 'viewCondensed')}</span>
            </button>
            <button
              type="button"
              className={`seg-btn ${viewMode === 'grid' ? 'is-active' : ''}`}
              onClick={() => onChangeViewMode('grid')}
              title={t(locale, 'viewGrid')}
            >
              <Grid size={14} />
              <span>{t(locale, 'viewGrid')}</span>
            </button>
            <button
              type="button"
              className={`seg-btn ${viewMode === 'stacks' ? 'is-active' : ''}`}
              onClick={() => onChangeViewMode('stacks')}
              title={t(locale, 'viewStacks')}
            >
              <Layers size={14} />
              <span>{t(locale, 'viewStacks')}</span>
            </button>
          </div>

          <label className="toolbar-select">
            <span>{t(locale, 'groupBy')}</span>
            <select
              value={groupBy}
              onChange={(e) => onChangeGroupBy(e.target.value as GroupByOption)}
            >
              <option value="type">{t(locale, 'groupType')}</option>
              <option value="energy">{t(locale, 'groupEnergy')}</option>
              <option value="domain">{t(locale, 'groupDomain')}</option>
              <option value="rarity">{t(locale, 'groupRarity')}</option>
              <option value="tag">{t(locale, 'groupTag')}</option>
            </select>
          </label>

          <label className="toolbar-select">
            <span>{t(locale, 'sortBy')}</span>
            <select
              value={sortBy}
              onChange={(e) => onChangeSortBy(e.target.value as SortByOption)}
            >
              <option value="energy">{t(locale, 'sortEnergy')}</option>
              <option value="name">{t(locale, 'sortName')}</option>
              <option value="might">{t(locale, 'sortMight')}</option>
              <option value="rarity">{t(locale, 'sortRarity')}</option>
            </select>
          </label>
        </div>
      </div>

      {/* Main Deck Content */}
      {mainItems.length === 0 ? (
        <div className="empty-deck-box">
          <p>{t(locale, 'emptySearchHint')}</p>
        </div>
      ) : viewMode === 'text' ? (
        <div className="mox-columns">
          {groupedMain.map((grp) => (
            <section key={grp.key} className="mox-group">
              <header className="mox-group__header">
                <span>{grp.label}</span>
                <span className="mox-group__count">{grp.totalQty}</span>
              </header>
              <div className="mox-group__list">
                {grp.items.map((item) => renderCardRow(item, 'main'))}
              </div>
            </section>
          ))}
        </div>
      ) : viewMode === 'condensed' ? (
        <div className="condensed-table-wrap">
          <table className="condensed-table">
            <thead>
              <tr>
                <th>Qty</th>
                <th>Card</th>
                <th>Type</th>
                <th>Domain</th>
                <th>Energy</th>
                <th>Power</th>
                <th>Might</th>
                <th>Tag</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {groupedMain.flatMap((grp) => [
                <tr key={`hdr-${grp.key}`} className="table-group-row">
                  <td colSpan={9}>
                    {grp.label} ({grp.totalQty})
                  </td>
                </tr>,
                ...grp.items.map(({ entry, card }) => {
                  const violations = getViolations(card);
                  return (
                    <tr
                      key={card.id}
                      className={`${violations.length > 0 ? 'is-invalid' : ''} ${
                        selectedCardId === card.id ? 'is-previewing' : ''
                      }`}
                      onMouseEnter={() => onHoverCard(card, 'main', entry.qty, entry.customTag)}
                      onClick={() => onTapCard(card, 'main', entry.qty, entry.customTag)}
                    >
                      <td onClick={(e) => e.stopPropagation()}>
                        <div className="deck-row__stepper">
                          <button
                            type="button"
                            className="step-btn"
                            onClick={() => onAdjustEntry('main', card.id, -1)}
                          >
                            <Minus size={11} />
                          </button>
                          <span className="deck-row__qty">{entry.qty}</span>
                          <button
                            type="button"
                            className="step-btn"
                            onClick={() => onAdjustEntry('main', card.id, 1)}
                          >
                            <Plus size={11} />
                          </button>
                        </div>
                      </td>
                      <td className="table-card-name">
                        {card.name}
                        {violations.length > 0 && (
                          <span className="violation-icon" title={violations.join(' | ')}>
                            <AlertTriangle size={13} />
                          </span>
                        )}
                      </td>
                      <td className="muted-text">
                        {card.supertype ? `${card.supertype} ` : ''}
                        {card.type}
                      </td>
                      <td>
                        <div className="table-domains">
                          {card.domains.map((d) => (
                            <DomainPip key={d} domain={d} size="sm" locale={locale} />
                          ))}
                        </div>
                      </td>
                      <td>{card.energy ?? '—'}</td>
                      <td>{card.power ?? '—'}</td>
                      <td>{card.might ?? '—'}</td>
                      <td>
                        <button
                          type="button"
                          className="tag-chip tag-chip--btn"
                          onClick={(e) => {
                            e.stopPropagation();
                            onEditTag(card.id, entry.customTag);
                          }}
                        >
                          {entry.customTag || '+ Tag'}
                        </button>
                      </td>
                      <td onClick={(e) => e.stopPropagation()}>
                        <div className="table-actions">
                          <button
                            type="button"
                            className="btn-icon-xs"
                            title={locale === 'zh-Hant' ? '預覽卡牌' : 'Preview card'}
                            onClick={() => onTapCard(card, 'main', entry.qty, entry.customTag, true)}
                          >
                            <Eye size={12} />
                          </button>
                          <button
                            type="button"
                            className="btn-icon-xs"
                            title={t(locale, 'moveToSide')}
                            onClick={() => onMoveEntry('main', 'sideboard', card.id)}
                          >
                            <ArrowRightLeft size={12} />
                          </button>
                          <button
                            type="button"
                            className="btn-icon-xs"
                            title={t(locale, 'moveToConsider')}
                            onClick={() => onMoveEntry('main', 'considering', card.id)}
                          >
                            <Sparkles size={12} />
                          </button>
                          <button
                            type="button"
                            className="btn-icon-xs btn-icon-xs--danger"
                            onClick={() => onAdjustEntry('main', card.id, -entry.qty)}
                          >
                            <Trash2 size={12} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                }),
              ])}
            </tbody>
          </table>
        </div>
      ) : viewMode === 'grid' ? (
        <div className="visual-groups">
          {groupedMain.map((grp) => (
            <section key={grp.key} className="visual-group">
              <header className="mox-group__header">
                <span>{grp.label}</span>
                <span className="mox-group__count">{grp.totalQty}</span>
              </header>
              <div className="visual-grid">
                {grp.items.map(({ entry, card }) => (
                  <div
                    key={card.id}
                    className={`visual-card ${selectedCardId === card.id ? 'is-previewing' : ''}`}
                    onMouseEnter={() => onHoverCard(card, 'main', entry.qty, entry.customTag)}
                    onClick={() => onTapCard(card, 'main', entry.qty, entry.customTag)}
                  >
                    <div className="visual-card__img-wrap">
                      {card.imageUrl && (
                        <img
                          src={card.imageUrl}
                          alt={card.name}
                          loading="lazy"
                          className="visual-card__img"
                        />
                      )}
                      <span className="visual-card__badge">{entry.qty}x</span>
                      <div
                        className="visual-card__overlay"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <button
                          type="button"
                          className="step-btn"
                          onClick={() => onAdjustEntry('main', card.id, -1)}
                        >
                          <Minus size={13} />
                        </button>
                        <button
                          type="button"
                          className="step-btn"
                          onClick={() => onAdjustEntry('main', card.id, 1)}
                        >
                          <Plus size={13} />
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          ))}
        </div>
      ) : (
        /* Visual Stacks Mode (Moxfield signature!) */
        <div className="stacks-board">
          {groupedMain.map((grp) => (
            <section key={grp.key} className="stack-column">
              <header className="mox-group__header">
                <span>{grp.label}</span>
                <span className="mox-group__count">{grp.totalQty}</span>
              </header>
              <div className="stack-pile">
                {grp.items.map(({ entry, card }, idx) => (
                  <div
                    key={card.id}
                    className={`stack-card ${selectedCardId === card.id ? 'is-previewing' : ''}`}
                    style={{ ['--stack-index' as string]: idx }}
                    onMouseEnter={() => onHoverCard(card, 'main', entry.qty, entry.customTag)}
                    onClick={() => onTapCard(card, 'main', entry.qty, entry.customTag)}
                  >
                    {card.imageUrl ? (
                      <img src={card.imageUrl} alt={card.name} loading="lazy" />
                    ) : (
                      <div className="stack-card__fallback">{card.name}</div>
                    )}
                    <div className="stack-card__pill" onClick={(e) => e.stopPropagation()}>
                      <span>{entry.qty}x</span>
                      <button
                        type="button"
                        className="stack-pill-btn"
                        onClick={() => onAdjustEntry('main', card.id, -1)}
                        aria-label="Remove 1"
                      >
                        -
                      </button>
                      <button
                        type="button"
                        className="stack-pill-btn"
                        onClick={() => onAdjustEntry('main', card.id, 1)}
                        aria-label="Add 1"
                      >
                        +
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          ))}
        </div>
      )}

      {/* Sideboard & Considering Sections */}
      <div className="secondary-zones">
        <section className="secondary-zone">
          <button
            type="button"
            className="secondary-zone__toggle"
            aria-expanded={showSideboard}
            onClick={() => setShowSideboard((s) => !s)}
          >
            <span>
              {t(locale, 'sideboardZone')} ({sumQty(deck.sideboard)}/10)
            </span>
            <span className="muted-text">{showSideboard ? '▾' : '▸'}</span>
          </button>
          {showSideboard && (
            <div className="secondary-zone__body">
              {sideItems.length === 0 ? (
                <p className="muted-text">
                  {locale === 'zh-Hant'
                    ? '尚無備牌 — 使用上方搜尋並按 Shift+Enter 或點「+ 備牌」加入'
                    : 'Empty — use Shift+Enter or "+ Side" in Quick Add'}
                </p>
              ) : (
                <div className="secondary-list">
                  {sideItems.map((item) => renderCardRow(item, 'sideboard'))}
                </div>
              )}
            </div>
          )}
        </section>

        <section className="secondary-zone">
          <button
            type="button"
            className="secondary-zone__toggle"
            aria-expanded={showConsidering}
            onClick={() => setShowConsidering((s) => !s)}
          >
            <span>
              {t(locale, 'consideringZone')} ({sumQty(deck.considering)})
            </span>
            <span className="muted-text">{showConsidering ? '▾' : '▸'}</span>
          </button>
          {showConsidering && (
            <div className="secondary-zone__body">
              {considerItems.length === 0 ? (
                <p className="muted-text">
                  {locale === 'zh-Hant'
                    ? '考慮區不會影響牌組賽制檢核，適合用來暫存測試候選卡。'
                    : 'Considering cards do not affect legality — great for testing candidates.'}
                </p>
              ) : (
                <div className="secondary-list">
                  {considerItems.map((item) => renderCardRow(item, 'considering'))}
                </div>
              )}
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
