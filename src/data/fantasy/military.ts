/**
 * Fantasy medieval military systems:
 *  - Fantasy building/action slot overrides (zero modern nukes/airports/factories!)
 *  - Land unit roster with stats, counters & terrain bonuses
 *  - Naval ship classes
 *  - Siege equipment
 */

import type { BuildingSlotId, EraActionDef } from '../../types/blitz';
import type {
  FantasyResourceId,
  FantasyShipDef,
  FantasyShipId,
  FantasySiegeEngineDef,
  FantasySiegeEngineId,
  FantasyUnitDef,
  FantasyUnitId,
} from '../../types/fantasy';

export const FANTASY_BUILDING_LABELS: Record<BuildingSlotId, string> = {
  city: 'Castle',
  port: 'Harbor',
  factory: 'Market',
  bunker: 'Stone Wall',
  barracks: 'Training Yard',
  airport: 'Scout Camp',
  sam: 'Scorpion',
  launchpad: 'Siege Yard',
  warship: 'Longship',
  paratrooper: 'Cavalry Raid',
  missile: 'Trebuchet',
  nuke: 'Wildfire',
  mirv: 'Grand Siege',
};

export const FANTASY_ERA_ACTIONS: EraActionDef[] = [
  { id: 'city', name: 'Castle / Holdfast', cost: 120_000, maxLevel: 3, bonusLabel: '+18K Cap', description: 'Fortified castle raising levy cap by 18K. Upgrade up to Lv 3 Stronghold.' },
  { id: 'port', name: 'Harbor / Shipyard', cost: 120_000, maxLevel: 3, bonusLabel: 'Trade Gold', description: 'Launches merchant cogs across sea lanes for steady crown gold.' },
  { id: 'factory', name: 'Market / Smithy', cost: 200_000, maxLevel: 3, bonusLabel: '+Income', description: 'Markets, mines, and smithies that raise gold, iron, and stone income.' },
  { id: 'bunker', name: 'Stone Fortress', cost: 50_000, maxLevel: 3, bonusLabel: '3× Defense', description: 'Thick stone walls multiplying garrison defense on critical borders & passes.' },
  { id: 'barracks', name: 'Training Yard', cost: 900_000, maxLevel: 3, bonusLabel: '+Growth', description: 'Drills men-at-arms, knights, and levies rapidly across nearby holdings.' },
  { id: 'airport', name: 'Cavalry Post', cost: 400_000, maxLevel: 3, bonusLabel: 'Outriders', description: 'Stages swift outriders & coastal landings behind enemy lines.' },
  { id: 'sam', name: 'Scorpion Battery', cost: 800_000, maxLevel: 3, bonusLabel: 'Anti-Dragon', description: 'Heavy iron-bolt scorpions intercepting dragons, ice wyrms, and raids.' },
  { id: 'launchpad', name: 'Siege Yard', cost: 2_800_000, maxLevel: 4, bonusLabel: 'Engines', description: 'Constructs trebuchets, mangonels & grand siege trains.' },
  { id: 'warship', name: 'War Galley', cost: 200_000, isUnit: true, description: 'Oared warship securing straits, blockading ports, and raiding coasts.' },
  { id: 'paratrooper', name: 'Cavalry Raid', cost: 150_000, isWeapon: true, description: 'Sends fast outriders onto distant undefended holdings.' },
  { id: 'missile', name: 'Trebuchet Volley', cost: 600_000, isWeapon: true, description: 'Requires a Siege Yard. Batters enemy castle walls and garrisons.' },
  { id: 'nuke', name: 'Wildfire Strike', cost: 4_000_000, isWeapon: true, description: 'High-tier alchemical wildfire. Devastates targeted forts and fleets.' },
  { id: 'mirv', name: 'Grand Siege', cost: 15_000_000, isWeapon: true, description: 'Supreme-power coordinated multi-front siege bombardment.' },
];

