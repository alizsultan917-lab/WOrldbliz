/**
 * Authoritative Fantasy Holdings Database — major castles, cities, ports,
 * fortresses, Wall gates, and dragonseats mapped accurately to both reference maps.
 */

import type { FantasyHoldingDef } from '../../types/fantasy';

export const FANTASY_HOLDINGS: FantasyHoldingDef[] = [
  // ═══ BEYOND THE WALL & THE WALL ═══
  { id: 'hardhome', name: 'Hardhome', kind: 'port', tier: 2, region: 'beyond_the_wall', defaultFactionId: 'free_folk', westerosPos: [0.68, 0.28], knownWorldPos: [0.19, 0.265], goldYield: 450, foodYield: 320, defenseMult: 1.15, isPort: true },
  { id: 'castle_black', name: 'Castle Black', kind: 'wall_gate', tier: 4, region: 'beyond_the_wall', defaultFactionId: 'nights_watch', westerosPos: [0.56, 0.335], knownWorldPos: [0.165, 0.295], goldYield: 380, foodYield: 300, defenseMult: 2.35, isStrategic: true, isWallGate: true },
  { id: 'eastwatch', name: 'Eastwatch-by-the-Sea', kind: 'wall_gate', tier: 3, region: 'beyond_the_wall', defaultFactionId: 'nights_watch', westerosPos: [0.64, 0.338], knownWorldPos: [0.184, 0.298], goldYield: 420, foodYield: 260, defenseMult: 2.05, isStrategic: true, isPort: true, isWallGate: true },
  { id: 'shadow_tower', name: 'Shadow Tower', kind: 'wall_gate', tier: 3, region: 'beyond_the_wall', defaultFactionId: 'nights_watch', westerosPos: [0.47, 0.33], knownWorldPos: [0.145, 0.292], goldYield: 310, foodYield: 240, defenseMult: 2.15, isStrategic: true, isWallGate: true },
  { id: 'nightfort', name: 'The Nightfort', kind: 'wall_gate', tier: 3, region: 'beyond_the_wall', defaultFactionId: 'nights_watch', westerosPos: [0.52, 0.334], knownWorldPos: [0.155, 0.294], goldYield: 260, foodYield: 200, defenseMult: 2.2, isStrategic: true, isWallGate: true },

  // ═══ THE NORTH ═══
  { id: 'winterfell', name: 'Winterfell', kind: 'capital', tier: 5, region: 'the_north', defaultFactionId: 'stark', westerosPos: [0.52, 0.425], knownWorldPos: [0.155, 0.36], goldYield: 1400, foodYield: 950, defenseMult: 2.3, isStrategic: true },
  { id: 'white_harbor', name: 'White Harbor', kind: 'port', tier: 4, region: 'the_north', defaultFactionId: 'manderly', westerosPos: [0.58, 0.468], knownWorldPos: [0.172, 0.388], goldYield: 1900, foodYield: 750, defenseMult: 1.75, isStrategic: true, isPort: true },
  { id: 'dreadfort', name: 'The Dreadfort', kind: 'fortress', tier: 4, region: 'the_north', defaultFactionId: 'bolton', westerosPos: [0.63, 0.415], knownWorldPos: [0.178, 0.355], goldYield: 950, foodYield: 620, defenseMult: 2.05, isStrategic: true },
  { id: 'moat_cailin', name: 'Moat Cailin', kind: 'fortress', tier: 4, region: 'the_north', defaultFactionId: 'stark', westerosPos: [0.52, 0.495], knownWorldPos: [0.152, 0.405], goldYield: 420, foodYield: 240, defenseMult: 2.65, isStrategic: true },
  { id: 'bear_island', name: 'Bear Island', kind: 'castle', tier: 2, region: 'the_north', defaultFactionId: 'mormont', westerosPos: [0.44, 0.365], knownWorldPos: [0.128, 0.328], goldYield: 480, foodYield: 360, defenseMult: 1.65, isPort: true },
  { id: 'last_hearth', name: 'Last Hearth', kind: 'castle', tier: 3, region: 'the_north', defaultFactionId: 'umber', westerosPos: [0.63, 0.368], knownWorldPos: [0.175, 0.32], goldYield: 560, foodYield: 420, defenseMult: 1.6 },
  { id: 'karhold', name: 'Karhold', kind: 'castle', tier: 3, region: 'the_north', defaultFactionId: 'karstark', westerosPos: [0.71, 0.398], knownWorldPos: [0.195, 0.345], goldYield: 580, foodYield: 420, defenseMult: 1.65 },
  { id: 'barrowton', name: 'Barrowton', kind: 'city', tier: 2, region: 'the_north', defaultFactionId: 'dustin', westerosPos: [0.455, 0.468], knownWorldPos: [0.132, 0.39], goldYield: 740, foodYield: 520, defenseMult: 1.35 },
  { id: 'deepwood_motte', name: 'Deepwood Motte', kind: 'castle', tier: 2, region: 'the_north', defaultFactionId: 'glover', westerosPos: [0.45, 0.405], knownWorldPos: [0.132, 0.35], goldYield: 540, foodYield: 400, defenseMult: 1.55 },
  { id: 'greywater_watch', name: 'Greywater Watch', kind: 'fortress', tier: 3, region: 'the_north', defaultFactionId: 'reed', westerosPos: [0.51, 0.525], knownWorldPos: [0.15, 0.42], goldYield: 380, foodYield: 300, defenseMult: 2.35, isStrategic: true },

  // ═══ IRON ISLANDS ═══
  { id: 'pyke', name: 'Pyke', kind: 'capital', tier: 4, region: 'iron_islands', defaultFactionId: 'greyjoy', westerosPos: [0.35, 0.566], knownWorldPos: [0.105, 0.465], goldYield: 950, foodYield: 420, defenseMult: 2.15, isStrategic: true, isPort: true },
  { id: 'ten_towers', name: 'Ten Towers', kind: 'castle', tier: 3, region: 'iron_islands', defaultFactionId: 'harlaw', westerosPos: [0.382, 0.566], knownWorldPos: [0.115, 0.466], goldYield: 780, foodYield: 340, defenseMult: 1.75, isPort: true },

  // ═══ RIVERLANDS ═══
  { id: 'the_twins', name: 'The Twins', kind: 'fortress', tier: 4, region: 'riverlands', defaultFactionId: 'frey', westerosPos: [0.535, 0.558], knownWorldPos: [0.16, 0.455], goldYield: 1450, foodYield: 680, defenseMult: 2.45, isStrategic: true },
  { id: 'riverrun', name: 'Riverrun', kind: 'capital', tier: 4, region: 'riverlands', defaultFactionId: 'tully', westerosPos: [0.50, 0.595], knownWorldPos: [0.15, 0.495], goldYield: 1250, foodYield: 880, defenseMult: 2.15, isStrategic: true },
  { id: 'harrenhal', name: 'Harrenhal', kind: 'fortress', tier: 5, region: 'riverlands', defaultFactionId: 'whent', westerosPos: [0.60, 0.618], knownWorldPos: [0.178, 0.505], goldYield: 1350, foodYield: 820, defenseMult: 2.55, isStrategic: true },
  { id: 'seagard', name: 'Seagard', kind: 'port', tier: 3, region: 'riverlands', defaultFactionId: 'mallister', westerosPos: [0.475, 0.558], knownWorldPos: [0.142, 0.46], goldYield: 820, foodYield: 520, defenseMult: 1.75, isPort: true },

  // ═══ THE VALE ═══
  { id: 'the_eyrie', name: 'The Eyrie', kind: 'capital', tier: 5, region: 'the_vale', defaultFactionId: 'arryn', westerosPos: [0.70, 0.578], knownWorldPos: [0.195, 0.47], goldYield: 1300, foodYield: 660, defenseMult: 2.85, isStrategic: true },
  { id: 'bloody_gate', name: 'Bloody Gate', kind: 'fortress', tier: 4, region: 'the_vale', defaultFactionId: 'arryn', westerosPos: [0.655, 0.595], knownWorldPos: [0.184, 0.482], goldYield: 360, foodYield: 220, defenseMult: 2.75, isStrategic: true },
  { id: 'gulltown', name: 'Gulltown', kind: 'port', tier: 4, region: 'the_vale', defaultFactionId: 'grafton', westerosPos: [0.79, 0.595], knownWorldPos: [0.222, 0.495], goldYield: 1850, foodYield: 620, defenseMult: 1.7, isStrategic: true, isPort: true },
  { id: 'runestone', name: 'Runestone', kind: 'castle', tier: 3, region: 'the_vale', defaultFactionId: 'royce', westerosPos: [0.80, 0.578], knownWorldPos: [0.222, 0.478], goldYield: 880, foodYield: 520, defenseMult: 1.85, isPort: true },

  // ═══ WESTERLANDS ═══
  { id: 'casterly_rock', name: 'Casterly Rock', kind: 'capital', tier: 5, region: 'westerlands', defaultFactionId: 'lannister', westerosPos: [0.37, 0.638], knownWorldPos: [0.115, 0.515], goldYield: 3400, foodYield: 800, defenseMult: 2.75, isStrategic: true },
  { id: 'lannisport', name: 'Lannisport', kind: 'port', tier: 4, region: 'westerlands', defaultFactionId: 'lannister', westerosPos: [0.365, 0.652], knownWorldPos: [0.114, 0.528], goldYield: 2200, foodYield: 680, defenseMult: 1.65, isStrategic: true, isPort: true },
  { id: 'golden_tooth', name: 'The Golden Tooth', kind: 'fortress', tier: 3, region: 'westerlands', defaultFactionId: 'lefford', westerosPos: [0.43, 0.608], knownWorldPos: [0.132, 0.498], goldYield: 1120, foodYield: 380, defenseMult: 2.25, isStrategic: true },

  // ═══ CROWNLANDS ═══
  { id: 'kings_landing', name: "King's Landing", kind: 'capital', tier: 5, region: 'crownlands', defaultFactionId: 'targaryen', westerosPos: [0.655, 0.660], knownWorldPos: [0.195, 0.535], goldYield: 3200, foodYield: 950, defenseMult: 2.45, isStrategic: true, isPort: true },
  { id: 'dragonstone', name: 'Dragonstone', kind: 'dragonseat', tier: 5, region: 'crownlands', defaultFactionId: 'targaryen', westerosPos: [0.76, 0.638], knownWorldPos: [0.215, 0.515], goldYield: 1200, foodYield: 360, defenseMult: 2.6, isStrategic: true, isPort: true, isDragonseat: true },
  { id: 'driftmark', name: 'Driftmark', kind: 'port', tier: 3, region: 'crownlands', defaultFactionId: 'velaryon', westerosPos: [0.735, 0.648], knownWorldPos: [0.21, 0.528], goldYield: 1650, foodYield: 420, defenseMult: 1.85, isPort: true },

  // ═══ THE REACH ═══
  { id: 'highgarden', name: 'Highgarden', kind: 'capital', tier: 5, region: 'the_reach', defaultFactionId: 'tyrell', westerosPos: [0.47, 0.728], knownWorldPos: [0.135, 0.59], goldYield: 2100, foodYield: 1900, defenseMult: 2.15, isStrategic: true },
  { id: 'oldtown', name: 'Oldtown', kind: 'port', tier: 5, region: 'the_reach', defaultFactionId: 'hightower', westerosPos: [0.41, 0.785], knownWorldPos: [0.118, 0.628], goldYield: 2850, foodYield: 1100, defenseMult: 2.25, isStrategic: true, isPort: true },
  { id: 'the_arbor', name: 'The Arbor', kind: 'port', tier: 3, region: 'the_reach', defaultFactionId: 'redwyne', westerosPos: [0.31, 0.848], knownWorldPos: [0.095, 0.668], goldYield: 1850, foodYield: 560, defenseMult: 1.75, isPort: true },
  { id: 'horn_hill', name: 'Horn Hill', kind: 'castle', tier: 3, region: 'the_reach', defaultFactionId: 'tarly', westerosPos: [0.46, 0.768], knownWorldPos: [0.135, 0.618], goldYield: 860, foodYield: 740, defenseMult: 1.85 },

  // ═══ STORMLANDS ═══
  { id: 'storms_end', name: "Storm's End", kind: 'capital', tier: 5, region: 'stormlands', defaultFactionId: 'baratheon', westerosPos: [0.70, 0.722], knownWorldPos: [0.205, 0.585], goldYield: 1450, foodYield: 820, defenseMult: 2.75, isStrategic: true, isPort: true },
  { id: 'blackhaven', name: 'Blackhaven', kind: 'fortress', tier: 3, region: 'stormlands', defaultFactionId: 'dondarrion', westerosPos: [0.605, 0.748], knownWorldPos: [0.18, 0.602], goldYield: 660, foodYield: 420, defenseMult: 2.0 },
  { id: 'evenfall_hall', name: 'Evenfall Hall', kind: 'port', tier: 3, region: 'stormlands', defaultFactionId: 'tarth', westerosPos: [0.77, 0.716], knownWorldPos: [0.222, 0.585], goldYield: 920, foodYield: 460, defenseMult: 1.7, isPort: true },

  // ═══ DORNE ═══
  { id: 'sunspear', name: 'Sunspear', kind: 'capital', tier: 4, region: 'dorne', defaultFactionId: 'martell', westerosPos: [0.75, 0.822], knownWorldPos: [0.215, 0.65], goldYield: 1550, foodYield: 640, defenseMult: 2.2, isStrategic: true, isPort: true },
  { id: 'yronwood', name: 'Yronwood', kind: 'fortress', tier: 4, region: 'dorne', defaultFactionId: 'yronwood', westerosPos: [0.61, 0.785], knownWorldPos: [0.18, 0.625], goldYield: 840, foodYield: 420, defenseMult: 2.25, isStrategic: true },
  { id: 'starfall', name: 'Starfall', kind: 'castle', tier: 3, region: 'dorne', defaultFactionId: 'dayne', westerosPos: [0.495, 0.818], knownWorldPos: [0.148, 0.648], goldYield: 780, foodYield: 440, defenseMult: 1.95, isPort: true },
  { id: 'skyreach', name: 'Skyreach', kind: 'fortress', tier: 3, region: 'dorne', defaultFactionId: 'fowler', westerosPos: [0.515, 0.79], knownWorldPos: [0.155, 0.625], goldYield: 620, foodYield: 320, defenseMult: 2.35, isStrategic: true },

  // ═══ ESSOS & BEYOND ═══
  { id: 'braavos_city', name: 'Braavos', kind: 'capital', tier: 5, region: 'free_cities', defaultFactionId: 'braavos', knownWorldPos: [0.292, 0.458], goldYield: 3600, foodYield: 760, defenseMult: 2.55, isStrategic: true, isPort: true },
  { id: 'pentos_city', name: 'Pentos', kind: 'port', tier: 4, region: 'free_cities', defaultFactionId: 'pentos', knownWorldPos: [0.30, 0.525], goldYield: 2300, foodYield: 820, defenseMult: 1.85, isStrategic: true, isPort: true },
  { id: 'myr_city', name: 'Myr', kind: 'port', tier: 4, region: 'free_cities', defaultFactionId: 'myr', knownWorldPos: [0.312, 0.595], goldYield: 2150, foodYield: 740, defenseMult: 1.85, isPort: true },
  { id: 'lys_city', name: 'Lys', kind: 'port', tier: 3, region: 'free_cities', defaultFactionId: 'lys', knownWorldPos: [0.30, 0.655], goldYield: 2250, foodYield: 600, defenseMult: 1.8, isPort: true },
  { id: 'tyrosh_city', name: 'Tyrosh', kind: 'port', tier: 4, region: 'free_cities', defaultFactionId: 'tyrosh', knownWorldPos: [0.275, 0.605], goldYield: 1950, foodYield: 560, defenseMult: 1.95, isPort: true },
  { id: 'volantis_city', name: 'Old Volantis', kind: 'capital', tier: 5, region: 'free_cities', defaultFactionId: 'volantis', knownWorldPos: [0.382, 0.64], goldYield: 3100, foodYield: 1300, defenseMult: 2.4, isStrategic: true, isPort: true },
  { id: 'qohor_city', name: 'Qohor', kind: 'city', tier: 4, region: 'free_cities', defaultFactionId: 'qohor', knownWorldPos: [0.425, 0.52], goldYield: 1750, foodYield: 720, defenseMult: 2.1 },
  { id: 'norvos_city', name: 'Norvos', kind: 'city', tier: 4, region: 'free_cities', defaultFactionId: 'norvos', knownWorldPos: [0.375, 0.49], goldYield: 1600, foodYield: 680, defenseMult: 2.15 },
  { id: 'meereen_city', name: 'Meereen', kind: 'capital', tier: 5, region: 'slavers_bay', defaultFactionId: 'meereen', knownWorldPos: [0.51, 0.615], goldYield: 2450, foodYield: 920, defenseMult: 2.35, isStrategic: true, isPort: true },
  { id: 'yunkai_city', name: 'Yunkai', kind: 'port', tier: 3, region: 'slavers_bay', defaultFactionId: 'yunkai', knownWorldPos: [0.52, 0.645], goldYield: 2050, foodYield: 700, defenseMult: 1.75, isPort: true },
  { id: 'astapor_city', name: 'Astapor', kind: 'port', tier: 4, region: 'slavers_bay', defaultFactionId: 'astapor', knownWorldPos: [0.53, 0.67], goldYield: 1850, foodYield: 620, defenseMult: 2.15, isPort: true },
  { id: 'qarth_city', name: 'Qarth', kind: 'capital', tier: 5, region: 'qarth_red_waste', defaultFactionId: 'qarth', knownWorldPos: [0.695, 0.68], goldYield: 3500, foodYield: 680, defenseMult: 2.65, isStrategic: true, isPort: true },
  { id: 'vaes_dothrak', name: 'Vaes Dothrak', kind: 'capital', tier: 3, region: 'dothraki_sea', defaultFactionId: 'dothraki', knownWorldPos: [0.62, 0.515], goldYield: 1200, foodYield: 1100, defenseMult: 1.45, isStrategic: true },
  { id: 'yin_city', name: 'Yin', kind: 'capital', tier: 5, region: 'yi_ti_far_east', defaultFactionId: 'yi_ti', knownWorldPos: [0.815, 0.72], goldYield: 3400, foodYield: 1800, defenseMult: 2.45, isStrategic: true, isPort: true },
  { id: 'five_forts', name: 'The Five Forts', kind: 'fortress', tier: 5, region: 'yi_ti_far_east', defaultFactionId: 'yi_ti', knownWorldPos: [0.89, 0.605], goldYield: 950, foodYield: 520, defenseMult: 2.9, isStrategic: true },
  { id: 'asshai_city', name: 'Asshai-by-the-Shadow', kind: 'dragonseat', tier: 4, region: 'shadow_lands', defaultFactionId: 'asshai', knownWorldPos: [0.94, 0.77], goldYield: 1950, foodYield: 320, defenseMult: 2.35, isStrategic: true, isPort: true, isDragonseat: true },
  { id: 'tall_trees', name: 'Tall Trees Town', kind: 'port', tier: 3, region: 'summer_isles', defaultFactionId: 'summer_isles', knownWorldPos: [0.28, 0.84], goldYield: 1650, foodYield: 820, defenseMult: 1.65, isPort: true },
  { id: 'port_ibben', name: 'Port of Ibben', kind: 'port', tier: 4, region: 'ibben', defaultFactionId: 'ibben', knownWorldPos: [0.645, 0.365], goldYield: 1550, foodYield: 740, defenseMult: 1.95, isPort: true },
  { id: 'bloodstone', name: 'Bloodstone', kind: 'port', tier: 2, region: 'stepstones', defaultFactionId: 'stepstones', westerosPos: [0.85, 0.835], knownWorldPos: [0.268, 0.65], goldYield: 1120, foodYield: 260, defenseMult: 1.75, isStrategic: true, isPort: true },
];
