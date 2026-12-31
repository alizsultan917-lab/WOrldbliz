/**
 * Static Fantasy Map metadata aligned with the two extracted reference maps:
 *  - westeros_terrain.png:     720 x 1666 (aspect ratio 0.4322)
 *  - known_world_terrain.png: 1600 x 1328 (aspect ratio 1.2048)
 *
 * Map attribution: Geography adapted from Adam Whitehead's 2019 Atlas of Ice and Fire.
 */

import type { WorldSizeId } from '../../types/blitz';
import type { FantasyMapId, FantasyRegionId } from '../../types/fantasy';

export interface FantasyMapMeta {
  id: FantasyMapId;
  name: string;
  subtitle: string;
  terrainAssetUrl: string;
  previewAssetUrl: string;
  aspectRatio: number; // width / height
  nativeWidth: number;
  nativeHeight: number;
  attribution: string;
  dimsBySize: Record<WorldSizeId, { width: number; height: number }>;
  defaultZoom: number;
  regionLabels: Array<{
    region: FantasyRegionId;
    name: string;
    pos: [number, number]; // normalized [0..1]
    tier: 'continent' | 'kingdom' | 'sea';
  }>;
}

export const FANTASY_TERRAIN_COLORS: Record<number, [number, number, number]> = {
  0: [16, 44, 82],     // Deep sea
  1: [202, 214, 158],  // Plains / Farmland
  2: [74, 122, 54],    // Dense / Ancient Forest
  3: [216, 186, 122],  // Desert / Red Waste
  4: [166, 146, 108],  // Rocky Highlands / Hills
  5: [132, 104, 84],   // Mountains
  6: [234, 240, 246],  // Snow / Tundra / Always Winter
  7: [66, 104, 78],    // Swamp / Marshes / The Neck
};

export const FANTASY_MAPS: Record<FantasyMapId, FantasyMapMeta> = {
  westeros: {
    id: 'westeros',
    name: 'Westeros',
    subtitle: 'Tall portrait continent · Beyond the Wall to Dorne & the Stepstones',
    terrainAssetUrl: '/assets/fantasy/maps/westeros_terrain.png',
    previewAssetUrl: '/assets/fantasy/maps/westeros_preview.png',
    aspectRatio: 1600 / 3701,
    nativeWidth: 1600,
    nativeHeight: 3701,
    attribution: 'Geography adapted from Adam Whitehead (Atlas of Ice and Fire, 2019)',
    // Preserves EXACT 0.4323 tall portrait aspect ratio at massive continental density
    dimsBySize: {
      compact: { width: 960, height: 2221 },
      standard: { width: 1280, height: 2961 },
      large: { width: 1560, height: 3609 },
      huge: { width: 1840, height: 4256 },
    },
    defaultZoom: 0.46,
    regionLabels: [
      { region: 'beyond_the_wall', name: 'LANDS OF ALWAYS WINTER', pos: [0.46, 0.12], tier: 'continent' },
      { region: 'beyond_the_wall', name: 'BEYOND THE WALL', pos: [0.56, 0.27], tier: 'kingdom' },
      { region: 'the_north', name: 'THE NORTH', pos: [0.54, 0.41], tier: 'kingdom' },
      { region: 'iron_islands', name: 'IRON ISLANDS', pos: [0.34, 0.568], tier: 'kingdom' },
      { region: 'riverlands', name: 'RIVERLANDS', pos: [0.56, 0.595], tier: 'kingdom' },
      { region: 'the_vale', name: 'THE VALE', pos: [0.73, 0.575], tier: 'kingdom' },
      { region: 'westerlands', name: 'WESTERLANDS', pos: [0.39, 0.648], tier: 'kingdom' },
      { region: 'crownlands', name: 'CROWNLANDS', pos: [0.70, 0.655], tier: 'kingdom' },
      { region: 'the_reach', name: 'THE REACH', pos: [0.48, 0.72], tier: 'kingdom' },
      { region: 'stormlands', name: 'STORMLANDS', pos: [0.72, 0.725], tier: 'kingdom' },
      { region: 'dorne', name: 'DORNE', pos: [0.60, 0.822], tier: 'kingdom' },
      { region: 'narrow_sea', name: 'THE NARROW SEA', pos: [0.91, 0.67], tier: 'sea' },
      { region: 'the_reach', name: 'THE SUNSET SEA', pos: [0.13, 0.52], tier: 'sea' },
      { region: 'stepstones', name: 'THE SUMMER SEA', pos: [0.52, 0.92], tier: 'sea' },
    ],
  },
  known_world: {
    id: 'known_world',
    name: 'Entire Known World',
    subtitle: 'Westeros, Essos, Free Cities, Dothraki Sea, Yi Ti, Summer Isles & Sothoryos',
    terrainAssetUrl: '/assets/fantasy/maps/known_world_terrain.png',
    previewAssetUrl: '/assets/fantasy/maps/known_world_preview.png',
    aspectRatio: 3200 / 2656,
    nativeWidth: 3200,
    nativeHeight: 2656,
    attribution: 'Geography adapted from Adam Whitehead (Atlas of Ice and Fire, 2019)',
    // Preserves EXACT 1.2048 aspect ratio at massive planetary density
    dimsBySize: {
      compact: { width: 1920, height: 1594 },
      standard: { width: 2400, height: 1992 },
      large: { width: 2880, height: 2390 },
      huge: { width: 3200, height: 2656 },
    },
    defaultZoom: 0.48,
    regionLabels: [
      { region: 'beyond_the_wall', name: 'ALWAYS WINTER', pos: [0.14, 0.14], tier: 'continent' },
      { region: 'the_north', name: 'WESTEROS', pos: [0.16, 0.45], tier: 'continent' },
      { region: 'free_cities', name: 'FREE CITIES', pos: [0.34, 0.53], tier: 'kingdom' },
      { region: 'dothraki_sea', name: 'DOTHRAKI SEA', pos: [0.60, 0.52], tier: 'continent' },
      { region: 'slavers_bay', name: "SLAVER'S BAY", pos: [0.50, 0.65], tier: 'kingdom' },
      { region: 'qarth_red_waste', name: 'RED WASTE', pos: [0.66, 0.66], tier: 'kingdom' },
      { region: 'jogos_nhai', name: 'JOGOS NHAI', pos: [0.83, 0.55], tier: 'kingdom' },
      { region: 'yi_ti_far_east', name: 'YI TI', pos: [0.83, 0.71], tier: 'continent' },
      { region: 'shadow_lands', name: 'SHADOW LANDS', pos: [0.94, 0.74], tier: 'kingdom' },
      { region: 'summer_isles', name: 'SUMMER ISLES', pos: [0.29, 0.85], tier: 'kingdom' },
      { region: 'sothoryos', name: 'SOTHORYOS', pos: [0.59, 0.90], tier: 'continent' },
      { region: 'ibben', name: 'IBBEN', pos: [0.65, 0.35], tier: 'kingdom' },
      { region: 'narrow_sea', name: 'NARROW SEA', pos: [0.255, 0.56], tier: 'sea' },
      { region: 'stepstones', name: 'SUMMER SEA', pos: [0.39, 0.74], tier: 'sea' },
      { region: 'qarth_red_waste', name: 'JADE SEA', pos: [0.76, 0.86], tier: 'sea' },
    ],
  },
};