export const FANTASY_UNITS: Record<FantasyUnitId, FantasyUnitDef> = {
  levies: {
    id: 'levies', name: 'Peasant Levies', cost: 1, attack: 0.8, defense: 0.85, speed: 0.95, upkeep: 0.4,
    terrainBonus: { 1: 1.0 }, counters: [], description: 'Cheap militia raised in bulk from farmland.',
  },
  men_at_arms: {
    id: 'men_at_arms', name: 'Men-at-Arms', cost: 2.2, attack: 1.05, defense: 1.1, speed: 1.0, upkeep: 0.8,
    terrainBonus: { 1: 1.05, 4: 1.05 }, counters: ['levies'], description: 'Professional household infantry with mail and shields.',
  },
  spearmen: {
    id: 'spearmen', name: 'Spearmen', cost: 2.0, attack: 0.95, defense: 1.25, speed: 0.95, upkeep: 0.7,
    terrainBonus: { 4: 1.1, 5: 1.15 }, counters: ['light_cavalry', 'heavy_cavalry', 'dothraki_screamers'], description: 'Disciplined pike walls devastating against cavalry charges.',
  },
  swordsmen: {
    id: 'swordsmen', name: 'Swordsmen', cost: 2.4, attack: 1.18, defense: 1.02, speed: 1.02, upkeep: 0.9,
    terrainBonus: { 1: 1.08, 2: 1.05 }, counters: ['spearmen', 'archers'], description: 'Versatile shock troops excelling in castle assaults.',
  },
  archers: {
    id: 'archers', name: 'Longbowmen', cost: 2.1, attack: 1.08, defense: 1.15, speed: 1.0, upkeep: 0.75,
    terrainBonus: { 2: 1.2, 4: 1.15, 5: 1.2 }, counters: ['levies', 'light_cavalry'], description: 'Deadly volleys from forests, ridges, and castle battlements.',
  },
  crossbowmen: {
    id: 'crossbowmen', name: 'Crossbowmen', cost: 2.6, attack: 1.15, defense: 1.22, speed: 0.9, upkeep: 0.9,
    terrainBonus: { 5: 1.22, 4: 1.15 }, counters: ['heavy_infantry', 'knights'], description: 'Armor-piercing bolts ideal for fortified defense.',
  },
  heavy_infantry: {
    id: 'heavy_infantry', name: 'Heavy Infantry', cost: 3.4, attack: 1.25, defense: 1.38, speed: 0.85, upkeep: 1.3,
    terrainBonus: { 1: 1.1, 4: 1.05 }, counters: ['swordsmen', 'men_at_arms'], description: 'Plate-armored frontliners built to hold the line.',
  },
  household_guards: {
    id: 'household_guards', name: 'Household Guard', cost: 3.8, attack: 1.32, defense: 1.4, speed: 0.92, upkeep: 1.5,
    terrainBonus: { 1: 1.12, 4: 1.1, 5: 1.1 }, counters: ['swordsmen', 'sellswords'], description: 'Sworn veterans defending Great House capitals.',
  },
  knights: {
    id: 'knights', name: 'Anointed Knights', cost: 5.2, attack: 1.55, defense: 1.28, speed: 1.35, upkeep: 2.2,
    terrainBonus: { 1: 1.35 }, counters: ['men_at_arms', 'swordsmen', 'archers'], description: 'Armored cavalry thunderbolt of the Seven Kingdoms.',
  },
  light_cavalry: {
    id: 'light_cavalry', name: 'Light Cavalry', cost: 2.8, attack: 1.18, defense: 0.9, speed: 1.48, upkeep: 1.1,
    terrainBonus: { 1: 1.28, 3: 1.18 }, counters: ['archers', 'crossbowmen'], description: 'Fast scouts and raiders ideal for wide plains.',
  },
  heavy_cavalry: {
    id: 'heavy_cavalry', name: 'Heavy Cavalry', cost: 4.8, attack: 1.48, defense: 1.18, speed: 1.3, upkeep: 1.9,
    terrainBonus: { 1: 1.32 }, counters: ['swordsmen', 'heavy_infantry'], description: 'Shock lancers crushing broken formations.',
  },
  dothraki_screamers: {
    id: 'dothraki_screamers', name: 'Dothraki Screamers', cost: 3.9, attack: 1.52, defense: 0.85, speed: 1.65, upkeep: 1.2,
    terrainBonus: { 1: 1.45, 3: 1.3 }, counters: ['levies', 'archers', 'light_cavalry'], description: 'Unmatched horse-lords of the open grass sea.',
  },
  unsullied: {
    id: 'unsullied', name: 'Unsullied', cost: 4.5, attack: 1.35, defense: 1.6, speed: 0.95, upkeep: 1.1,
    terrainBonus: { 1: 1.15, 3: 1.2, 4: 1.15 }, counters: ['dothraki_screamers', 'heavy_cavalry', 'sellswords'], description: 'Fearless spear-phalanx drilled to absolute discipline.',
  },
  ironborn_reavers: {
    id: 'ironborn_reavers', name: 'Ironborn Reavers', cost: 3.1, attack: 1.36, defense: 1.0, speed: 1.25, upkeep: 1.0,
    terrainBonus: { 1: 1.05, 7: 1.1 }, counters: ['levies', 'archers'], description: 'Ferocious amphibious raiders striking from longships.',
  },
  dornish_spearmen: {
    id: 'dornish_spearmen', name: 'Dornish Spearmen', cost: 3.0, attack: 1.2, defense: 1.35, speed: 1.2, upkeep: 0.9,
    terrainBonus: { 3: 1.42, 5: 1.25, 4: 1.18 }, counters: ['knights', 'heavy_cavalry'], description: 'Masters of desert attrition and Red Mountain passes.',
  },
  northern_infantry: {
    id: 'northern_infantry', name: 'Northern Foot', cost: 2.9, attack: 1.22, defense: 1.36, speed: 0.96, upkeep: 0.85,
    terrainBonus: { 6: 1.42, 2: 1.18, 7: 1.12 }, counters: ['sellswords', 'light_cavalry'], description: 'Hardened winter warriors loyal to the North.',
  },
  mountain_clansmen: {
    id: 'mountain_clansmen', name: 'Mountain Clansmen', cost: 2.7, attack: 1.28, defense: 1.28, speed: 1.12, upkeep: 0.75,
    terrainBonus: { 5: 1.4, 4: 1.28, 6: 1.15 }, counters: ['knights', 'heavy_cavalry'], description: 'Fierce Highland ambushers turning passes into traps.',
  },
  sellswords: {
    id: 'sellswords', name: 'Sellsword Company', cost: 3.6, attack: 1.34, defense: 1.15, speed: 1.12, upkeep: 1.8,
    terrainBonus: { 1: 1.15, 3: 1.12 }, counters: ['men_at_arms', 'levies'], description: 'Golden Company & Free City mercenaries bought with coin.',
  },
  dragonglass_vanguard: {
    id: 'dragonglass_vanguard', name: 'Dragonglass Vanguard', cost: 5.5, attack: 1.48, defense: 1.48, speed: 1.0, upkeep: 1.8,
    terrainBonus: { 6: 1.5, 5: 1.25, 2: 1.2 }, counters: ['heavy_infantry', 'knights'], description: 'Elite force armed with obsidian & Valyrian steel against the Dead.',
  },
};

