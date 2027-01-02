import React, { useMemo, useState } from 'react';
import { Check, Copy, Download, Search, Trash2, CopyPlus, Tag as TagIcon, Sparkles } from 'lucide-react';
import { analyzeDeckEnvironment, ENV_TAG_PRESETS, getPresetLabel } from '../utils/deckEnvironment';
import {
  CardType,
  Deck,
  DeckZone,
  Domain,
  Locale,
  RiftCard,
} from '../types/riftbound';
import {
  cardMatchesDomains,
  deduplicateCanonicalCards,
  exportDeckAsText,
  ExportFormat,
  formatDeckExport,
  getDeckDomainIdentity,
  parseDecklistText,
  validateDeck,
} from '../utils/rules';
import { matchesSearchQuery, rankCardResults } from '../utils/searchParser';
import { t } from '../utils/i18n';
import { CostBadges, DomainPip } from './DomainBadge';
import { CardPreviewPane } from './CardPreviewPane';
import { NativeDialog } from './NativeDialog';

export { CreateDeckDialog, type CreateDeckResult } from './CreateDeckWizard';

/* ---------- My Decks Dialog ---------- */
export const MyDecksDialog: React.FC<{
  open: boolean;
  onClose: () => void;
  decks: Deck[];
  activeDeckId: string;
  cardMap: Map<string, RiftCard>;
  locale: Locale;
  onSelectDeck: (id: string) => void;
  onDuplicateDeck: (id: string) => void;
  onDeleteDeck: (id: string) => void;
  onNewDeck: () => void;
  onUpdateEnvTags: (id: string, tags: string[]) => void;
}> = ({
  open,
  onClose,
  decks,
  activeDeckId,
  cardMap,
  locale,
  onSelectDeck,
  onDuplicateDeck,
  onDeleteDeck,
  onNewDeck,
  onUpdateEnvTags,
}) => {
  const zh = locale === 'zh-Hant';
  const [editingTagsFor, setEditingTagsFor] = useState<string | null>(null);
  const [customTagInput, setCustomTagInput] = useState('');
  const [tagFilter, setTagFilter] = useState<string | null>(null);

  const allUserTags = useMemo(() => {
    const s = new Set<string>();
    for (const d of decks) for (const tg of d.envTags ?? []) s.add(tg);
    return Array.from(s);
  }, [decks]);

  const toggleTag = (deck: Deck, tag: string) => {
    const curr = deck.envTags ?? [];
    onUpdateEnvTags(
      deck.id,
      curr.includes(tag) ? curr.filter((x) => x !== tag) : [...curr, tag]
    );
  };

  const visibleDecks = tagFilter
    ? decks.filter((d) => (d.envTags ?? []).includes(tagFilter))
    : decks;

  return (
    <NativeDialog open={open} onClose={onClose} title={t(locale, 'myDecks')} maxWidth="720px">
      {allUserTags.length > 0 && (
        <div className="env-filter-bar" role="group" aria-label={zh ? '依環境標籤篩選' : 'Filter by environment tag'}>
          <span className="muted-text">{zh ? '篩選：' : 'Filter:'}</span>
          <button
            type="button"
            className={`domain-filter-pill ${tagFilter === null ? 'is-active' : ''}`}
            onClick={() => setTagFilter(null)}
          >
            {zh ? '全部' : 'All'}
          </button>
          {allUserTags.map((tg) => (
            <button
              key={tg}
              type="button"
              className={`domain-filter-pill ${tagFilter === tg ? 'is-active' : ''}`}
              onClick={() => setTagFilter(tagFilter === tg ? null : tg)}
            >
              {getPresetLabel(tg, locale)}
            </button>
          ))}
        </div>
      )}

      <div className="my-decks-list">
        {visibleDecks.map((d) => {
          const leg = d.legendId ? cardMap.get(d.legendId) : undefined;
          const doms = getDeckDomainIdentity(d, cardMap);
          const rep = validateDeck(d, cardMap, locale);
          const isCurrent = d.id === activeDeckId;
          const autoTags = analyzeDeckEnvironment(d, cardMap, locale);
          const userTags = d.envTags ?? [];
          const isEditing = editingTagsFor === d.id;

          return (
            <div key={d.id} className={`deck-list-card ${isCurrent ? 'is-current' : ''}`}>
              <button
                type="button"
                className="deck-list-card__main"
                onClick={() => {
                  onSelectDeck(d.id);
                  onClose();
                }}
              >
                {leg?.imageUrl ? (
                  <img src={leg.imageUrl} alt={leg.name} className="deck-list-card__thumb" />
                ) : (
                  <div className="deck-list-card__thumb deck-list-card__thumb--empty" />
                )}
                <div className="deck-list-card__info">
                  <div className="deck-list-card__title">
                    <span>{d.name}</span>
                    <span className={`legality-pill ${rep.isLegal ? 'is-legal' : 'is-warn'}`}>
                      {rep.isLegal ? t(locale, 'legal') : `${rep.totalDeckCards}/40`}
                    </span>
                  </div>
                  <div className="deck-list-card__sub">
                    <span>{d.format}</span>
                    {leg && <span>· {leg.name}</span>}
                    <span className="deck-list-card__doms">
                      {doms.map((dm) => (
                        <DomainPip key={dm} domain={dm} size="sm" locale={locale} />
                      ))}
                    </span>
                  </div>
                  <div className="env-tag-row">
                    {autoTags.map((tg) => (
                      <span key={tg.id} className={`env-tag env-tag--${tg.tone}`} title={tg.hint}>
                        {tg.tone === 'archetype' && <Sparkles size={10} />}
                        {tg.label}
                      </span>
                    ))}
                    {userTags.map((tg) => (
                      <span key={tg} className="env-tag env-tag--user">
                        <TagIcon size={10} />
                        {getPresetLabel(tg, locale)}
                      </span>
                    ))}
                  </div>
                </div>
              </button>

              <div className="deck-list-card__actions">
                <button
                  type="button"
                  className={`btn-icon ${isEditing ? 'is-active' : ''}`}
                  title={zh ? '編輯環境標籤' : 'Edit environment tags'}
                  aria-expanded={isEditing}
                  onClick={() => {
                    setEditingTagsFor(isEditing ? null : d.id);
                    setCustomTagInput('');
                  }}
                >
                  <TagIcon size={15} />
                </button>
                <button
                  type="button"
                  className="btn-icon"
                  title={t(locale, 'duplicateDeck')}
                  onClick={() => onDuplicateDeck(d.id)}
                >
                  <CopyPlus size={15} />
                </button>
                {decks.length > 1 && (
                  <button
                    type="button"
                    className="btn-icon btn-icon--danger"
                    title={t(locale, 'deleteDeck')}
                    onClick={() => {
                      if (window.confirm(t(locale, 'confirmDelete'))) {
                        onDeleteDeck(d.id);
                      }
                    }}
                  >
                    <Trash2 size={15} />
                  </button>
                )}
              </div>

              {isEditing && (
                <div className="env-tag-editor">
                  <div className="env-tag-editor__label">
                    {zh ? '選擇這副牌適合的環境：' : 'Which environments does this deck suit?'}
                  </div>
                  <div className="preset-tags">
                    {ENV_TAG_PRESETS.map((p) => {
                      const on = userTags.includes(p.id);
                      return (
                        <button
                          key={p.id}
                          type="button"
                          aria-pressed={on}
                          className={`tag-chip tag-chip--btn ${on ? 'is-on' : ''}`}
                          onClick={() => toggleTag(d, p.id)}
                        >
                          {on && <Check size={11} />}
                          {zh ? p.zh : p.en}
                        </button>
                      );
                    })}
                    {userTags
                      .filter((tg) => !ENV_TAG_PRESETS.some((p) => p.id === tg))
                      .map((tg) => (
                        <button
                          key={tg}
                          type="button"
                          aria-pressed
                          className="tag-chip tag-chip--btn is-on"
                          onClick={() => toggleTag(d, tg)}
                          title={zh ? '點擊移除' : 'Click to remove'}
                        >
                          <Check size={11} />
                          {tg}
                        </button>
                      ))}
                  </div>
                  <form
                    className="env-tag-editor__custom"
                    onSubmit={(e) => {
                      e.preventDefault();
                      const v = customTagInput.trim();
                      if (v && !userTags.includes(v)) onUpdateEnvTags(d.id, [...userTags, v]);
                      setCustomTagInput('');
                    }}
                  >
                    <input
                      type="text"
                      value={customTagInput}
                      onChange={(e) => setCustomTagInput(e.target.value)}
                      placeholder={zh ? '自訂標籤，例：週五店賽' : 'Custom tag, e.g. Friday Locals'}
                      aria-label={zh ? '自訂環境標籤' : 'Custom environment tag'}
                    />
                    <button type="submit" className="btn btn--secondary btn--xs">
                      {zh ? '新增' : 'Add'}
                    </button>
                  </form>
                </div>
              )}
            </div>
          );
        })}
        {visibleDecks.length === 0 && (
          <p className="muted-text">{zh ? '沒有符合此標籤的牌組' : 'No decks with this tag'}</p>
        )}
      </div>

      <div className="modal-actions">
        <button
          type="button"
          className="btn btn--primary"
          onClick={() => {
            onClose();
            onNewDeck();
          }}
        >
          + {t(locale, 'newDeck')}
        </button>
      </div>
    </NativeDialog>
  );
};

