export type Domain =
  | 'Fury'
  | 'Calm'
  | 'Mind'
  | 'Body'
  | 'Chaos'
  | 'Order'
  | 'Colorless';

export type CardType =
  | 'Legend'
  | 'Unit'
  | 'Spell'
  | 'Gear'
  | 'Rune'
  | 'Battlefield';

export type DeckZone =
  | 'legend'
  | 'champion'
  | 'main'
  | 'rune'
  | 'battlefield'
  | 'sideboard'
  | 'considering';

export type DeckFormat = 'Constructed' | 'Best-of-3' | 'Casual';

export type ViewMode = 'text' | 'condensed' | 'grid' | 'stacks';
export type GroupByOption = 'type' | 'energy' | 'domain' | 'rarity' | 'tag';
export type SortByOption = 'name' | 'energy' | 'might' | 'rarity';
export type Locale = 'zh-Hant' | 'en';

export interface RiftCard {
  id: string;
  riftboundId: string;
  name: string;
  cleanName: string;
  collectorNumber: number | null;
  type: CardType;
  supertype: 'Champion' | 'Signature' | 'Basic' | 'Token' | null;
  rarity: string | null;
  domains: Domain[];
  energy: number | null;
  power: number | null;
  might: number | null;
  text: string;
  richText: string;
  flavour: string | null;
  setId: string;
  setName: string;
  imageUrl: string | null;
  artist: string | null;
  tags: string[];
  orientation: 'portrait' | 'landscape';
  altArt: boolean;
  overnumbered: boolean;
  signature: boolean;
}

export interface DeckEntry {
  cardId: string;
  qty: number;
  customTag?: string;
}

export interface Deck {
  id: string;
  name: string;
  format: DeckFormat;
  description: string;
  primer: string;
  legendId: string | null;
  championId: string | null;
  main: DeckEntry[];
  runes: DeckEntry[];
  battlefields: DeckEntry[];
  sideboard: DeckEntry[];
  considering: DeckEntry[];
  /** User-assigned environment tags (preset ids or free text). */
  envTags?: string[];
  createdAt: string;
  updatedAt: string;
}

export interface LegalityCheck {
  id: string;
  passed: boolean;
  label: string;
  detail: string;
}

export interface DeckLegalityReport {
  isLegal: boolean;
  checks: LegalityCheck[];
  violationsByCardName: Record<string, string[]>;
  mainCount: number;
  runeCount: number;
  battlefieldCount: number;
  sideboardCount: number;
  totalDeckCards: number;
}

export interface Top4CardStat {
  count: number;
  pct: number;
  avgQty: number;
}

export interface Top4Bucket {
  sampleSize: number;
  cards: Record<string, Top4CardStat>;
}

export interface Top4MetaDataset {
  generatedAt: string;
  source: string;
  totalTop4Decks: number;
  byLegend: Record<string, Top4Bucket>;
  byDomain: Record<string, Top4Bucket>;
  byBattlefield: Top4Bucket;
}

export interface Top4InclusionInfo {
  pct: number;
  count: number;
  sampleSize: number;
  avgQty: number;
  scope: 'legend' | 'domain' | 'meta';
  scopeLabel?: string;
}
