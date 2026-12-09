#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';

const GALLERY_URL = 'https://riftbound.leagueoflegends.com/en-us/card-gallery/';
const CARDS_PATH = path.resolve(process.cwd(), 'public/data/cards.json');

function stripHtml(html) {
  if (!html) return '';
  return html
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/p>\s*<p>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .trim();
}

function inferCardType(item) {
  const rawType = item.cardType?.type?.[0]?.label;
  if (rawType && ['Legend', 'Unit', 'Spell', 'Gear', 'Rune', 'Battlefield'].includes(rawType)) {
    return rawType;
  }
  const acc = item.cardImage?.accessibilityText || '';
  if (/Riftbound Legend/i.test(acc)) return 'Legend';
  if (/Riftbound Battlefield/i.test(acc)) return 'Battlefield';
  if (/Riftbound Rune/i.test(acc)) return 'Rune';
  if (/Riftbound Gear/i.test(acc)) return 'Gear';
  if (/Riftbound Spell/i.test(acc)) return 'Spell';
  if (/Riftbound Unit/i.test(acc) || item.might?.value?.id != null) return 'Unit';
  return 'Spell';
}

function normalizeGalleryCard(item) {
  const setId = item.set?.value?.id || 'UNK';
  const setName = item.set?.value?.label || setId;
  const rawName = (item.name || '').trim();
  const subtitle = (item.subtitle || '').trim();
  const baseName = subtitle && !rawName.includes(subtitle) ? `${rawName} - ${subtitle}` : rawName;

  const idStr = String(item.id || '');
  const parts = idStr.split('-');
  const setTotal = parts.length >= 3 ? parseInt(parts[2], 10) : NaN;
  const collectorNumber = typeof item.collectorNumber === 'number' ? item.collectorNumber : null;

  const signature = idStr.includes('*');
  const altArt = /[a-z]$/i.test(parts[1] || '');
  const overnumbered =
    !Number.isNaN(setTotal) && collectorNumber !== null && collectorNumber > setTotal;

  let displayName = baseName;
  if (signature && !/\(Signature\)$/i.test(displayName)) {
    displayName = `${displayName} (Signature)`;
  } else if (overnumbered && !/\(Overnumbered\)$/i.test(displayName)) {
    displayName = `${displayName} (Overnumbered)`;
  } else if (altArt && !/\(Alternate Art\)$/i.test(displayName)) {
    displayName = `${displayName} (Alternate Art)`;
  }

  const domains = (item.domain?.values || [])
    .map((d) => d.label)
    .filter(Boolean);

  const superRaw = item.cardType?.superType?.[0]?.label || null;
  const supertype = ['Champion', 'Signature', 'Basic', 'Token'].includes(superRaw)
    ? superRaw
    : null;

  const richText = item.text?.richText?.body || '';
  const text = stripHtml(richText);
  const artist =
    (item.illustrator?.values || [])
      .map((v) => v.label)
      .filter(Boolean)
      .join(', ') || null;

  return {
    id: `riot-${idStr}`,
    riftboundId: idStr,
    name: displayName,
    cleanName: displayName.replace(/[^a-zA-Z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim(),
    collectorNumber,
    type: inferCardType(item),
    supertype,
    rarity: item.rarity?.value?.label || null,
    domains: domains.length > 0 ? domains : ['Colorless'],
    energy: item.energy?.value?.id ?? null,
    power: item.power?.value?.id ?? null,
    might: item.might?.value?.id ?? null,
    text,
    richText,
    flavour: null,
    setId,
    setName,
    imageUrl: item.cardImage?.url || null,
    artist,
    tags: item.tags?.tags || [],
    orientation: item.orientation === 'landscape' ? 'landscape' : 'portrait',
    altArt,
    overnumbered,
    signature,
  };
}

async function main() {
  console.log(`Fetching ${GALLERY_URL} ...`);
  const res = await fetch(GALLERY_URL);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const html = await res.text();
  const match = html.match(/<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/);
  if (!match) throw new Error('Could not find __NEXT_DATA__ in gallery HTML');

  const nextData = JSON.parse(match[1]);
  const gallery = (nextData.props?.pageProps?.page?.blades || []).find(
    (b) => b.type === 'riftboundCardGallery'
  );
  if (!gallery?.cards?.items) throw new Error('Could not find riftboundCardGallery cards');

  const existing = JSON.parse(fs.readFileSync(CARDS_PATH, 'utf8'));
  const existingRiftIds = new Set(existing.map((c) => (c.riftboundId || '').toLowerCase()));
  const existingSets = new Set(existing.map((c) => c.setId));

  let added = 0;
  const addedBySet = {};

  for (const item of gallery.cards.items) {
    const riftId = String(item.id || '').toLowerCase();
    const setId = item.set?.value?.id || 'UNK';
    // Only add cards from new sets (or missing riftboundIds) to preserve existing IDs
    if (!existingSets.has(setId) || !existingRiftIds.has(riftId)) {
      const card = normalizeGalleryCard(item);
      existing.push(card);
      existingRiftIds.add(riftId);
      added++;
      addedBySet[setId] = (addedBySet[setId] || 0) + 1;
    }
  }

  fs.writeFileSync(CARDS_PATH, JSON.stringify(existing, null, 2) + '\n', 'utf8');
  console.log(`Done! Added ${added} new cards. Total: ${existing.length}`);
  console.log('Added by set:', addedBySet);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