/* ---------- Bulk Edit / Import & Export Dialog ---------- */
export const BulkEditDialog: React.FC<{
  open: boolean;
  onClose: () => void;
  deck: Deck;
  allCards: RiftCard[];
  cardMap: Map<string, RiftCard>;
  locale: Locale;
  onApplyBulkText: (parsed: ReturnType<typeof parseDecklistText>) => void;
}> = ({ open, onClose, deck, allCards, cardMap, locale, onApplyBulkText }) => {
  const [text, setText] = useState('');
  const [copied, setCopied] = useState(false);

  React.useEffect(() => {
    if (open) {
      setText(exportDeckAsText(deck, cardMap));
      setCopied(false);
    }
  }, [open, deck, cardMap]);

  const parsed = useMemo(() => parseDecklistText(text, allCards), [text, allCards]);

  const handleCopy = async () => {
    await navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const handleDownloadJson = () => {
    const blob = new Blob([JSON.stringify(deck, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${deck.name.replace(/[^a-z0-9-_]+/gi, '_')}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <NativeDialog open={open} onClose={onClose} title={t(locale, 'bulkEdit')} maxWidth="760px">
      <div className="bulk-modal">
        <div className="bulk-toolbar">
          <button type="button" className="btn btn--secondary btn--sm" onClick={handleCopy}>
            {copied ? <Check size={14} /> : <Copy size={14} />}
            <span>{copied ? t(locale, 'copied') : t(locale, 'copyText')}</span>
          </button>
          <button type="button" className="btn btn--secondary btn--sm" onClick={handleDownloadJson}>
            <Download size={14} />
            <span>{t(locale, 'downloadJson')}</span>
          </button>
        </div>

        <textarea
          className="bulk-textarea"
          rows={15}
          value={text}
          onChange={(e) => setText(e.target.value)}
          spellCheck={false}
          placeholder={`// Legend\n1 Jinx - Loose Cannon\n\n// Main Deck\n3 Pouty Poro\n...`}
        />

        <div className="bulk-status">
          <span>
            {locale === 'zh-Hant'
              ? `已辨識 ${parsed.matchedCount} 張卡牌`
              : `Parsed ${parsed.matchedCount} cards`}
          </span>
          {parsed.unmatchedLines.length > 0 && (
            <div className="bulk-errors">
              <strong>
                {locale === 'zh-Hant'
                  ? `無法辨識 (${parsed.unmatchedLines.length}):`
                  : `Unmatched (${parsed.unmatchedLines.length}):`}
              </strong>{' '}
              {parsed.unmatchedLines.slice(0, 4).join(' · ')}
            </div>
          )}
        </div>

        <div className="modal-actions">
          <button type="button" className="btn btn--ghost" onClick={onClose}>
            {t(locale, 'cancel')}
          </button>
          <button
            type="button"
            className="btn btn--primary"
            onClick={() => {
              onApplyBulkText(parsed);
              onClose();
            }}
          >
            {t(locale, 'save')}
          </button>
        </div>
      </div>
    </NativeDialog>
  );
};

/* ---------- Export Deck List Dialog ---------- */
export const ExportDeckDialog: React.FC<{
  open: boolean;
  onClose: () => void;
  deck: Deck;
  cardMap: Map<string, RiftCard>;
  locale: Locale;
  onCopied?: (msg: string) => void;
}> = ({ open, onClose, deck, cardMap, locale, onCopied }) => {
  const [format, setFormat] = useState<ExportFormat>('standard');
  const [includeSetId, setIncludeSetId] = useState(false);
  const [includeSideboard, setIncludeSideboard] = useState(true);
  const [includeConsidering, setIncludeConsidering] = useState(false);
  const [includePrimer, setIncludePrimer] = useState(false);
  const [copied, setCopied] = useState(false);

  React.useEffect(() => {
    if (open) setCopied(false);
  }, [open, format, includeSetId, includeSideboard, includeConsidering, includePrimer]);

  const output = useMemo(
    () =>
      formatDeckExport(deck, cardMap, format, {
        includeSetId,
        includeSideboard,
        includeConsidering,
        includePrimer,
      }),
    [deck, cardMap, format, includeSetId, includeSideboard, includeConsidering, includePrimer]
  );

  const fileExtension =
    format === 'json'
      ? 'json'
      : format === 'csv'
        ? 'csv'
        : format === 'markdown'
          ? 'md'
          : 'txt';

  const mimeType =
    format === 'json'
      ? 'application/json'
      : format === 'csv'
        ? 'text/csv;charset=utf-8'
        : format === 'markdown'
          ? 'text/markdown;charset=utf-8'
          : 'text/plain;charset=utf-8';

  const handleCopy = async () => {
    await navigator.clipboard.writeText(output);
    setCopied(true);
    onCopied?.(t(locale, 'copied'));
    setTimeout(() => setCopied(false), 1800);
  };

  const handleDownload = () => {
    const safeName =
      deck.name.trim().replace(/[^a-z0-9\u4e00-\u9fff-_]+/gi, '_') || 'riftbound_deck';
    const blob = new Blob([output], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${safeName}.${fileExtension}`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const formatOptions: { id: ExportFormat; labelKey: string }[] = [
    { id: 'standard', labelKey: 'exportStandard' },
    { id: 'plain', labelKey: 'exportPlain' },
    { id: 'markdown', labelKey: 'exportMarkdown' },
    { id: 'csv', labelKey: 'exportCsv' },
    { id: 'json', labelKey: 'exportJson' },
  ];

  return (
    <NativeDialog
      open={open}
      onClose={onClose}
      title={`${t(locale, 'exportDeckTitle')} — ${deck.name}`}
      maxWidth="760px"
    >
      <div className="export-modal">
        <div className="export-section">
          <span className="export-label">{t(locale, 'exportFormat')}</span>
          <div className="segmented-group export-formats" role="group" aria-label={t(locale, 'exportFormat')}>
            {formatOptions.map((opt) => (
              <button
                key={opt.id}
                type="button"
                className={`seg-btn ${format === opt.id ? 'is-active' : ''}`}
                onClick={() => setFormat(opt.id)}
              >
                {t(locale, opt.labelKey)}
              </button>
            ))}
          </div>
        </div>

        <div className="export-options">
          {(format === 'standard' || format === 'plain' || format === 'markdown') && (
            <label className="chip-toggle">
              <input
                type="checkbox"
                checked={includeSetId}
                onChange={(e) => setIncludeSetId(e.target.checked)}
              />
              <span>{t(locale, 'exportIncludeSet')}</span>
            </label>
          )}
          <label className="chip-toggle">
            <input
              type="checkbox"
              checked={includeSideboard}
              onChange={(e) => setIncludeSideboard(e.target.checked)}
            />
            <span>{t(locale, 'exportIncludeSideboard')}</span>
          </label>
          <label className="chip-toggle">
            <input
              type="checkbox"
              checked={includeConsidering}
              onChange={(e) => setIncludeConsidering(e.target.checked)}
            />
            <span>{t(locale, 'exportIncludeConsidering')}</span>
          </label>
          {(format === 'markdown' || format === 'json') && (
            <label className="chip-toggle">
              <input
                type="checkbox"
                checked={includePrimer}
                onChange={(e) => setIncludePrimer(e.target.checked)}
              />
              <span>{t(locale, 'exportIncludePrimer')}</span>
            </label>
          )}
        </div>

        <textarea
          className="bulk-textarea export-preview"
          rows={15}
          readOnly
          value={output}
          spellCheck={false}
          aria-label={t(locale, 'exportDeckTitle')}
          onFocus={(e) => e.target.select()}
        />

        <div className="modal-actions export-actions">
          <button type="button" className="btn btn--ghost" onClick={onClose}>
            {t(locale, 'close')}
          </button>
          <button type="button" className="btn btn--secondary" onClick={handleDownload}>
            <Download size={15} />
            <span>
              {t(locale, 'downloadFile')} (.{fileExtension})
            </span>
          </button>
          <button type="button" className="btn btn--primary" onClick={handleCopy}>
            {copied ? <Check size={15} /> : <Copy size={15} />}
            <span>{copied ? t(locale, 'copied') : t(locale, 'copyText')}</span>
          </button>
        </div>
      </div>
    </NativeDialog>
  );
};

/* ---------- Card Browser / Zone Picker Dialog ---------- */
export const CardBrowserDialog: React.FC<{
  open: boolean;
  onClose: () => void;
  allCards: RiftCard[];
  allowedDomains: Domain[];
  legendTags: string[];
  initialFilterType: CardType | 'All' | 'Champion';
  targetZone: DeckZone;
  locale: Locale;
  onAddCard: (card: RiftCard, zone: DeckZone) => void;
  onHoverCard: (card: RiftCard) => void;
}> = ({
  open,
  onClose,
  allCards,
  allowedDomains,
  legendTags,
  initialFilterType,
  targetZone,
  locale,
  onAddCard,
  onHoverCard,
}) => {
  const [query, setQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState<string>(initialFilterType);
  const [domainFilter, setDomainFilter] = useState<Domain | 'All' | 'Deck'>('All');

  React.useEffect(() => {
    if (open) {
      setTypeFilter(initialFilterType);
      setQuery('');
      setDomainFilter(
        allowedDomains.length > 0 &&
          initialFilterType !== 'Legend' &&
          initialFilterType !== 'Battlefield'
          ? 'Deck'
          : 'All'
      );
    }
  }, [open, initialFilterType, allowedDomains.length]);

  const pool = useMemo(() => deduplicateCanonicalCards(allCards), [allCards]);

  const filtered = useMemo(() => {
    let list = pool.filter((c) => {
      if (c.supertype === 'Token') return false;
      if (typeFilter === 'Champion') {
        if (c.type !== 'Unit' || c.supertype !== 'Champion') return false;
      } else if (typeFilter !== 'All') {
        if (c.type !== typeFilter) return false;
      }

      if (domainFilter === 'Deck' && allowedDomains.length > 0) {
        if (!cardMatchesDomains(c, allowedDomains)) return false;
      } else if (domainFilter !== 'All' && domainFilter !== 'Deck') {
        if (!c.domains.includes(domainFilter)) return false;
      }

      return matchesSearchQuery(c, query, { hideTokens: true });
    });

    // Prioritize matching Legend tags when picking Chosen Champion
    if (typeFilter === 'Champion' && legendTags.length > 0) {
      list = [...list].sort((a, b) => {
        const am = a.tags.some((t) => legendTags.includes(t)) ? 0 : 1;
        const bm = b.tags.some((t) => legendTags.includes(t)) ? 0 : 1;
        if (am !== bm) return am - bm;
        return a.name.localeCompare(b.name);
      });
    } else if (query.trim()) {
      list = rankCardResults(list, query);
    }

    return list.slice(0, 80);
  }, [pool, typeFilter, domainFilter, allowedDomains, query, legendTags]);

  const title =
    targetZone === 'legend'
      ? t(locale, 'pickLegendBtn')
      : targetZone === 'champion'
        ? t(locale, 'pickChampionBtn')
        : targetZone === 'battlefield'
          ? t(locale, 'pickBattlefieldBtn')
          : t(locale, 'browseCards');

  return (
    <NativeDialog open={open} onClose={onClose} title={title} maxWidth="960px">
      <div className="browser-modal">
        <div className="browser-filters">
          <div className="quick-add-input-box">
            <Search size={15} className="quick-add-icon" />
            <input
              type="search"
              className="quick-add-input"
              value={query}
              autoFocus
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t(locale, 'searchPlaceholder')}
            />
          </div>

          <select value={typeFilter} onChange={(e) => setTypeFilter(e.target.value)}>
            <option value="All">All Types</option>
            <option value="Legend">Legend</option>
            <option value="Champion">Champion Unit</option>
            <option value="Unit">Unit</option>
            <option value="Spell">Spell</option>
            <option value="Gear">Gear</option>
            <option value="Rune">Rune</option>
            <option value="Battlefield">Battlefield</option>
          </select>

          <select
            value={domainFilter}
            onChange={(e) => setDomainFilter(e.target.value as Domain | 'All' | 'Deck')}
          >
            <option value="All">All Domains</option>
            {allowedDomains.length > 0 && (
              <option value="Deck">Deck Domains ({allowedDomains.join('/')})</option>
            )}
            <option value="Fury">Fury</option>
            <option value="Calm">Calm</option>
            <option value="Mind">Mind</option>
            <option value="Body">Body</option>
            <option value="Chaos">Chaos</option>
            <option value="Order">Order</option>
            <option value="Colorless">Colorless</option>
          </select>
        </div>

        <div className="browser-grid">
          {filtered.map((card) => {
            const matchedChamp =
              typeFilter === 'Champion' &&
              legendTags.length > 0 &&
              card.tags.some((tg) => legendTags.includes(tg));

            return (
              <div
                key={card.id}
                className={`browser-card ${matchedChamp ? 'is-recommended' : ''}`}
                onMouseEnter={() => onHoverCard(card)}
              >
                <div className="browser-card__img-wrap">
                  {card.imageUrl && (
                    <img src={card.imageUrl} alt={card.name} loading="lazy" />
                  )}
                  {matchedChamp && <span className="recommended-badge">Match</span>}
                </div>
                <div className="browser-card__footer">
                  <div className="browser-card__name" title={card.name}>
                    {card.name}
                  </div>
                  <div className="browser-card__meta">
                    <div className="browser-card__doms">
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
                  <button
                    type="button"
                    className="btn btn--primary btn--xs browser-card__add"
                    onClick={() => {
                      const z: DeckZone =
                        card.type === 'Legend'
                          ? 'legend'
                          : card.type === 'Rune'
                            ? 'rune'
                            : card.type === 'Battlefield'
                              ? 'battlefield'
                              : targetZone;
                      onAddCard(card, z);
                      if (z === 'legend' || z === 'champion') {
                        onClose();
                      }
                    }}
                  >
                    {targetZone === 'legend'
                      ? t(locale, 'setLegend')
                      : targetZone === 'champion'
                        ? t(locale, 'setChampion')
                        : `+ Add`}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </NativeDialog>
  );
};

/* ---------- Syntax Help Dialog ---------- */
export const SyntaxHelpDialog: React.FC<{
  open: boolean;
  onClose: () => void;
  locale: Locale;
}> = ({ open, onClose, locale }) => {
  const rows = [
    ['t:unit / t:spell / t:gear', locale === 'zh-Hant' ? '依類型搜尋 (unit, spell, gear, legend, rune, battlefield)' : 'Filter by card type'],
    ['st:champion / st:signature', locale === 'zh-Hant' ? '搜尋英雄或專屬法術' : 'Filter by supertype'],
    ['d:fury / d:chaos / d:calm', locale === 'zh-Hant' ? '依領域顏色搜尋 (fury, calm, mind, body, chaos, order)' : 'Filter by domain'],
    ['e<=3 / e=2 / e>=5', locale === 'zh-Hant' ? '依能量費用比較篩選' : 'Filter by energy cost'],
    ['m>=4 / p>0', locale === 'zh-Hant' ? '依戰力 (Might) 或 Power 費用篩選' : 'Filter by might or power cost'],
    ['s:ogn / s:sfd / s:unl', locale === 'zh-Hant' ? '依系列代碼篩選 (OGN, SFD, UNL, VEN...)' : 'Filter by set code'],
    ['o:hidden / o:"when you conquer"', locale === 'zh-Hant' ? '搜尋規則文字或關鍵字' : 'Search rules text'],
    ['-t:spell / -d:order', locale === 'zh-Hant' ? '加上負號排除條件' : 'Negate any filter with -'],
  ];

  return (
    <NativeDialog open={open} onClose={onClose} title={t(locale, 'syntaxHelp')} maxWidth="600px">
      <table className="syntax-table">
        <tbody>
          {rows.map(([ex, desc]) => (
            <tr key={ex}>
              <td>
                <code>{ex}</code>
              </td>
              <td>{desc}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </NativeDialog>
  );
};

/* ---------- Tag Editor Dialog ---------- */
export const TagEditorDialog: React.FC<{
  open: boolean;
  onClose: () => void;
  initialTag: string;
  cardName: string;
  locale: Locale;
  onSaveTag: (nextTag: string) => void;
}> = ({ open, onClose, initialTag, cardName, locale, onSaveTag }) => {
  const [tag, setTag] = useState(initialTag);
  const presets = ['Early Threat', 'Removal', 'Draw', 'Ramp', 'Finisher', 'Combat Trick', 'Engine', 'Protection'];

  React.useEffect(() => {
    if (open) setTag(initialTag);
  }, [open, initialTag]);

  return (
    <NativeDialog open={open} onClose={onClose} title={`${t(locale, 'editTag')} — ${cardName}`} maxWidth="460px">
      <form
        className="modal-form"
        onSubmit={(e) => {
          e.preventDefault();
          onSaveTag(tag.trim());
          onClose();
        }}
      >
        <input
          type="text"
          value={tag}
          autoFocus
          onChange={(e) => setTag(e.target.value)}
          placeholder="e.g. Removal, Wincon, Draw..."
        />
        <div className="preset-tags">
          {presets.map((p) => (
            <button
              key={p}
              type="button"
              className="tag-chip tag-chip--btn"
              onClick={() => setTag(p)}
            >
              {p}
            </button>
          ))}
        </div>
        <div className="modal-actions">
          <button
            type="button"
            className="btn btn--ghost"
            onClick={() => {
              onSaveTag('');
              onClose();
            }}
          >
            Clear
          </button>
          <button type="submit" className="btn btn--primary">
            {t(locale, 'save')}
          </button>
        </div>
      </form>
    </NativeDialog>
  );
};

/* ---------- Card Preview Modal (Tablet / Mobile / Zoom) ---------- */
export const CardPreviewDialog: React.FC<{
  open: boolean;
  onClose: () => void;
  card: RiftCard | null;
  allCards: RiftCard[];
  locale: Locale;
  activeZone?: DeckZone;
  qtyInZone?: number;
  customTag?: string;
  onSwapPrinting?: (newCardId: string) => void;
  onAdjustQty?: (delta: number) => void;
  onMoveZone?: (toZone: 'main' | 'sideboard' | 'considering') => void;
  onEditTag?: () => void;
  onQuickAdd?: (card: RiftCard, zone: DeckZone) => void;
}> = ({
  open,
  onClose,
  card,
  allCards,
  locale,
  activeZone,
  qtyInZone,
  customTag,
  onSwapPrinting,
  onAdjustQty,
  onMoveZone,
  onEditTag,
  onQuickAdd,
}) => {
  return (
    <NativeDialog
      open={open && Boolean(card)}
      onClose={onClose}
      title={card?.name ?? ''}
      maxWidth="440px"
    >
      <CardPreviewPane
        card={card}
        allCards={allCards}
        locale={locale}
        activeZone={activeZone}
        qtyInZone={qtyInZone}
        customTag={customTag}
        onSwapPrinting={onSwapPrinting}
        onAdjustQty={onAdjustQty}
        onMoveZone={onMoveZone}
        onEditTag={onEditTag}
        onQuickAdd={onQuickAdd}
        inModal
      />
    </NativeDialog>
  );
};
