import assert from 'node:assert/strict';
import { DiplomacyEngine, type DiplomacyNationState } from '../src/engine/diplomacy/diplomacyEngine';
import { loadSavedSettings, saveConfigPatch } from '../src/utils/settingsStorage';
import type { DiplomaticEvent, DiplomaticProposal } from '../src/types/diplomacy';

function makeNation(id: number, name: string, isPlayer = false): DiplomacyNationState {
  return {
    id,
    name,
    isPlayer,
    alive: true,
    pixels: 2500,
    troops: 25000,
    troopCap: 60000,
    gold: 100000,
    x: id * 100,
    y: 100,
    allies: [],
    tradingWith: [],
    embargoed: [],
  };
}

let events: DiplomaticEvent[] = [];
let proposals: DiplomaticProposal[] = [];
let allianceDurationSec = 180;

const engine = new DiplomacyEngine(
  42,
  {
    getTotalLandPixels: () => 20000,
    getActiveWarsWith: () => [],
    isUnderAttack: () => false,
    isNeighbor: () => true,
    getProtectionRemaining: () => 0,
    transferTroops: (_f, _t, amt) => amt,
    returnTroops: (_f, _t, amt) => amt,
    onEvent: (e) => events.push(e),
    onPlayerProposal: (p) => proposals.push(p),
    onlyPlayerCanBreakAlliance: true,
    getAllianceDurationSec: () => allianceDurationSec,
    allianceRenewalWindowSec: 50,
  },
  { enabled: true, scale: 1.0 }
);

const player = makeNation(0, 'Playerland', true);
const allyA = makeNation(1, 'Ally Alpha', false);
const allyB = makeNation(2, 'Ally Beta', false);
const rival = makeNation(3, 'Rival Gamma', false);
const nations = [player, allyA, allyB, rival];
engine.initNations(nations);

// 1. Alliance gets Classic Mode duration (180s)
const treaty = engine.signTreaty('defensive_alliance', player, allyA, 10);
assert.equal(treaty.expiresAt, 190, 'Alliance treaty must expire at now + allianceDurationSec');
assert.ok(player.allies.includes(allyA.id) && allyA.allies.includes(player.id), 'Allies array synced');

// 2. Renewal disallowed before final 50s window
assert.equal(engine.canRenewAlliance(player.id, allyA.id, 100), false, 'Cannot renew with 90s remaining');
assert.equal(engine.renewAlliance(player, allyA, 100), false, 'renewAlliance returns false outside 50s window');
assert.equal(engine.getAllianceRemainingSec(player.id, allyA.id, 100), 90);

// 3. Inside final 50s window: prompt is sent once to player, and renewal extends term by full duration
engine.step(nations, 142); // 48s remaining
assert.equal(engine.canRenewAlliance(player.id, allyA.id, 142), true, 'Can renew with 48s remaining');
const renewalProps = proposals.filter((p) => p.kind === 'alliance_renewal' && p.status === 'pending');
assert.equal(renewalProps.length, 1, 'Exactly one renewal prompt emitted for player alliance');

engine.step(nations, 145);
assert.equal(proposals.filter((p) => p.kind === 'alliance_renewal').length, 1, 'Renewal prompt not duplicated');

const trustBeforeRenew = engine.getRelation(allyA.id, player.id).trust;
const accepted = engine.resolveProposal(renewalProps[0].id, 'accept', nations, 145);
assert.equal(accepted, true);
assert.equal(treaty.expiresAt, 145 + 180, 'Accepting renewal extends alliance by full duration');
assert.ok(engine.getRelation(allyA.id, player.id).trust >= trustBeforeRenew, 'Renewal does not penalize trust');
assert.ok(events.some((e) => e.type === 'alliance_renewed'), 'Emitted alliance_renewed event');

// 4. Natural expiration dissolves alliance cleanly with zero betrayal penalty
const repBeforeExpire = engine.getProfile(player.id).reputation;
const betrayalsBeforeExpire = engine.getRelation(allyA.id, player.id).betrayalCount;
// First decline next renewal prompt inside 50s window
engine.step(nations, 280); // 45s remaining
const secondPrompt = proposals.find((p) => p.kind === 'alliance_renewal' && p.status === 'pending');
assert.ok(secondPrompt, 'Re-notified inside renewal window of renewed term');
engine.resolveProposal(secondPrompt!.id, 'reject', nations, 282);
assert.equal(engine.getRelation(allyA.id, player.id).betrayalCount, betrayalsBeforeExpire, 'Declining renewal is not betrayal');

