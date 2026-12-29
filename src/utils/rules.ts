import {
  Deck,
  DeckEntry,
  DeckLegalityReport,
  DeckZone,
  Domain,
  GroupByOption,
  LegalityCheck,
  Locale,
  RiftCard,
  SortByOption,
} from '../types/riftbound';

const VARIANT_SUFFIX_RE =
  /\s*\((Alternate Art|GG EZ|Launch Exclusive|Metal|Overnumbered|Signature|Starter|Ultimate)\)$/i;

const SET_PRIORITY: Record<string, number> = {
  OGN: 1,
  SFD: 2,
  UNL: 3,
  VEN: 4,
  RAD: 5,
  OGS: 6,
  OPP: 7,
  PR: 8,
  JDG: 9,
};

export function getCanonicalName(name: string): string {
  return name.replace(VARIANT_SUFFIX_RE, '').trim();
}

export function getPrimaryPrintingScore(card: RiftCard): number {
  let score = (SET_PRIORITY[card.setId] ?? 99) * 10;
  if (card.altArt) score += 100;
  if (card.overnumbered) score += 120;
  if (card.signature) score += 140;
  if (VARIANT_SUFFIX_RE.test(card.name)) score += 50;
  return score;
}

export function deduplicateCanonicalCards(cards: RiftCard[]): RiftCard[] {
  const bestByCanonical = new Map<string, RiftCard>();
  for (const card of cards) {
    const key = `${card.type}:${getCanonicalName(card.name).toLowerCase()}`;
    const existing = bestByCanonical.get(key);
    if (!existing || getPrimaryPrintingScore(card) < getPrimaryPrintingScore(existing)) {
      bestByCanonical.set(key, card);
    }
  }
  return Array.from(bestByCanonical.values());
}

export function getPrintingsForCard(card: RiftCard, allCards: RiftCard[]): RiftCard[] {
  const target = getCanonicalName(card.name).toLowerCase();
  return allCards
    .filter((c) => c.type === card.type && getCanonicalName(c.name).toLowerCase() === target)
    .sort((a, b) => getPrimaryPrintingScore(a) - getPrimaryPrintingScore(b));
}

export function getDeckDomainIdentity(
  deck: Deck,
  cardMap: Map<string, RiftCard>
): Domain[] {
  if (deck.legendId) {
    const legend = cardMap.get(deck.legendId);
    if (legend && legend.domains.length > 0) {
      return legend.domains.filter((d) => d !== 'Colorless');
    }
  }
  const set = new Set<Domain>();
  const inspect = (id: string | null) => {
    if (!id) return;
    const c = cardMap.get(id);
    if (!c) return;
    for (const d of c.domains) {
      if (d !== 'Colorless') set.add(d);
    }
  };
  inspect(deck.championId);
  for (const e of deck.main) inspect(e.cardId);
  for (const e of deck.runes) inspect(e.cardId);
  return Array.from(set);
}

export function cardMatchesDomains(card: RiftCard, allowed: Domain[]): boolean {
  if (allowed.length === 0) return true;
  const nonColorless = card.domains.filter((d) => d !== 'Colorless');
  if (nonColorless.length === 0) return true;
  return nonColorless.every((d) => allowed.includes(d));
}

export function cardMatchesLegendTag(card: RiftCard, legend: RiftCard | undefined): boolean {
  if (!legend) return true;
  if (legend.tags.length === 0) return true;
  return card.tags.some((t) => legend.tags.includes(t));
}

export function sumQty(entries: DeckEntry[]): number {
  return entries.reduce((acc, e) => acc + e.qty, 0);
}

