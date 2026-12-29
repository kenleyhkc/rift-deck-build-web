import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  Check,
  Clock,
  CopyPlus,
  Download,
  FolderOpen,
  Layers,
  LogIn,
  Plus,
  Search,
  Sparkles,
  Tag as TagIcon,
  Trash2,
} from 'lucide-react';
import { Deck, Locale, RiftCard } from '../types/riftbound';
import { AuthUser } from '../utils/auth';
import { getDeckDomainIdentity, validateDeck } from '../utils/rules';
import {
  analyzeDeckEnvironment,
  ENV_TAG_PRESETS,
  getPresetLabel,
} from '../utils/deckEnvironment';
import { t } from '../utils/i18n';
import { DomainPip } from './DomainBadge';

export function isSampleDeck(deck: Deck): boolean {
  return deck.id.startsWith('sample-');
}

type DeckScope = 'created' | 'all' | 'samples';
type DeckSort = 'updated' | 'created' | 'name';

interface MyDecksViewProps {
  decks: Deck[];
  activeDeckId: string;
  cardMap: Map<string, RiftCard>;
  locale: Locale;
  currentUser: AuthUser | null;
  onOpenAuth: () => void;
  onOpenDeck: (id: string) => void;
  onExportDeck: (id: string) => void;
  onDuplicateDeck: (id: string) => void;
  onDeleteDeck: (id: string) => void;
  onNewDeck: () => void;
  onBackToBuilder: () => void;
  onUpdateEnvTags: (id: string, tags: string[]) => void;
}

