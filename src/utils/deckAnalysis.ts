import {
  Deck,
  DeckEntry,
  Domain,
  Locale,
  RiftCard,
  Top4InclusionInfo,
  Top4MetaDataset,
} from '../types/riftbound';
import {
  buildDeckRecommendations,
  getWizardCanonicalKey,
} from './recommendations';
import {
  cardMatchesDomains,
  getDeckDomainIdentity,
  validateDeck,
} from './rules';

export type ArchetypeKind = 'aggro' | 'tempo' | 'midrange' | 'control' | 'combo';

export interface AnalysisDiagnostic {
  id: string;
  level: 'good' | 'warn' | 'issue';
  title: string;
  detail: string;
  actionKind?: 'apply_runes';
}

export interface SuggestedCardAction {
  card: RiftCard;
  targetZone: 'main' | 'sideboard' | 'battlefield' | 'champion';
  delta: number;
  reason: string;
  top4?: Top4InclusionInfo;
}

export interface RuneSplitPlan {
  current: Record<Domain, number>;
  recommended: Record<Domain, number>;
  powerPips: Record<Domain, number>;
  needsAdjustment: boolean;
  entries: DeckEntry[];
}

export interface LocalDeckAnalysis {
  healthScore: number;
  archetype: ArchetypeKind;
  archetypeLabel: string;
  mainCount: number;
  unitCount: number;
  spellCount: number;
  gearCount: number;
  avgEnergy: number;
  earlyDropCount: number;
  topEndCount: number;
  openingEarlyPlayPct: number;
  turn2EarlyPlayPct: number;
  openingUnitPct: number;
  detectedThemes: string[];
  top4LegendSamples: number;
  top4ScopeNote: string;
  runePlan: RuneSplitPlan;
  diagnostics: AnalysisDiagnostic[];
  missingStaples: SuggestedCardAction[];
}

export interface RawAiSwapItem {
  cardName: string;
  zone?: 'main' | 'sideboard' | 'battlefield';
  reason: string;
}

export interface RawAiAnalysisPayload {
  archetypeSummary?: string;
  gameplan?: string;
  strengths?: string[];
  weaknesses?: string[];
  mulliganGuide?: string;
  sideboardPlan?: string;
  cuts?: RawAiSwapItem[];
  adds?: RawAiSwapItem[];
}

export interface AiDeckReport {
  source: 'edge' | 'byok';
  model: string;
  archetypeSummary: string;
  gameplan: string;
  strengths: string[];
  weaknesses: string[];
  mulliganGuide: string;
  sideboardPlan: string;
  validatedCuts: SuggestedCardAction[];
  validatedAdds: SuggestedCardAction[];
  rejectedCount: number;
}

function emptyDomainMap(): Record<Domain, number> {
  return {
    Fury: 0,
    Calm: 0,
    Mind: 0,
    Body: 0,
    Chaos: 0,
    Order: 0,
    Colorless: 0,
  };
}

/**
 * Exact probability of drawing >= 1 target card in `draws` cards without replacement.
 */
export function hypergeoAtLeastOne(
  population: number,
  successes: number,
  draws: number
): number {
  if (population <= 0 || successes <= 0 || draws <= 0) return 0;
  if (successes >= population) return 1;
  const clampedDraws = Math.min(draws, population);
  if (population - successes < clampedDraws) return 1;

  let missProb = 1;
  for (let i = 0; i < clampedDraws; i++) {
    missProb *= (population - successes - i) / (population - i);
  }
  return Math.max(0, Math.min(1, 1 - missProb));
}