export function validateDeck(
  deck: Deck,
  cardMap: Map<string, RiftCard>,
  locale: Locale = 'zh-Hant'
): DeckLegalityReport {
  const zh = locale === 'zh-Hant';
  const legend = deck.legendId ? cardMap.get(deck.legendId) : undefined;
  const champion = deck.championId ? cardMap.get(deck.championId) : undefined;
  const allowedDomains = legend ? legend.domains.filter((d) => d !== 'Colorless') : [];

  const mainQty = sumQty(deck.main);
  const mainWithChamp = mainQty + (champion ? 1 : 0);
  const runeCount = sumQty(deck.runes);
  const battlefieldCount = sumQty(deck.battlefields);
  const sideboardCount = sumQty(deck.sideboard);

  const violationsByCardName: Record<string, string[]> = {};
  const addViolation = (cardName: string, msg: string) => {
    const key = getCanonicalName(cardName);
    if (!violationsByCardName[key]) violationsByCardName[key] = [];
    if (!violationsByCardName[key].includes(msg)) {
      violationsByCardName[key].push(msg);
    }
  };

  // Track copy limits across Champion + Main + Sideboard
  const copyCounts = new Map<string, number>();
  const trackCopies = (card: RiftCard, qty: number) => {
    const key = getCanonicalName(card.name);
    copyCounts.set(key, (copyCounts.get(key) ?? 0) + qty);
  };

  if (champion) {
    trackCopies(champion, 1);
    if (champion.type !== 'Unit' || champion.supertype !== 'Champion') {
      addViolation(
        champion.name,
        zh ? '指定英雄必須是 Champion 單位' : 'Chosen Champion must be a Champion Unit'
      );
    }
    if (legend && !cardMatchesLegendTag(champion, legend)) {
      addViolation(
        champion.name,
        zh
          ? `需對應傳奇角色 (${legend.tags.join('/')})`
          : `Must match Legend (${legend.tags.join('/')})`
      );
    }
    if (legend && !cardMatchesDomains(champion, allowedDomains)) {
      addViolation(
        champion.name,
        zh ? '領域與 Legend 不符' : 'Outside Legend domain identity'
      );
    }
  }

  const checkMainOrSideEntry = (entry: DeckEntry, isSide: boolean) => {
    const card = cardMap.get(entry.cardId);
    if (!card) return;
    trackCopies(card, entry.qty);

    if (card.type === 'Legend' || card.type === 'Rune' || card.type === 'Battlefield') {
      addViolation(
        card.name,
        zh
          ? `${card.type} 不可放入${isSide ? '備牌' : '主牌組'}`
          : `${card.type} cannot be in ${isSide ? 'Sideboard' : 'Main Deck'}`
      );
    }
    if (card.supertype === 'Token') {
      addViolation(card.name, zh ? 'Token 不可加入牌組' : 'Tokens cannot be in deck');
    }
    if (legend && !cardMatchesDomains(card, allowedDomains)) {
      addViolation(
        card.name,
        zh ? '領域超出 Legend 身分' : 'Outside Legend domain identity'
      );
    }
    if (card.supertype === 'Signature' && legend && !cardMatchesLegendTag(card, legend)) {
      addViolation(
        card.name,
        zh
          ? `專屬卡 Signature 僅能搭配 ${card.tags.join('/')}`
          : `Signature card requires matching Legend (${card.tags.join('/')})`
      );
    }
  };

  for (const e of deck.main) checkMainOrSideEntry(e, false);
  for (const e of deck.sideboard) checkMainOrSideEntry(e, true);

  for (const [canonName, count] of copyCounts.entries()) {
    if (count > 3) {
      addViolation(
        canonName,
        zh
          ? `超過 3 張上限 (目前共 ${count} 張，含 Chosen Champion/備牌)`
          : `Exceeds 3-copy limit (${count} across Champion + Main + Sideboard)`
      );
    }
  }

  for (const e of deck.runes) {
    const card = cardMap.get(e.cardId);
    if (!card) continue;
    if (card.type !== 'Rune') {
      addViolation(card.name, zh ? '符文區僅能放 Rune' : 'Rune Deck only accepts Runes');
    }
    if (legend && !cardMatchesDomains(card, allowedDomains)) {
      addViolation(card.name, zh ? '符文領域與 Legend 不符' : 'Rune outside Legend domains');
    }
  }

  const bfCounts = new Map<string, number>();
  for (const e of deck.battlefields) {
    const card = cardMap.get(e.cardId);
    if (!card) continue;
    const key = getCanonicalName(card.name);
    bfCounts.set(key, (bfCounts.get(key) ?? 0) + e.qty);
    if (card.type !== 'Battlefield') {
      addViolation(
        card.name,
        zh ? '戰場區僅能放 Battlefield' : 'Battlefields zone only accepts Battlefields'
      );
    }
  }
  for (const [bfName, cnt] of bfCounts.entries()) {
    if (cnt > 1) {
      addViolation(bfName, zh ? '同名戰場最多 1 張' : 'Max 1 copy per Battlefield');
    }
  }

  const isCasual = deck.format === 'Casual';
  const mainTargetOk = isCasual ? mainWithChamp >= 1 : mainWithChamp === 40;
  const runeTargetOk = isCasual ? true : runeCount === 12;
  const bfTargetOk = isCasual ? true : battlefieldCount === 3;
  const sideOk = sideboardCount <= 10;
  const noCardErrors = Object.keys(violationsByCardName).length === 0;

  const checks: LegalityCheck[] = [
    {
      id: 'legend',
      passed: Boolean(legend && legend.type === 'Legend'),
      label: zh ? '1 張傳奇 Legend' : '1 Legend',
      detail: legend ? legend.name : zh ? '尚未選擇' : 'Missing',
    },
    {
      id: 'champion',
      passed: Boolean(champion && champion.type === 'Unit' && champion.supertype === 'Champion'),
      label: zh ? '1 張指定英雄 Chosen Champion' : '1 Chosen Champion',
      detail: champion ? champion.name : zh ? '尚未選擇' : 'Missing',
    },
    {
      id: 'main',
      passed: mainTargetOk,
      label: zh ? '主牌組 40 張（含指定英雄）' : '40 Main Deck (incl. Chosen Champion)',
      detail: `${mainWithChamp} / 40 (${mainQty} + ${champion ? 1 : 0})`,
    },
    {
      id: 'runes',
      passed: runeTargetOk,
      label: zh ? '符文牌組 12 張' : '12 Rune Deck',
      detail: `${runeCount} / 12`,
    },
    {
      id: 'battlefields',
      passed: bfTargetOk,
      label: zh ? '戰場 3 張（不同名）' : '3 Distinct Battlefields',
      detail: `${battlefieldCount} / 3`,
    },
    {
      id: 'sideboard',
      passed: sideOk,
      label: zh ? '備牌 0–10 張' : '0–10 Sideboard',
      detail: `${sideboardCount} / 10`,
    },
    {
      id: 'rules',
      passed: noCardErrors,
      label: zh ? '領域一致性與 3 張上限' : 'Domain Identity & 3-Copy Limit',
      detail: noCardErrors
        ? zh
          ? '全部符合'
          : 'No violations'
        : zh
          ? `${Object.keys(violationsByCardName).length} 張卡牌有違規`
          : `${Object.keys(violationsByCardName).length} card(s) flagged`,
    },
  ];

  const isLegal = checks.every((c) => c.passed);

  return {
    isLegal,
    checks,
    violationsByCardName,
    mainCount: mainQty,
    runeCount,
    battlefieldCount,
    sideboardCount,
    totalDeckCards: mainWithChamp,
  };
}