function formatDate(iso: string, locale: Locale): string {
  try {
    const d = new Date(iso);
    return new Intl.DateTimeFormat(locale === 'zh-Hant' ? 'zh-Hant' : 'en-US', {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(d);
  } catch {
    return '';
  }
}

export const MyDecksView: React.FC<MyDecksViewProps> = ({
  decks,
  activeDeckId,
  cardMap,
  locale,
  currentUser,
  onOpenAuth,
  onOpenDeck,
  onExportDeck,
  onDuplicateDeck,
  onDeleteDeck,
  onNewDeck,
  onBackToBuilder,
  onUpdateEnvTags,
}) => {
  const zh = locale === 'zh-Hant';
  const createdDecks = useMemo(() => decks.filter((d) => !isSampleDeck(d)), [decks]);
  const sampleDecks = useMemo(() => decks.filter((d) => isSampleDeck(d)), [decks]);

  const [scope, setScope] = useState<DeckScope>('created');
  const [searchQuery, setSearchQuery] = useState('');
  const [sortBy, setSortBy] = useState<DeckSort>('updated');
  const [tagFilter, setTagFilter] = useState<string | null>(null);
  const [editingTagsFor, setEditingTagsFor] = useState<string | null>(null);
  const [customTagInput, setCustomTagInput] = useState('');

  const scopedDecks = useMemo(() => {
    if (scope === 'created') return createdDecks;
    if (scope === 'samples') return sampleDecks;
    return decks;
  }, [scope, createdDecks, sampleDecks, decks]);

  const allUserTags = useMemo(() => {
    const s = new Set<string>();
    for (const d of scopedDecks) {
      for (const tg of d.envTags ?? []) s.add(tg);
    }
    return Array.from(s);
  }, [scopedDecks]);

  const visibleDecks = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const filtered = scopedDecks.filter((d) => {
      if (tagFilter && !(d.envTags ?? []).includes(tagFilter)) return false;
      if (!q) return true;
      const legName = (d.legendId ? cardMap.get(d.legendId)?.name : '') ?? '';
      const champName = (d.championId ? cardMap.get(d.championId)?.name : '') ?? '';
      const tagText = (d.envTags ?? []).map((tg) => getPresetLabel(tg, locale)).join(' ');
      return (
        d.name.toLowerCase().includes(q) ||
        legName.toLowerCase().includes(q) ||
        champName.toLowerCase().includes(q) ||
        d.format.toLowerCase().includes(q) ||
        tagText.toLowerCase().includes(q)
      );
    });

    return [...filtered].sort((a, b) => {
      if (sortBy === 'name') return a.name.localeCompare(b.name);
      if (sortBy === 'created') return b.createdAt.localeCompare(a.createdAt);
      return b.updatedAt.localeCompare(a.updatedAt);
    });
  }, [scopedDecks, tagFilter, searchQuery, sortBy, cardMap, locale]);

  const toggleTag = (deck: Deck, tag: string) => {
    const curr = deck.envTags ?? [];
    onUpdateEnvTags(
      deck.id,
      curr.includes(tag) ? curr.filter((x) => x !== tag) : [...curr, tag]
    );
  };

  return (
    <main className="my-decks-page">
      <div className="my-decks-page__inner">
        <header className="my-decks-header">
          <div className="my-decks-header__left">
            <h1 className="my-decks-header__title">
              <FolderOpen size={22} />
              <span>{t(locale, 'myDecks')}</span>
            </h1>
            <p className="my-decks-header__sub">
              {currentUser
                ? `${currentUser.displayName} (@${currentUser.username}) · ${t(locale, 'myDecksSubtitle')}`
                : t(locale, 'myDecksSubtitle')}
            </p>
          </div>
          <div className="my-decks-header__actions">
            {decks.length > 0 && (
              <button
                type="button"
                className="btn btn--secondary btn--sm"
                onClick={onBackToBuilder}
              >
                <ArrowLeft size={15} />
                <span>{t(locale, 'myDecksBackToBuilder')}</span>
              </button>
            )}
            <button
              type="button"
              className="btn btn--primary btn--sm"
              onClick={onNewDeck}
            >
              <Plus size={15} />
              <span>{t(locale, 'newDeck')}</span>
            </button>
          </div>
        </header>

        {!currentUser && (
          <div className="my-decks-guest-banner">
            <span>{t(locale, 'authGuestBanner')}</span>
            <button
              type="button"
              className="btn btn--secondary btn--xs"
              onClick={onOpenAuth}
            >
              <LogIn size={13} />
              <span>{t(locale, 'authLoginRegister')}</span>
            </button>
          </div>
        )}

        {/* Scope Tabs */}
        <div className="my-decks-tabs" role="tablist" aria-label={t(locale, 'myDecks')}>
          <button
            type="button"
            role="tab"
            aria-selected={scope === 'created'}
            className={`my-decks-tab ${scope === 'created' ? 'is-active' : ''}`}
            onClick={() => {
              setScope('created');
              setTagFilter(null);
            }}
          >
            <span>{t(locale, 'myDecksTabCreated')}</span>
            <span className="my-decks-tab__count">{createdDecks.length}</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={scope === 'all'}
            className={`my-decks-tab ${scope === 'all' ? 'is-active' : ''}`}
            onClick={() => {
              setScope('all');
              setTagFilter(null);
            }}
          >
            <span>{t(locale, 'myDecksTabAll')}</span>
            <span className="my-decks-tab__count">{decks.length}</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={scope === 'samples'}
            className={`my-decks-tab ${scope === 'samples' ? 'is-active' : ''}`}
            onClick={() => {
              setScope('samples');
              setTagFilter(null);
            }}
          >
            <span>{t(locale, 'myDecksTabSamples')}</span>
            <span className="my-decks-tab__count">{sampleDecks.length}</span>
          </button>
        </div>

        {/* Search & Sort Toolbar */}
        {scopedDecks.length > 0 && (
          <div className="my-decks-toolbar">
            <div className="my-decks-search">
              <Search size={15} className="my-decks-search__icon" />
              <input
                type="search"
                className="my-decks-search__input"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={t(locale, 'myDecksSearchPlaceholder')}
                aria-label={t(locale, 'myDecksSearchPlaceholder')}
              />
            </div>

            <div className="my-decks-sort">
              <label htmlFor="my-decks-sort-select" className="muted-text">
                {t(locale, 'sortBy')}:
              </label>
              <select
                id="my-decks-sort-select"
                className="format-select"
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as DeckSort)}
              >
                <option value="updated">{t(locale, 'myDecksSortUpdated')}</option>
                <option value="created">{t(locale, 'myDecksSortCreated')}</option>
                <option value="name">{t(locale, 'myDecksSortName')}</option>
              </select>
            </div>
          </div>
        )}

        {/* Environment Tag Filter Pills */}
        {allUserTags.length > 0 && (
          <div
            className="env-filter-bar"
            role="group"
            aria-label={zh ? '依環境標籤篩選' : 'Filter by environment tag'}
          >
            <span className="muted-text">{zh ? '標籤篩選：' : 'Tag filter:'}</span>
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

        {/* Empty State for Created by Me */}
        {scope === 'created' && createdDecks.length === 0 ? (
          <section className="my-decks-empty">
            <div className="my-decks-empty__icon">
              <Layers size={36} />
            </div>
            <h2 className="my-decks-empty__title">{t(locale, 'myDecksEmptyTitle')}</h2>
            <p className="my-decks-empty__desc">{t(locale, 'myDecksEmptyDesc')}</p>
            <div className="my-decks-empty__actions">
              <button
                type="button"
                className="btn btn--primary"
                onClick={onNewDeck}
              >
                <Plus size={16} />
                <span>{t(locale, 'myDecksCreateFirst')}</span>
              </button>
              {sampleDecks.length > 0 && (
                <button
                  type="button"
                  className="btn btn--secondary"
                  onClick={() => setScope('samples')}
                >
                  <span>{t(locale, 'myDecksViewSamples')}</span>
                </button>
              )}
            </div>
          </section>
        ) : visibleDecks.length === 0 ? (
          <section className="my-decks-empty my-decks-empty--compact">
            <p className="muted-text">{t(locale, 'myDecksNoMatches')}</p>
          </section>
        ) : (
          <section className="my-decks-grid">
            {visibleDecks.map((d) => {
              const leg = d.legendId ? cardMap.get(d.legendId) : undefined;
              const champ = d.championId ? cardMap.get(d.championId) : undefined;
              const coverCard = leg ?? champ;
              const doms = getDeckDomainIdentity(d, cardMap);
              const rep = validateDeck(d, cardMap, locale);
              const isCurrent = d.id === activeDeckId;
              const isSample = isSampleDeck(d);
              const autoTags = analyzeDeckEnvironment(d, cardMap, locale);
              const userTags = d.envTags ?? [];
              const isEditing = editingTagsFor === d.id;

              return (
                <article
                  key={d.id}
                  className={`deck-card ${isCurrent ? 'is-current' : ''}`}
                >
                  <button
                    type="button"
                    className="deck-card__body"
                    onClick={() => onOpenDeck(d.id)}
                  >
                    <div className="deck-card__cover">
                      {coverCard?.imageUrl ? (
                        <img
                          src={coverCard.imageUrl}
                          alt={coverCard.name}
                          className="deck-card__cover-img"
                          loading="lazy"
                        />
                      ) : (
                        <div className="deck-card__cover-placeholder">
                          <Layers size={28} />
                        </div>
                      )}
                      <div className="deck-card__cover-badges">
                        <span className="deck-card__format">{d.format}</span>
                        <div className="deck-card__status-badges">
                          {isSample && (
                            <span className="deck-card__badge deck-card__badge--sample">
                              {t(locale, 'myDecksSampleBadge')}
                            </span>
                          )}
                          {isCurrent && (
                            <span className="deck-card__badge deck-card__badge--active">
                              {t(locale, 'myDecksCurrentBadge')}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="deck-card__content">
                      <div className="deck-card__title-row">
                        <h3 className="deck-card__title">
                          {d.name || t(locale, 'deckTitlePlaceholder')}
                        </h3>
                        <span
                          className={`legality-pill ${rep.isLegal ? 'is-legal' : 'is-warn'}`}
                        >
                          {rep.isLegal ? t(locale, 'legal') : `${rep.totalDeckCards}/40`}
                        </span>
                      </div>

                      <div className="deck-card__meta">
                        <span className="deck-card__legend">
                          {leg ? leg.name : zh ? '未選擇 Legend' : 'No Legend'}
                        </span>
                        <span className="deck-card__doms">
                          {doms.map((dm) => (
                            <DomainPip key={dm} domain={dm} size="sm" locale={locale} />
                          ))}
                        </span>
                      </div>

                      <div className="deck-card__counts">
                        <span>
                          {zh ? '主牌' : 'Main'} <strong>{rep.totalDeckCards}</strong>/40
                        </span>
                        <span>·</span>
                        <span>
                          {zh ? '符文' : 'Runes'} <strong>{rep.runeCount}</strong>/12
                        </span>
                        <span>·</span>
                        <span>
                          {zh ? '戰場' : 'BF'} <strong>{rep.battlefieldCount}</strong>/3
                        </span>
                        {rep.sideboardCount > 0 && (
                          <>
                            <span>·</span>
                            <span>
                              {zh ? '備牌' : 'Side'} <strong>{rep.sideboardCount}</strong>
                            </span>
                          </>
                        )}
                      </div>

                      {(autoTags.length > 0 || userTags.length > 0) && (
                        <div className="env-tag-row">
                          {autoTags.map((tg) => (
                            <span
                              key={tg.id}
                              className={`env-tag env-tag--${tg.tone}`}
                              title={tg.hint}
                            >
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
                      )}
                    </div>
                  </button>

                  <div className="deck-card__footer">
                    <span className="deck-card__time" title={d.updatedAt}>
                      <Clock size={12} />
                      <span>
                        {t(locale, 'myDecksUpdatedAt')} {formatDate(d.updatedAt, locale)}
                      </span>
                    </span>
                    <div className="deck-card__actions">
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
                        <TagIcon size={14} />
                      </button>
                      <button
                        type="button"
                        className="btn-icon"
                        title={t(locale, 'exportDeck')}
                        onClick={() => onExportDeck(d.id)}
                      >
                        <Download size={14} />
                      </button>
                      <button
                        type="button"
                        className="btn-icon"
                        title={t(locale, 'duplicateDeck')}
                        onClick={() => onDuplicateDeck(d.id)}
                      >
                        <CopyPlus size={14} />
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
                          <Trash2 size={14} />
                        </button>
                      )}
                    </div>
                  </div>

                  {isEditing && (
                    <div className="env-tag-editor deck-card__tag-editor">
                      <div className="env-tag-editor__label">
                        {zh
                          ? '選擇這副牌適合的環境：'
                          : 'Which environments does this deck suit?'}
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
                          if (v && !userTags.includes(v)) {
                            onUpdateEnvTags(d.id, [...userTags, v]);
                          }
                          setCustomTagInput('');
                        }}
                      >
                        <input
                          type="text"
                          value={customTagInput}
                          onChange={(e) => setCustomTagInput(e.target.value)}
                          placeholder={
                            zh ? '自訂標籤，例：週五店賽' : 'Custom tag, e.g. Friday Locals'
                          }
                          aria-label={zh ? '自訂環境標籤' : 'Custom environment tag'}
                        />
                        <button type="submit" className="btn btn--secondary btn--xs">
                          {zh ? '新增' : 'Add'}
                        </button>
                      </form>
                    </div>
                  )}
                </article>
              );
            })}
          </section>
        )}
      </div>
    </main>
  );
};
