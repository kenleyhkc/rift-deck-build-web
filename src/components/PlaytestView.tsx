import React, { useEffect, useState } from 'react';
import { RotateCcw, Shuffle, Sparkles, StepForward, Zap } from 'lucide-react';
import { Deck, Locale, RiftCard } from '../types/riftbound';
import { t } from '../utils/i18n';

interface SimCardInstance {
  uid: string;
  card: RiftCard;
  exhausted: boolean;
}

interface PlaytestViewProps {
  deck: Deck;
  cardMap: Map<string, RiftCard>;
  locale: Locale;
  onHoverCard: (card: RiftCard) => void;
}

function shuffle<T>(arr: T[]): T[] {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

export const PlaytestView: React.FC<PlaytestViewProps> = ({
  deck,
  cardMap,
  locale,
  onHoverCard,
}) => {
  const [turn, setTurn] = useState(1);
  const [library, setLibrary] = useState<SimCardInstance[]>([]);
  const [runeDeck, setRuneDeck] = useState<SimCardInstance[]>([]);
  const [hand, setHand] = useState<SimCardInstance[]>([]);
  const [base, setBase] = useState<SimCardInstance[]>([]);
  const [battlefield, setBattlefield] = useState<SimCardInstance[]>([]);
  const [runePool, setRunePool] = useState<SimCardInstance[]>([]);
  const [trash, setTrash] = useState<SimCardInstance[]>([]);
  const [championInZone, setChampionInZone] = useState<SimCardInstance | null>(null);

  const legend = deck.legendId ? cardMap.get(deck.legendId) : undefined;
  const chosenChamp = deck.championId ? cardMap.get(deck.championId) : undefined;
  const bfCards = deck.battlefields
    .map((b) => cardMap.get(b.cardId))
    .filter((c): c is RiftCard => Boolean(c));

  const initGame = () => {
    const mainPool: SimCardInstance[] = [];
    let counter = 0;
    for (const e of deck.main) {
      const c = cardMap.get(e.cardId);
      if (!c) continue;
      for (let i = 0; i < e.qty; i++) {
        mainPool.push({ uid: `m-${counter++}`, card: c, exhausted: false });
      }
    }
    const shuffledMain = shuffle(mainPool);
    const opening = shuffledMain.slice(0, 4);
    const rest = shuffledMain.slice(4);

    const runesPool: SimCardInstance[] = [];
    for (const e of deck.runes) {
      const c = cardMap.get(e.cardId);
      if (!c) continue;
      for (let i = 0; i < e.qty; i++) {
        runesPool.push({ uid: `r-${counter++}`, card: c, exhausted: false });
      }
    }

    setTurn(1);
    setHand(opening);
    setLibrary(rest);
    setRuneDeck(shuffle(runesPool));
    setBase([]);
    setBattlefield([]);
    setRunePool([]);
    setTrash([]);
    setChampionInZone(
      chosenChamp ? { uid: 'chosen-champ', card: chosenChamp, exhausted: false } : null
    );
  };

  useEffect(() => {
    initGame();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [deck.id]);

  const drawCards = (count: number) => {
    setLibrary((prev) => {
      const drawn = prev.slice(0, count);
      setHand((h) => [...h, ...drawn]);
      return prev.slice(count);
    });
  };

  const channelRune = (count = 1) => {
    setRuneDeck((prev) => {
      const channeled = prev.slice(0, count);
      setRunePool((rp) => [...rp, ...channeled]);
      return prev.slice(count);
    });
  };

  const handleMulligan = () => {
    const combined = shuffle([...library, ...hand]);
    setHand(combined.slice(0, 4));
    setLibrary(combined.slice(4));
  };

  const readyAll = () => {
    setBase((b) => b.map((x) => ({ ...x, exhausted: false })));
    setBattlefield((b) => b.map((x) => ({ ...x, exhausted: false })));
    setRunePool((r) => r.map((x) => ({ ...x, exhausted: false })));
  };

  const nextTurn = () => {
    setTurn((n) => n + 1);
    readyAll();
    channelRune(2);
    drawCards(1);
  };

  const moveCard = (
    item: SimCardInstance,
    from: 'hand' | 'base' | 'battlefield' | 'champion',
    to: 'base' | 'battlefield' | 'trash' | 'hand'
  ) => {
    if (from === 'hand') setHand((p) => p.filter((x) => x.uid !== item.uid));
    if (from === 'base') setBase((p) => p.filter((x) => x.uid !== item.uid));
    if (from === 'battlefield') setBattlefield((p) => p.filter((x) => x.uid !== item.uid));
    if (from === 'champion') setChampionInZone(null);

    const fresh = { ...item, exhausted: false };
    if (to === 'base') setBase((p) => [...p, fresh]);
    if (to === 'battlefield') setBattlefield((p) => [...p, fresh]);
    if (to === 'trash') setTrash((p) => [...p, fresh]);
    if (to === 'hand') setHand((p) => [...p, fresh]);
  };

  const toggleExhaust = (
    zone: 'base' | 'battlefield' | 'runePool',
    uid: string
  ) => {
    const updater = (list: SimCardInstance[]) =>
      list.map((x) => (x.uid === uid ? { ...x, exhausted: !x.exhausted } : x));
    if (zone === 'base') setBase(updater);
    if (zone === 'battlefield') setBattlefield(updater);
    if (zone === 'runePool') setRunePool(updater);
  };

  const readyRunes = runePool.filter((r) => !r.exhausted).length;

  return (
    <div className="playtest-page">
      <div className="playtest-toolbar">
        <div className="playtest-status">
          <span className="playtest-turn">Turn {turn}</span>
          <span className="playtest-stat">
            {t(locale, 'deckCount')}: <strong>{library.length}</strong>
          </span>
          <span className="playtest-stat">
            {t(locale, 'runeDeckCount')}: <strong>{runeDeck.length}</strong>
          </span>
          <span className="playtest-stat">
            Active Energy: <strong>{readyRunes} / {runePool.length}</strong>
          </span>
        </div>

        <div className="playtest-controls">
          <button type="button" className="btn btn--secondary btn--sm" onClick={() => drawCards(1)}>
            <Sparkles size={14} />
            <span>{t(locale, 'drawCard')}</span>
          </button>
          <button type="button" className="btn btn--secondary btn--sm" onClick={() => channelRune(1)}>
            <Zap size={14} />
            <span>{t(locale, 'channelRune')}</span>
          </button>
          <button type="button" className="btn btn--secondary btn--sm" onClick={readyAll}>
            <RotateCcw size={14} />
            <span>{t(locale, 'readyAll')}</span>
          </button>
          <button type="button" className="btn btn--primary btn--sm" onClick={nextTurn}>
            <StepForward size={14} />
            <span>{t(locale, 'nextTurn')}</span>
          </button>
          <button type="button" className="btn btn--ghost btn--sm" onClick={handleMulligan}>
            <Shuffle size={14} />
            <span>{t(locale, 'mulligan')}</span>
          </button>
          <button type="button" className="btn btn--ghost btn--sm" onClick={initGame}>
            {t(locale, 'resetBoard')}
          </button>
        </div>
      </div>

      {/* Command + Battlefields Row */}
      <div className="playtest-board-top">
        <div className="playtest-zone playtest-zone--command">
          <div className="playtest-zone__label">Legend & Champion Zone</div>
          <div className="playtest-cards-row">
            {legend && (
              <div
                className="sim-card"
                onMouseEnter={() => onHoverCard(legend)}
                onClick={() => onHoverCard(legend)}
              >
                {legend.imageUrl && <img src={legend.imageUrl} alt={legend.name} />}
                <span className="sim-card__tag">Legend</span>
              </div>
            )}
            {championInZone && (
              <div
                className="sim-card"
                onMouseEnter={() => onHoverCard(championInZone.card)}
                onClick={() => onHoverCard(championInZone.card)}
              >
                {championInZone.card.imageUrl && (
                  <img src={championInZone.card.imageUrl} alt={championInZone.card.name} />
                )}
                <div className="sim-card__actions" onClick={(e) => e.stopPropagation()}>
                  <button
                    type="button"
                    className="btn btn--primary btn--xs"
                    onClick={() => moveCard(championInZone, 'champion', 'base')}
                  >
                    Play
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>

        <div className="playtest-zone playtest-zone--bf">
          <div className="playtest-zone__label">
            {t(locale, 'bfPlayZone')} ({battlefield.length})
          </div>
          {bfCards.length > 0 && (
            <div className="bf-pills">
              {bfCards.map((bf) => (
                <span
                  key={bf.id}
                  className="bf-pill"
                  onMouseEnter={() => onHoverCard(bf)}
                  onClick={() => onHoverCard(bf)}
                >
                  {bf.name}
                </span>
              ))}
            </div>
          )}
          <div className="playtest-cards-row">
            {battlefield.map((item) => (
              <div
                key={item.uid}
                className={`sim-card ${item.exhausted ? 'is-exhausted' : ''}`}
                onMouseEnter={() => onHoverCard(item.card)}
                onClick={() => toggleExhaust('battlefield', item.uid)}
              >
                {item.card.imageUrl && (
                  <img src={item.card.imageUrl} alt={item.card.name} />
                )}
                <div className="sim-card__actions" onClick={(e) => e.stopPropagation()}>
                  <button
                    type="button"
                    className="btn btn--ghost btn--xs"
                    onClick={() => moveCard(item, 'battlefield', 'base')}
                  >
                    Base
                  </button>
                  <button
                    type="button"
                    className="btn btn--ghost btn--xs"
                    onClick={() => moveCard(item, 'battlefield', 'trash')}
                  >
                    Trash
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Base + Rune Pool */}
      <div className="playtest-board-mid">
        <div className="playtest-zone">
          <div className="playtest-zone__label">
            {t(locale, 'baseZone')} ({base.length})
          </div>
          <div className="playtest-cards-row">
            {base.map((item) => (
              <div
                key={item.uid}
                className={`sim-card ${item.exhausted ? 'is-exhausted' : ''}`}
                onMouseEnter={() => onHoverCard(item.card)}
                onClick={() => toggleExhaust('base', item.uid)}
              >
                {item.card.imageUrl && (
                  <img src={item.card.imageUrl} alt={item.card.name} />
                )}
                <div className="sim-card__actions" onClick={(e) => e.stopPropagation()}>
                  <button
                    type="button"
                    className="btn btn--primary btn--xs"
                    onClick={() => moveCard(item, 'base', 'battlefield')}
                  >
                    BF
                  </button>
                  <button
                    type="button"
                    className="btn btn--ghost btn--xs"
                    onClick={() => moveCard(item, 'base', 'trash')}
                  >
                    Trash
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="playtest-zone">
          <div className="playtest-zone__label">
            {t(locale, 'runePoolZone')} ({readyRunes}/{runePool.length}) — click to exhaust
          </div>
          <div className="playtest-cards-row">
            {runePool.map((r) => (
              <button
                key={r.uid}
                type="button"
                className={`sim-rune ${r.exhausted ? 'is-exhausted' : ''}`}
                onMouseEnter={() => onHoverCard(r.card)}
                onClick={() => toggleExhaust('runePool', r.uid)}
                title={r.card.name}
              >
                {r.card.imageUrl ? (
                  <img src={r.card.imageUrl} alt={r.card.name} />
                ) : (
                  <span>{r.card.name}</span>
                )}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Hand + Trash */}
      <div className="playtest-zone playtest-zone--hand">
        <div className="playtest-zone__label">
          {t(locale, 'handZone')} ({hand.length}) · {t(locale, 'trashZone')} ({trash.length})
        </div>
        <div className="playtest-cards-row">
          {hand.map((item) => (
            <div
              key={item.uid}
              className="sim-card sim-card--hand"
              onMouseEnter={() => onHoverCard(item.card)}
              onClick={() => onHoverCard(item.card)}
            >
              {item.card.imageUrl && (
                <img src={item.card.imageUrl} alt={item.card.name} />
              )}
              <div className="sim-card__actions" onClick={(e) => e.stopPropagation()}>
                <button
                  type="button"
                  className="btn btn--primary btn--xs"
                  onClick={() => moveCard(item, 'hand', 'base')}
                >
                  Base
                </button>
                {item.card.type === 'Unit' && (
                  <button
                    type="button"
                    className="btn btn--accent btn--xs"
                    onClick={() => moveCard(item, 'hand', 'battlefield')}
                  >
                    BF
                  </button>
                )}
                <button
                  type="button"
                  className="btn btn--ghost btn--xs"
                  onClick={() => moveCard(item, 'hand', 'trash')}
                >
                  Trash
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
