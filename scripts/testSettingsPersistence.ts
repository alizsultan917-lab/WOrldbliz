import { strict as assert } from 'node:assert';
import {
  DEFAULT_SAVED_CONFIG,
  DEFAULT_USER_SETTINGS,
  SETTINGS_STORAGE_KEY,
  loadSavedSettings,
  saveConfigPatch,
  saveSettings,
} from '../src/utils/settingsStorage';
import { BlitzSimulation } from '../src/engine/blitzSim';
import { DEFAULT_EXPANSION_CONTROLS } from '../src/config/blitzConfig';

// Mock localStorage for node test environment
class MockLocalStorage {
  private store = new Map<string, string>();

  getItem(key: string): string | null {
    return this.store.has(key) ? this.store.get(key)! : null;
  }

  setItem(key: string, value: string): void {
    this.store.set(key, value);
  }

  removeItem(key: string): void {
    this.store.delete(key);
  }

  clear(): void {
    this.store.clear();
  }
}

const mockStorage = new MockLocalStorage();
(globalThis as any).window = {
  localStorage: mockStorage,
};

console.log('🧪 Starting Settings Persistence Tests...');

// 1. Initial load with empty storage returns defaults
mockStorage.clear();
const initial = loadSavedSettings();
assert.equal(initial.config.mapRegion, 'world');
assert.equal(initial.config.playerCountryCode, 'US');
assert.equal(initial.config.startingEra, 'modern');
assert.equal(initial.soundMuted, false);
assert.equal(initial.gameSpeed, 1);
assert.equal(initial.autoExpand, false);
assert.equal(initial.sendPercent, 0.1);
console.log('✓ Test 1: Default settings loaded when localStorage is empty');

// 2. Saving config patch persists to mock localStorage
const updatedConfig = saveConfigPatch({
  mapRegion: 'asia',
  playerCountryCode: 'IN',
  playerCountryName: 'India',
  difficulty: 'expert',
  startingEra: 'ancient',
  matchDurationMinutes: 60,
  goalAreaPercent: 95,
  gameplayMode: 'classic',
  expansionDesign: 'blitz_spearhead',
  expansionControls: {
    baseSpeed: 1.8,
    defeatCollapseSurge: 2.2,
  },
});

assert.equal(updatedConfig.mapRegion, 'asia');
assert.equal(updatedConfig.playerCountryCode, 'IN');
assert.equal(updatedConfig.playerCountryName, 'India');
assert.equal(updatedConfig.difficulty, 'expert');
assert.equal(updatedConfig.startingEra, 'ancient');
assert.equal(updatedConfig.matchDurationMinutes, 60);
assert.equal(updatedConfig.goalAreaPercent, 95);
assert.equal(updatedConfig.expansionDesign, 'blitz_spearhead');
assert.equal(updatedConfig.expansionControls?.baseSpeed, 1.8);
assert.equal(updatedConfig.expansionControls?.defeatCollapseSurge, 2.2);

const rawStored = mockStorage.getItem(SETTINGS_STORAGE_KEY);
assert(rawStored, 'Settings must be stored in localStorage');
const parsedStored = JSON.parse(rawStored);
assert.equal(parsedStored.config.playerCountryCode, 'IN');
assert.equal(parsedStored.config.expansionDesign, 'blitz_spearhead');
console.log('✓ Test 2: saveConfigPatch correctly serializes and stores config in localStorage');

// 3. Modifying user runtime preferences persists
saveSettings({
  soundMuted: true,
  gameSpeed: 2,
  autoExpand: true,
  sendPercent: 0.5,
});

const reloaded = loadSavedSettings();
assert.equal(reloaded.soundMuted, true);
assert.equal(reloaded.gameSpeed, 2);
assert.equal(reloaded.autoExpand, true);
assert.equal(reloaded.sendPercent, 0.5);
assert.equal(reloaded.config.playerCountryCode, 'IN');
assert.equal(reloaded.config.expansionDesign, 'blitz_spearhead');
assert.equal(reloaded.config.expansionControls?.baseSpeed, 1.8);
console.log('✓ Test 3: saveSettings persists runtime sound, speed, autoExpand, and sendPercent');

// 4. Defensive sanitization protects against corrupted or out-of-range values
mockStorage.setItem(
  SETTINGS_STORAGE_KEY,
  JSON.stringify({
    config: {
      mapRegion: 'invalid_region_name',
      worldSize: 'super_giant',
      startingEra: 'space_age',
      difficulty: 'nightmare',
      playerCountryCode: 'XYZ999',
      goalAreaPercent: 9999,
      expansionDesign: 'alien_spread',
      expansionControls: {
        baseSpeed: 999,
        defeatCollapseSurge: -50,
      },
    },
    soundMuted: 'not_a_boolean',
    gameSpeed: 999,
    autoExpand: 'maybe',
    sendPercent: -0.5,
  })
);