function computeRecommendedRunePlan(
  deck: Deck,
  cardMap: Map<string, RiftCard>,
  allCards: RiftCard[],
  allowedDomains: Domain[],
  powerPips: Record<Domain, number>
): RuneSplitPlan {
  const current = emptyDomainMap();
  for (const r of deck.runes) {
    const c = cardMap.get(r.cardId);
    if (!c) continue;
    for (const dm of c.domains) {
      if (dm !== 'Colorless') {
        current[dm] = (current[dm] ?? 0) + r.qty;
      }
    }
  }

  const recommended = emptyDomainMap();
  const activeDomains = allowedDomains.filter((d) => d !== 'Colorless');
  const entries: DeckEntry[] = [];

  if (activeDomains.length > 0) {
    const weights = activeDomains.map((dm) => ({
      domain: dm,
      weight: Math.max(1, (powerPips[dm] ?? 0) + 1),
    }));
    const weightSum = weights.reduce((s, w) => s + w.weight, 0);

    let assigned = 0;
    const rawAlloc = weights.map((w) => {
      const exact = (12 * w.weight) / weightSum;
      const floorVal = Math.max(activeDomains.length <= 2 ? 3 : 2, Math.floor(exact));
      assigned += floorVal;
      return { domain: w.domain, qty: floorVal, remainder: exact - floorVal };
    });

    while (assigned > 12) {
      rawAlloc.sort((a, b) => b.qty - a.qty);
      rawAlloc[0].qty -= 1;
      assigned -= 1;
    }
    while (assigned < 12) {
      rawAlloc.sort((a, b) => b.remainder - a.remainder);
      rawAlloc[0].qty += 1;
      rawAlloc[0].remainder = -1;
      assigned += 1;
    }

    for (const alloc of rawAlloc) {
      recommended[alloc.domain] = alloc.qty;
      const runeCard = allCards.find(
        (c) =>
          c.type === 'Rune' &&
          !c.altArt &&
          c.domains.includes(alloc.domain)
      ) ?? allCards.find((c) => c.type === 'Rune' && c.domains.includes(alloc.domain));
      if (runeCard && alloc.qty > 0) {
        entries.push({ cardId: runeCard.id, qty: alloc.qty });
      }
    }
  }

  const currentTotal = Object.values(current).reduce((s, n) => s + n, 0);
  const needsAdjustment =
    activeDomains.length > 0 &&
    entries.length > 0 &&
    (currentTotal !== 12 ||
      activeDomains.some((dm) => Math.abs((current[dm] ?? 0) - (recommended[dm] ?? 0)) >= 2));

  return {
    current,
    recommended,
    powerPips,
    needsAdjustment,
    entries,
  };
}

