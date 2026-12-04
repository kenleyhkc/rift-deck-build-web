import { Deck, Locale, RiftCard } from '../types/riftbound';
import { validateDeck } from './rules';

export type EnvTagTone = 'archetype' | 'env' | 'warn';

export interface EnvTag {
  id: string;
  label: string;
  tone: EnvTagTone;
  hint: string;
}

/** User-selectable environment presets shown in the My Decks tag editor. */
export const ENV_TAG_PRESETS: { id: string; zh: string; en: string }[] = [
  { id: 'ladder', zh: '天梯 Ladder', en: 'Ladder' },
  { id: 'tournament', zh: '正式賽事 Tournament', en: 'Tournament' },
  { id: 'store', zh: '店賽 Store Event', en: 'Store Event' },
  { id: 'casual', zh: '休閒 Casual', en: 'Casual' },
  { id: 'budget', zh: '平價 Budget', en: 'Budget' },
  { id: 'beginner', zh: '新手友善', en: 'Beginner Friendly' },
  { id: 'testing', zh: '測試中 Testing', en: 'Testing' },
  { id: 'anti-aggro', zh: '針對快攻', en: 'Anti-Aggro' },
  { id: 'anti-control', zh: '針對控制', en: 'Anti-Control' },
];

export function getPresetLabel(tag: string, locale: Locale): string {
  const preset = ENV_TAG_PRESETS.find((p) => p.id === tag);
  if (!preset) return tag;
  return locale === 'zh-Hant' ? preset.zh : preset.en;
}

const INTERACTION_RE =
  /deal \d+|damage to|kill|destroy|\bstun\b|return .* to (its owner|hand)|counter|banish/i;

/**
 * Derives archetype + suitable-environment tags from a deck's composition.
 * Heuristics: energy curve, unit/spell ratio, interaction density, legality & sideboard.
 */
export function analyzeDeckEnvironment(
  deck: Deck,
  cardMap: Map<string, RiftCard>,
  locale: Locale
): EnvTag[] {
  const zh = locale === 'zh-Hant';
  const tags: EnvTag[] = [];

  const entries = [...deck.main];
  if (deck.championId) entries.push({ cardId: deck.championId, qty: 1 });

  let total = 0;
  let energySum = 0;
  let energyCount = 0;
  let units = 0;
  let spells = 0;
  let cheap = 0;
  let expensive = 0;
  let interaction = 0;

  for (const e of entries) {
    const card = cardMap.get(e.cardId);
    if (!card) continue;
    total += e.qty;
    if (card.energy !== null && card.energy !== undefined) {
      energySum += card.energy * e.qty;
      energyCount += e.qty;
      if (card.energy <= 2) cheap += e.qty;
      if (card.energy >= 5) expensive += e.qty;
    }
    if (card.type === 'Unit') units += e.qty;
    if (card.type === 'Spell') {
      spells += e.qty;
      if (INTERACTION_RE.test(card.text)) interaction += e.qty;
    }
  }

  if (total < 10) {
    tags.push({
      id: 'wip',
      label: zh ? '構築中' : 'In Progress',
      tone: 'warn',
      hint: zh ? '主牌不足 10 張，暫無法判斷環境' : 'Fewer than 10 main cards — too early to classify',
    });
    return tags;
  }

  const avg = energyCount > 0 ? energySum / energyCount : 0;
  const unitRatio = units / total;
  const spellRatio = spells / total;
  const cheapRatio = cheap / total;
  const avgText = avg.toFixed(1);

  // Archetype
  let archetype: 'aggro' | 'tempo' | 'control' | 'midrange';
  if (avg <= 2.8 && unitRatio >= 0.5 && cheapRatio >= 0.3) archetype = 'aggro';
  else if (avg >= 3.6 || (interaction >= 10 && avg >= 3.0) || expensive / total >= 0.25)
    archetype = 'control';
  else if (spellRatio >= 0.35 && avg <= 3.3) archetype = 'tempo';
  else archetype = 'midrange';

  const archetypeMeta = {
    aggro: { zh: '快攻 Aggro', en: 'Aggro' },
    tempo: { zh: '節奏 Tempo', en: 'Tempo' },
    control: { zh: '控制 Control', en: 'Control' },
    midrange: { zh: '中速 Midrange', en: 'Midrange' },
  }[archetype];

  tags.push({
    id: `arch-${archetype}`,
    label: zh ? archetypeMeta.zh : archetypeMeta.en,
    tone: 'archetype',
    hint: zh
      ? `平均費用 ${avgText} · 單位 ${Math.round(unitRatio * 100)}% · 解場 ${interaction} 張`
      : `Avg energy ${avgText} · Units ${Math.round(unitRatio * 100)}% · Interaction ${interaction}`,
  });

  // Environment suitability
  const report = validateDeck(deck, cardMap, locale);
  const sideCount = deck.sideboard.reduce((s, e) => s + e.qty, 0);

  if (report.isLegal) {
    if (archetype === 'aggro' || archetype === 'tempo') {
      tags.push({
        id: 'env-ladder',
        label: zh ? '適合天梯' : 'Ladder Ready',
        tone: 'env',
        hint: zh ? '合法且節奏快，適合大量對局的天梯環境' : 'Legal and fast — good for high-volume ladder',
      });
    }
    if (sideCount >= 5) {
      tags.push({
        id: 'env-bo3',
        label: zh ? '適合 Bo3 賽事' : 'Bo3 Tournament',
        tone: 'env',
        hint: zh ? `合法且備牌 ${sideCount} 張，可應對賽間調整` : `Legal with ${sideCount}-card sideboard`,
      });
    } else {
      tags.push({
        id: 'env-bo1',
        label: zh ? '適合 Bo1' : 'Bo1 Ready',
        tone: 'env',
        hint: zh ? '合法，但備牌不足 5 張，較適合單局制' : 'Legal, but sideboard under 5 cards',
      });
    }
  } else {
    tags.push({
      id: 'env-casual',
      label: zh ? '僅限休閒' : 'Casual Only',
      tone: 'warn',
      hint: zh ? '尚未符合構築規範，僅適合休閒對戰' : 'Not yet legal for sanctioned play',
    });
  }

  if (interaction >= 8 || (archetype !== 'aggro' && cheapRatio >= 0.35)) {
    tags.push({
      id: 'env-anti-aggro',
      label: zh ? '可對抗快攻' : 'Good vs Aggro',
      tone: 'env',
      hint: zh ? '解場或低費防守充足' : 'Plenty of interaction / cheap blockers',
    });
  }
  if (archetype === 'aggro' || archetype === 'tempo') {
    tags.push({
      id: 'env-anti-control',
      label: zh ? '可壓制控制' : 'Good vs Control',
      tone: 'env',
      hint: zh ? '低曲線可在控制牌組成形前施壓' : 'Low curve pressures slow decks early',
    });
  }

  return tags;
}
