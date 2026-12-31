/**
 * Fantasy historical scenarios & the 4 dedicated campaigns:
 *  - Campaign I:   The Seven Kingdoms (Westeros)
 *  - Campaign II:  Conquest of the Known World (Westeros + Essos)
 *  - Campaign III: Winter Has Arrived (7-phase supernatural endgame)
 *  - Campaign IV:  Age of Dragons (Dragon-dynasty focused scenarios)
 */

import type { FantasyCampaignDef, FantasyScenarioDef } from '../../types/fantasy';

export const FANTASY_SCENARIOS: FantasyScenarioDef[] = [
  {
    id: 'war_of_five_kings',
    name: 'War of the Five Kings',
    eraLabel: 'Late Era',
    yearLabel: '299 AC',
    description: 'The realm fractures into five rival crowns while Essos plots across the Narrow Sea.',
    supportedMaps: ['westeros', 'known_world'],
    recommendedFactionId: 'stark',
    ironThroneHolderId: 'lannister',
    initialAlliances: [['stark', 'tully'], ['lannister', 'tyrell'], ['stark', 'manderly'], ['stark', 'mormont'], ['stark', 'umber'], ['stark', 'karstark'], ['stark', 'reed']],
    initialHostilities: [['stark', 'lannister'], ['baratheon', 'lannister'], ['greyjoy', 'stark'], ['tully', 'lannister']],
    dragonEggHolders: ['targaryen', 'asshai', 'qarth'],
    winterEnabledByDefault: true,
    winterPhaseStart: 0,
  },
  {
    id: 'roberts_rebellion',
    name: "Robert's Rebellion",
    eraLabel: 'Dynastic War',
    yearLabel: '282 AC',
    description: 'Baratheon, Stark, Arryn, and Tully rise together to topple the Mad King’s dynasty.',
    supportedMaps: ['westeros', 'known_world'],
    recommendedFactionId: 'baratheon',
    ironThroneHolderId: 'targaryen',
    initialAlliances: [['baratheon', 'stark'], ['baratheon', 'arryn'], ['stark', 'tully'], ['targaryen', 'martell'], ['targaryen', 'tyrell']],
    initialHostilities: [['baratheon', 'targaryen'], ['stark', 'targaryen'], ['arryn', 'targaryen']],
    dragonEggHolders: ['targaryen'],
    winterEnabledByDefault: false,
  },
  {
    id: 'aegons_conquest',
    name: "Aegon's Conquest",
    eraLabel: 'Age of Dragons',
    yearLabel: '1 AC',
    description: 'Balerion, Vhagar, and Meraxes descend upon the fractured Seven Kingdoms from Dragonstone.',
    supportedMaps: ['westeros', 'known_world'],
    recommendedFactionId: 'targaryen',
    ironThroneHolderId: 'targaryen',
    initialAlliances: [['targaryen', 'velaryon']],
    initialHostilities: [['targaryen', 'baratheon'], ['targaryen', 'lannister'], ['targaryen', 'tyrell']],
    startingDragons: [
      { id: 'balerion', name: 'Balerion', ownerId: 'targaryen', riderName: 'Aegon I', age: 120, size: 2.85, temperament: 'fierce', color: '#1F2937' },
      { id: 'vhagar', name: 'Vhagar', ownerId: 'targaryen', riderName: 'Visenya', age: 52, size: 2.05, temperament: 'proud', color: '#65A30D' },
      { id: 'meraxes', name: 'Meraxes', ownerId: 'targaryen', riderName: 'Rhaenys', age: 44, size: 1.9, temperament: 'cunning', color: '#94A3B8' },
    ],
    dragonEggHolders: ['targaryen', 'velaryon'],
    winterEnabledByDefault: false,
  },
  {
    id: 'dance_of_dragons',
    name: 'Dance of the Dragons',
    eraLabel: 'Dragon Civil War',
    yearLabel: '129 AC',
    description: 'Targaryen factions and dragon-riding houses tear the sky apart with fire and blood.',
    supportedMaps: ['westeros', 'known_world'],
    recommendedFactionId: 'targaryen',
    ironThroneHolderId: 'targaryen',
    initialAlliances: [['targaryen', 'velaryon'], ['targaryen', 'stark']],
    initialHostilities: [['targaryen', 'hightower'], ['targaryen', 'lannister'], ['targaryen', 'baratheon']],
    startingDragons: [
      { id: 'caraxes', name: 'Caraxes', ownerId: 'targaryen', riderName: 'Daemon', age: 62, size: 2.15, temperament: 'fierce', color: '#DC2626' },
      { id: 'syrax', name: 'Syrax', ownerId: 'targaryen', riderName: 'Rhaenyra', age: 32, size: 1.65, temperament: 'proud', color: '#EAB308' },
      { id: 'meleys', name: 'Meleys', ownerId: 'velaryon', riderName: 'Rhaenys', age: 58, size: 2.0, temperament: 'fierce', color: '#B91C1C' },
      { id: 'seasmoke', name: 'Seasmoke', ownerId: 'velaryon', riderName: 'Addam', age: 28, size: 1.45, temperament: 'cunning', color: '#CBD5E1' },
      { id: 'sunfyre', name: 'Sunfyre', ownerId: 'hightower', riderName: 'Aegon II', age: 20, size: 1.4, temperament: 'proud', color: '#F59E0B' },
      { id: 'tessarion', name: 'Tessarion', ownerId: 'hightower', riderName: 'Daeron', age: 16, size: 1.25, temperament: 'cunning', color: '#2563EB' },
    ],
    dragonEggHolders: ['targaryen', 'velaryon', 'hightower'],
    winterEnabledByDefault: false,
  },
  {
    id: 'custom_sandbox',
    name: 'Alternate-History Sandbox',
    eraLabel: 'Free History',
    yearLabel: 'Open Era',
    description: 'Every house starts evenly poised with dynamic diplomacy and open dynastic destiny.',
    supportedMaps: ['westeros', 'known_world'],
    recommendedFactionId: 'stark',
    ironThroneHolderId: null,
    dragonEggHolders: ['targaryen', 'asshai'],
    winterEnabledByDefault: false,
  },
  {
    id: 'winter_endgame',
    name: 'The Long Night Arrives',
    eraLabel: 'Endgame Crisis',
    yearLabel: '305 AC',
    description: 'Command a pre-established dominant empire defending the Wall as the White Walkers march south.',
    supportedMaps: ['westeros', 'known_world'],
    recommendedFactionId: 'stark',
    ironThroneHolderId: 'stark',
    startingDragons: [
      { id: 'drogon', name: 'Drogon', ownerId: 'stark', riderName: 'The Warden', age: 8, size: 1.65, temperament: 'fierce', color: '#DC2626' },
      { id: 'rhaegal', name: 'Rhaegal', ownerId: 'targaryen', riderName: 'Dragonrider', age: 8, size: 1.45, temperament: 'proud', color: '#16A34A' },
    ],
    dragonEggHolders: ['stark', 'targaryen'],
    winterEnabledByDefault: true,
    winterPhaseStart: 1,
    playerDominancePreset: true,
    fixedSettingsNote: 'Supernatural threat & Winter severity are locked ON for this endgame crisis.',
  },
];