export const FANTASY_SHIPS: Record<FantasyShipId, FantasyShipDef> = {
  ironborn_longship: {
    id: 'ironborn_longship', name: 'Ironborn Longship', cost: 160_000, speed: 1.38, capacity: 0.85, combat: 1.15, tradeValue: 0.6, durability: 0.9, upkeep: 0.8, raiding: 1.65,
    description: 'Shallow-draft raider built to dart along coasts and rivers.',
  },
  war_galley: {
    id: 'war_galley', name: 'War Galley', cost: 200_000, speed: 1.05, capacity: 1.0, combat: 1.35, tradeValue: 0.7, durability: 1.25, upkeep: 1.1, raiding: 1.05,
    description: 'Ram-prowed oared warship dominating coastal straits.',
  },
  merchant_cog: {
    id: 'merchant_cog', name: 'Merchant Cog', cost: 120_000, speed: 0.92, capacity: 1.2, combat: 0.5, tradeValue: 1.45, durability: 0.95, upkeep: 0.5, raiding: 0.2,
    description: 'Wide-bellied trading vessel connecting major ports.',
  },
  transport_vessel: {
    id: 'transport_vessel', name: 'Troop Transport', cost: 140_000, speed: 0.95, capacity: 1.6, combat: 0.6, tradeValue: 0.5, durability: 1.0, upkeep: 0.7, raiding: 0.4,
    description: 'Carries large landing armies across the Narrow Sea.',
  },
  royal_fleet: {
    id: 'royal_fleet', name: 'Royal War Dromond', cost: 340_000, speed: 1.02, capacity: 1.25, combat: 1.72, tradeValue: 0.9, durability: 1.65, upkeep: 1.6, raiding: 1.2,
    description: 'Massive flagship bristling with scorpions and archers.',
  },
  braavosi_merchantman: {
    id: 'braavosi_merchantman', name: 'Braavosi Galleass', cost: 220_000, speed: 1.18, capacity: 1.1, combat: 1.22, tradeValue: 1.65, durability: 1.2, upkeep: 1.0, raiding: 0.7,
    description: 'Swift Arsenal-built merchant warship protecting Iron Bank lanes.',
  },
  volantene_warship: {
    id: 'volantene_warship', name: 'Volantene Galley', cost: 280_000, speed: 1.0, capacity: 1.35, combat: 1.55, tradeValue: 1.0, durability: 1.5, upkeep: 1.4, raiding: 1.1,
    description: 'Towering imperial trireme enforcing eastern supremacy.',
  },
  swan_ship: {
    id: 'swan_ship', name: 'Swan Ship', cost: 210_000, speed: 1.32, capacity: 0.95, combat: 1.12, tradeValue: 1.52, durability: 1.15, upkeep: 0.9, raiding: 0.65,
    description: 'Ocean-going Summer Islander ship renowned for goldenheart bows.',
  },
  pirate_vessel: {
    id: 'pirate_vessel', name: 'Stepstones Raider', cost: 150_000, speed: 1.3, capacity: 0.75, combat: 1.05, tradeValue: 0.8, durability: 0.82, upkeep: 0.7, raiding: 1.75,
    description: 'Fast smuggling & corsair sloop thriving amid blockades.',
  },
};