export interface ResolvedDeckItem {
  entry: DeckEntry;
  card: RiftCard;
  zone: DeckZone;
}

const RARITY_ORDER: Record<string, number> = {
  Common: 1,
  Uncommon: 2,
  Rare: 3,
  Epic: 4,
  Showcase: 5,
  Promo: 6,
};

export function sortResolvedItems(
  items: ResolvedDeckItem[],
  sortBy: SortByOption
): ResolvedDeckItem[] {
  return [...items].sort((a, b) => {
    if (sortBy === 'energy') {
      const ea = a.card.energy ?? 99;
      const eb = b.card.energy ?? 99;
      if (ea !== eb) return ea - eb;
    } else if (sortBy === 'might') {
      const ma = a.card.might ?? -1;
      const mb = b.card.might ?? -1;
      if (ma !== mb) return mb - ma;
    } else if (sortBy === 'rarity') {
      const ra = RARITY_ORDER[a.card.rarity ?? ''] ?? 0;
      const rb = RARITY_ORDER[b.card.rarity ?? ''] ?? 0;
      if (ra !== rb) return rb - ra;
    }
    return a.card.name.localeCompare(b.card.name);
  });
}

export interface GroupedCards {
  key: string;
  label: string;
  items: ResolvedDeckItem[];
  totalQty: number;
}

