import assert from 'node:assert/strict';
import { BlitzSimulation } from '../src/engine/blitzSim';
import { BLITZ_SIM_CONFIG, DEFAULT_EXPANSION_CONTROLS } from '../src/config/blitzConfig';
import { loadSavedSettings, saveConfigPatch } from '../src/utils/settingsStorage';
import type { BlitzConfig } from '../src/types/blitz';

const _store = new Map<string, string>();
(globalThis as unknown as { window: unknown }).window = {
  localStorage: {
    getItem: (k: string) => (_store.has(k) ? _store.get(k)! : null),
    setItem: (k: string, v: string) => _store.set(k, v),
    removeItem: (k: string) => _store.delete(k),
    clear: () => _store.clear(),
  },
};

function makeSim(overrides: Partial<BlitzConfig> = {}): BlitzSimulation {
  const sim = new BlitzSimulation({
    mapRegion: 'procedural',
    worldSize: 'compact',
    startingEra: 'modern',
    matchDurationMinutes: 30,
    goalAreaPercent: 80,
    difficulty: 'normal',
    playerCountryName: 'United States',
    playerCountryCode: 'US',
    seed: 9101,
    gameplayMode: 'classic',
    expansionControls: { ...DEFAULT_EXPANSION_CONTROLS },
    ...overrides,
  });
  sim.startNow();
  sim.protectionRemaining = 0;
  for (const n of sim.nations) n.aiTimer = 99999;
  return sim;
}

function setupBorderClash(combatExpansionTime: number) {
  const sim = makeSim({
    expansionControls: { ...DEFAULT_EXPANSION_CONTROLS, combatExpansionTime },
  });
  const def = sim.getPlayer(); // Player does not auto-launch counter-waves
  const atk = sim.nations[1];
  const mw = sim.map.width;
  const cx = Math.floor(mw / 2);
  const cy = Math.floor(sim.map.height / 2);
  for (let dy = -45; dy <= 45; dy++) {
    for (let dx = -45; dx <= 45; dx++) {
      const idx = (cy + dy) * mw + (cx + dx);
      sim.map.terrain[idx] = 1;
      sim.ownerGrid[idx] = dx < 0 ? atk.id : def.id;
    }
  }
  def.troopCap = 25_000;
  def.troops = 30_000; // Deliberately above cap too!
  def.gold = 250_000;
  def.growthBonus = 0; // Isolate troop retention from passive growth
  def.tradeBonus = 0;
  atk.troopCap = 120_000;
  atk.troops = 60_000;
  sim.recomputeNationRates(atk);
  sim.recomputeNationRates(def);
  const defTroops0 = def.troops;
  const defGold0 = def.gold;
  const defPx0 = def.pixels;
  const atkPx0 = atk.pixels;
  sim.launchExpansionAt(atk, cx + 1, cy, 0.75);
  for (let i = 0; i < 25; i++) {
    atk.aiTimer = 99999;
    sim.step(BLITZ_SIM_CONFIG.fixedDt);
  }
  return {
    atkGained: atk.pixels - atkPx0,
    defLostPx: defPx0 - def.pixels,
    defTroops0,
    defTroopsNow: def.troops,
    defGold0,
    defGoldNow: def.gold,
  };
}

// 1. Defender retains 100% of unspent troops and gold while land is taken
const fast = setupBorderClash(0.5);
const normal = setupBorderClash(1.0);
const slow = setupBorderClash(4.0);

assert.ok(normal.atkGained > 0, `Expected attacker to capture pixels, got ${normal.atkGained}`);
assert.equal(normal.defTroopsNow, normal.defTroops0, 'Defender must retain 100% of unspent troops during land loss');
assert.equal(normal.defGoldNow, normal.defGold0, 'Defender must retain 100% of unspent gold during land loss');
assert.equal(slow.defTroopsNow, slow.defTroops0, 'Defender retains 100% of troops under slow combat');
assert.equal(fast.defTroopsNow, fast.defTroops0, 'Defender retains 100% of troops under fast combat');

// 2. Combat Expansion Time slider properly scales capture speed (higher = slower / more response time)
assert.ok(
  fast.atkGained > normal.atkGained && normal.atkGained > slow.atkGained,
  `Expected fast (${fast.atkGained}) > normal (${normal.atkGained}) > slow (${slow.atkGained})`
);

// 3. Free unclaimed land expansion is NOT slowed by combatExpansionTime
function measureFreeExpansion(combatExpansionTime: number): number {
  const sim = makeSim({
    expansionControls: { ...DEFAULT_EXPANSION_CONTROLS, combatExpansionTime },
  });
  const p = sim.getPlayer();
  const mw = sim.map.width;
  const cx = Math.floor(mw / 2);
  const cy = Math.floor(sim.map.height / 2);
  for (let dy = -12; dy <= 12; dy++) {
    for (let dx = -12; dx <= 12; dx++) {
      const idx = (cy + dy) * mw + (cx + dx);
      sim.map.terrain[idx] = 1;
      sim.ownerGrid[idx] = dx < -4 ? p.id : -1;
    }
  }
  p.troops = 12_000;
  p.troopCap = 30_000;
  const px0 = p.pixels;
  sim.launchExpansionAt(p, cx - 3, cy, 0.7);
  for (let i = 0; i < 40; i++) sim.step(BLITZ_SIM_CONFIG.fixedDt);
  return p.pixels - px0;
}
const free1 = measureFreeExpansion(1.0);
const free6 = measureFreeExpansion(6.0);
assert.equal(free1, free6, `Unclaimed land expansion must ignore combatExpansionTime (${free1} vs ${free6})`);

// 4. Settings storage persists & clamps combatExpansionTime
const saved = saveConfigPatch({ expansionControls: { combatExpansionTime: 3.5 } });
assert.equal(saved.expansionControls?.combatExpansionTime, 3.5);
assert.equal(loadSavedSettings().config.expansionControls?.combatExpansionTime, 3.5);
assert.equal(saveConfigPatch({ expansionControls: { combatExpansionTime: 0.01 } }).expansionControls?.combatExpansionTime, 0.5);
assert.equal(saveConfigPatch({ expansionControls: { combatExpansionTime: 99 } }).expansionControls?.combatExpansionTime, 20.0);

console.log(
  `ALL COMBAT RETENTION & TIMING TESTS PASSED (fast=${fast.atkGained}px, normal=${normal.atkGained}px, slow=${slow.atkGained}px, free1=${free1}px, free6=${free6}px)`
);
