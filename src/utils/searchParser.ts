import { Domain, RiftCard } from '../types/riftbound';
import { cardMatchesDomains } from './rules';

export interface SearchFilterOptions {
  allowedDomains?: Domain[];
  onlyLegalDomains?: boolean;
  hideTokens?: boolean;
}

interface ParsedToken {
  negated: boolean;
  field: string | null;
  op: '=' | ':' | '<=' | '>=' | '<' | '>';
  value: string;
}

function tokenizeQuery(raw: string): ParsedToken[] {
  const tokens: ParsedToken[] = [];
  const regex = /(-?)([a-zA-Z]+)?(<=|>=|=|:|<|>)?("([^"]+)"|[^\s]+)/g;
  let match: RegExpExecArray | null;

  while ((match = regex.exec(raw)) !== null) {
    const [, neg, field, op, rawVal, quotedVal] = match;
    if (!field || !op) {
      const plain = (quotedVal ?? rawVal).replace(/^"|"$/g, '').toLowerCase();
      if (!plain) continue;
      tokens.push({
        negated: neg === '-',
        field: null,
        op: ':',
        value: plain,
      });
    } else {
      tokens.push({
        negated: neg === '-',
        field: field.toLowerCase(),
        op: op as ParsedToken['op'],
        value: (quotedVal ?? rawVal).toLowerCase(),
      });
    }
  }
  return tokens;
}

function compareNum(cardVal: number | null, op: string, targetStr: string): boolean {
  const target = Number(targetStr);
  if (Number.isNaN(target) || cardVal === null || cardVal === undefined) return false;
  switch (op) {
    case '=':
    case ':':
      return cardVal === target;
    case '<=':
      return cardVal <= target;
    case '>=':
      return cardVal >= target;
    case '<':
      return cardVal < target;
    case '>':
      return cardVal > target;
    default:
      return cardVal === target;
  }
}

export function matchesSearchQuery(
  card: RiftCard,
  rawQuery: string,
  options: SearchFilterOptions = {}
): boolean {
  if (options.hideTokens !== false && card.supertype === 'Token') {
    return false;
  }
  if (
    options.onlyLegalDomains &&
    options.allowedDomains &&
    options.allowedDomains.length > 0 &&
    !cardMatchesDomains(card, options.allowedDomains)
  ) {
    return false;
  }

  const trimmed = rawQuery.trim();
  if (!trimmed) return true;

  const tokens = tokenizeQuery(trimmed);
  for (const tok of tokens) {
    let matched = true;

    if (!tok.field) {
      const hay = `${card.name} ${card.cleanName} ${card.tags.join(' ')} ${card.text}`.toLowerCase();
      matched = hay.includes(tok.value);
    } else {
      switch (tok.field) {
        case 't':
        case 'type': {
          const typeStr = `${card.type} ${card.supertype ?? ''}`.toLowerCase();
          matched = typeStr.includes(tok.value);
          break;
        }
        case 'st':
        case 'supertype': {
          matched = (card.supertype ?? '').toLowerCase().includes(tok.value);
          break;
        }
        case 'd':
        case 'c':
        case 'domain':
        case 'color': {
          matched = card.domains.some((d) => d.toLowerCase().startsWith(tok.value));
          break;
        }
        case 'e':
        case 'energy':
        case 'cost':
        case 'mv': {
          matched = compareNum(card.energy, tok.op, tok.value);
          break;
        }
        case 'm':
        case 'might': {
          matched = compareNum(card.might, tok.op, tok.value);
          break;
        }
        case 'p':
        case 'power': {
          matched = compareNum(card.power, tok.op, tok.value);
          break;
        }
        case 's':
        case 'set': {
          matched =
            card.setId.toLowerCase() === tok.value ||
            card.setName.toLowerCase().includes(tok.value);
          break;
        }
        case 'r':
        case 'rarity': {
          matched = (card.rarity ?? '').toLowerCase().startsWith(tok.value);
          break;
        }
        case 'o':
        case 'text':
        case 'k': {
          matched = card.text.toLowerCase().includes(tok.value);
          break;
        }
        case 'tag': {
          matched = card.tags.some((t) => t.toLowerCase().includes(tok.value));
          break;
        }
        default: {
          const hay = `${card.name} ${card.text}`.toLowerCase();
          matched = hay.includes(tok.value);
        }
      }
    }

    if (tok.negated ? matched : !matched) {
      return false;
    }
  }

  return true;
}

export function rankCardResults(cards: RiftCard[], rawQuery: string): RiftCard[] {
  const q = rawQuery.trim().toLowerCase();
  if (!q) return cards;
  return [...cards].sort((a, b) => {
    const an = a.name.toLowerCase();
    const bn = b.name.toLowerCase();
    const aStarts = an.startsWith(q) ? 0 : an.includes(q) ? 1 : 2;
    const bStarts = bn.startsWith(q) ? 0 : bn.includes(q) ? 1 : 2;
    if (aStarts !== bStarts) return aStarts - bStarts;
    return a.name.localeCompare(b.name);
  });
}