export function groupResolvedItems(
  items: ResolvedDeckItem[],
  groupBy: GroupByOption,
  sortBy: SortByOption,
  locale: Locale
): GroupedCards[] {
  const sorted = sortResolvedItems(items, sortBy);
  const groups = new Map<string, { label: string; order: number; items: ResolvedDeckItem[] }>();
  const zh = locale === 'zh-Hant';

  const typeLabels: Record<string, [string, number]> = {
    Unit: [zh ? '單位 Units' : 'Units', 1],
    Spell: [zh ? '法術 Spells' : 'Spells', 2],
    Gear: [zh ? '裝備 Gear' : 'Gear', 3],
    Rune: [zh ? '符文 Runes' : 'Runes', 4],
    Battlefield: [zh ? '戰場 Battlefields' : 'Battlefields', 5],
    Legend: [zh ? '傳奇 Legend' : 'Legend', 0],
  };

  for (const item of sorted) {
    let key = '';
    let label = '';
    let order = 50;

    if (groupBy === 'type') {
      if (item.card.supertype === 'Signature') {
        key = 'Signature';
        label = zh ? `專屬卡牌 Signature (${item.card.type})` : `Signature ${item.card.type}s`;
        order = 0.5;
      } else {
        key = item.card.type;
        const meta = typeLabels[item.card.type] ?? [item.card.type, 10];
        label = meta[0];
        order = meta[1];
      }
    } else if (groupBy === 'energy') {
      const e = item.card.energy;
      if (e === null || e === undefined) {
        key = 'none';
        label = zh ? '無費用 (Runes / Battlefields)' : 'No Cost';
        order = 99;
      } else if (e >= 7) {
        key = '7+';
        label = zh ? '7+ 能量' : '7+ Energy';
        order = 7;
      } else {
        key = String(e);
        label = zh ? `${e} 能量` : `${e} Energy`;
        order = e;
      }
    } else if (groupBy === 'domain') {
      const dom = item.card.domains.join(' / ') || 'Colorless';
      key = dom;
      label = dom;
      order = item.card.domains.length > 1 ? 0 : 1;
    } else if (groupBy === 'rarity') {
      const r = item.card.rarity ?? 'Unknown';
      key = r;
      label = r;
      order = 10 - (RARITY_ORDER[r] ?? 0);
    } else if (groupBy === 'tag') {
      const tag = item.entry.customTag?.trim() || (zh ? '未分類 (Untagged)' : 'Untagged');
      key = tag.toLowerCase();
      label = tag;
      order = item.entry.customTag?.trim() ? 1 : 99;
    }

    if (!groups.has(key)) {
      groups.set(key, { label, order, items: [] });
    }
    groups.get(key)!.items.push(item);
  }

  return Array.from(groups.entries())
    .sort(([, a], [, b]) => {
      if (a.order !== b.order) return a.order - b.order;
      return a.label.localeCompare(b.label);
    })
    .map(([key, g]) => ({
      key,
      label: g.label,
      items: g.items,
      totalQty: g.items.reduce((s, i) => s + i.entry.qty, 0),
    }));
}

export function exportDeckAsText(deck: Deck, cardMap: Map<string, RiftCard>): string {
  return formatDeckExport(deck, cardMap, 'standard', {
    includeSetId: false,
    includeSideboard: true,
    includeConsidering: true,
    includePrimer: false,
  });
}

export type ExportFormat = 'standard' | 'plain' | 'markdown' | 'csv' | 'json';

export interface ExportOptions {
  includeSetId: boolean;
  includeSideboard: boolean;
  includeConsidering: boolean;
  includePrimer: boolean;
}

function formatCardLine(
  qty: number,
  card: RiftCard,
  includeSetId: boolean
): string {
  return includeSetId ? `${qty} ${card.name} [${card.setId}]` : `${qty} ${card.name}`;
}

