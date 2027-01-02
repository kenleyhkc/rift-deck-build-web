import React from 'react';
import { RefreshCw, Tag, Plus, Minus, Sparkles, Maximize2, ArrowRightLeft } from 'lucide-react';
import { DeckZone, Locale, RiftCard } from '../types/riftbound';
import { getPrintingsForCard } from '../utils/rules';
import { t } from '../utils/i18n';
import { CostBadges, DomainPip, RiftRulesText } from './DomainBadge';

interface CardPreviewPaneProps {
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
  onExpandPreview?: () => void;
  inModal?: boolean;
}

export const CardPreviewPane: React.FC<CardPreviewPaneProps> = ({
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
  onExpandPreview,
  inModal = false,
}) => {
  if (!card) {
    return (
      <aside className="preview-pane preview-pane--empty" aria-label="Card preview">
        <div className="preview-placeholder">
          <div className="preview-placeholder__art">
            <Sparkles size={28} strokeWidth={1.5} />
          </div>
          <p className="preview-placeholder__hint">{t(locale, 'hoverHint')}</p>
        </div>
      </aside>
    );
  }

  const printings = getPrintingsForCard(card, allCards);
  const isLandscape = card.orientation === 'landscape';

  return (
    <aside
      className={`preview-pane ${inModal ? 'preview-pane--modal' : ''}`}
      aria-label={`Preview: ${card.name}`}
    >
      <div
        className={`preview-card-frame ${isLandscape ? 'preview-card-frame--landscape' : ''} ${
          onExpandPreview && !inModal ? 'preview-card-frame--clickable' : ''
        }`}
        onClick={() => {
          if (onExpandPreview && !inModal) onExpandPreview();
        }}
      >
        {card.imageUrl ? (
          <img
            key={card.id}
            src={card.imageUrl}
            alt={card.name}
            className="preview-card-img"
            loading="eager"
          />
        ) : (
          <div className="preview-card-fallback">
            <span>{card.name}</span>
          </div>
        )}
        {onExpandPreview && !inModal && (
          <button
            type="button"
            className="preview-zoom-btn"
            aria-label={locale === 'zh-Hant' ? '放大預覽卡牌' : 'Expand card preview'}
            onClick={(e) => {
              e.stopPropagation();
              onExpandPreview();
            }}
          >
            <Maximize2 size={14} />
          </button>
        )}
      </div>

      <div className="preview-meta">
        <div className="preview-meta__head">
          <h3 className="preview-meta__title">{card.name}</h3>
          <CostBadges energy={card.energy} power={card.power} might={card.might} />
        </div>

        <div className="preview-meta__sub">
          <span className="type-badge">
            {card.supertype ? `${card.supertype} ` : ''}
            {card.type}
          </span>
          <span className="set-badge">
            {card.setId} #{card.collectorNumber ?? '?'}
          </span>
          {card.rarity && <span className="rarity-badge">{card.rarity}</span>}
        </div>

        <div className="preview-meta__domains">
          {card.domains.map((d) => (
            <DomainPip key={d} domain={d} size="md" showLabel locale={locale} />
          ))}
        </div>

        <div className="preview-meta__text">
          <RiftRulesText text={card.text} />
        </div>

        {card.artist && (
          <div className="preview-meta__artist">Illus. {card.artist}</div>
        )}

        {(qtyInZone !== undefined || onQuickAdd) && (
          <div className="preview-actions">
            {qtyInZone !== undefined && onAdjustQty && activeZone && activeZone !== 'legend' && activeZone !== 'champion' && (
              <div className="qty-pill-group">
                <button
                  type="button"
                  className="btn-icon"
                  onClick={() => onAdjustQty(-1)}
                  aria-label="Decrease quantity"
                >
                  <Minus size={14} />
                </button>
                <span className="qty-pill-value">{qtyInZone}</span>
                <button
                  type="button"
                  className="btn-icon"
                  onClick={() => onAdjustQty(1)}
                  aria-label="Increase quantity"
                >
                  <Plus size={14} />
                </button>
              </div>
            )}

            {onEditTag && activeZone === 'main' && (
              <button type="button" className="btn btn--ghost btn--xs" onClick={onEditTag}>
                <Tag size={13} />
                <span>{customTag || t(locale, 'editTag')}</span>
              </button>
            )}

            {onMoveZone &&
              qtyInZone !== undefined &&
              qtyInZone > 0 &&
              (activeZone === 'main' ||
                activeZone === 'sideboard' ||
                activeZone === 'considering') && (
                <div className="preview-move-btns">
                  {activeZone !== 'main' && (
                    <button
                      type="button"
                      className="btn btn--secondary btn--xs"
                      onClick={() => onMoveZone('main')}
                    >
                      <Plus size={12} />
                      <span>{t(locale, 'moveToMain')}</span>
                    </button>
                  )}
                  {activeZone !== 'sideboard' && (
                    <button
                      type="button"
                      className="btn btn--secondary btn--xs"
                      onClick={() => onMoveZone('sideboard')}
                    >
                      <ArrowRightLeft size={12} />
                      <span>{t(locale, 'moveToSide')}</span>
                    </button>
                  )}
                  {activeZone !== 'considering' && (
                    <button
                      type="button"
                      className="btn btn--secondary btn--xs"
                      onClick={() => onMoveZone('considering')}
                    >
                      <Sparkles size={12} />
                      <span>{t(locale, 'moveToConsider')}</span>
                    </button>
                  )}
                </div>
              )}

            {qtyInZone === undefined && onQuickAdd && (
              <div className="preview-quick-btns">
                {card.type === 'Legend' ? (
                  <button
                    type="button"
                    className="btn btn--primary btn--xs"
                    onClick={() => onQuickAdd(card, 'legend')}
                  >
                    {t(locale, 'setLegend')}
                  </button>
                ) : card.type === 'Rune' ? (
                  <button
                    type="button"
                    className="btn btn--primary btn--xs"
                    onClick={() => onQuickAdd(card, 'rune')}
                  >
                    {t(locale, 'addRune')}
                  </button>
                ) : card.type === 'Battlefield' ? (
                  <button
                    type="button"
                    className="btn btn--primary btn--xs"
                    onClick={() => onQuickAdd(card, 'battlefield')}
                  >
                    {t(locale, 'addBattlefield')}
                  </button>
                ) : (
                  <>
                    <button
                      type="button"
                      className="btn btn--primary btn--xs"
                      onClick={() => onQuickAdd(card, 'main')}
                    >
                      {t(locale, 'addMain')}
                    </button>
                    {card.supertype === 'Champion' && (
                      <button
                        type="button"
                        className="btn btn--secondary btn--xs"
                        onClick={() => onQuickAdd(card, 'champion')}
                      >
                        {t(locale, 'setChampion')}
                      </button>
                    )}
                  </>
                )}
              </div>
            )}
          </div>
        )}

        {printings.length > 1 && onSwapPrinting && (
          <div className="preview-printings">
            <label className="preview-printings__label">
              <RefreshCw size={12} />
              <span>
                {t(locale, 'swapPrinting')} ({printings.length})
              </span>
            </label>
            <select
              className="select-sm"
              value={card.id}
              onChange={(e) => onSwapPrinting(e.target.value)}
            >
              {printings.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.setId} #{p.collectorNumber ?? '?'} — {p.name}
                </option>
              ))}
            </select>
          </div>
        )}
      </div>
    </aside>
  );
};
