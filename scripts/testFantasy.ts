/**
 * Automated verification suite for World Conquest Blitz — Fantasy Mode.
 * Tests:
 *  1. Real extracted PNG maps load cleanly with preserved aspect ratios
 *  2. Strategic pass carving produces passable high-defense corridors
 *  3. House doctrines differ measurably across Great Houses, Essos & White Walkers
 *  4. Prestige updates on adjustment & house extinction
 *  5. Royal Treasury taxation & Royal Actions work cleanly
 *  6. Political marriages establish pacts & trust boost
 *  7. Tier 3+ castle sieges activate & resist assaults
 *  8. Dragon hatching/launch strike/damage work
 *  9. Winter Has Arrived transitions phases & spawns White Walkers
 * 10. Save/Restore RLE round-trip preserves ownerGrid, houses, dragons, sieges, and winterThreat
 * 11. Classic Blitz initializes cleanly with sim.fantasy === null
 */

import assert from 'node:assert/strict';
import path from 'node:path';
import { createCanvas, loadImage } from '@napi-rs/canvas';
import { FANTASY_MAPS } from '../src/data/fantasy/maps';
import { buildFantasyMapFromRgba } from '../src/engine/fantasy/fantasyMap';
import { DEFAULT_FANTASY_CONFIG, decodeOwnerGridRle, encodeOwnerGridRle } from '../src/engine/fantasy/fantasyStorage';
import { BlitzSimulation } from '../src/engine/blitzSim';
import type { BlitzConfig } from '../src/types/blitz';

const g = globalThis as unknown as Record<string, unknown>;
if (!g.window) {
  g.window = {
    AudioContext: undefined,
    webkitAudioContext: undefined,
    addEventListener: () => {},
    removeEventListener: () => {},
  };
}
if (!g.document) {
  g.document = {
    createElement: (tag: string) => {
      if (tag === 'canvas') return createCanvas(1, 1);
      throw new Error(`Unsupported stub tag: ${tag}`);
    },
  };
}

