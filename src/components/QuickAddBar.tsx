import React, { useMemo, useRef, useState } from 'react';
import { HelpCircle, Search, X } from 'lucide-react';
import { DeckZone, Domain, Locale, RiftCard } from '../types/riftbound';
import { deduplicateCanonicalCards } from '../utils/rules';
import { matchesSearchQuery, rankCardResults } from '../utils/searchParser';
import { t } from '../utils/i18n';
import { CostBadges, DomainPip } from './DomainBadge';

interface QuickAddBarProps {
  allCards: RiftCard[];
  allowedDomains: Domain[];
  locale: Locale;
  onAddCard: (card: RiftCard, zone: DeckZone) => void;
  onHoverCard: (card: RiftCard) => void;
  onOpenSyntaxHelp: () => void;
}

export const QuickAddBar: React.FC<QuickAddBarProps> = ({
  allCards,
  allowedDomains,
  locale,
  onAddCard,
  onHoverCard,
  onOpenSyntaxHelp,
}) => {
  const [query, setQuery] = useState('');
  const [onlyLegalDomain, setOnlyLegalDomain] = useState(true);
  const [collapseAltArts, setCollapseAltArts] = useState(true);
  const [isOpen, setIsOpen] = useState(false);
  const [activeIdx, setActiveIdx] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  const canonicalPool = useMemo(
    () => (collapseAltArts ? deduplicateCanonicalCards(allCards) : allCards),
    [allCards, collapseAltArts]
  );

  const results = useMemo(() => {
    if (!query.trim()) return [];
    const filtered = canonicalPool.filter((c) =>
      matchesSearchQuery(c, query, {
        allowedDomains,
        onlyLegalDomains: onlyLegalDomain && allowedDomains.length > 0,
        hideTokens: true,
      })
    );
    return rankCardResults(filtered, query).slice(0, 14);
  }, [canonicalPool, query, allowedDomains, onlyLegalDomain]);

  const getDefaultZone = (card: RiftCard, shiftKey = false): DeckZone => {
    if (card.type === 'Legend') return 'legend';
    if (card.type === 'Rune') return 'rune';
    if (card.type === 'Battlefield') return 'battlefield';
    if (shiftKey) return 'sideboard';
    return 'main';
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (!isOpen || results.length === 0) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      const next = (activeIdx + 1) % results.length;
      setActiveIdx(next);
      onHoverCard(results[next]);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      const prev = (activeIdx - 1 + results.length) % results.length;
      setActiveIdx(prev);
      onHoverCard(results[prev]);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const chosen = results[activeIdx] ?? results[0];
      if (chosen) {
        onAddCard(chosen, getDefaultZone(chosen, e.shiftKey));
        setQuery('');
        setIsOpen(false);
      }
    } else if (e.key === 'Escape') {
      setIsOpen(false);
    }
  };

  return (
    <div className="quick-add-wrap">
      <div className="quick-add-bar">
        <div className="quick-add-input-box">
          <Search size={16} className="quick-add-icon" aria-hidden="true" />
          <input
            ref={inputRef}
            type="search"
            className="quick-add-input"
            value={query}
            placeholder={t(locale, 'quickAddPlaceholder')}
            aria-label={t(locale, 'quickAddPlaceholder')}
            onFocus={() => setIsOpen(true)}
            onBlur={() => {
              // Small delay so button clicks inside dropdown register before close
              setTimeout(() => setIsOpen(false), 160);
            }}
            onChange={(e) => {
              setQuery(e.target.value);
              setActiveIdx(0);
              setIsOpen(true);
            }}
            onKeyDown={handleKeyDown}
          />
          {query && (
            <button
              type="button"
              className="btn-icon"
              aria-label="Clear search"
              onClick={() => {
                setQuery('');
                inputRef.current?.focus();
              }}
            >
              <X size={14} />
            </button>
          )}
        </div>

        <div className="quick-add-toggles">
          {allowedDomains.length > 0 && (
            <label className="chip-toggle">
              <input
                type="checkbox"
                checked={onlyLegalDomain}
                onChange={(e) => setOnlyLegalDomain(e.target.checked)}
              />
              <span>{t(locale, 'onlyLegalDomain')}</span>
            </label>
          )}
          <label className="chip-toggle">
            <input
              type="checkbox"
              checked={collapseAltArts}
              onChange={(e) => setCollapseAltArts(e.target.checked)}
            />
            <span>{t(locale, 'hideAltArts')}</span>
          </label>
          <button
            type="button"
            className="btn btn--ghost btn--xs"
            onClick={onOpenSyntaxHelp}
            title={t(locale, 'syntaxHelp')}
          >
            <HelpCircle size={14} />
            <span>{t(locale, 'syntaxHelp')}</span>
          </button>
        </div>
      </div>

      {isOpen && query.trim().length > 0 && (
        <div className="quick-add-dropdown" role="listbox" aria-label="Card search results">
          {results.length === 0 ? (
            <div className="quick-add-empty">
              {locale === 'zh-Hant'
                ? '找不到符合條件的卡牌 — 試著取消「僅顯示符合領域」或檢查搜尋語法。'
                : 'No matching cards found — try disabling Domain Filter or adjusting syntax.'}
            </div>
          ) : (
            results.map((card, idx) => (
              <div
                key={card.id}
                role="option"
                aria-selected={idx === activeIdx}
                className={`quick-add-row ${idx === activeIdx ? 'is-active' : ''}`}
                onMouseEnter={() => {
                  setActiveIdx(idx);
                  onHoverCard(card);
                }}
              >
                <div className="quick-add-row__info">
                  <div className="quick-add-row__domains">
                    {card.domains.map((d) => (
                      <DomainPip key={d} domain={d} size="sm" locale={locale} />
                    ))}
                  </div>
                  <span className="quick-add-row__name">{card.name}</span>
                  <span className="quick-add-row__type">
                    {card.supertype ? `${card.supertype} ` : ''}
                    {card.type}
                  </span>
                  <span className="quick-add-row__set">{card.setId}</span>
                </div>

                <div className="quick-add-row__right">
                  <CostBadges
                    energy={card.energy}
                    power={card.power}
                    might={card.might}
                    compact
                  />
                  <div className="quick-add-row__actions">
                    {card.type === 'Legend' ? (
                      <button
                        type="button"
                        className="btn btn--primary btn--xs"
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={() => onAddCard(card, 'legend')}
                      >
                        {t(locale, 'setLegend')}
                      </button>
                    ) : card.type === 'Rune' ? (
                      <button
                        type="button"
                        className="btn btn--primary btn--xs"
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={() => onAddCard(card, 'rune')}
                      >
                        {t(locale, 'addRune')}
                      </button>
                    ) : card.type === 'Battlefield' ? (
                      <button
                        type="button"
                        className="btn btn--primary btn--xs"
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={() => onAddCard(card, 'battlefield')}
                      >
                        {t(locale, 'addBattlefield')}
                      </button>
                    ) : (
                      <>
                        {card.supertype === 'Champion' && (
                          <button
                            type="button"
                            className="btn btn--accent btn--xs"
                            onMouseDown={(e) => e.preventDefault()}
                            onClick={() => onAddCard(card, 'champion')}
                          >
                            {t(locale, 'setChampion')}
                          </button>
                        )}
                        <button
                          type="button"
                          className="btn btn--primary btn--xs"
                          onMouseDown={(e) => e.preventDefault()}
                          onClick={() => onAddCard(card, 'main')}
                        >
                          {t(locale, 'addMain')}
                        </button>
                        <button
                          type="button"
                          className="btn btn--ghost btn--xs"
                          onMouseDown={(e) => e.preventDefault()}
                          onClick={() => onAddCard(card, 'sideboard')}
                        >
                          {t(locale, 'addSide')}
                        </button>
                        <button
                          type="button"
                          className="btn btn--ghost btn--xs"
                          onMouseDown={(e) => e.preventDefault()}
                          onClick={() => onAddCard(card, 'considering')}
                        >
                          {t(locale, 'addConsider')}
                        </button>
                      </>
                    )}
                  </div>
                </div>
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );
};