function csvEscape(value: string | number | null | undefined): string {
  const s = value === null || value === undefined ? '' : String(value);
  if (/[",\n\r]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export function formatDeckExport(
  deck: Deck,
  cardMap: Map<string, RiftCard>,
  format: ExportFormat,
  options: ExportOptions
): string {
  if (format === 'json') {
    const payload = {
      ...deck,
      sideboard: options.includeSideboard ? deck.sideboard : [],
      considering: options.includeConsidering ? deck.considering : [],
      primer: options.includePrimer ? deck.primer : '',
    };
    return JSON.stringify(payload, null, 2);
  }

  if (format === 'csv') {
    const rows: string[] = [
      'Zone,Qty,Name,Type,Supertype,Domains,Energy,Power,Might,Rarity,Set,RiftboundId,CustomTag',
    ];
    const pushRow = (zone: string, qty: number, card: RiftCard, tag?: string) => {
      rows.push(
        [
          zone,
          qty,
          card.name,
          card.type,
          card.supertype ?? '',
          card.domains.join('/'),
          card.energy ?? '',
          card.power ?? '',
          card.might ?? '',
          card.rarity ?? '',
          card.setId,
          card.riftboundId,
          tag ?? '',
        ]
          .map(csvEscape)
          .join(',')
      );
    };

    if (deck.legendId) {
      const c = cardMap.get(deck.legendId);
      if (c) pushRow('Legend', 1, c);
    }
    if (deck.championId) {
      const c = cardMap.get(deck.championId);
      if (c) pushRow('Chosen Champion', 1, c);
    }
    for (const e of deck.main) {
      const c = cardMap.get(e.cardId);
      if (c) pushRow('Main Deck', e.qty, c, e.customTag);
    }
    for (const e of deck.runes) {
      const c = cardMap.get(e.cardId);
      if (c) pushRow('Rune Deck', e.qty, c);
    }
    for (const e of deck.battlefields) {
      const c = cardMap.get(e.cardId);
      if (c) pushRow('Battlefields', e.qty, c);
    }
    if (options.includeSideboard) {
      for (const e of deck.sideboard) {
        const c = cardMap.get(e.cardId);
        if (c) pushRow('Sideboard', e.qty, c, e.customTag);
      }
    }
    if (options.includeConsidering) {
      for (const e of deck.considering) {
        const c = cardMap.get(e.cardId);
        if (c) pushRow('Considering', e.qty, c, e.customTag);
      }
    }
    return rows.join('\n');
  }

  if (format === 'markdown') {
    const lines: string[] = [];
    const doms = getDeckDomainIdentity(deck, cardMap);
    const champ = deck.championId ? cardMap.get(deck.championId) : undefined;
    const totalMain = sumQty(deck.main) + (champ ? 1 : 0);

    lines.push(`# ${deck.name}`);
    lines.push(
      `> **Format:** ${deck.format}${doms.length > 0 ? ` · **Domains:** ${doms.join(' / ')}` : ''} · **Main:** ${totalMain}/40 · **Runes:** ${sumQty(deck.runes)}/12 · **Battlefields:** ${sumQty(deck.battlefields)}/3`
    );
    lines.push('');

    if (deck.legendId) {
      const c = cardMap.get(deck.legendId);
      if (c) lines.push(`### Legend`, `- ${formatCardLine(1, c, options.includeSetId)}`, '');
    }
    if (champ) {
      lines.push(`### Chosen Champion`, `- ${formatCardLine(1, champ, options.includeSetId)}`, '');
    }
    if (deck.main.length > 0) {
      const byType = new Map<string, { card: RiftCard; qty: number }[]>();
      for (const e of deck.main) {
        const c = cardMap.get(e.cardId);
        if (!c) continue;
        const grp = c.supertype === 'Signature' ? `Signature ${c.type}` : c.type;
        if (!byType.has(grp)) byType.set(grp, []);
        byType.get(grp)!.push({ card: c, qty: e.qty });
      }
      lines.push(`### Main Deck (${sumQty(deck.main)})`);
      for (const [grp, items] of byType.entries()) {
        const grpTotal = items.reduce((s, x) => s + x.qty, 0);
        lines.push(`**${grp} (${grpTotal})**`);
        for (const it of items.sort((a, b) => a.card.name.localeCompare(b.card.name))) {
          lines.push(`- ${formatCardLine(it.qty, it.card, options.includeSetId)}`);
        }
        lines.push('');
      }
    }
    if (deck.runes.length > 0) {
      lines.push(`### Rune Deck (${sumQty(deck.runes)})`);
      for (const e of deck.runes) {
        const c = cardMap.get(e.cardId);
        if (c) lines.push(`- ${formatCardLine(e.qty, c, options.includeSetId)}`);
      }
      lines.push('');
    }
    if (deck.battlefields.length > 0) {
      lines.push(`### Battlefields (${sumQty(deck.battlefields)})`);
      for (const e of deck.battlefields) {
        const c = cardMap.get(e.cardId);
        if (c) lines.push(`- ${formatCardLine(e.qty, c, options.includeSetId)}`);
      }
      lines.push('');
    }
    if (options.includeSideboard && deck.sideboard.length > 0) {
      lines.push(`### Sideboard (${sumQty(deck.sideboard)})`);
      for (const e of deck.sideboard) {
        const c = cardMap.get(e.cardId);
        if (c) lines.push(`- ${formatCardLine(e.qty, c, options.includeSetId)}`);
      }
      lines.push('');
    }
    if (options.includeConsidering && deck.considering.length > 0) {
      lines.push(`### Considering (${sumQty(deck.considering)})`);
      for (const e of deck.considering) {
        const c = cardMap.get(e.cardId);
        if (c) lines.push(`- ${formatCardLine(e.qty, c, options.includeSetId)}`);
      }
      lines.push('');
    }
    if (options.includePrimer && deck.primer.trim()) {
      lines.push(`---`, '', deck.primer.trim());
    }
    return lines.join('\n').trim();
  }

  const isPlain = format === 'plain';
  const lines: string[] = [];

  if (deck.legendId) {
    const c = cardMap.get(deck.legendId);
    if (c) {
      if (!isPlain) lines.push(`// Legend`);
      lines.push(formatCardLine(1, c, options.includeSetId), '');
    }
  }
  if (deck.championId) {
    const c = cardMap.get(deck.championId);
    if (c) {
      if (!isPlain) lines.push(`// Chosen Champion`);
      lines.push(formatCardLine(1, c, options.includeSetId), '');
    }
  }
  if (deck.main.length > 0) {
    if (!isPlain) lines.push(`// Main Deck (${sumQty(deck.main)})`);
    for (const e of deck.main) {
      const c = cardMap.get(e.cardId);
      if (c) lines.push(formatCardLine(e.qty, c, options.includeSetId));
    }
    lines.push('');
  }
  if (deck.runes.length > 0) {
    if (!isPlain) lines.push(`// Rune Deck (${sumQty(deck.runes)})`);
    for (const e of deck.runes) {
      const c = cardMap.get(e.cardId);
      if (c) lines.push(formatCardLine(e.qty, c, options.includeSetId));
    }
    lines.push('');
  }
  if (deck.battlefields.length > 0) {
    if (!isPlain) lines.push(`// Battlefields (${sumQty(deck.battlefields)})`);
    for (const e of deck.battlefields) {
      const c = cardMap.get(e.cardId);
      if (c) lines.push(formatCardLine(e.qty, c, options.includeSetId));
    }
    lines.push('');
  }
  if (options.includeSideboard && deck.sideboard.length > 0) {
    lines.push(isPlain ? `Sideboard:` : `// Sideboard (${sumQty(deck.sideboard)})`);
    for (const e of deck.sideboard) {
      const c = cardMap.get(e.cardId);
      if (c) lines.push(formatCardLine(e.qty, c, options.includeSetId));
    }
    lines.push('');
  }
  if (options.includeConsidering && deck.considering.length > 0) {
    lines.push(isPlain ? `Considering:` : `// Considering (${sumQty(deck.considering)})`);
    for (const e of deck.considering) {
      const c = cardMap.get(e.cardId);
      if (c) lines.push(formatCardLine(e.qty, c, options.includeSetId));
    }
  }

  return lines.join('\n').trim();
}

export interface ParsedImportResult {
  legendId: string | null;
  championId: string | null;
  main: DeckEntry[];
  runes: DeckEntry[];
  battlefields: DeckEntry[];
  sideboard: DeckEntry[];
  considering: DeckEntry[];
  unmatchedLines: string[];
  matchedCount: number;
}

export function parseDecklistText(
  rawText: string,
  allCards: RiftCard[]
): ParsedImportResult {
  const canonicalLookup = new Map<string, RiftCard>();
  const exactLookup = new Map<string, RiftCard>();

  // Sort so primary printings win canonical lookup
  const sorted = [...allCards].sort(
    (a, b) => getPrimaryPrintingScore(a) - getPrimaryPrintingScore(b)
  );
  for (const c of sorted) {
    const exact = c.name.toLowerCase();
    if (!exactLookup.has(exact)) exactLookup.set(exact, c);
    const canon = getCanonicalName(c.name).toLowerCase();
    if (!canonicalLookup.has(canon)) canonicalLookup.set(canon, c);
    const clean = c.cleanName.toLowerCase();
    if (!canonicalLookup.has(clean)) canonicalLookup.set(clean, c);
  }

  let currentSection: 'auto' | 'legend' | 'champion' | 'main' | 'rune' | 'battlefield' | 'sideboard' | 'considering' = 'auto';

  let legendId: string | null = null;
  let championId: string | null = null;
  const mainMap = new Map<string, number>();
  const runeMap = new Map<string, number>();
  const bfMap = new Map<string, number>();
  const sideMap = new Map<string, number>();
  const considerMap = new Map<string, number>();
  const unmatchedLines: string[] = [];
  let matchedCount = 0;

  const incMap = (map: Map<string, number>, id: string, qty: number) => {
    map.set(id, (map.get(id) ?? 0) + qty);
  };

  for (const rawLine of rawText.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) continue;

    // Detect section header
    const lower = line.toLowerCase().replace(/^\/\/\s*/, '').replace(/:$/, '').trim();
    if (line.startsWith('//') || line.endsWith(':') || /^(legend|chosen champion|champion|main|main deck|mainboard|runes|rune deck|battlefields|sideboard|considering|maybeboard)\b/i.test(lower)) {
      if (lower.startsWith('legend')) currentSection = 'legend';
      else if (lower.includes('champion')) currentSection = 'champion';
      else if (lower.startsWith('main')) currentSection = 'main';
      else if (lower.startsWith('rune')) currentSection = 'rune';
      else if (lower.startsWith('battlefield')) currentSection = 'battlefield';
      else if (lower.startsWith('sideboard')) currentSection = 'sideboard';
      else if (lower.startsWith('considering') || lower.startsWith('maybe')) currentSection = 'considering';
      continue;
    }

    // Parse "3 Card Name" or "3x Card Name" or "Card Name"
    const match = line.match(/^(\d+)\s*x?\s+(.+?)(?:\s+\([A-Z0-9-]+\)\s*\d*)?$/i);
    const qty = match ? Math.max(1, parseInt(match[1], 10)) : 1;
    let nameQuery = (match ? match[2] : line).trim();
    // Strip trailing set codes like [OGN] or (OGN-123)
    nameQuery = nameQuery.replace(/\s*\[[A-Z0-9-]+\]$/i, '').trim();

    const key = nameQuery.toLowerCase();
    const card =
      exactLookup.get(key) ??
      canonicalLookup.get(key) ??
      canonicalLookup.get(key.replace(/,\s*/g, ' - ')) ??
      sorted.find((c) => getCanonicalName(c.name).toLowerCase() === key);

    if (!card) {
      unmatchedLines.push(line);
      continue;
    }

    matchedCount += qty;

    if (currentSection === 'legend' || (currentSection === 'auto' && card.type === 'Legend')) {
      legendId = card.id;
    } else if (currentSection === 'champion') {
      championId = card.id;
    } else if (currentSection === 'rune' || (currentSection === 'auto' && card.type === 'Rune')) {
      incMap(runeMap, card.id, qty);
    } else if (currentSection === 'battlefield' || (currentSection === 'auto' && card.type === 'Battlefield')) {
      incMap(bfMap, card.id, qty);
    } else if (currentSection === 'sideboard') {
      incMap(sideMap, card.id, qty);
    } else if (currentSection === 'considering') {
      incMap(considerMap, card.id, qty);
    } else {
      // Auto mode: if first Champion Unit and championId not yet set, set Chosen Champion + put remaining qty in main
      if (currentSection === 'auto' && card.supertype === 'Champion' && !championId) {
        championId = card.id;
        if (qty > 1) incMap(mainMap, card.id, qty - 1);
      } else {
        incMap(mainMap, card.id, qty);
      }
    }
  }

  const toEntries = (m: Map<string, number>): DeckEntry[] =>
    Array.from(m.entries()).map(([cardId, qty]) => ({ cardId, qty }));

  return {
    legendId,
    championId,
    main: toEntries(mainMap),
    runes: toEntries(runeMap),
    battlefields: toEntries(bfMap),
    sideboard: toEntries(sideMap),
    considering: toEntries(considerMap),
    unmatchedLines,
    matchedCount,
  };
}
