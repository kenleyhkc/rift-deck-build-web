#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';

const CARDS_PATH = path.resolve('public/data/cards.json');
const OUT_PATH = path.resolve('public/data/top4-meta.json');

const JCEGGER_CARDS_URL = 'https://raw.githubusercontent.com/Jcegger/rift/master/data/cards.json';
const JCEGGER_DECKS_URL = 'https://raw.githubusercontent.com/Jcegger/rift/master/data/decks.json';

const VARIANT_SUFFIX_RE =
  /\s*\((Alternate Art|GG EZ|Launch Exclusive|Metal|Overnumbered|Signature|Starter|Ultimate)\)$/i;

function canonBase(name) {
  return String(name || '')
    .replace(VARIANT_SUFFIX_RE, '')
    .replace(/\s*-\s*Starter$/i, '')
    .replace(/[,\-–]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

function getWizardCanonicalKey(card) {
  return `${card.type}:${canonBase(card.name)}`;
}

const RUNE_CODE_TO_DOMAIN = {
  R01: 'Fury',
  R02: 'Calm',
  R03: 'Mind',
  R04: 'Body',
  R05: 'Chaos',
  R06: 'Order',
};

async function fetchJson(url) {
  const res = await fetch(url, { headers: { 'User-Agent': 'Riftfield-Meta-Sync' } });
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
  return res.json();
}

async function main() {
  const ourCards = JSON.parse(fs.readFileSync(CARDS_PATH, 'utf-8'));

  const ourByRi = new Map();
  const ourByTypeAndCanon = new Map();
  const ourLegendsByCanon = new Map();
  const ourLegendsBySubtitle = new Map();
  const ourRuneByDomain = new Map();

  for (const c of ourCards) {
    if (c.riftboundId) {
      const ri = c.riftboundId.toLowerCase();
      ourByRi.set(ri, c);
      ourByRi.set(ri.replace(/\*/g, ''), c);
    }
    const ck = getWizardCanonicalKey(c);
    if (!ourByTypeAndCanon.has(ck)) ourByTypeAndCanon.set(ck, c);
    if (c.type === 'Legend') {
      const lc = canonBase(c.name);
      if (!ourLegendsByCanon.has(lc)) ourLegendsByCanon.set(lc, c);
      if (c.name.includes(' - ')) {
        const sub = canonBase(c.name.split(' - ').slice(1).join(' '));
        if (!ourLegendsBySubtitle.has(sub)) ourLegendsBySubtitle.set(sub, c);
      }
    }
    if (c.type === 'Rune' && c.domains?.length === 1 && !ourRuneByDomain.has(c.domains[0])) {
      ourRuneByDomain.set(c.domains[0], c);
    }
  }

  console.log('Fetching tournament decks & card dictionary from Jcegger/rift...');
  const [jCardsData, jDecksData] = await Promise.all([
    fetchJson(JCEGGER_CARDS_URL),
    fetchJson(JCEGGER_DECKS_URL),
  ]);

  const jCardMap = new Map();
  for (const jc of jCardsData.cards || []) {
    jCardMap.set(jc.c, jc);
  }

  const resolveCard = (code, fallbackName, expectLegend = false) => {
    if (!code) return null;
    const runeMatch = code.match(/-(R0[1-6])[a-z]?$/i);
    if (runeMatch) {
      const dom = RUNE_CODE_TO_DOMAIN[runeMatch[1].toUpperCase()];
      if (dom && ourRuneByDomain.has(dom)) return ourRuneByDomain.get(dom);
    }

    const jc = jCardMap.get(code);
    const ri = (jc?.ri || code.toLowerCase().replace(/\//g, '-')).replace(/\*/g, '-star-');
    let found = ourByRi.get(ri) || ourByRi.get(ri.replace(/-star-/g, ''));
    if (found) return found;

    const nameHint = jc?.n || fallbackName;
    if (nameHint) {
      const base = canonBase(nameHint);
      if (expectLegend) {
        found = ourLegendsByCanon.get(base) || ourLegendsBySubtitle.get(base);
        if (found) return found;
      }
      if (jc?.t) {
        found = ourByTypeAndCanon.get(`${jc.t}:${base}`);
        if (found) return found;
      }
      for (const t of ['Unit', 'Spell', 'Gear', 'Battlefield', 'Rune', 'Legend']) {
        found = ourByTypeAndCanon.get(`${t}:${base}`);
        if (found) return found;
      }
    }
    return null;
  };

  const allDecks = jDecksData.decks || [];
  const top4Decks = allDecks.filter(
    (d) => d.tour === 1 && typeof d.pl === 'number' && d.pl >= 1 && d.pl <= 4
  );

  const legendAgg = new Map(); // legendCanonKey -> { sampleSize, cardStats: Map<key, { decks, totalQty }> }
  const domainAgg = new Map(); // domain -> { sampleSize, cardStats: Map<key, { decks, totalQty }> }
  const battlefieldStats = new Map(); // key -> { decks, totalQty }
  let matchedDecks = 0;

  for (const deck of top4Decks) {
    const legend = resolveCard(deck.lg, deck.ln, true);
    if (!legend) continue;
    matchedDecks++;

    const legendKey = getWizardCanonicalKey(legend);
    if (!legendAgg.has(legendKey)) {
      legendAgg.set(legendKey, { sampleSize: 0, cardStats: new Map() });
    }
    const legBucket = legendAgg.get(legendKey);
    legBucket.sampleSize++;

    const legendDomains = (legend.domains || []).filter((d) => d !== 'Colorless');
    for (const dm of legendDomains) {
      if (!domainAgg.has(dm)) {
        domainAgg.set(dm, { sampleSize: 0, cardStats: new Map() });
      }
      domainAgg.get(dm).sampleSize++;
    }

    // Aggregate per canonical card key within this deck first (avoid double counting alt printings in 1 deck)
    const perDeckCards = new Map(); // canonKey -> { card, qty }
    for (const [code, rawQty] of Object.entries(deck.cards || {})) {
      const qty = Number(rawQty) || 0;
      if (qty <= 0) continue;
      const card = resolveCard(code, null, false);
      if (!card || card.type === 'Legend') continue;
      const ck = getWizardCanonicalKey(card);
      const prev = perDeckCards.get(ck);
      if (prev) prev.qty += qty;
      else perDeckCards.set(ck, { card, qty });
    }

    for (const [ck, { card, qty }] of perDeckCards.entries()) {
      const ls = legBucket.cardStats.get(ck) || { decks: 0, totalQty: 0 };
      ls.decks += 1;
      ls.totalQty += qty;
      legBucket.cardStats.set(ck, ls);

      if (card.type === 'Battlefield') {
        const bs = battlefieldStats.get(ck) || { decks: 0, totalQty: 0 };
        bs.decks += 1;
        bs.totalQty += qty;
        battlefieldStats.set(ck, bs);
      } else {
        // Domain-wide fallback: track each card under its own domain(s) when played in Top 4 decks of that domain
        const cardDoms = (card.domains || []).filter((d) => d !== 'Colorless');
        for (const dm of cardDoms) {
          if (!legendDomains.includes(dm)) continue;
          const db = domainAgg.get(dm);
          if (!db) continue;
          const ds = db.cardStats.get(ck) || { decks: 0, totalQty: 0 };
          ds.decks += 1;
          ds.totalQty += qty;
          db.cardStats.set(ck, ds);
        }
      }
    }
  }

  const formatCardsObj = (cardStats, sampleSize) => {
    const out = {};
    const sorted = Array.from(cardStats.entries()).sort((a, b) => b[1].decks - a[1].decks);
    for (const [ck, st] of sorted) {
      out[ck] = {
        count: st.decks,
        pct: Math.round((st.decks / Math.max(1, sampleSize)) * 100),
        avgQty: Number((st.totalQty / st.decks).toFixed(1)),
      };
    }
    return out;
  };

  const byLegend = {};
  for (const [lk, bucket] of Array.from(legendAgg.entries()).sort(
    (a, b) => b[1].sampleSize - a[1].sampleSize
  )) {
    byLegend[lk] = {
      sampleSize: bucket.sampleSize,
      cards: formatCardsObj(bucket.cardStats, bucket.sampleSize),
    };
  }

  const byDomain = {};
  for (const [dm, bucket] of domainAgg.entries()) {
    byDomain[dm] = {
      sampleSize: bucket.sampleSize,
      cards: formatCardsObj(bucket.cardStats, bucket.sampleSize),
    };
  }

  const byBattlefield = {
    sampleSize: matchedDecks,
    cards: formatCardsObj(battlefieldStats, matchedDecks),
  };

  const payload = {
    generatedAt: jDecksData.generatedAt || new Date().toISOString().slice(0, 10),
    source: 'Riftbound Tournament Top 4 Decklists (pl 1-4)',
    totalTop4Decks: matchedDecks,
    byLegend,
    byDomain,
    byBattlefield,
  };

  fs.writeFileSync(OUT_PATH, JSON.stringify(payload), 'utf-8');
  console.log(
    `Saved ${OUT_PATH}: ${matchedDecks} Top 4 decks across ${Object.keys(byLegend).length} Legends & ${Object.keys(byDomain).length} Domains.`
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