export const FANTASY_SCENARIO_BY_ID: Record<string, FantasyScenarioDef> = Object.fromEntries(
  FANTASY_SCENARIOS.map((s) => [s.id, s])
);

export const FANTASY_CAMPAIGNS: FantasyCampaignDef[] = [
  {
    id: 'seven_kingdoms',
    name: 'I. The Seven Kingdoms',
    subtitle: 'Dynastic struggle for the Iron Throne',
    description: 'Lead a Great or Lesser House through War of the Five Kings or Robert’s Rebellion to secure vassals, castles, and the Iron Throne.',
    mapId: 'westeros',
    defaultScenarioId: 'war_of_five_kings',
    recommendedFactionId: 'stark',
    objectives: [
      'Hold King’s Landing or claim the Iron Throne',
      'Reach 1,200+ House Prestige',
      'Control at least 55% of Westeros',
    ],
  },
  {
    id: 'conquest_known_world',
    name: 'II. Conquest of the Known World',
    subtitle: 'Intercontinental empire across Westeros & Essos',
    description: 'Command fleets across the Narrow Sea, dominate the Stepstones & Jade Gates, manage smuggling during blockades, and unite continents.',
    mapId: 'known_world',
    defaultScenarioId: 'custom_sandbox',
    recommendedFactionId: 'braavos',
    objectives: [
      'Control 3+ maritime chokepoints (Stepstones, Gullet, Jade Gates)',
      'Establish 1,400+ House Prestige',
      'Control at least 45% of the Known World',
    ],
  },
  {
    id: 'winter_has_arrived',
    name: 'III. Winter Has Arrived',
    subtitle: '7-phase supernatural endgame crisis',
    description: 'When darkness descends from the Lands of Always Winter, reinforce the Wall, rally rival houses, deploy dragonglass & dragons, and shatter the Army of the Dead.',
    mapId: 'westeros',
    defaultScenarioId: 'winter_endgame',
    recommendedFactionId: 'stark',
    unlockRequirement: 'Unlocks automatically after controlling 70% of Westeros or the Known World — or launch immediately as a pre-built dominant empire.',
    unlockAreaThreshold: 70,
    objectives: [
      'Survive Phases 0–3 (Signs of Winter → Fall of the Wall → Dead March)',
      'Mobilize Dragonglass Vanguard & defend key strongholds',
      'Defeat the Night King & end the Long Night',
    ],
  },
  {
    id: 'age_of_dragons',
    name: 'IV. Age of Dragons',
    subtitle: 'Fire, blood & rival dragonriders',
    description: 'Relive Aegon’s Conquest or the Dance of the Dragons with active dragon flight, dragon eggs, Scorpion defenses, and contested succession.',
    mapId: 'westeros',
    defaultScenarioId: 'dance_of_dragons',
    recommendedFactionId: 'targaryen',
    objectives: [
      'Hold Dragonstone & secure royal dragon supremacy',
      'Hatch or command 2+ adult dragons',
      'Claim the Iron Throne & 50% of the realm',
    ],
  },
];
