import { Deck } from '../types/riftbound';

export const SAMPLE_DECKS: Deck[] = [
  {
    id: 'sample-jinx-aggro',
    name: 'Jinx - Loose Cannon Tempo',
    format: 'Constructed',
    description: 'Fury / Chaos aggressive discard & burn pressure deck built around Jinx.',
    primer: `## Game Plan
Apply early Battlefield pressure with low-cost **Fury** and **Chaos** units like **Pouty Poro**, **Chemtech Enforcer**, and **Mystic Poro**, then close out games with **Jinx - Rebel**, **Captain Farron**, and **Super Mega Death Rocket!**.

## Mulligan Guide
- Keep 2-energy units (**Pouty Poro**, **Chemtech Enforcer**, **Legion Rearguard**) and cheap interaction (**Hextech Ray**, **Gust**).
- Avoid keeping 2+ high-energy finishers like **Captain Farron** or **Possession** in your opening 4.

## Key Synergies
- **Jinx - Loose Cannon** rewards emptying your hand — **Get Excited!**, **Stacked Deck**, and **Flame Chompers** turn discard into tempo.
- **Ride The Wind** & **Fight or Flight** keep opponents off key Battlefields.`,
    legendId: '69bc5bd4d308c64675ca87cc', // Jinx - Loose Cannon (OGN)
    championId: '69bc5bd2d308c64675ca8794', // Jinx - Rebel (OGN)
    main: [
      { cardId: '69bc5bd2d308c64675ca8794', qty: 2, customTag: 'Wincon' }, // Jinx - Rebel (1 in champ + 2 = 3)
      { cardId: '69bc5bc8d308c64675ca86d5', qty: 2, customTag: 'Early Threat' }, // Jinx - Demolitionist
      { cardId: '69bc5bd4d308c64675ca87cd', qty: 3, customTag: 'Finisher' }, // Super Mega Death Rocket!
      { cardId: '69bc5bc7d308c64675ca86bf', qty: 3, customTag: 'Removal' }, // Hextech Ray
      { cardId: '69bc5bc7d308c64675ca86be', qty: 3, customTag: 'Removal' }, // Get Excited!
      { cardId: '69bc5bc6d308c64675ca86b9', qty: 2, customTag: 'Trick' }, // Cleave
      { cardId: '69bc5bc7d308c64675ca86c3', qty: 3, customTag: 'Early Threat' }, // Pouty Poro
      { cardId: '69bc5bc6d308c64675ca86b8', qty: 3, customTag: 'Early Threat' }, // Chemtech Enforcer
      { cardId: '69bc5bc7d308c64675ca86c0', qty: 2, customTag: 'Early Threat' }, // Legion Rearguard
      { cardId: '69bc5bc6d308c64675ca86bb', qty: 3, customTag: 'Discard Synergy' }, // Flame Chompers
      { cardId: '69bc5bc7d308c64675ca86c8', qty: 2, customTag: 'Midrange' }, // Noxus Saboteur
      { cardId: '69bc5bc7d308c64675ca86c5', qty: 2, customTag: 'Finisher' }, // Captain Farron
      { cardId: '69bc5bd0d308c64675ca877f', qty: 2, customTag: 'Card Flow' }, // Stacked Deck
      { cardId: '69bc5bd0d308c64675ca8771', qty: 2, customTag: 'Interaction' }, // Gust
      { cardId: '69bc5bd0d308c64675ca8775', qty: 2, customTag: 'Mobility' }, // Ride The Wind
      { cardId: '69bc5bd0d308c64675ca8770', qty: 2, customTag: 'Interaction' }, // Fight or Flight
      { cardId: '69bc5bd1d308c64675ca8781', qty: 1, customTag: 'Card Flow' }, // Traveling Merchant
    ],
    runes: [
      { cardId: '69bc5bc6d308c64675ca86bc', qty: 6 }, // Fury Rune
      { cardId: '69bc5bd0d308c64675ca876d', qty: 6 }, // Chaos Rune
    ],
    battlefields: [
      { cardId: '69bc5bd7d308c64675ca87f7', qty: 1 }, // Zaun Warrens
      { cardId: '69bc5bd6d308c64675ca87f3', qty: 1 }, // Trifarian War Camp
      { cardId: '69bc5bd6d308c64675ca87ef', qty: 1 }, // The Arena's Greatest
    ],
    sideboard: [
      { cardId: '69bc5bc6d308c64675ca86ba', qty: 2 }, // Disintegrate
      { cardId: '69bc5bd0d308c64675ca8774', qty: 2 }, // Rebuke
      { cardId: '69bc5bc7d308c64675ca86cc', qty: 2 }, // Thermo Beam
    ],
    considering: [
      { cardId: '69bc5bd1d308c64675ca8792', qty: 2 }, // Twisted Fate - Gambler
      { cardId: '69bc5bc7d308c64675ca86c2', qty: 2 }, // Noxus Hopeful
    ],
    createdAt: '2026-12-01T08:00:00.000Z',
    updatedAt: '2026-12-04T09:00:00.000Z',
  },
  {
    id: 'sample-ahri-control',
    name: 'Ahri - Nine-Tailed Hold',
    format: 'Constructed',
    description: 'Calm / Mind Battlefield control & tempo deck maximizing Hold triggers and Reactions.',
    primer: `## Game Plan
Control Battlefields with **Ahri - Nine-Tailed Fox**'s defensive edge, protect key units with **Defy**, **Discipline**, and **Rune Prison**, then out-value opponents via **Fox-Fire** and **Riptide Rex**.

## Mulligan Guide
- Look for 2-energy units (**Clockwork Keeper**, **Stalwart Poro**, **Ravenbloom Student**) + 1 cheap reaction (**Defy** or **Stupefy**).`,
    legendId: '69bc5bd5d308c64675ca87d0', // Ahri - Nine-Tailed Fox
    championId: '69bc5bcdd308c64675ca8738', // Ahri - Inquisitive
    main: [
      { cardId: '69bc5bcdd308c64675ca8738', qty: 2, customTag: 'Engine' }, // Ahri - Inquisitive
      { cardId: '69bc5bcad308c64675ca86fd', qty: 2, customTag: 'Finisher' }, // Ahri - Alluring
      { cardId: '69bc5bd5d308c64675ca87d1', qty: 3, customTag: 'Removal' }, // Fox-Fire
      { cardId: '69bc5bc9d308c64675ca86e8', qty: 3, customTag: 'Counter' }, // Defy
      { cardId: '69bc5bc9d308c64675ca86ed', qty: 3, customTag: 'Removal' }, // Rune Prison
      { cardId: '69bc5bc9d308c64675ca86f5', qty: 3, customTag: 'Combat Trick' }, // Discipline
      { cardId: '69bc5bc9d308c64675ca86eb', qty: 2, customTag: 'Draw' }, // Meditation
      { cardId: '69bc5bc9d308c64675ca86e7', qty: 3, customTag: 'Early Hold' }, // Clockwork Keeper
      { cardId: '69bc5bc9d308c64675ca86ef', qty: 3, customTag: 'Early Hold' }, // Stalwart Poro
      { cardId: '69bc5bc9d308c64675ca86f1', qty: 3, customTag: 'Midrange' }, // Sunlit Guardian
      { cardId: '69bc5bccd308c64675ca8727', qty: 3, customTag: 'Early Threat' }, // Ravenbloom Student
      { cardId: '69bc5bccd308c64675ca871f', qty: 3, customTag: 'Interaction' }, // Stupefy
      { cardId: '69bc5bccd308c64675ca8728', qty: 2, customTag: 'Bounce' }, // Retreat
      { cardId: '69bc5bcbd308c64675ca8714', qty: 2, customTag: 'Removal' }, // Falling Comet
      { cardId: '69bc5bcbd308c64675ca871c', qty: 2, customTag: 'Finisher' }, // Riptide Rex
    ],
    runes: [
      { cardId: '69bc5bc9d308c64675ca86e4', qty: 6 }, // Calm Rune
      { cardId: '69bc5bcbd308c64675ca8718', qty: 6 }, // Mind Rune
    ],
    battlefields: [
      { cardId: '69bc5bd6d308c64675ca87f1', qty: 1 }, // The Dreaming Tree
      { cardId: '69bc5bd6d308c64675ca87f0', qty: 1 }, // The Candlelit Sanctum
      { cardId: '69bc5bd7d308c64675ca87f6', qty: 1 }, // Windswept Hillock
    ],
    sideboard: [
      { cardId: '69bc5bc9d308c64675ca86f4', qty: 2 }, // Block
      { cardId: '69bc5bc9d308c64675ca86ea', qty: 2 }, // Find Your Center
    ],
    considering: [],
    createdAt: '2026-12-01T08:30:00.000Z',
    updatedAt: '2026-12-04T09:00:00.000Z',
  },
];
