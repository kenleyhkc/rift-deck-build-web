import { Domain, Locale, RiftCard } from '../types/riftbound';
import {
  cardMatchesDomains,
  cardMatchesLegendTag,
  getPrimaryPrintingScore,
} from './rules';

const VARIANT_SUFFIX_RE =
  /\s*\((Alternate Art|GG EZ|Launch Exclusive|Metal|Overnumbered|Signature|Starter|Ultimate)\)$/i;

/**
 * Normalizes a card name across punctuation variants (e.g. "Vi - Destructive" vs "Vi, Destructive")
 * so the wizard does not present duplicate cards in pickers.
 */
export function getWizardCanonicalKey(card: RiftCard): string {
  const base = card.name
    .replace(VARIANT_SUFFIX_RE, '')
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
}

export interface DeckRecommendations {
  signaturesAndChamps: RecommendedCardItem[];
  synergyCards: RecommendedCardItem[];
  essentialCards: RecommendedCardItem[];
  battlefields: RecommendedCardItem[];
  runes: RecommendedCardItem[];
  detectedThemes: string[];
}

export function buildDeckRecommendations(
  legendOrLegends: RiftCard | RiftCard[] | null,
  champion: RiftCard | null,
  pool: RiftCard[],
  locale: Locale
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
      signaturesAndChamps.push({
        card: sig,
        category: 'signature',
        suggestedQty: 3,
        maxQty: 3,
        reasons: [zh ? `專屬 Signature (${legend.tags.join('/')})` : `Signature for ${legend.tags.join('/')}`],
        score: 100,
      });
    }
  }

  if (champion) {
    markUsed(champion);
    signaturesAndChamps.push({
      card: champion,
      category: 'signature',
      suggestedQty: 2,
      maxQty: 2,
      reasons: [
        zh
          ? '額外主牌副本 (含指定英雄共最多 3 張)'
          : 'Extra Main copies (max 3 incl. Chosen Champion)',
      ],
      score: 95,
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
      signaturesAndChamps.push({
        card: ac,
        category: 'signature',
        suggestedQty: 2,
        maxQty: 3,
        reasons: [zh ? `同傳奇系列英雄` : `Matching Legend Champion`],
        score: 85,
      });
    }
  }

  // 2. Synergy cards (Unit / Spell / Gear in allowedDomains)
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

    // Bonus for spell-heavy legends recommending cheap spells, or gear legends recommending gears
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

    if (score > 0) {
      // Slightly prefer playable curve cards (energy 1-5)
      const e = card.energy ?? 3;
      if (e >= 1 && e <= 4) score += 6;
      const suggestedQty = e <= 4 ? 3 : 2;
      scoredSynergy.push({
        card,
        category: 'synergy',
        suggestedQty,
        maxQty: 3,
        reasons,
        score,
      });
    }
  }

  scoredSynergy.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return (a.card.energy ?? 99) - (b.card.energy ?? 99);
  });

  const synergyCards = scoredSynergy.slice(0, 18);
  for (const item of synergyCards) markUsed(item.card);

  // 3. Essentials & Curve Staples (balanced early units, removal/interaction, draw, finishers)
  const essentialCandidates = mainPool.filter((c) => !isUsed(c));
  const scoredEssentials: RecommendedCardItem[] = [];

  for (const card of essentialCandidates) {
    let score = 0;
    const reasons: string[] = [];
    const e = card.energy ?? 99;
    const txt = card.text.toLowerCase();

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

    if (score > 0) {
      scoredEssentials.push({
        card,
        category: 'essential',
        suggestedQty: e <= 4 ? 3 : 2,
        maxQty: 3,
        reasons,
        score,
      });
    }
  }

  // Interleave roles so user gets early units, spells, and finishers rather than all one type
  scoredEssentials.sort((a, b) => b.score - a.score);
  const early = scoredEssentials.filter((i) => i.card.type === 'Unit' && (i.card.energy ?? 99) <= 3).slice(0, 7);
  const spells = scoredEssentials.filter((i) => i.card.type === 'Spell').slice(0, 6);
  const late = scoredEssentials.filter(
    (i) => !early.includes(i) && !spells.includes(i)
  ).slice(0, 5);
  const essentialCards = [...early, ...spells, ...late];

  // 4. Battlefields (max 1 per Battlefield)
  const bfCandidates = pool.filter((c) => c.type === 'Battlefield');
  const scoredBfs: RecommendedCardItem[] = bfCandidates.map((bf) => {
    let score = 10;
    const reasons: string[] = [];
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
    };
  });
  scoredBfs.sort((a, b) => b.score - a.score || a.card.name.localeCompare(b.card.name));
  const battlefields = scoredBfs.slice(0, 9);

  // 5. Runes matching allowedDomains
  const runePool = pool.filter(
    (c) =>
      c.type === 'Rune' &&
      (allowedDomains.length === 0 ||
        c.domains.some((d) => allowedDomains.includes(d)))
  );
  const runes: RecommendedCardItem[] = runePool.map((rc) => ({
    card: rc,
    category: 'rune',
    suggestedQty: runePool.length > 0 ? Math.floor(12 / runePool.length) : 6,
    maxQty: 12,
    reasons: [zh ? '對應 Legend 領域符文' : 'Matches Legend Domain'],
    score: 50,
  }));

  return {
    signaturesAndChamps,
    synergyCards,
    essentialCards,
    battlefields,
    runes,
    detectedThemes,
  };
}
