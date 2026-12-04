import React, { useMemo } from 'react';
import { Deck, Domain, Locale, RiftCard } from '../types/riftbound';
import { DOMAIN_META, t } from '../utils/i18n';
import { DomainPip } from './DomainBadge';

interface StatsViewProps {
  deck: Deck;
  cardMap: Map<string, RiftCard>;
  locale: Locale;
}

export const StatsView: React.FC<StatsViewProps> = ({ deck, cardMap, locale }) => {
  const stats = useMemo(() => {
    const mainCards: { card: RiftCard; qty: number }[] = [];
    if (deck.championId) {
      const ch = cardMap.get(deck.championId);
      if (ch) mainCards.push({ card: ch, qty: 1 });
    }
    for (const e of deck.main) {
      const c = cardMap.get(e.cardId);
      if (c) mainCards.push({ card: c, qty: e.qty });
    }

    let totalMain = 0;
    let energySum = 0;
    let energyCount = 0;
    let unitCount = 0;
    let spellCount = 0;
    let gearCount = 0;

    const curveBuckets = Array.from({ length: 8 }, (_, i) => ({
      label: i === 7 ? '7+' : String(i),
      units: 0,
      nonUnits: 0,
      total: 0,
    }));

    const mightBuckets = Array.from({ length: 8 }, (_, i) => ({
      label: i === 7 ? '8+' : String(i + 1),
      count: 0,
    }));

    const domainCardCount: Record<Domain, number> = {
      Fury: 0,
      Calm: 0,
      Mind: 0,
      Body: 0,
      Chaos: 0,
      Order: 0,
      Colorless: 0,
    };

    const runeSupply: Record<Domain, number> = {
      Fury: 0,
      Calm: 0,
      Mind: 0,
      Body: 0,
      Chaos: 0,
      Order: 0,
      Colorless: 0,
    };

    for (const { card, qty } of mainCards) {
      totalMain += qty;
      if (card.type === 'Unit') unitCount += qty;
      else if (card.type === 'Spell') spellCount += qty;
      else if (card.type === 'Gear') gearCount += qty;

      if (card.energy !== null && card.energy !== undefined) {
        energySum += card.energy * qty;
        energyCount += qty;
        const idx = Math.min(7, Math.max(0, card.energy));
        curveBuckets[idx].total += qty;
        if (card.type === 'Unit') curveBuckets[idx].units += qty;
        else curveBuckets[idx].nonUnits += qty;
      }

      if (card.might !== null && card.might !== undefined && card.might >= 1) {
        const mIdx = Math.min(7, Math.max(0, card.might - 1));
        mightBuckets[mIdx].count += qty;
      }

      for (const dm of card.domains) {
        domainCardCount[dm] = (domainCardCount[dm] ?? 0) + qty;
      }
    }

    for (const r of deck.runes) {
      const c = cardMap.get(r.cardId);
      if (!c) continue;
      for (const dm of c.domains) {
        runeSupply[dm] = (runeSupply[dm] ?? 0) + r.qty;
      }
    }

    const maxCurve = Math.max(1, ...curveBuckets.map((b) => b.total));
    const maxMight = Math.max(1, ...mightBuckets.map((b) => b.count));
    const avgEnergy = energyCount > 0 ? (energySum / energyCount).toFixed(2) : '0.00';

    const activeDomains = (Object.keys(domainCardCount) as Domain[]).filter(
      (d) => d !== 'Colorless' && (domainCardCount[d] > 0 || runeSupply[d] > 0)
    );

    return {
      totalMain,
      avgEnergy,
      unitCount,
      spellCount,
      gearCount,
      curveBuckets,
      maxCurve,
      mightBuckets,
      maxMight,
      domainCardCount,
      runeSupply,
      activeDomains,
    };
  }, [deck, cardMap]);

  return (
    <div className="stats-page">
      <div className="stats-kpis">
        <div className="kpi-card">
          <span className="kpi-card__label">{t(locale, 'totalCards')}</span>
          <strong className="kpi-card__value">{stats.totalMain} / 40</strong>
        </div>
        <div className="kpi-card">
          <span className="kpi-card__label">{t(locale, 'avgEnergy')}</span>
          <strong className="kpi-card__value">{stats.avgEnergy}</strong>
        </div>
        <div className="kpi-card">
          <span className="kpi-card__label">Units</span>
          <strong className="kpi-card__value">{stats.unitCount}</strong>
        </div>
        <div className="kpi-card">
          <span className="kpi-card__label">Spells</span>
          <strong className="kpi-card__value">{stats.spellCount}</strong>
        </div>
        <div className="kpi-card">
          <span className="kpi-card__label">Gear</span>
          <strong className="kpi-card__value">{stats.gearCount}</strong>
        </div>
      </div>

      <div className="stats-grid">
        {/* Energy Cost Curve */}
        <section className="stats-panel">
          <h3 className="stats-panel__title">{t(locale, 'energyCurve')}</h3>
          <div className="bar-chart">
            {stats.curveBuckets.map((b) => {
              const unitPct = (b.units / stats.maxCurve) * 100;
              const nonUnitPct = (b.nonUnits / stats.maxCurve) * 100;
              return (
                <div key={b.label} className="bar-col">
                  <span className="bar-col__value">{b.total || ''}</span>
                  <div className="bar-col__track">
                    <div
                      className="bar-col__seg bar-col__seg--spell"
                      style={{ blockSize: `${nonUnitPct}%` }}
                      title={`Spells/Gear: ${b.nonUnits}`}
                    />
                    <div
                      className="bar-col__seg bar-col__seg--unit"
                      style={{ blockSize: `${unitPct}%` }}
                      title={`Units: ${b.units}`}
                    />
                  </div>
                  <span className="bar-col__label">{b.label}</span>
                </div>
              );
            })}
          </div>
          <div className="chart-legend">
            <span className="legend-item">
              <i className="legend-dot legend-dot--unit" /> Units
            </span>
            <span className="legend-item">
              <i className="legend-dot legend-dot--spell" /> Spells & Gear
            </span>
          </div>
        </section>

        {/* Domain Power Demand vs Rune Supply */}
        <section className="stats-panel">
          <h3 className="stats-panel__title">{t(locale, 'powerDemand')}</h3>
          {stats.activeDomains.length === 0 ? (
            <p className="muted-text">Add cards or Runes to analyze Domain balance.</p>
          ) : (
            <div className="domain-balance-list">
              {stats.activeDomains.map((dm) => {
                const cardsCount = stats.domainCardCount[dm];
                const runesCount = stats.runeSupply[dm];
                const cardPct = stats.totalMain > 0 ? Math.round((cardsCount / stats.totalMain) * 100) : 0;
                const totalRunes = Object.values(stats.runeSupply).reduce((a, b) => a + b, 0);
                const runePct = totalRunes > 0 ? Math.round((runesCount / totalRunes) * 100) : 0;
                const meta = DOMAIN_META[dm];

                return (
                  <div key={dm} className="domain-balance-row">
                    <div className="domain-balance-row__head">
                      <DomainPip domain={dm} size="md" showLabel locale={locale} />
                      <span className="muted-text">
                        {cardsCount} cards ({cardPct}%) · {runesCount} runes ({runePct}%)
                      </span>
                    </div>
                    <div className="dual-bar">
                      <div
                        className="dual-bar__fill"
                        style={{ inlineSize: `${cardPct}%`, backgroundColor: meta.color }}
                        title={`Card share: ${cardPct}%`}
                      />
                    </div>
                    <div className="dual-bar dual-bar--rune">
                      <div
                        className="dual-bar__fill"
                        style={{ inlineSize: `${runePct}%`, backgroundColor: meta.color, opacity: 0.55 }}
                        title={`Rune share: ${runePct}%`}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Unit Might Distribution */}
        <section className="stats-panel">
          <h3 className="stats-panel__title">{t(locale, 'mightBreakdown')}</h3>
          <div className="bar-chart">
            {stats.mightBuckets.map((b) => {
              const pct = (b.count / stats.maxMight) * 100;
              return (
                <div key={b.label} className="bar-col">
                  <span className="bar-col__value">{b.count || ''}</span>
                  <div className="bar-col__track">
                    <div
                      className="bar-col__seg bar-col__seg--might"
                      style={{ blockSize: `${pct}%` }}
                    />
                  </div>
                  <span className="bar-col__label">⚔{b.label}</span>
                </div>
              );
            })}
          </div>
        </section>

        {/* Type Breakdown */}
        <section className="stats-panel">
          <h3 className="stats-panel__title">{t(locale, 'typeBreakdown')}</h3>
          <div className="type-bars">
            {[
              { label: 'Units', count: stats.unitCount, color: 'var(--accent)' },
              { label: 'Spells', count: stats.spellCount, color: '#a855f7' },
              { label: 'Gear', count: stats.gearCount, color: '#f59e0b' },
            ].map((row) => {
              const pct = stats.totalMain > 0 ? Math.round((row.count / stats.totalMain) * 100) : 0;
              return (
                <div key={row.label} className="type-bar-row">
                  <div className="type-bar-row__top">
                    <span>{row.label}</span>
                    <span>
                      {row.count} ({pct}%)
                    </span>
                  </div>
                  <div className="dual-bar">
                    <div
                      className="dual-bar__fill"
                      style={{ inlineSize: `${pct}%`, backgroundColor: row.color }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      </div>
    </div>
  );
};
