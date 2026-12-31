/**
 * Lore-accurate regional neutral tribes, mountain clans, wildling bands,
 * Essosi khalasars/sellswords, and obscure minor houses — PLUS additional
 * gameplay-balancing frontier freeholds so major houses fight rich early wars
 * across the massively upscaled Westeros and Known World maps.
 *
 * Each zone specifies normalized bounds [x0, y0, x1, y1] per map so clans spawn
 * accurately in their own biomes (e.g., Wildlings north of the Wall, Mountain
 * Clans in the Vale & North, Dornish marchers in the Red Mountains, Dothraki
 * across the Grass Sea, Brindled Men in Sothoryos).
 */

import type { FantasyMapId } from '../../types/fantasy';

export interface NeutralClanZone {
  id: string;
  regionLabel: string;
  mapId: FantasyMapId;
  /** Normalized bounding rectangle [x0, y0, x1, y1] */
  bounds: [number, number, number, number];
  /** Preferred terrain ids (optional; if omitted any non-ocean land works) */
  terrains?: number[];
  /** Authentic lore-named minor houses, mountain clans, or tribes */
  names: string[];
  /** Muted earthy heraldic colors so neutral borders look cohesive */
  palette: string[];
  /** Troop garrison multiplier relative to base tribe troops */
  troopRange: [number, number];
  /** Extra generic/frontier freeholds spawned after named clans if space allows */
  extraPrefix?: string[];
  targetExtra?: number;
}

