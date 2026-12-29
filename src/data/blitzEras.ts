import type { AdvantageDef, BlitzEraConfig, EraId, WorldEventDef } from '../types/blitz';

export const ERA_ORDER: EraId[] = ['ancient', 'industrial', 'modern'];

export const BLITZ_ERAS: Record<EraId, BlitzEraConfig> = {
  ancient: {
    id: 'ancient',
    name: 'Ancient Era',
    period: '800 BCE – 1450 CE',
    oceanColor: '#16385E',
    shallowColor: '#2B7296',
    accentColor: '#E8B84B',
    troopLabel: 'Legions',
    goldLabel: 'Gold',
    boatSpeed: 0.24,
    growthMult: 0.92,
    actions: [
      { id: 'city', name: 'Citadel', cost: 120_000, maxLevel: 3, bonusLabel: '+18K Cap', description: 'Raises your troop limit by 18K. Place it on land or upgrade up to Lv 3.' },
      { id: 'port', name: 'Harbor', cost: 120_000, maxLevel: 3, bonusLabel: 'Gold/s', description: 'Launches trade galleys across water to bring steady gold.' },
      { id: 'factory', name: 'Agora Market', cost: 200_000, maxLevel: 3, bonusLabel: '+Income', description: 'Expands merchants and taxes for strong gold income.' },
      { id: 'bunker', name: 'Stone Wall', cost: 50_000, maxLevel: 3, bonusLabel: 'Defense', description: 'Hardens a border province so invaders lose far more troops.' },
      { id: 'barracks', name: 'Barracks', cost: 900_000, maxLevel: 3, bonusLabel: '+Growth', description: 'Drills legionaries faster across nearby borders.' },
      { id: 'airport', name: 'Scout Camp', cost: 400_000, maxLevel: 3, bonusLabel: 'Raid', description: 'Sends fast flanking riders behind enemy lines.' },
      { id: 'sam', name: 'Watchtower', cost: 800_000, maxLevel: 3, bonusLabel: 'Def CD', description: 'Air-defense watchtower. Small fixed range; upgrades cut reload cooldown (28s/16s/8s).' },
      { id: 'launchpad', name: 'Siege Yard', cost: 2_800_000, maxLevel: 4, bonusLabel: 'Range', description: 'Required for missiles. Upgrade: SRBM -> MRBM -> IRBM -> ICBM (Superpower only).' },
      { id: 'warship', name: 'War Trireme', cost: 200_000, isUnit: true, description: 'Oared warship securing straits and raiding coastal rivals.' },
      { id: 'paratrooper', name: 'Cavalry Raid', cost: 150_000, isWeapon: true, description: 'Launches a swift cavalry strike onto distant territory.' },
      { id: 'missile', name: 'Catapult', cost: 600_000, isWeapon: true, description: 'Requires a Launch Pad in range. Destroys targeted cities & factories.' },
      { id: 'nuke', name: 'Greek Fire', cost: 4_000_000, isWeapon: true, description: 'Requires MRBM (Lv 2+) pad. Wide incendiary strike on enemy infrastructure.' },
      { id: 'mirv', name: 'Grand Siege', cost: 15_000_000, isWeapon: true, description: 'Requires Superpower ICBM (Lv 4) pad. Global multi-warhead barrage.' },
    ],
  },
  industrial: {
    id: 'industrial',
    name: 'Industrial Era',
    period: '1750 – 1945',
    oceanColor: '#123156',
    shallowColor: '#26698F',
    accentColor: '#E59F4C',
    troopLabel: 'Divisions',
    goldLabel: 'Gold',
    boatSpeed: 0.31,
    growthMult: 1.0,
    actions: [
      { id: 'city', name: 'City', cost: 120_000, maxLevel: 3, bonusLabel: '+18K Cap', description: 'City raises your troop limit by 18K. Place it or upgrade to Lv 3.' },
      { id: 'port', name: 'Steam Port', cost: 120_000, maxLevel: 3, bonusLabel: 'Gold/s', description: 'Sends steam trade vessels generating steady gold.' },
      { id: 'factory', name: 'Steel Factory', cost: 200_000, maxLevel: 3, bonusLabel: '+Income', description: 'Industrial output dramatically raises gold per second.' },
      { id: 'bunker', name: 'Trench Bastion', cost: 50_000, maxLevel: 3, bonusLabel: 'Defense', description: 'Concrete trenches hold critical border chokepoints.' },
      { id: 'barracks', name: 'Foundry Yard', cost: 900_000, maxLevel: 3, bonusLabel: '+Growth', description: 'Accelerates riflemen mobilization and supply.' },
      { id: 'airport', name: 'Airfield', cost: 400_000, maxLevel: 3, bonusLabel: 'Biplanes', description: 'Deploys biplane raiders across seas and frontlines.' },
      { id: 'sam', name: 'Flak Battery', cost: 800_000, maxLevel: 3, bonusLabel: 'Def CD', description: 'Anti-air battery. Small fixed range; upgrades cut reload cooldown (28s/16s/8s).' },
      { id: 'launchpad', name: 'Rail Battery', cost: 2_800_000, maxLevel: 4, bonusLabel: 'Range', description: 'Required for artillery/missiles. Upgrade: SRBM -> MRBM -> IRBM -> ICBM (Superpower).' },
      { id: 'warship', name: 'Dreadnought', cost: 200_000, isUnit: true, description: 'Armored steam battleship defending your coast.' },
      { id: 'paratrooper', name: 'Airship Drop', cost: 150_000, isWeapon: true, description: 'Drops airborne stormtroopers behind rival lines.' },
      { id: 'missile', name: 'Howitzer', cost: 600_000, isWeapon: true, description: 'Requires a Launch Pad in range. Destroys targeted cities & factories.' },
      { id: 'nuke', name: 'Big Bertha', cost: 4_000_000, isWeapon: true, description: 'Requires MRBM (Lv 2+) pad. Wide blast on rival infrastructure.' },
      { id: 'mirv', name: 'Rail Barrage', cost: 15_000_000, isWeapon: true, description: 'Requires Superpower ICBM (Lv 4) pad. Global multi-warhead barrage.' },
    ],
  },
  modern: {
    id: 'modern',
    name: 'Modern Era',
    period: '1950 – Present',
    oceanColor: '#112E55',
    shallowColor: '#296E94',
    accentColor: '#F3C63F',
    troopLabel: 'Troops',
    goldLabel: 'Gold',
    boatSpeed: 0.36,
    growthMult: 1.08,
    actions: [
      { id: 'city', name: 'City', cost: 120_000, maxLevel: 3, bonusLabel: '+18K Cap', description: 'City raises your troop limit by 18K. Place it on one or upgrade it.' },
      { id: 'port', name: 'Port', cost: 120_000, maxLevel: 3, bonusLabel: 'Trade', description: 'Ports send trade ships across oceans for steady gold.' },
      { id: 'factory', name: 'Factory', cost: 200_000, maxLevel: 3, bonusLabel: '+Income', description: 'Boosts your national gold income every second.' },
      { id: 'bunker', name: 'Bunker', cost: 50_000, maxLevel: 3, bonusLabel: 'Defense', description: 'Holds exposed borders against rival attacks.' },
      { id: 'barracks', name: 'Barracks', cost: 900_000, maxLevel: 3, bonusLabel: '+Growth', description: 'Recruits armored troops rapidly near the front.' },
      { id: 'airport', name: 'Airport', cost: 400_000, maxLevel: 3, bonusLabel: 'Air Drop', description: 'Drops paratroopers behind enemy lines or across a sea.' },
      { id: 'sam', name: 'SAM Site', cost: 800_000, maxLevel: 3, bonusLabel: 'Def CD', description: 'Air-defense SAM battery. Small fixed range; upgrades cut reload cooldown (28s/16s/8s).' },
      { id: 'launchpad', name: 'Launch Pad', cost: 2_800_000, maxLevel: 4, bonusLabel: 'Range', description: 'Required for missiles. Upgrade: SRBM -> MRBM -> IRBM -> ICBM (Superpower only).' },
      { id: 'warship', name: 'Warship', cost: 200_000, isUnit: true, description: 'Cruiser that secures waters and raids rival trade.' },
      { id: 'paratrooper', name: 'Paratroopers', cost: 150_000, isWeapon: true, description: 'Requires an Airport. Drops forces deep behind borders.' },
      { id: 'missile', name: 'Cruise Missile', cost: 600_000, isWeapon: true, description: 'Requires a Launch Pad in range. Hits localized cities & factories.' },
      { id: 'nuke', name: 'Atom Bomb', cost: 4_000_000, isWeapon: true, description: 'Requires MRBM (Lv 2+) pad. Devastates cities & industry in blast.' },
      { id: 'mirv', name: 'MIRV', cost: 15_000_000, isWeapon: true, description: 'Requires Superpower ICBM (Lv 4) pad. Splits across continents.' },
    ],
  },
};