export function analyzeDeckLocally(
  deck: Deck,
  cardMap: Map<string, RiftCard>,
  allCards: RiftCard[],
  top4Meta: Top4MetaDataset | null,
  locale: Locale
): LocalDeckAnalysis {
  const zh = locale === 'zh-Hant';
  const allowedDomains = getDeckDomainIdentity(deck, cardMap);
  const legality = validateDeck(deck, cardMap, locale);

  const mainCards: { card: RiftCard; qty: number }[] = [];
  if (deck.championId) {
    const ch = cardMap.get(deck.championId);
    if (ch) mainCards.push({ card: ch, qty: 1 });
  }
  for (const e of deck.main) {
    const c = cardMap.get(e.cardId);
    if (c) mainCards.push({ card: c, qty: e.qty });
  }

  let mainCount = 0;
  let unitCount = 0;
  let spellCount = 0;
  let gearCount = 0;
  let energySum = 0;
  let energySamples = 0;
  let earlyDropCount = 0;
  let earlyUnitCount = 0;
  let topEndCount = 0;
  const powerPips = emptyDomainMap();

  for (const { card, qty } of mainCards) {
    mainCount += qty;
    if (card.type === 'Unit') unitCount += qty;
    else if (card.type === 'Spell') spellCount += qty;
    else if (card.type === 'Gear') gearCount += qty;

    if (card.energy !== null && card.energy !== undefined) {
      energySum += card.energy * qty;
      energySamples += qty;
      if (card.energy <= 2) earlyDropCount += qty;
      if (card.energy >= 6) topEndCount += qty;
      if (card.type === 'Unit' && card.energy <= 3) earlyUnitCount += qty;
    }

    if (card.power && card.power > 0) {
      const doms = card.domains.filter((d) => d !== 'Colorless');
      for (const dm of doms) {
        powerPips[dm] = (powerPips[dm] ?? 0) + card.power * qty;
      }
    }
  }

  const avgEnergy = energySamples > 0 ? Number((energySum / energySamples).toFixed(2)) : 0;

  // Main deck drawn population excludes the Chosen Champion (starts in Champion zone)
  const drawPool = Math.max(1, deck.main.reduce((s, e) => s + e.qty, 0));
  const poolEarlyDrops = deck.main.reduce((s, e) => {
    const c = cardMap.get(e.cardId);
    return c && c.energy !== null && c.energy !== undefined && c.energy <= 2 ? s + e.qty : s;
  }, 0);
  const poolEarlyUnits = deck.main.reduce((s, e) => {
    const c = cardMap.get(e.cardId);
    return c && c.type === 'Unit' && c.energy !== null && c.energy !== undefined && c.energy <= 3
      ? s + e.qty
      : s;
  }, 0);

  const openingEarlyPlayPct = Math.round(hypergeoAtLeastOne(drawPool, poolEarlyDrops, 4) * 100);
  const turn2EarlyPlayPct = Math.round(hypergeoAtLeastOne(drawPool, poolEarlyDrops, 6) * 100);
  const openingUnitPct = Math.round(hypergeoAtLeastOne(drawPool, poolEarlyUnits, 4) * 100);

  let archetype: ArchetypeKind = 'midrange';
  if (avgEnergy > 0 && avgEnergy <= 2.75 && earlyDropCount >= 16) {
    archetype = 'aggro';
  } else if (spellCount >= 16 && unitCount <= 18) {
    archetype = 'control';
  } else if (avgEnergy <= 3.15 && spellCount >= 10 && unitCount >= 18) {
    archetype = 'tempo';
  } else if (gearCount >= 7) {
    archetype = 'combo';
  }

  const archetypeLabels: Record<ArchetypeKind, { zh: string; en: string }> = {
    aggro: { zh: '快攻搶線 (Aggro)', en: 'Aggro' },
    tempo: { zh: '節奏壓制 (Tempo)', en: 'Tempo' },
    midrange: { zh: '中速對抗 (Midrange)', en: 'Midrange' },
    control: { zh: '法術控制 (Control)', en: 'Control' },
    combo: { zh: '裝備／配合組合 (Combo)', en: 'Synergy / Combo' },
  };
  const archetypeLabel = zh ? archetypeLabels[archetype].zh : archetypeLabels[archetype].en;

  const runePlan = computeRecommendedRunePlan(
    deck,
    cardMap,
    allCards,
    allowedDomains,
    powerPips
  );

  const diagnostics: AnalysisDiagnostic[] = [];
  let score = 100;

  if (!legality.isLegal) {
    const failed = legality.checks.filter((c) => !c.passed);
    score -= Math.min(35, failed.length * 10);
    diagnostics.push({
      id: 'legality',
      level: 'issue',
      title: zh ? `構築尚未符合規則（${failed.length} 項）` : `Legality issues (${failed.length})`,
      detail: failed.map((f) => `${f.label}: ${f.detail}`).join(' · '),
    });
  } else {
    diagnostics.push({
      id: 'legality',
      level: 'good',
      title: zh ? '牌組結構完全合規' : 'Deck passes all legality checks',
      detail: zh ? '40 張主牌庫、12 張符文與 3 張戰場均符合標準規則。' : '40 Main Deck, 12 Runes, and 3 Battlefields verified.',
    });
  }

  if (mainCount >= 20) {
    if (openingEarlyPlayPct < 68) {
      score -= 12;
      diagnostics.push({
        id: 'early-curve',
        level: 'warn',
        title: zh
          ? `前 2 回合起手節奏偏慢（開局抽到低費牌機率 ${openingEarlyPlayPct}%）`
          : `Slow opening hand odds (${openingEarlyPlayPct}% for 0–2 Cost in 4 cards)`,
        detail: zh
          ? `目前 0–2 費卡片僅 ${earlyDropCount} 張，建議補至 12–16 張以提高穩定度。`
          : `Only ${earlyDropCount} cards cost 0–2 Energy; aim for 12–16 early plays.`,
      });
    } else {
      diagnostics.push({
        id: 'early-curve',
        level: 'good',
        title: zh
          ? `前期曲線穩健（起手 ${openingEarlyPlayPct}% / T2 ${turn2EarlyPlayPct}%）`
          : `Healthy early curve (${openingEarlyPlayPct}% opening / ${turn2EarlyPlayPct}% by T2)`,
        detail: zh
          ? `含 ${earlyDropCount} 張 0–2 費牌與 ${earlyUnitCount} 張前期單位。`
          : `Backed by ${earlyDropCount} 0–2 Energy cards and ${earlyUnitCount} early Units.`,
      });
    }

    if (unitCount < 14) {
      score -= 10;
      diagnostics.push({
        id: 'low-units',
        level: 'warn',
        title: zh ? `單位數量偏少（僅 ${unitCount} 張）` : `Low Unit count (${unitCount})`,
        detail: zh
          ? 'Riftbound 需要單位爭奪戰場得分，多數主流構築配置 18–26 張單位。'
          : 'Winning Battlefields relies on board presence; most lists run 18–26 Units.',
      });
    }
    if (spellCount < 6) {
      score -= 6;
      diagnostics.push({
        id: 'low-spells',
        level: 'warn',
        title: zh ? `法術互動偏少（僅 ${spellCount} 張）` : `Light Spell interaction (${spellCount})`,
        detail: zh
          ? '缺乏解牌或 Reaction 法術容易在關鍵戰場交換吃虧。'
          : 'Consider adding 6+ interaction or combat-trick Spells.',
      });
    }
  }

  if (runePlan.needsAdjustment) {
    score -= 8;
    const recSummary = allowedDomains
      .filter((d) => d !== 'Colorless')
      .map((d) => `${d} ${runePlan.recommended[d] ?? 0}`)
      .join(' / ');
    diagnostics.push({
      id: 'rune-split',
      level: 'warn',
      title: zh ? '符文比例可針對領域費用最佳化' : 'Rune split can be tuned for Power pips',
      detail: zh
        ? `依主牌 Power 費用權重，建議 12 張符文配置：${recSummary}。`
        : `Based on Power pip demand, recommended 12-Rune split: ${recSummary}.`,
      actionKind: 'apply_runes',
    });
  }

  const legendCard = deck.legendId ? cardMap.get(deck.legendId) ?? null : null;
  const championCard = deck.championId ? cardMap.get(deck.championId) ?? null : null;
  const recs = buildDeckRecommendations(legendCard, championCard, allCards, locale, top4Meta);

  // Build map of current copies by canonical key so alternate-art variants count properly
  const ownedByKey = new Map<string, number>();
  const bumpOwned = (card: RiftCard | undefined, qty: number) => {
    if (!card) return;
    const k = getWizardCanonicalKey(card);
    ownedByKey.set(k, (ownedByKey.get(k) ?? 0) + qty);
  };
  if (championCard) bumpOwned(championCard, 1);
  for (const e of deck.main) bumpOwned(cardMap.get(e.cardId), e.qty);
  for (const e of deck.battlefields) bumpOwned(cardMap.get(e.cardId), e.qty);

  const missingStaples: SuggestedCardAction[] = [];
  const seenKeys = new Set<string>();
  const candidateItems = [
    ...recs.signaturesAndChamps,
    ...recs.synergyCards,
    ...recs.essentialCards,
    ...recs.battlefields,
  ];

  for (const item of candidateItems) {
    const key = getWizardCanonicalKey(item.card);
    if (seenKeys.has(key)) continue;
    seenKeys.add(key);

    const have = ownedByKey.get(key) ?? 0;
    const targetQty = item.card.type === 'Battlefield' ? 1 : item.suggestedQty;
    if (have >= targetQty) continue;
    if (!item.top4 && item.category !== 'signature' && item.score < 35) continue;

    missingStaples.push({
      card: item.card,
      targetZone: item.card.type === 'Battlefield' ? 'battlefield' : 'main',
      delta: Math.max(1, targetQty - have),
      reason: item.reasons.join(' · '),
      top4: item.top4,
    });
  }

  missingStaples.sort((a, b) => {
    const pa = a.top4 ? (a.top4.scope === 'legend' ? a.top4.pct + 1000 : a.top4.pct) : 500;
    const pb = b.top4 ? (b.top4.scope === 'legend' ? b.top4.pct + 1000 : b.top4.pct) : 500;
    return pb - pa;
  });

  const top4ScopeNote =
    recs.top4LegendSamples >= 3 && legendCard
      ? zh
        ? `依據 ${recs.top4LegendSamples} 副 ${legendCard.name} 比賽四強牌表計算`
        : `Using ${recs.top4LegendSamples} tournament Top 4 ${legendCard.name} lists`
      : zh
        ? `此傳奇四強樣本較少（${recs.top4LegendSamples} 副），已自動套用同領域四強資料`
        : `Low Legend Top 4 sample (${recs.top4LegendSamples}); using Domain-wide Top 4 meta`;

  return {
    healthScore: Math.max(20, Math.min(100, score)),
    archetype,
    archetypeLabel,
    mainCount,
    unitCount,
    spellCount,
    gearCount,
    avgEnergy,
    earlyDropCount,
    topEndCount,
    openingEarlyPlayPct,
    turn2EarlyPlayPct,
    openingUnitPct,
    detectedThemes: recs.detectedThemes,
    top4LegendSamples: recs.top4LegendSamples,
    top4ScopeNote,
    runePlan,
    diagnostics,
    missingStaples: missingStaples.slice(0, 8),
  };
}