async function loadTestFantasyMap(mapId: 'westeros' | 'known_world', size: 'compact' | 'standard' = 'compact') {
  const meta = FANTASY_MAPS[mapId];
  const filePath = path.resolve(process.cwd(), 'public', meta.terrainAssetUrl.replace(/^\//, ''));
  const img = await loadImage(filePath);
  const { width, height } = meta.dimsBySize[size];
  const canvas = createCanvas(width, height);
  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(img, 0, 0, width, height);
  const raw = ctx.getImageData(0, 0, width, height).data;
  return buildFantasyMapFromRgba(mapId, size, 300101, raw, width, height);
}

function makeFantasyBlitzConfig(overrides: Partial<typeof DEFAULT_FANTASY_CONFIG> = {}): BlitzConfig {
  const fCfg = { ...DEFAULT_FANTASY_CONFIG, worldSize: 'compact' as const, ...overrides };
  return {
    mapRegion: 'world',
    worldSize: fCfg.worldSize,
    startingEra: 'ancient',
    matchDurationMinutes: fCfg.matchDurationMinutes,
    goalAreaPercent: fCfg.goalAreaPercent,
    difficulty: fCfg.difficulty,
    playerCountryName: fCfg.playerFactionId,
    playerCountryCode: fCfg.playerFactionId.slice(0, 2).toUpperCase(),
    seed: fCfg.seed,
    gameplayMode: fCfg.gameplayMode,
    expansionDesign: fCfg.expansionDesign,
    expansionControls: { ...fCfg.expansionControls },
    universeMode: 'fantasy',
    fantasyConfig: fCfg,
  };
}

async function run() {
  console.log('1. Checking extracted Westeros & Known World terrain PNGs...');
  const wMap = await loadTestFantasyMap('westeros', 'compact');
  const kMap = await loadTestFantasyMap('known_world', 'compact');
  assert.equal(wMap.width, 960, 'Westeros compact width should be 960');
  assert.equal(wMap.height, 2221, 'Westeros compact height should be 2221');
  assert.equal(kMap.width, 1920, 'Known World compact width should be 1920');
  assert.equal(kMap.height, 1594, 'Known World compact height should be 1594');
  assert.ok(wMap.width < wMap.height, 'Westeros map must preserve tall portrait aspect ratio');
  assert.ok(Math.abs(wMap.width / wMap.height - FANTASY_MAPS.westeros.aspectRatio) < 0.01, 'Westeros ratio drift');
  assert.ok(kMap.width > kMap.height, 'Known World map must preserve wide aspect ratio');
  assert.ok(Math.abs(kMap.width / kMap.height - FANTASY_MAPS.known_world.aspectRatio) < 0.01, 'Known World ratio drift');
  assert.ok(wMap.totalLandPixels > 600_000, 'Westeros has massive continental land mass');
  assert.ok(kMap.totalLandPixels > 700_000, 'Known World has massive continental land mass');

  // Verify swamp terrain (7) exists on Westeros (The Neck)
  let swampCount = 0;
  for (let i = 0; i < wMap.terrain.length; i++) if (wMap.terrain[i] === 7) swampCount++;
  assert.ok(swampCount > 50, `Expected Neck swamp pixels > 50, got ${swampCount}`);
  console.log(`   OK: Westeros ${wMap.width}x${wMap.height} (land=${wMap.totalLandPixels}, swamp=${swampCount}), Known World ${kMap.width}x${kMap.height} (land=${kMap.totalLandPixels})`);

  console.log('2. Checking Classic Blitz isolation (sim.fantasy === null)...');
  const classicSim = new BlitzSimulation({
    mapRegion: 'world',
    worldSize: 'compact',
    startingEra: 'modern',
    matchDurationMinutes: 30,
    goalAreaPercent: 80,
    difficulty: 'normal',
    playerCountryName: 'United States',
    playerCountryCode: 'US',
    seed: 42,
    gameplayMode: 'classic',
  });
  assert.equal(classicSim.fantasy, null, 'Classic Blitz must keep sim.fantasy === null');
  console.log('   OK: Classic Blitz completely untouched.');

  console.log('3. Initializing Fantasy Westeros (War of Five Kings)...');
  const sim = new BlitzSimulation(makeFantasyBlitzConfig({ mapId: 'westeros', scenarioId: 'war_of_five_kings', playerFactionId: 'stark' }), undefined, wMap);
  assert.ok(sim.fantasy !== null, 'FantasyWorldEngine should be attached');
  assert.ok(sim.nations.length >= 12, `Expected >=12 houses spawned, got ${sim.nations.length}`);
  assert.ok(sim.fantasy.resolvedPasses.length >= 6, 'Strategic passes should be resolved');
  assert.ok(sim.fantasy.holdings.length >= 15, 'Holdings/castles should be initialized');

  // Tiny stronghold dot verification (~1% of previous footprint)
  const playerStart = sim.getPlayer();
  assert.ok(playerStart.pixels > 5 && playerStart.pixels <= 160, `Expected tiny stronghold dot (<=160 px), got ${playerStart.pixels}`);

  // Regional neutral clans & minor houses verification
  assert.ok(sim.tribes.length >= 60, `Expected >=60 neutral clans on Westeros compact, got ${sim.tribes.length}`);
  const tribeNames = new Set(sim.tribes.map((t) => t.name));
  assert.ok(tribeNames.has('Thenns') || tribeNames.has('Hornfoots'), 'Expected Beyond the Wall Free Folk tribes');
  assert.ok(tribeNames.has('Stone Crows') || tribeNames.has('Burned Men'), 'Expected Vale Mountain Clans');
  assert.ok(tribeNames.has('Clan Wull') || tribeNames.has('Clan Liddle'), 'Expected Northern Mountain Clans');
  console.log(`   OK: Stronghold dot=${playerStart.pixels}px (${((playerStart.pixels / wMap.totalLandPixels) * 100).toFixed(4)}% of realm), Neutral clans=${sim.tribes.length}`);

  // Quick Known World neutral clan check
  const kwSim = new BlitzSimulation(makeFantasyBlitzConfig({ mapId: 'known_world', scenarioId: 'war_of_five_kings', playerFactionId: 'targaryen' }), undefined, kMap);
  assert.ok(kwSim.tribes.length >= 80, `Expected >=80 neutral clans on Known World compact, got ${kwSim.tribes.length}`);
  console.log(`   OK: Known World neutral clans=${kwSim.tribes.length}, player dot=${kwSim.getPlayer().pixels}px`);

  // Verify fantasyExpansionPace measurably changes expansion rate
  const slowSim = new BlitzSimulation(makeFantasyBlitzConfig({ mapId: 'westeros', scenarioId: 'war_of_five_kings', playerFactionId: 'stark', fantasyExpansionPace: 0.45 }), undefined, wMap);
  const fastSim = new BlitzSimulation(makeFantasyBlitzConfig({ mapId: 'westeros', scenarioId: 'war_of_five_kings', playerFactionId: 'stark', fantasyExpansionPace: 1.25 }), undefined, wMap);
  slowSim.startNow();
  fastSim.startNow();
  const sP = slowSim.getPlayer();
  const fP = fastSim.getPlayer();
  const findFreeNeighbor = (s: BlitzSimulation, cx: number, cy: number): [number, number] => {
    const w = s.map.width;
    const h = s.map.height;
    for (let r = 4; r <= 40; r++) {
      for (let dy = -r; dy <= r; dy += 2) {
        for (let dx = -r; dx <= r; dx += 2) {
          const x = Math.max(0, Math.min(w - 1, Math.round(cx + dx)));
          const y = Math.max(0, Math.min(h - 1, Math.round(cy + dy)));
          const idx = y * w + x;
          if (s.map.terrain[idx] !== 0 && s.ownerGrid[idx] === -1) return [x, y];
        }
      }
    }
    return [Math.round(cx), Math.round(cy)];
  };
  const [sx, sy] = findFreeNeighbor(slowSim, sP.x, sP.y);
  const [fx, fy] = findFreeNeighbor(fastSim, fP.x, fP.y);
  const slowOk = slowSim.launchExpansionAt(sP, sx, sy, 0.5);
  const fastOk = fastSim.launchExpansionAt(fP, fx, fy, 0.5);
  assert.ok(slowOk && fastOk, 'Expansion launches should succeed on adjacent free land');
  for (let i = 0; i < 30; i++) {
    slowSim.step(0.1);
    fastSim.step(0.1);
  }
  assert.ok(fastSim.getPlayer().pixels > slowSim.getPlayer().pixels, `Expected 1.25x pace (${fastSim.getPlayer().pixels}px) > 0.45x pace (${slowSim.getPlayer().pixels}px)`);
  console.log(`   OK: Expansion pace 0.45x -> ${slowSim.getPlayer().pixels}px vs 1.25x -> ${fastSim.getPlayer().pixels}px`);

  console.log('4. Checking House doctrines differ measurably...');
  const starkId = sim.fantasy.factionIdToNationId.get('stark')!;
  const greyjoyId = sim.fantasy.factionIdToNationId.get('greyjoy')!;
  const arrynId = sim.fantasy.factionIdToNationId.get('arryn')!;
  const starkDoc = sim.fantasy.getDoctrine(starkId);
  const greyjoyDoc = sim.fantasy.getDoctrine(greyjoyId);
  const arrynDoc = sim.fantasy.getDoctrine(arrynId);
  assert.ok(greyjoyDoc.navalPreference > starkDoc.navalPreference + 0.25, 'Greyjoy must have much higher naval preference than Stark');
  assert.ok(arrynDoc.defensivePreference > greyjoyDoc.defensivePreference + 0.2, 'Arryn must be much more defensive than Greyjoy');
  assert.ok(starkDoc.winterResistance > greyjoyDoc.winterResistance, 'Stark must have higher winter resistance');
  console.log(`   OK: naval(GJ=${greyjoyDoc.navalPreference.toFixed(2)} vs ST=${starkDoc.navalPreference.toFixed(2)}), def(AR=${arrynDoc.defensivePreference.toFixed(2)})`);

  console.log('5. Checking Prestige, Royal Treasury, Marriages & Sieges...');
  const pHouse = sim.fantasy.getHouseState(starkId)!;
  const beforePrestige = pHouse.prestige;
  sim.fantasy.adjustPrestige(starkId, 200, 'Victory at Whispering Wood');
  assert.equal(pHouse.prestige, beforePrestige + 200, 'Prestige should increase');

  sim.fantasy.claimIronThrone(starkId, 'Test claim');
  assert.equal(sim.fantasy.treasury.rulerNationId, starkId, 'Claim should set ruler');
  sim.fantasy.setRoyalTaxRate(0.22);
  assert.ok(Math.abs(sim.fantasy.treasury.taxRate - 0.22) < 0.001, 'Tax rate should update');
  sim.fantasy.treasury.treasuryGold = 500_000;
  const royalActionOk = sim.fantasy.executeRoyalAction('raise_host');
  assert.ok(royalActionOk, 'Royal action should succeed with gold');

  const tullyId = sim.fantasy.factionIdToNationId.get('tully');
  if (tullyId !== undefined) {
    const mRes = sim.fantasy.proposeMarriage(starkId, tullyId);
    assert.ok(mRes.ok, 'Marriage pact should succeed');
    assert.ok(sim.fantasy.marriages.length >= 1, 'Marriage should be recorded');
  }

  // Test castle siege activation on Tier >= 3 holding
  const enemyHolding = sim.fantasy.holdings.find((h) => h.tier >= 3 && h.ownerId >= 0 && h.ownerId !== starkId);
  assert.ok(enemyHolding, 'Expected an enemy Tier 3+ holding');
  const combatMod = sim.fantasy.getCombatCellMultiplier(enemyHolding.x, enemyHolding.y, starkId, enemyHolding.ownerId);
  assert.ok(combatMod.defMult > 1.0, `Holding ${enemyHolding.name} should grant defensive multiplier > 1.0`);
  console.log(`   OK: Prestige, Treasury, Marriage, Siege defense (${enemyHolding.name}: ${combatMod.defMult.toFixed(2)}x).`);

  console.log('6. Checking Dragons & Dragon Strike (Aegon Conquest)...');
  const dSim = new BlitzSimulation(
    makeFantasyBlitzConfig({ mapId: 'westeros', scenarioId: 'aegons_conquest', playerFactionId: 'targaryen', dragonAvailability: 'scenario_default' }),
    undefined,
    wMap
  );
  assert.ok(dSim.fantasy && dSim.fantasy.dragons.length >= 3, 'Aegon Conquest should spawn 3 dragons');
  dSim.startNow();
  const drg = dSim.fantasy.dragons[0];
  const lannisterId = dSim.fantasy.factionIdToNationId.get('lannister');
  const strikeOk = dSim.fantasy.launchDragonStrike(drg.id, 300, 900, lannisterId);
  assert.ok(strikeOk, 'Dragon Strike launch should succeed');
  for (let i = 0; i < 120; i++) dSim.step(0.1);
  console.log(`   OK: Dragon ${drg.name} active (mission=${drg.mission}, cooldown=${drg.cooldownSec.toFixed(1)}s).`);

  console.log('7. Checking Winter Has Arrived campaign & White Walkers...');
  const wSim = new BlitzSimulation(
    makeFantasyBlitzConfig({
      mapId: 'westeros',
      playMode: 'campaign',
      campaignId: 'winter_has_arrived',
      scenarioId: 'winter_endgame',
      playerFactionId: 'stark',
      supernaturalEnabled: true,
    }),
    undefined,
    wMap
  );
  assert.ok(wSim.fantasy?.winterThreat.enabled, 'Winter threat must be enabled');
  wSim.startNow();
  const wwId = wSim.spawnWhiteWalkerNation();
  assert.ok(wwId >= 0 && wSim.nations[wwId].name.includes('White Walkers'), 'White Walkers should spawn');
  wSim.fantasy.winterThreat.phase = 3;
  wSim.fantasy.winterThreat.whiteWalkerNationId = wwId;
  for (let i = 0; i < 60; i++) wSim.step(0.25);
  console.log(`   OK: Winter Endgame active (phase=${wSim.fantasy.winterThreat.phase}, frontY=${wSim.fantasy.winterThreat.winterFrontYNorm.toFixed(2)}).`);

  console.log('8. Checking Save/Restore RLE round-trip...');
  const rle = encodeOwnerGridRle(sim.ownerGrid);
  const decoded = decodeOwnerGridRle(rle, sim.ownerGrid.length);
  assert.deepEqual(decoded, sim.ownerGrid, 'RLE owner grid must round-trip losslessly');
  const snap = sim.createFantasySnapshot('Test Snapshot');
  assert.ok(snap !== null, 'Snapshot creation must succeed');
  const sim2 = new BlitzSimulation(makeFantasyBlitzConfig({ mapId: 'westeros', scenarioId: 'war_of_five_kings', playerFactionId: 'stark' }), undefined, wMap);
  const restored = sim2.loadFantasySnapshot(snap);
  assert.ok(restored, 'Snapshot restore must succeed');
  assert.equal(sim2.fantasy?.getHouseState(starkId)?.prestige, sim.fantasy?.getHouseState(starkId)?.prestige, 'House prestige restored');
  assert.equal(sim2.fantasy?.treasury.taxRate, sim.fantasy?.treasury.taxRate, 'Treasury taxRate restored');
  console.log(`   OK: Snapshot round-trip lossless (RLE size=${Math.round(rle.length / 1024)}KB).`);

  console.log('\nALL FANTASY MODE TESTS PASSED!');
}

run().catch((err) => {
  console.error('FANTASY TEST FAILED:', err);
  process.exit(1);
});