export const FANTASY_NEUTRAL_CLAN_ZONES: NeutralClanZone[] = [
  // ═══ WESTEROS (tall portrait 0.4323 aspect ratio) ═══
  {
    id: 'w_beyond_wall',
    regionLabel: 'Beyond the Wall',
    mapId: 'westeros',
    bounds: [0.30, 0.16, 0.72, 0.315],
    names: [
      'Thenns', 'Hornfoots', 'Ice-River Clans', 'Frozen Shore Raiders', 'Nightrunners',
      'Cave Dwellers', 'Haunted Forest Folk', 'Milkwater Tribe', 'Frostfangs Clan',
      'Antlerwater Freefolk', 'Hardhome Hold', 'Skirling Band', 'Whitetree Village',
      'Craster’s Keep', 'Fist Folk', 'Mammoth Riders',
    ],
    palette: ['#6B8299', '#788994', '#5F778D', '#8091A0', '#63768A'],
    troopRange: [1200, 2900],
    extraPrefix: ['Freefolk Band', 'Frost Clan', 'Rime Hold'],
    targetExtra: 4,
  },
  {
    id: 'w_north',
    regionLabel: 'The North',
    mapId: 'westeros',
    bounds: [0.28, 0.33, 0.74, 0.505],
    names: [
      'Clan Wull', 'Clan Liddle', 'Clan Norrey', 'Flint of Mountains', 'House Cerwyn',
      'House Hornwood', 'House Dustin', 'House Ryswell', 'House Forrester', 'House Whitehill',
      'House Locke', 'House Tallhart', 'House Slate', 'House Woods', 'House Branch',
      'House Condon', 'House Stout', 'House Glenmore', 'Skagosi Raiders', 'House Magnar',
      'House Crowl', 'House Stane', 'Woolfield', 'Overton Hold',
    ],
    palette: ['#727B82', '#647670', '#7D8576', '#69727D', '#5F6E68'],
    troopRange: [1600, 3400],
    extraPrefix: ['Northern Holdfast', 'Pinewatch', 'Barrow Hall'],
    targetExtra: 8,
  },
  {
    id: 'w_neck',
    regionLabel: 'The Neck',
    mapId: 'westeros',
    bounds: [0.40, 0.495, 0.60, 0.555],
    names: [
      'Bog Devils', 'Crannog Folk', 'House Fenn', 'House Peat', 'House Blackmyre',
      'House Greengood', 'House Cray', 'House Quagg',
    ],
    palette: ['#537059', '#4A6751', '#5D7761', '#4D6354'],
    troopRange: [1400, 2800],
    extraPrefix: ['Marsh Clan', 'Reed Watch'],
    targetExtra: 2,
  },
  {
    id: 'w_riverlands',
    regionLabel: 'Riverlands',
    mapId: 'westeros',
    bounds: [0.43, 0.545, 0.67, 0.64],
    names: [
      'House Bracken', 'House Blackwood', 'House Mallister', 'House Vance of Wayfarer',
      'House Vance of Atranta', 'House Darry', 'House Mooton', 'House Piper',
      'House Smallwood', 'House Wode', 'House Charlton', 'House Erenford',
      'House Ryger', 'House Roote', 'Brotherhood Outlaws', 'Hollow Hill Band',
      'Crossroads Innmen',
    ],
    palette: ['#7A7E66', '#6B828E', '#8C7A6B', '#6A7B6A', '#837664'],
    troopRange: [1800, 3600],
    extraPrefix: ['Trident Keep', 'Ford Hold', 'River Village'],
    targetExtra: 6,
  },
  {
    id: 'w_vale',
    regionLabel: 'The Vale',
    mapId: 'westeros',
    bounds: [0.64, 0.525, 0.84, 0.635],
    names: [
      'Stone Crows', 'Burned Men', 'Moon Brothers', 'Black Ears', 'Milk Snakes',
      'Painted Dogs', 'Sons of the Mist', 'Red Hands', 'House Redfort', 'House Waynwood',
      'House Corbray', 'House Hunter', 'House Grafton', 'House Templeton', 'House Lynderly',
      'House Waxley', 'House Coldwater', 'House Belmore', 'House Tollett',
    ],
    palette: ['#6D7C93', '#7E746C', '#5E728A', '#8A7B68', '#68707D'],
    troopRange: [1700, 3500],
    extraPrefix: ['Vale Clan', 'High Ridge Hold', 'Erie Bastion'],
    targetExtra: 5,
  },
  {
    id: 'w_westerlands',
    regionLabel: 'Westerlands',
    mapId: 'westeros',
    bounds: [0.30, 0.60, 0.49, 0.695],
    names: [
      'House Crakehall', 'House Marbrand', 'House Banefort', 'House Brax', 'House Swyft',
      'House Lefford', 'House Serrett', 'House Payne', 'House Westerling', 'House Farman',
      'House Lydden', 'House Sarsfield', 'House Estren', 'House Prester', 'House Plumm',
      'House Jast', 'House Kenning',
    ],
    palette: ['#9A6C58', '#8F7A52', '#7F685A', '#9E7B64', '#866353'],
    troopRange: [1900, 3800],
    extraPrefix: ['Goldmine Hold', 'West Crag', 'Hill Manor'],
    targetExtra: 5,
  },
  {
    id: 'w_crownlands',
    regionLabel: 'Crownlands & Narrow Sea',
    mapId: 'westeros',
    bounds: [0.60, 0.62, 0.78, 0.695],
    names: [
      'House Massey', 'House Rosby', 'House Stokeworth', 'House Celtigar', 'House Bar Emmon',
      'House Darklyn', 'House Staunton', 'House Rykker', 'House Chelsted', 'Crackclaw Clans',
      'House Brune', 'House Boggs', 'House Crabbs', 'House Sunglass',
    ],
    palette: ['#7D7667', '#896E5D', '#6E7A74', '#8E7D60'],
    troopRange: [1700, 3400],
    extraPrefix: ['Bay Hold', 'Blackwater Keep'],
    targetExtra: 3,
  },
  {
    id: 'w_reach',
    regionLabel: 'The Reach',
    mapId: 'westeros',
    bounds: [0.34, 0.68, 0.64, 0.79],
    names: [
      'House Rowan', 'House Tarly', 'House Florent', 'House Oakheart', 'House Fossoway',
      'House Crane', 'House Ashford', 'House Mullendore', 'House Merryweather', 'House Meadows',
      'House Caswell', 'House Beesbury', 'House Bulwer', 'House Cuy', 'House Peake',
      'House Webber', 'House Osgrey', 'House Ambrose', 'House Chester', 'House Grimm',
      'House Hewett', 'House Serry', 'House Cockshaw',
    ],
    palette: ['#6F8A5B', '#87915D', '#768466', '#948C5E', '#627E5A'],
    troopRange: [1900, 3900],
    extraPrefix: ['Mander Manor', 'Arbor Grange', 'Greenfield Keep'],
    targetExtra: 8,
  },
  {
    id: 'w_stormlands',
    regionLabel: 'Stormlands',
    mapId: 'westeros',
    bounds: [0.60, 0.69, 0.84, 0.79],
    names: [
      'House Tarth', 'House Swann', 'House Dondarrion', 'House Estermont', 'House Selmy',
      'House Caron', 'House Connington', 'House Toyne', 'House Morrigen', 'House Grandison',
      'House Wylde', 'House Errol', 'House Cafferen', 'House Fell', 'House Buckler',
      'House Penrose', 'Rainwood Outlaws',
    ],
    palette: ['#6A7F73', '#807E62', '#5F7470', '#7D745C'],
    troopRange: [1800, 3600],
    extraPrefix: ['Rainwood Hold', 'Marcher Tower', 'Storm Keep'],
    targetExtra: 5,
  },
  {
    id: 'w_dorne',
    regionLabel: 'Dorne',
    mapId: 'westeros',
    bounds: [0.43, 0.78, 0.77, 0.865],
    names: [
      'House Yronwood', 'House Dayne', 'House Fowler', 'House Uller', 'House Wyl',
      'House Blackmont', 'House Toland', 'House Qorgyle', 'House Allyrion', 'House Manwoody',
      'House Santagar', 'House Jordayne', 'House Gargalen', 'House Dalt', 'House Vaith',
      'House Ladybright', 'Red Mountain Clans', 'Boneway Raiders',
    ],
    palette: ['#A67C52', '#9A6B4A', '#B0895D', '#8C6B4E', '#9C7856'],
    troopRange: [1800, 3700],
    extraPrefix: ['Sand Keep', 'Dune Watch', 'Canyon Hold'],
    targetExtra: 6,
  },

  // ═══ ENTIRE KNOWN WORLD (wide 1.2048 aspect ratio) ═══
  {
    id: 'kw_westeros_north',
    regionLabel: 'Westeros North & Wall',
    mapId: 'known_world',
    bounds: [0.06, 0.14, 0.23, 0.42],
    names: [
      'Thenns', 'Ice-River Clans', 'Clan Wull', 'Clan Liddle', 'House Cerwyn',
      'House Hornwood', 'House Dustin', 'House Forrester', 'Skagosi Raiders', 'Crannog Folk',
    ],
    palette: ['#6D7F90', '#647670', '#78858C'],
    troopRange: [1500, 3200],
    extraPrefix: ['Northern Clan', 'Frost Hold'],
    targetExtra: 8,
  },
  {
    id: 'kw_westeros_south',
    regionLabel: 'Westeros South',
    mapId: 'known_world',
    bounds: [0.06, 0.42, 0.24, 0.67],
    names: [
      'Stone Crows', 'Burned Men', 'House Bracken', 'House Blackwood', 'House Crakehall',
      'House Marbrand', 'House Rowan', 'House Tarly', 'House Tarth', 'House Yronwood',
      'House Dayne', 'House Uller', 'House Fowler', 'Crackclaw Clans',
    ],
    palette: ['#7C7F66', '#947458', '#6B825E', '#7E7262'],
    troopRange: [1800, 3800],
    extraPrefix: ['Realm Keep', 'Vale Band', 'Border Hold'],
    targetExtra: 12,
  },
  {
    id: 'kw_free_cities',
    regionLabel: 'Free Cities & Disputed Lands',
    mapId: 'known_world',
    bounds: [0.27, 0.40, 0.47, 0.66],
    names: [
      'Golden Company', 'Second Sons', 'Windblown', 'Stormcrows', 'Company of the Rose',
      'Brave Companions', 'Disputed Lands Band', 'Andalos Freefolk', 'Rhoyne Riverfolk',
      'Sorrows Outcasts', 'Hills of Norvos Clan', 'Velvet Hills Keep', 'Orange Shore Barons',
      'Flatlands Raiders',
    ],
    palette: ['#8C705B', '#7B6D88', '#6D7F76', '#997A5C'],
    troopRange: [1900, 4000],
    extraPrefix: ['Freehold', 'Sellsword Camp', 'River Toll'],
    targetExtra: 14,
  },
  {
    id: 'kw_dothraki_sea',
    regionLabel: 'Dothraki Sea & Lhazar',
    mapId: 'known_world',
    bounds: [0.46, 0.40, 0.72, 0.61],
    names: [
      'Khal Pono', 'Khal Jhaqo', 'Khal Ogo', 'Khal Temmo', 'Khal Zekko',
      'Khal Motho', 'Lhazareen Shepherds', 'Hesh Folk', 'Kosrak Raiders',
      'Sarnori Remnants', 'Sallosh Clan', 'Ifequevron Kin', 'Forest Folk of Qohor',
      'Sar Mell Guard',
    ],
    palette: ['#8D8256', '#9B7C4B', '#7E8654', '#947251'],
    troopRange: [1900, 4100],
    extraPrefix: ['Rival Khalasar', 'Steppe Horde', 'Grassland Camp'],
    targetExtra: 18,
  },
  {
    id: 'kw_slavers_bay',
    regionLabel: "Slaver's Bay & Ghis",
    mapId: 'known_world',
    bounds: [0.45, 0.60, 0.62, 0.73],
    names: [
      'Tolosi Mariners', 'Elyrian Patricians', 'Mantarys Lords', 'Bhorash Exiles',
      'Gorgai Watch', 'Skahazadhan Guard', 'Red Hills Band', 'Old Ghis Remnants',
      'Hazkar Clan',
    ],
    palette: ['#9A6756', '#8D725B', '#A07E58'],
    troopRange: [1800, 3800],
    extraPrefix: ['Ghiscari Town', 'Bay Outpost'],
    targetExtra: 8,
  },
  {
    id: 'kw_red_waste_qarth',
    regionLabel: 'Red Waste & Qarth',
    mapId: 'known_world',
    bounds: [0.60, 0.58, 0.76, 0.72],
    names: [
      'Qartheen Caravans', 'Vaes Tolorro', 'Red Waste Scavengers', 'Qarkash Wardens',
      'Port Yhos Guild', 'Bone Mtn Herders', 'Adakhak Raiders', 'Asabhad Traders',
    ],
    palette: ['#A67A52', '#8F6A52', '#B08A5A'],
    troopRange: [1700, 3600],
    extraPrefix: ['Oasis Clan', 'Desert Keep'],
    targetExtra: 10,
  },
  {
    id: 'kw_yi_ti_jogos',
    regionLabel: 'Jogos Nhai & Yi Ti',
    mapId: 'known_world',
    bounds: [0.72, 0.45, 0.94, 0.78],
    names: [
      'Jhattar Tribe', 'Zorse Riders', 'Samye Lords', 'Yin Magistrates', 'Asabhad Wardens',
      'Tiqui Governors', 'Jinqi Warlords', 'Kaya-ya Clans', 'Bayasabhad Freefolk',
      'Samyrian Guard', 'N’ghai Nomads', 'Trader Town', 'Grey Waste Raiders',
      'Five Forts Militia', 'Carcosa Cult', 'K’dath Wardens', 'Shryke Tribes',
      'Dry Bones Clans', 'Vaes Aresak', 'Lengii Enclave',
    ],
    palette: ['#8C5A5A', '#91744F', '#6C7D68', '#7C627A', '#9A6F52'],
    troopRange: [1800, 4200],
    extraPrefix: ['Yi Ti Prefecture', 'Jade Outpost', 'Steppe Clan'],
    targetExtra: 22,
  },
  {
    id: 'kw_ibben_north',
    regionLabel: 'Ibben & Northern Coasts',
    mapId: 'known_world',
    bounds: [0.56, 0.28, 0.85, 0.43],
    names: [
      'Ibbenese Whalers', 'Ib Sar Clans', 'Thousand Islanders', 'Mossovy Hunters',
      'Omber Folk', 'Grey Sea Raiders', 'Shivering Bay Hold',
    ],
    palette: ['#677B86', '#727D76', '#5F7180'],
    troopRange: [1500, 3200],
    extraPrefix: ['Ice Cove', 'Northern Outpost'],
    targetExtra: 8,
  },
  {
    id: 'kw_summer_sothoryos',
    regionLabel: 'Summer Isles & Sothoryos',
    mapId: 'known_world',
    bounds: [0.22, 0.75, 0.72, 0.95],
    names: [
      'Lotus Port', 'Tall Trees Town', 'Walano Archers', 'Xobar Traders', 'Omboru Clan',
      'Naathi Pacifists', 'Basilisk Corsairs', 'Brindled Men', 'Zamia Tribes',
      'Gorosh Warriors', 'Yeen Ruins Guard', 'Gogossos Outcasts', 'Green Hell Clans',
    ],
    palette: ['#5D8468', '#76804F', '#846D51', '#4E7565'],
    troopRange: [1500, 3400],
    extraPrefix: ['Isle Chiefdom', 'Jungle Tribe', 'Corsair Cove'],
    targetExtra: 14,
  },
];