function normalizeLookupName(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[,\-–]+/g, ' ')
    .replace(/\s+/g, ' ');
}

export function validateAiReport(
  raw: RawAiAnalysisPayload,
  deck: Deck,
  cardMap: Map<string, RiftCard>,
  allowedDomains: Domain[],
  source: 'edge' | 'byok',
  model: string
): AiDeckReport {
  const byName = new Map<string, RiftCard>();
  for (const card of cardMap.values()) {
    const key = normalizeLookupName(card.cleanName || card.name);
    const existing = byName.get(key);
    if (!existing || (!card.altArt && existing.altArt)) {
      byName.set(key, card);
    }
    byName.set(normalizeLookupName(card.name), existing && !existing.altArt ? existing : card);
  }

  const countOwnedMainSide = (card: RiftCard): number => {
    const canon = getWizardCanonicalKey(card);
    let total = 0;
    if (deck.championId) {
      const ch = cardMap.get(deck.championId);
      if (ch && getWizardCanonicalKey(ch) === canon) total += 1;
    }
    for (const e of [...deck.main, ...deck.sideboard]) {
      const c = cardMap.get(e.cardId);
      if (c && getWizardCanonicalKey(c) === canon) total += e.qty;
    }
    return total;
  };

  let rejectedCount = 0;
  const validatedCuts: SuggestedCardAction[] = [];
  const validatedAdds: SuggestedCardAction[] = [];

  for (const cut of raw.cuts ?? []) {
    const card = byName.get(normalizeLookupName(cut.cardName || ''));
    if (!card) {
      rejectedCount += 1;
      continue;
    }
    const canon = getWizardCanonicalKey(card);
    const inMain = deck.main.some((e) => {
      const c = cardMap.get(e.cardId);
      return c && getWizardCanonicalKey(c) === canon && e.qty > 0;
    });
    const inSide = deck.sideboard.some((e) => {
      const c = cardMap.get(e.cardId);
      return c && getWizardCanonicalKey(c) === canon && e.qty > 0;
    });
    if (!inMain && !inSide) {
      rejectedCount += 1;
      continue;
    }
    validatedCuts.push({
      card,
      targetZone: inMain ? 'main' : 'sideboard',
      delta: -1,
      reason: cut.reason || '',
    });
  }

  for (const add of raw.adds ?? []) {
    const card = byName.get(normalizeLookupName(add.cardName || ''));
    if (!card || card.type === 'Legend' || card.type === 'Rune') {
      rejectedCount += 1;
      continue;
    }
    if (!cardMatchesDomains(card, allowedDomains)) {
      rejectedCount += 1;
      continue;
    }
    if (card.type === 'Battlefield') {
      const alreadyBf = deck.battlefields.some((e) => {
        const c = cardMap.get(e.cardId);
        return c && getWizardCanonicalKey(c) === getWizardCanonicalKey(card);
      });
      if (alreadyBf || deck.battlefields.reduce((s, e) => s + e.qty, 0) >= 3) {
        rejectedCount += 1;
        continue;
      }
      validatedAdds.push({
        card,
        targetZone: 'battlefield',
        delta: 1,
        reason: add.reason || '',
      });
      continue;
    }

    if (countOwnedMainSide(card) >= 3) {
      rejectedCount += 1;
      continue;
    }
    validatedAdds.push({
      card,
      targetZone: add.zone === 'sideboard' ? 'sideboard' : 'main',
      delta: 1,
      reason: add.reason || '',
    });
  }

  return {
    source,
    model,
    archetypeSummary: raw.archetypeSummary || '',
    gameplan: raw.gameplan || '',
    strengths: Array.isArray(raw.strengths) ? raw.strengths.filter(Boolean) : [],
    weaknesses: Array.isArray(raw.weaknesses) ? raw.weaknesses.filter(Boolean) : [],
    mulliganGuide: raw.mulliganGuide || '',
    sideboardPlan: raw.sideboardPlan || '',
    validatedCuts,
    validatedAdds,
    rejectedCount,
  };
}