export const FANTASY_SIEGE_ENGINES: Record<FantasySiegeEngineId, FantasySiegeEngineDef> = {
  battering_ram: {
    id: 'battering_ram', name: 'Battering Ram', cost: 90_000, wallDamage: 1.8, garrisonDamage: 1.1, speedMult: 1.15,
    description: 'Shatters castle gates and outer palisades.',
  },
  mangonel: {
    id: 'mangonel', name: 'Mangonel', cost: 130_000, wallDamage: 1.5, garrisonDamage: 1.6, speedMult: 1.22,
    description: 'Hurls stones over walls to suppress defenders.',
  },
  catapult: {
    id: 'catapult', name: 'Catapult', cost: 180_000, wallDamage: 2.2, garrisonDamage: 1.8, speedMult: 1.32,
    description: 'Heavy torsion engine battering stone curtains.',
  },
  trebuchet: {
    id: 'trebuchet', name: 'Trebuchet', cost: 320_000, wallDamage: 3.4, garrisonDamage: 2.4, speedMult: 1.55,
    description: 'Counterweight siege giant crushing Tier 4–5 strongholds.',
  },
  siege_tower: {
    id: 'siege_tower', name: 'Siege Tower', cost: 260_000, wallDamage: 1.2, garrisonDamage: 3.2, speedMult: 1.42,
    description: 'Bypasses walls to storm battlements directly.',
  },
};

export const FANTASY_RESOURCE_LABELS: Record<FantasyResourceId, string> = {
  gold: 'Gold Dragons',
  food: 'Grain & Food',
  iron: 'Iron',
  timber: 'Timber',
  stone: 'Stone',
  rare_metals: 'Rare Metals',
  valyrian_steel: 'Valyrian Steel',
  dragonglass: 'Dragonglass',
};