engine.step(nations, 326); // past 325 expiry
assert.equal(player.allies.includes(allyA.id), false, 'Expired alliance removed from player.allies');
assert.equal(allyA.allies.includes(player.id), false, 'Expired alliance removed from allyA.allies');
assert.equal(engine.getProfile(player.id).reputation, repBeforeExpire, 'No reputation loss on natural expiry');
assert.equal(engine.getRelation(allyA.id, player.id).betrayalCount, betrayalsBeforeExpire, 'No betrayal count on natural expiry');
assert.ok(events.some((e) => e.type === 'alliance_expired'), 'Emitted alliance_expired event');

// 5. Friendly AI-to-AI alliance auto-renews inside final 50s window
const aiTreaty = engine.signTreaty('defensive_alliance', allyA, allyB, 400);
assert.equal(aiTreaty.expiresAt, 580);
engine.step(nations, 535); // 45s remaining
assert.equal(aiTreaty.expiresAt, 535 + 180, 'Friendly AI-to-AI alliance auto-renewed in final 50s');

// 6. Classic Mode lock: AI cannot break, terminate, switch allegiance, or betray
engine.signTreaty('defensive_alliance', player, allyA, 600);
engine.signTreaty('defensive_alliance', player, allyB, 600);
const aiRel = engine.getRelation(allyA.id, player.id);
aiRel.hostility = 95;
aiRel.assistanceRefused = 5;
aiRel.betrayalCount = 2;

const aiBreak = engine.breakAlliance(allyA, player, nations, 610, 'AI tries to leave', true);
assert.equal(aiBreak.accepted, false, 'AI breakAlliance rejected under Classic Mode lock');
assert.ok(player.allies.includes(allyA.id) && allyA.allies.includes(player.id), 'Alliance intact after AI break attempt');

const aiTerm = engine.terminateAllianceWithApproach(allyA, player, 'advance_notice', nations, 611);
assert.equal(aiTerm.accepted, false, 'AI advance_notice termination rejected');
assert.equal(engine.pendingNotices.length, 0, 'No pending notice created by AI');

const aiSwitch = engine.switchAllegiance(allyA, player, rival, nations, 612, 'switching sides', true);
assert.equal(aiSwitch, false, 'AI switchAllegiance blocked in Classic Mode');
assert.ok(player.allies.includes(allyA.id), 'Alliance intact after AI switch attempt');

engine.recordAttack(allyA, player, nations, 613);
assert.ok(player.allies.includes(allyA.id), 'AI attack cannot break alliance under Classic Mode lock');

// AI autonomous reassessment step should NOT break alliances either
engine.step(nations, 620);
assert.ok(player.allies.includes(allyA.id), 'AI PRIORITY 6 cannot break alliance in Classic Mode');

// Player CAN break alliances, and AI domino loop must NOT make allyB break away!
const playerBreak = engine.breakAlliance(player, allyA, nations, 625, 'player choice', true);
assert.equal(playerBreak.accepted, true, 'Player can break alliance in Classic Mode');
assert.equal(player.allies.includes(allyA.id), false, 'Broken alliance removed');
assert.ok(player.allies.includes(allyB.id), 'Other AI ally cannot domino-break in Classic Mode');

// 7. Persistence & clamping of allianceDurationSec
const saved = saveConfigPatch({ allianceDurationSec: 240 });
assert.equal(saved.allianceDurationSec, 240);
assert.equal(loadSavedSettings().config.allianceDurationSec, 240);
const clampedLow = saveConfigPatch({ allianceDurationSec: 10 });
assert.equal(clampedLow.allianceDurationSec, 60, 'Clamped to minimum 60s so 50s renewal window always fits');
const clampedHigh = saveConfigPatch({ allianceDurationSec: 9999 });
assert.equal(clampedHigh.allianceDurationSec, 900, 'Clamped to maximum 900s');

console.log('ALL CLASSIC ALLIANCE RULES TESTS PASSED');