const sanitized = loadSavedSettings();
assert.equal(sanitized.config.mapRegion, 'world');
assert.equal(sanitized.config.worldSize, 'standard');
assert.equal(sanitized.config.startingEra, 'modern');
assert.equal(sanitized.config.difficulty, 'normal');
assert.equal(sanitized.config.playerCountryCode, 'US'); // fallback to US when country code unknown
assert.equal(sanitized.config.goalAreaPercent, 100); // clamped to 100 max
assert.equal(sanitized.config.expansionDesign, 'balanced_tide'); // fallback to balanced_tide
assert.equal(sanitized.config.expansionControls?.baseSpeed, 3.0); // clamped to 3.0 max
assert.equal(sanitized.config.expansionControls?.defeatCollapseSurge, 1.0); // clamped to 1.0 min
assert.equal(sanitized.soundMuted, false);
assert.equal(sanitized.gameSpeed, 1);
assert.equal(sanitized.autoExpand, false);
assert.equal(sanitized.sendPercent, 0.05); // clamped to 0.05 min
console.log('✓ Test 4: Defensive sanitization handles malformed or out-of-range storage cleanly');

// 5. Verify BlitzSimulation respects restored config settings
mockStorage.clear();
saveConfigPatch({
  mapRegion: 'procedural',
  worldSize: 'compact',
  startingEra: 'industrial',
  playerCountryCode: 'GB',
  expansionDesign: 'pincer_envelopment',
  expansionControls: {
    ...DEFAULT_EXPANSION_CONTROLS,
    baseSpeed: 1.5,
  },
});
saveSettings({
  autoExpand: true,
  sendPercent: 0.25,
});

const currentSettings = loadSavedSettings();
const simConfig = {
  ...currentSettings.config,
  autoExpand: currentSettings.autoExpand,
  sendPercent: currentSettings.sendPercent,
};

const sim = new BlitzSimulation(simConfig);
assert.equal(sim.expansionDesign, 'pincer_envelopment');
assert.equal(sim.expansionControls.baseSpeed, 1.5);
assert.equal(sim.autoExpand, true);
assert.equal(sim.sendPercent, 0.25);
console.log('✓ Test 5: BlitzSimulation directly inherits saved expansionDesign, controls, autoExpand, and sendPercent');

// 6. Verify economyTuning persistence, sanitization, rate math, and escalating emergency troops
mockStorage.clear();
saveConfigPatch({
  worldSize: 'compact',
  economyTuning: {
    troopRateMult: 2.0,
    goldRateMult: 1.5,
    landTroopCapMult: 2.0,
    landGoldRateMult: 2.0,
    cityTroopCapBonus: 40_000,
    factoryGoldBonus: 6_000,
    emergencyBaseCooldownSec: 15,
    emergencyCooldownStepSec: 10,
    emergencyCostIncreasePct: 50,
    emergencyTroopsPct: 30,
    emergencyBaseCost: 100_000,
  },
});
const tunedCfg = loadSavedSettings().config;
assert.equal(tunedCfg.economyTuning?.troopRateMult, 2.0);
assert.equal(tunedCfg.economyTuning?.cityTroopCapBonus, 40_000);
assert.equal(tunedCfg.economyTuning?.emergencyCooldownStepSec, 10);
assert.equal(tunedCfg.economyTuning?.emergencyCostIncreasePct, 50);
assert.equal(tunedCfg.economyTuning?.emergencyTroopsPct, 30);

const baseSim = new BlitzSimulation({
  mapRegion: 'procedural',
  worldSize: 'compact',
  startingEra: 'modern',
  matchDurationMinutes: 30,
  goalAreaPercent: 80,
  difficulty: 'normal',
  playerCountryName: 'United States',
  playerCountryCode: 'US',
  seed: 77,
});
const tunedSim = new BlitzSimulation({
  ...tunedCfg,
  mapRegion: 'procedural',
  worldSize: 'compact',
  startingEra: 'modern',
  playerCountryName: 'United States',
  playerCountryCode: 'US',
  seed: 77,
});
baseSim.startNow();
tunedSim.startNow();
baseSim.recomputeNationRates(baseSim.getPlayer());
tunedSim.recomputeNationRates(tunedSim.getPlayer());
assert.ok(tunedSim.getPlayer().pixels > 0, 'Player should own starting land after startNow()');
assert.ok(tunedSim.getPlayer().troopCap > baseSim.getPlayer().troopCap, 'landTroopCapMult should raise troopCap');
assert.ok(tunedSim.getPlayer().troopRate > baseSim.getPlayer().troopRate, 'troopRateMult should raise troopRate');
assert.ok(tunedSim.getPlayer().goldRate > baseSim.getPlayer().goldRate, 'goldRateMult + landGoldRateMult should raise goldRate');

// Test escalating emergency troops button (#1 -> #2)
const tp = tunedSim.getPlayer();
tp.gold = 1_000_000;
tp.troops = 0;
assert.equal(tunedSim.getEmergencyTroopsCost(), 100_000);
assert.equal(tunedSim.getEmergencyTroopsCooldownDuration(), 15);
assert.ok(tunedSim.buyEmergencyTroops(), 'First emergency reinforcement should succeed');
assert.equal(tp.gold, 900_000);
assert.equal(tunedSim.emergencyTroopsCooldownRemaining, 15);
assert.equal(tunedSim.getEmergencyTroopsCost(), 150_000, 'Cost should increase by +50% after 1st use');
assert.equal(tunedSim.getEmergencyTroopsCooldownDuration(), 25, 'Cooldown should increase by +10s after 1st use');
assert.ok(tp.troops >= Math.round(tp.troopCap * 0.29), 'Supplied troops should be ~30% of troopCap');
console.log('✓ Test 6: Economy, landmass, building, and escalating emergency troops sliders work accurately');

console.log('🎉 All Settings Persistence Tests Passed!');
