import {
  Domain,
  Locale,
  RiftCard,
  Top4InclusionInfo,
  Top4MetaDataset,
} from '../types/riftbound';
import {
  cardMatchesDomains,
  cardMatchesLegendTag,
  getPrimaryPrintingScore,
} from './rules';

const VARIANT_SUFFIX_RE =
  /\s*\((Alternate Art|GG EZ|Launch Exclusive|Metal|Overnumbered|Signature|Starter|Ultimate)\)$/i;

const MIN_LEGEND_SAMPLE_SIZE = 3;

/**
 * Normalizes a card name across punctuation variants (e.g. "Vi - Destructive" vs "Vi, Destructive")
 * so the wizard and meta dataset match cards consistently.
 */
export function getWizardCanonicalKey(card: RiftCard): string {
  const base = card.name
    .replace(VARIANT_SUFFIX_RE, '')
    .replace(/\s*-\s*Starter$/i, '')
    .replace(/[,\-–]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
  return `${card.type}:${base}`;
}

export function deduplicateWizardCards(cards: RiftCard[]): RiftCard[] {
  const bestByKey = new Map<string, RiftCard>();
  for (const card of cards) {
    const key = getWizardCanonicalKey(card);
    const existing = bestByKey.get(key);
    if (!existing || getPrimaryPrintingScore(card) < getPrimaryPrintingScore(existing)) {
      bestByKey.set(key, card);
    }
  }
  return Array.from(bestByKey.values());
}

export function getTop4Inclusion(
  card: RiftCard,
  legends: RiftCard[],
  allowedDomains: Domain[],
  top4Meta: Top4MetaDataset | null
): Top4InclusionInfo | undefined {
  if (!top4Meta) return undefined;
  const cardKey = getWizardCanonicalKey(card);

  // 1. Check Legend-specific Top 4 data first (when Legend has enough tournament samples)
  let bestLegendHit: Top4InclusionInfo | undefined;
  for (const leg of legends) {
    const bucket = top4Meta.byLegend[getWizardCanonicalKey(leg)];
    if (!bucket || bucket.sampleSize < MIN_LEGEND_SAMPLE_SIZE) continue;
    const stat = bucket.cards[cardKey];
    if (stat && stat.pct > 0) {
      if (!bestLegendHit || stat.pct > bestLegendHit.pct) {
        bestLegendHit = {
          pct: stat.pct,
          count: stat.count,
          sampleSize: bucket.sampleSize,
          avgQty: stat.avgQty,
          scope: 'legend',
          scopeLabel: leg.name,
        };
      }
    }
  }
  if (bestLegendHit) return bestLegendHit;

  // 2. Battlefields fall back to overall Meta Top 4 battlefield rate
  if (card.type === 'Battlefield') {
    const bfStat = top4Meta.byBattlefield?.cards[cardKey];
    if (bfStat && bfStat.pct > 0) {
      return {
        pct: bfStat.pct,
        count: bfStat.count,
        sampleSize: top4Meta.byBattlefield.sampleSize,
        avgQty: bfStat.avgQty,
        scope: 'meta',
      };
    }
    return undefined;
  }

  // 3. Domain-wide fallback: check Top 4 inclusion across matching Domain decks
  const candidateDomains = (card.domains || []).filter(
    (d) => d !== 'Colorless' && (allowedDomains.length === 0 || allowedDomains.includes(d))
  );

  let bestDomainHit: Top4InclusionInfo | undefined;
  for (const dm of candidateDomains) {
    const bucket = top4Meta.byDomain[dm];
    if (!bucket || bucket.sampleSize === 0) continue;
    const stat = bucket.cards[cardKey];
    if (stat && stat.pct > 0) {
      if (!bestDomainHit || stat.pct > bestDomainHit.pct) {
        bestDomainHit = {
          pct: stat.pct,
          count: stat.count,
          sampleSize: bucket.sampleSize,
          avgQty: stat.avgQty,
          scope: 'domain',
          scopeLabel: dm,
        };
      }
    }
  }
  return bestDomainHit;
}

export function getMatchingChampions(
  legendOrLegends: RiftCard | RiftCard[],
  pool: RiftCard[]
): { matching: RiftCard[]; domainOnly: RiftCard[] } {
  const legends = Array.isArray(legendOrLegends) ? legendOrLegends : [legendOrLegends];
  const allowedDomains = Array.from(
    new Set(
      legends.flatMap((l) => l.domains.filter((d) => d !== 'Colorless'))
    )
  );
  const allChamps = pool.filter(
    (c) => c.type === 'Unit' && c.supertype === 'Champion'
  );

  const matching: RiftCard[] = [];
  const domainOnly: RiftCard[] = [];

  for (const champ of allChamps) {
    if (!cardMatchesDomains(champ, allowedDomains)) continue;
    if (legends.some((l) => cardMatchesLegendTag(champ, l))) {
      matching.push(champ);
    } else {
      domainOnly.push(champ);
    }
  }

  const sortChamps = (a: RiftCard, b: RiftCard) => {
    const ea = a.energy ?? 99;
    const eb = b.energy ?? 99;
    if (ea !== eb) return ea - eb;
    return a.name.localeCompare(b.name);
  };

  return {
    matching: matching.sort(sortChamps),
    domainOnly: domainOnly.sort(sortChamps),
  };
}

interface MechanicRule {
  id: string;
  pattern: RegExp;
  zh: string;
  en: string;
}

const MECHANIC_RULES: MechanicRule[] = [
  { id: 'excess', pattern: /excess damage/i, zh: '溢出傷害', en: 'Excess Damage' },
  { id: 'conquer', pattern: /\bconquer/i, zh: '佔領戰場 Conquer', en: 'Conquer' },
  { id: 'hold', pattern: /\bhold\b/i, zh: '守衛戰場 Hold', en: 'Hold' },
  { id: 'discard', pattern: /\bdiscard\b|\btrash\b/i, zh: '棄牌/墳場', en: 'Discard / Trash' },
  { id: 'spell', pattern: /\bspell/i, zh: '法術連動', en: 'Spell Synergy' },
  { id: 'gear', pattern: /\bgear\b|\bequipment\b|\battach/i, zh: '裝備 Gear', en: 'Gear / Equipment' },
  { id: 'token', pattern: /\btoken\b|\brecruit\b|\bporo\b|\bsprite\b/i, zh: '衍生 Token', en: 'Tokens' },
  { id: 'buff', pattern: /\bbuff\b|\bmighty\b|\+\d+\s*:rb_might:/i, zh: '強化 Buff', en: 'Buff / Might' },
  { id: 'death', pattern: /\bdie\b|\bdies\b|\bdeathknell\b/i, zh: '陣亡觸發', en: 'Death Triggers' },
  { id: 'move', pattern: /\bmove\b|\bganking\b|\bready\b/i, zh: '機動/重置', en: 'Mobility / Ready' },
  { id: 'hidden', pattern: /\bhidden\b|\bambush\b|\breaction\b/i, zh: '埋伏/反應', en: 'Hidden / Reaction' },
  { id: 'draw', pattern: /\bdraw\b|\bvision\b/i, zh: '過牌/預視', en: 'Card Draw / Vision' },
  { id: 'stun', pattern: /\bstun\b/i, zh: '暈眩控制', en: 'Stun Control' },
];

function detectMechanics(text: string): MechanicRule[] {
  if (!text) return [];
  return MECHANIC_RULES.filter((r) => r.pattern.test(text));
}

export interface RecommendedCardItem {
  card: RiftCard;
  category: 'signature' | 'synergy' | 'essential' | 'battlefield' | 'rune';
  suggestedQty: number;
  maxQty: number;
  reasons: string[];
  score: number;
  top4?: Top4InclusionInfo;
}

export interface DeckRecommendations {
  signaturesAndChamps: RecommendedCardItem[];
  synergyCards: RecommendedCardItem[];
  essentialCards: RecommendedCardItem[];
  battlefields: RecommendedCardItem[];
  runes: RecommendedCardItem[];
  detectedThemes: string[];
  top4LegendSamples: number;
  top4TotalDecks: number;
}

function sortByTop4ThenScore(a: RecommendedCardItem, b: RecommendedCardItem): number {
  const pa = a.top4 ? (a.top4.scope === 'legend' ? a.top4.pct + 1000 : a.top4.pct) : -1;
  const pb = b.top4 ? (b.top4.scope === 'legend' ? b.top4.pct + 1000 : b.top4.pct) : -1;
  if (pb !== pa) return pb - pa;
  if (b.score !== a.score) return b.score - a.score;
  return (a.card.energy ?? 99) - (b.card.energy ?? 99);
}

export function buildDeckRecommendations(
  legendOrLegends: RiftCard | RiftCard[] | null,
  champion: RiftCard | null,
  pool: RiftCard[],
  locale: Locale,
  top4Meta: Top4MetaDataset | null = null
): DeckRecommendations {
  const zh = locale === 'zh-Hant';
  const legends: RiftCard[] = Array.isArray(legendOrLegends)
    ? legendOrLegends
    : legendOrLegends
      ? [legendOrLegends]
      : [];

  const allowedDomains: Domain[] =
    legends.length > 0
      ? Array.from(
          new Set(legends.flatMap((l) => l.domains.filter((d) => d !== 'Colorless')))
        )
      : champion
        ? champion.domains.filter((d) => d !== 'Colorless')
        : [];

  const legendSamples = legends.reduce((sum, leg) => {
    const b = top4Meta?.byLegend[getWizardCanonicalKey(leg)];
    return sum + (b?.sampleSize ?? 0);
  }, 0);

  const anchorText = `${legends.map((l) => l.text).join(' ')} ${champion?.text ?? ''}`;
  const anchorMechanics = detectMechanics(anchorText);
  const anchorTags = new Set<string>([
    ...legends.flatMap((l) => l.tags),
    ...(champion?.tags ?? []),
  ]);

  const detectedThemes = anchorMechanics.map((m) => (zh ? m.zh : m.en));

  const signaturesAndChamps: RecommendedCardItem[] = [];
  const usedKeys = new Set<string>();

  const markUsed = (card: RiftCard) => usedKeys.add(getWizardCanonicalKey(card));
  const isUsed = (card: RiftCard) => usedKeys.has(getWizardCanonicalKey(card));

  const resolveQty = (defaultQty: number, maxQty: number, top4?: Top4InclusionInfo) => {
    if (top4 && top4.avgQty > 0) {
      return Math.min(maxQty, Math.max(1, Math.round(top4.avgQty)));
    }
    return defaultQty;
  };

  // 1. Signature cards & Champion copies
  for (const legend of legends) {
    const sigs = pool.filter(
      (c) =>
        c.supertype === 'Signature' &&
        c.type !== 'Legend' &&
        !isUsed(c) &&
        cardMatchesLegendTag(c, legend) &&
        cardMatchesDomains(c, allowedDomains)
    );
    for (const sig of sigs) {
      markUsed(sig);
      const top4 = getTop4Inclusion(sig, legends, allowedDomains, top4Meta);
      signaturesAndChamps.push({
        card: sig,
        category: 'signature',
        suggestedQty: resolveQty(3, 3, top4),
        maxQty: 3,
        reasons: [zh ? `專屬 Signature (${legend.tags.join('/')})` : `Signature for ${legend.tags.join('/')}`],
        score: 100,
        top4,
      });
    }
  }

  if (champion) {
    markUsed(champion);
    const top4 = getTop4Inclusion(champion, legends, allowedDomains, top4Meta);
    // Top 4 stats count total copies including Chosen Champion; main deck max is 2 extra copies
    const mainAvg = top4 ? Math.max(1, Math.round(top4.avgQty - 1)) : 2;
    signaturesAndChamps.push({
      card: champion,
      category: 'signature',
      suggestedQty: Math.min(2, mainAvg),
      maxQty: 2,
      reasons: [
        zh
          ? '額外主牌副本 (含指定英雄共最多 3 張)'
          : 'Extra Main copies (max 3 incl. Chosen Champion)',
      ],
      score: 95,
      top4,
    });
  }

  if (legends.length > 0) {
    const altChamps = pool.filter(
      (c) =>
        c.type === 'Unit' &&
        c.supertype === 'Champion' &&
        !isUsed(c) &&
        legends.some((l) => cardMatchesLegendTag(c, l)) &&
        cardMatchesDomains(c, allowedDomains)
    );
    for (const ac of altChamps) {
      markUsed(ac);
      const top4 = getTop4Inclusion(ac, legends, allowedDomains, top4Meta);
      signaturesAndChamps.push({
        card: ac,
        category: 'signature',
        suggestedQty: resolveQty(2, 3, top4),
        maxQty: 3,
        reasons: [zh ? `同傳奇系列英雄` : `Matching Legend Champion`],
        score: 85,
        top4,
      });
    }
  }

  signaturesAndChamps.sort(sortByTop4ThenScore);

  // 2. Synergy cards (Unit / Spell / Gear in allowedDomains) + high Top 4 inclusion staples
  const mainPool = pool.filter((c) => {
    if (c.type !== 'Unit' && c.type !== 'Spell' && c.type !== 'Gear') return false;
    if (c.supertype === 'Token') return false;
    if (isUsed(c)) return false;
    if (!cardMatchesDomains(c, allowedDomains)) return false;
    if (
      c.supertype === 'Signature' &&
      legends.length > 0 &&
      !legends.some((l) => cardMatchesLegendTag(c, l))
    ) {
      return false;
    }
    return true;
  });

  const scoredSynergy: RecommendedCardItem[] = [];
  for (const card of mainPool) {
    let score = 0;
    const reasons: string[] = [];
    const top4 = getTop4Inclusion(card, legends, allowedDomains, top4Meta);

    const sharedTags = card.tags.filter((tg) => anchorTags.has(tg));
    if (sharedTags.length > 0) {
      score += 32 * sharedTags.length;
      reasons.push(zh ? `標籤配合: ${sharedTags[0]}` : `Tag: ${sharedTags[0]}`);
    }

    const cardMechs = detectMechanics(card.text);
    for (const m of cardMechs) {
      if (anchorMechanics.some((am) => am.id === m.id)) {
        score += 22;
        if (reasons.length < 2) {
          reasons.push(zh ? `機制: ${m.zh}` : `Synergy: ${m.en}`);
        }
      }
    }

    if (
      card.type === 'Spell' &&
      anchorMechanics.some((m) => m.id === 'spell') &&
      (card.energy ?? 99) <= 3
    ) {
      score += 12;
    }
    if (card.type === 'Gear' && anchorMechanics.some((m) => m.id === 'gear')) {
      score += 24;
      if (reasons.length === 0) reasons.push(zh ? '裝備主題' : 'Gear Synergy');
    }

    // Boost & surface proven Top 4 Legend staples directly
    if (top4 && top4.scope === 'legend' && top4.pct >= 30) {
      score += Math.round(top4.pct * 0.65);
      if (reasons.length === 0) {
        reasons.push(zh ? 'Top 4 主流核心' : 'Top 4 Core Staple');
      }
    }

    if (score > 0) {
      const e = card.energy ?? 3;
      if (e >= 1 && e <= 4) score += 6;
      const defaultQty = e <= 4 ? 3 : 2;
      scoredSynergy.push({
        card,
        category: 'synergy',
        suggestedQty: resolveQty(defaultQty, 3, top4),
        maxQty: 3,
        reasons,
        score,
        top4,
      });
    }
  }

  scoredSynergy.sort(sortByTop4ThenScore);

  const synergyCards = scoredSynergy.slice(0, 18);
  for (const item of synergyCards) markUsed(item.card);

  // 3. Essentials & Curve Staples
  const essentialCandidates = mainPool.filter((c) => !isUsed(c));
  const scoredEssentials: RecommendedCardItem[] = [];

  for (const card of essentialCandidates) {
    let score = 0;
    const reasons: string[] = [];
    const e = card.energy ?? 99;
    const txt = card.text.toLowerCase();
    const top4 = getTop4Inclusion(card, legends, allowedDomains, top4Meta);

    if (card.type === 'Unit' && e <= 3) {
      const m = card.might ?? 0;
      if (m >= e || /accelerate|shield|tank|vision|ambush|deflect/.test(txt)) {
        score += 25 + Math.min(m, 5);
        reasons.push(zh ? `前期壓場 (${e} 費)` : `Early Curve (${e}E)`);
      }
    } else if (
      card.type === 'Spell' &&
      (/deal \d+|damage|kill|destroy|stun|return .* to its owner|counter/.test(txt) ||
        txt.includes('[reaction]') ||
        txt.includes('[action]'))
    ) {
      score += e <= 3 ? 28 : 20;
      reasons.push(zh ? '解場 / 互動法術' : 'Removal / Interaction');
    } else if (/draw \d+|draw a card|channel/.test(txt)) {
      score += 22;
      reasons.push(zh ? '資源 / 過牌' : 'Card Flow / Ramp');
    } else if (card.type === 'Unit' && e >= 5 && (card.might ?? 0) >= 5) {
      score += 18 + Math.min(card.might ?? 0, 7);
      reasons.push(zh ? '高戰力終結單位' : 'High-Might Finisher');
    }

    if (top4 && top4.pct >= 25) {
      score += Math.round(top4.pct * 0.45);
      if (reasons.length === 0) {
        reasons.push(
          top4.scope === 'domain'
            ? zh
              ? `${top4.scopeLabel} 領域 Top 4 常用`
              : `${top4.scopeLabel} Top 4 Staple`
            : zh
              ? 'Top 4 常用配置'
              : 'Top 4 Staple'
        );
      }
    }

    if (score > 0) {
      const defaultQty = e <= 4 ? 3 : 2;
      scoredEssentials.push({
        card,
        category: 'essential',
        suggestedQty: resolveQty(defaultQty, 3, top4),
        maxQty: 3,
        reasons,
        score,
        top4,
      });
    }
  }

  scoredEssentials.sort(sortByTop4ThenScore);
  const early = scoredEssentials
    .filter((i) => i.card.type === 'Unit' && (i.card.energy ?? 99) <= 3)
    .slice(0, 7);
  const spells = scoredEssentials.filter((i) => i.card.type === 'Spell').slice(0, 6);
  const late = scoredEssentials
    .filter((i) => !early.includes(i) && !spells.includes(i))
    .slice(0, 5);
  const essentialCards = [...early, ...spells, ...late].sort(sortByTop4ThenScore);

  // 4. Battlefields (max 1 per Battlefield)
  const bfCandidates = pool.filter((c) => c.type === 'Battlefield');
  const scoredBfs: RecommendedCardItem[] = bfCandidates.map((bf) => {
    let score = 10;
    const reasons: string[] = [];
    const top4 = getTop4Inclusion(bf, legends, allowedDomains, top4Meta);
    const bfMechs = detectMechanics(bf.text);
    for (const m of bfMechs) {
      if (anchorMechanics.some((am) => am.id === m.id)) {
        score += 25;
        reasons.push(zh ? `契合: ${m.zh}` : `Fits: ${m.en}`);
      }
    }
    if (reasons.length === 0) {
      reasons.push(zh ? '通用戰場' : 'Solid Battlefield');
    }
    return {
      card: bf,
      category: 'battlefield',
      suggestedQty: 1,
      maxQty: 1,
      reasons: reasons.slice(0, 2),
      score,
      top4,
    };
  });
  scoredBfs.sort(sortByTop4ThenScore);
  const battlefields = scoredBfs.slice(0, 9);

  // 5. Runes matching allowedDomains
  const runePool = pool.filter(
    (c) =>
      c.type === 'Rune' &&
      (allowedDomains.length === 0 ||
        c.domains.some((d) => allowedDomains.includes(d)))
  );
  const runes: RecommendedCardItem[] = runePool.map((rc) => {
    const top4 = getTop4Inclusion(rc, legends, allowedDomains, top4Meta);
    const defaultQty = runePool.length > 0 ? Math.floor(12 / runePool.length) : 6;
    return {
      card: rc,
      category: 'rune',
      suggestedQty: resolveQty(defaultQty, 12, top4),
      maxQty: 12,
      reasons: [zh ? '對應 Legend 領域符文' : 'Matches Legend Domain'],
      score: 50,
      top4,
    };
  });

  return {
    signaturesAndChamps,
    synergyCards,
    essentialCards,
    battlefields,
    runes,
    detectedThemes,
    top4LegendSamples: legendSamples,
    top4TotalDecks: top4Meta?.totalTop4Decks ?? 0,
  };
}