export function buildAiDeckContext(
  deck: Deck,
  analysis: LocalDeckAnalysis,
  cardMap: Map<string, RiftCard>,
  locale: Locale,
  focusQuestion?: string
) {
  const summarizeEntry = (e: DeckEntry) => {
    const c = cardMap.get(e.cardId);
    if (!c) return null;
    return {
      qty: e.qty,
      name: c.cleanName || c.name,
      type: c.type,
      domains: c.domains,
      energy: c.energy,
      power: c.power,
      might: c.might,
      rules: c.text,
    };
  };

  const legend = deck.legendId ? cardMap.get(deck.legendId) : undefined;
  const champion = deck.championId ? cardMap.get(deck.championId) : undefined;

  return {
    locale,
    focusQuestion: focusQuestion?.trim() || undefined,
    deckName: deck.name,
    format: deck.format,
    legend: legend
      ? { name: legend.name, domains: legend.domains, rules: legend.text }
      : null,
    chosenChampion: champion
      ? { name: champion.name, energy: champion.energy, might: champion.might, rules: champion.text }
      : null,
    metrics: {
      healthScore: analysis.healthScore,
      archetype: analysis.archetypeLabel,
      mainCount: analysis.mainCount,
      unitCount: analysis.unitCount,
      spellCount: analysis.spellCount,
      gearCount: analysis.gearCount,
      avgEnergy: analysis.avgEnergy,
      openingEarlyPlayPct: analysis.openingEarlyPlayPct,
      turn2EarlyPlayPct: analysis.turn2EarlyPlayPct,
      themes: analysis.detectedThemes,
    },
    main: deck.main.map(summarizeEntry).filter(Boolean),
    runes: deck.runes.map(summarizeEntry).filter(Boolean),
    battlefields: deck.battlefields.map(summarizeEntry).filter(Boolean),
    sideboard: deck.sideboard.map(summarizeEntry).filter(Boolean),
    top4Candidates: analysis.missingStaples.map((s) => ({
      name: s.card.cleanName || s.card.name,
      type: s.card.type,
      energy: s.card.energy,
      power: s.card.power,
      might: s.card.might,
      rules: s.card.text,
      top4Pct: s.top4?.pct ?? null,
      top4AvgQty: s.top4?.avgQty ?? null,
    })),
  };
}