export const ADVANTAGE_POOL: AdvantageDef[] = [
  {
    id: 'drill_sergeants',
    name: 'Drill Sergeants',
    description: 'Your army grows 20% faster.',
    icon: 'growth',
  },
  {
    id: 'merchants',
    name: 'Merchants',
    description: 'Trade ships bring you 40% more gold.',
    icon: 'coin',
  },
  {
    id: 'shock_troops',
    name: 'Shock Troops',
    description: 'Your attacks cost 15% fewer troops.',
    icon: 'sword',
  },
  {
    id: 'fortress_builders',
    name: 'Fortress Builders',
    description: 'All buildings and bunkers cost 18% less gold.',
    icon: 'discount',
  },
  {
    id: 'iron_wall',
    name: 'Iron Curtain',
    description: 'Defending your land inflicts 22% more losses.',
    icon: 'shield',
  },
  {
    id: 'sea_wolves',
    name: 'Sea Wolves',
    description: 'Your ships sail 30% faster across oceans.',
    icon: 'anchor',
  },
];

export const WORLD_EVENTS: WorldEventDef[] = [
  {
    id: 'gold_rush',
    name: 'Gold rush',
    description: 'Oil, gold and straits pay three times as much, trade half as much again.',
    duration: 45,
  },
  {
    id: 'storm',
    name: 'Ocean storm',
    description: 'Heavy seas slow ships down while defending coasts grows easier.',
    duration: 35,
  },
  {
    id: 'war_fever',
    name: 'War fever',
    description: 'Armies across the world grow 35% faster.',
    duration: 40,
  },
  {
    id: 'harvest',
    name: 'Golden harvest',
    description: 'Every nation gains double passive troop cap growth and extra gold.',
    duration: 40,
  },
];

export function formatShortNum(n: number): string {
  if (!Number.isFinite(n)) return '0';
  const abs = Math.abs(n);
  if (abs >= 1_000_000) return `${(n / 1_000_000).toFixed(abs >= 10_000_000 ? 1 : 2)}M`;
  if (abs >= 1_000) return `${(n / 1_000).toFixed(abs >= 100_000 ? 0 : 1)}K`;
  return Math.floor(n).toString();
}
