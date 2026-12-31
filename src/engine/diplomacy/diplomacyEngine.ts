import { SeededRNG } from '../rng';
import {
  createDoctrineProfile,
  DOCTRINES,
  evolveProfileOnEvent,
  getEffectiveWeights,
} from './doctrines';
import {
  evaluateStrategicDecision,
  type FailedAttackerRecord,
  type NationAIDecisionTrace,
} from './strategicAI';
import {
  DEFAULT_RANDOMNESS_CONFIG,
  type AssistanceTier,
  type BetrayalMemoryRecord,
  type BilateralRelation,
  type Coalition,
  type CoalitionContributionRule,
  type CoalitionPosture,
  type CoalitionPurpose,
  type DiplomacyRandomnessConfig,
  type DiplomaticEvent,
  type DiplomaticEventType,
  type DiplomaticMemoryEntry,
  type DiplomaticProposal,
  type DiplomaticStatus,
  type DoctrineId,
  type NationDoctrineProfile,
  type PendingExitNotice,
  type ProposalKind,
  type TerminationApproach,
  type TerminationOutcome,
  type TerminationType,
  type Treaty,
  type TreatyType,
  type TroopDeployment,
} from '../../types/diplomacy';

/**
 * Lightweight nation view passed by the simulation (or headless test harness).
 * Keeps DiplomacyEngine 100% decoupled from Canvas/DOM/rendering.
 */
export interface DiplomacyNationState {
  id: number;
  name: string;
  isPlayer: boolean;
  alive: boolean;
  x: number;
  y: number;
  pixels: number;
  troops: number;
  troopCap: number;
  gold: number;
  allies: number[];
  tradingWith: number[];
  embargoed: number[];
}

export interface DiplomacyCallbacks {
  getTotalLandPixels: () => number;
  getActiveWarsWith: (nationId: number) => number[];
  isUnderAttack: (nationId: number) => boolean;
  isNeighbor: (aId: number, bId: number) => boolean;
  getProtectionRemaining: () => number;
  /** Execute a REAL troop transfer from sender to receiver (returns actual amount moved). */
  transferTroops: (
    fromId: number,
    toId: number,
    amount: number,
    purpose: TroopDeployment['purpose']
  ) => number;
  /** Return previously deployed troops back to their origin nation (never deletes troops). */
  returnTroops: (fromId: number, toId: number, amount: number) => number;
  /** Start/stop war truce between two nations in the simulation. */
  setPeaceTruce?: (aId: number, bId: number, durationSec: number) => void;
  /** Recall waves, reverse boats, and cancel planes/missiles between two nations. */
  cancelHostilities?: (aId: number, bId: number) => void;
  /** Optional: check if a nation has border bunkers for pursuit/attack strength evaluation. */
  hasBunkerBonus?: (nationId: number) => boolean;
  /** Callback fired ONLY after a real state transition succeeds. */
  onEvent?: (event: DiplomaticEvent) => void;
  /** Callback fired when an incoming proposal arrives for the player. */
  onPlayerProposal?: (proposal: DiplomaticProposal) => void;
  /** Callback fired when troops are transferred between nations (for special player aid toasts!). */
  onAidTransfer?: (fromId: number, toId: number, amount: number, purpose: TroopDeployment['purpose']) => void;
  /** When true, only the human player nation may transfer/send troops to another nation. */
  onlyPlayerCanSendTroops?: boolean;
  /** When true (Classic Mode), only the human player may break, cancel, switch, or betray an alliance. */
  onlyPlayerCanBreakAlliance?: boolean;
  /** Returns alliance duration in seconds (Classic Mode) or null for indefinite alliances. */
  getAllianceDurationSec?: () => number | null;
  /** Seconds before expiration during which nations can renew an alliance (default 50). */
  allianceRenewalWindowSec?: number;
}

export const ALLIANCE_RENEWAL_WINDOW_SEC = 50;

export interface AdvancedDiplomacyPolicy {
  evaluateAlliance?: (ctx: {
    proposer: DiplomacyNationState;
    receiver: DiplomacyNationState;
    kind: TreatyType;
    baseScore: number;
    baseAccept: boolean;
    proposerReputation: number;
    betrayalCount: number;
    allianceAcceptPenalty: number;
    hostility: number;
    trust: number;
    receiverWars: number[];
    proposerWars: number[];
    proposerAlliedWithEnemy: boolean;
    commonEnemyCount: number;
    isUnderAttack: boolean;
  }) => { accept: boolean; scoreDelta: number; reason: string };
  evaluatePeace?: (ctx: {
    offerer: DiplomacyNationState;
    target: DiplomacyNationState;
    peaceBreaks: number;
    targetActiveWars: number;
    offererActiveWars: number;
    isUnderAttack: boolean;
  }) => { accept: boolean; reason: string };
}

const MAX_MEMORY = 14;
const MAX_EVENTS = 80;
const PROPOSAL_COOLDOWN = 28;
const REQUEST_COOLDOWN = 24;
const WARNING_COOLDOWN = 35;
const SWITCH_COOLDOWN = 95;
const RANDOM_EVENT_COOLDOWN = 45;

function clamp(v: number, lo = 0, hi = 100): number {
  return Math.max(lo, Math.min(hi, v));
}

function pairKey(a: number, b: number): string {
  return a < b ? `${a}:${b}` : `${b}:${a}`;
}

export class DiplomacyEngine {
  public profiles: Map<number, NationDoctrineProfile> = new Map();
  public relations: Map<string, BilateralRelation> = new Map();
  public treaties: Treaty[] = [];
  public coalitions: Coalition[] = [];
  public deployments: TroopDeployment[] = [];
  public proposals: DiplomaticProposal[] = [];
  public events: DiplomaticEvent[] = [];
  public pendingNotices: PendingExitNotice[] = [];
  public terminationLog: { timestamp: number; fromId: number; toId: number; outcome: TerminationOutcome }[] = [];
  public truces: Map<string, number> = new Map(); // pairKey -> expiry timestamp
  public peaceBetrayalCount: Map<string, number> = new Map(); // "victim>breaker" -> count
  private lastPeaceOfferTimes: Map<string, number> = new Map(); // "offerer>target" -> lastTimestamp
  public threatLists: Map<number, Set<number>> = new Map(); // nationId -> attackers kept even after peace
  public failedAttackers: Map<number, Map<number, FailedAttackerRecord>> = new Map();
  public lastConquestTimes: Map<number, number> = new Map();
  public decisions: Map<number, NationAIDecisionTrace> = new Map();
  public randomness: DiplomacyRandomnessConfig;

  private rng: SeededRNG;
  private cb: DiplomacyCallbacks;
  private nextId = 1;
  private lastMemoryDecayTime = 0;
  private advancedPolicy: AdvancedDiplomacyPolicy | null = null;
  private renewalNotifiedByTreaty: Map<number, number> = new Map();

  public setAdvancedPolicy(policy: AdvancedDiplomacyPolicy | null): void {
    this.advancedPolicy = policy;
  }

  constructor(
    seed: number,
    callbacks: DiplomacyCallbacks,
    randomness: Partial<DiplomacyRandomnessConfig> = {}
  ) {
    this.rng = new SeededRNG(seed + 7919);
    this.cb = callbacks;
    this.randomness = { ...DEFAULT_RANDOMNESS_CONFIG, ...randomness };
  }

  private relKey(fromId: number, toId: number): string {
    return `${fromId}>${toId}`;
  }

  public initNations(
    nations: DiplomacyNationState[],
    forcedDoctrines?: Record<number, { primary: DoctrineId; secondary?: DoctrineId | null }>
  ): void {
    this.profiles.clear();
    this.relations.clear();
    this.treaties = [];
    this.coalitions = [];
    this.deployments = [];
    this.proposals = [];
    this.events = [];
    this.pendingNotices = [];
    this.terminationLog = [];
    this.truces.clear();
    this.peaceBetrayalCount.clear();
    this.lastPeaceOfferTimes.clear();
    this.renewalNotifiedByTreaty.clear();

    for (const n of nations) {
      const forced = forcedDoctrines?.[n.id];
      const profile = createDoctrineProfile(
        this.rng,
        forced?.primary,
        forced?.secondary
      );
      this.profiles.set(n.id, profile);
    }

    for (const a of nations) {
      const pa = this.profiles.get(a.id)!;
      const wa = getEffectiveWeights(pa);
      for (const b of nations) {
        if (a.id === b.id) continue;
        const near = this.cb.isNeighbor(a.id, b.id);
        const dispute = near ? this.rng.range(8, 38) : this.rng.range(0, 12);
        const baseTrust = clamp(wa.trustBaseline + this.rng.range(-12, 12), 15, 92);
        const baseFriendly = clamp(50 + this.rng.range(-14, 14) - dispute * 0.25, 18, 86);
        const rel: BilateralRelation = {
          fromId: a.id,
          toId: b.id,
          trust: baseTrust,
          friendliness: baseFriendly,
          hostility: clamp(dispute * 0.45 + this.rng.range(0, 14), 0, 70),
          fear: 0,
          respect: clamp(46 + this.rng.range(-10, 14), 15, 85),
          historicalCooperation: 0,
          historicalConflicts: 0,
          assistanceGiven: 0,
          assistanceRefused: 0,
          demandsRefused: 0,
          demandsMadeWithoutRecip: 0,
          betrayalCount: 0,
          territorialDispute: dispute,
          cooperationWillingness: clamp(50 + this.rng.range(-12, 12), 20, 82),
          allianceAcceptPenalty: 0,
          betrayalMemory: [],
          status: 'neutral',
          lastInteractionTime: 0,
          lastProposalTime: -PROPOSAL_COOLDOWN,
          lastTroopRequestTime: -REQUEST_COOLDOWN,
          lastWarningTime: -WARNING_COOLDOWN,
          treatyHistory: [],
          recentEvents: [],
        };
        this.relations.set(this.relKey(a.id, b.id), rel);
      }
    }
  }

  public getProfile(nationId: number): NationDoctrineProfile {
    let p = this.profiles.get(nationId);
    if (!p) {
      p = createDoctrineProfile(this.rng);
      this.profiles.set(nationId, p);
    }
    return p;
  }

  public getRelation(fromId: number, toId: number): BilateralRelation {
    const k = this.relKey(fromId, toId);
    let r = this.relations.get(k);
    if (!r) {
      r = {
        fromId,
        toId,
        trust: 45,
        friendliness: 50,
        hostility: 10,
        fear: 0,
        respect: 48,
        historicalCooperation: 0,
        historicalConflicts: 0,
        assistanceGiven: 0,
        assistanceRefused: 0,
        demandsRefused: 0,
        demandsMadeWithoutRecip: 0,
        betrayalCount: 0,
        territorialDispute: 10,
        cooperationWillingness: 50,
        allianceAcceptPenalty: 0,
        betrayalMemory: [],
        status: 'neutral',
        lastInteractionTime: 0,
        lastProposalTime: -PROPOSAL_COOLDOWN,
        lastTroopRequestTime: -REQUEST_COOLDOWN,
        lastWarningTime: -WARNING_COOLDOWN,
        treatyHistory: [],
        recentEvents: [],
      };
      this.relations.set(k, r);
    }
    return r;
  }

  public isTruceActive(aId: number, bId: number, now: number): boolean {
    const exp = this.truces.get(pairKey(aId, bId));
    return exp !== undefined && exp > now;
  }

  public getTruceRemaining(aId: number, bId: number, now: number): number {
    const exp = this.truces.get(pairKey(aId, bId));
    return exp !== undefined && exp > now ? exp - now : 0;
  }

  public hasPeaceTreaty(aId: number, bId: number, now: number): boolean {
    return this.isTruceActive(aId, bId, now) || this.hasTreaty(aId, bId, ['nap', 'neutrality']);
  }

  public hasTreaty(aId: number, bId: number, types?: TreatyType[]): boolean {
    return this.treaties.some(
      (t) =>
        t.active &&
        ((t.nationA === aId && t.nationB === bId) || (t.nationA === bId && t.nationB === aId)) &&
        (!types || types.includes(t.type))
    );
  }

  public getActiveTreatiesFor(nationId: number): Treaty[] {
    return this.treaties.filter((t) => t.active && (t.nationA === nationId || t.nationB === nationId));
  }

  public getCoalitionFor(nationId: number): Coalition | null {
    return this.coalitions.find((c) => c.active && c.memberIds.includes(nationId)) || null;
  }

  public getPendingPlayerProposals(playerId: number): DiplomaticProposal[] {
    return this.proposals.filter((p) => p.toId === playerId && p.status === 'pending');
  }

  public getDeployedTroopsFrom(nationId: number): number {
    return this.deployments
      .filter((d) => d.active && d.fromId === nationId)
      .reduce((s, d) => s + d.amount, 0);
  }

  public getDeployedTroopsTo(nationId: number): number {
    return this.deployments
      .filter((d) => d.active && d.toId === nationId)
      .reduce((s, d) => s + d.amount, 0);
  }

  private pushMemory(
    rel: BilateralRelation,
    entry: DiplomaticMemoryEntry
  ): void {
    rel.recentEvents.unshift(entry);
    if (rel.recentEvents.length > MAX_MEMORY) rel.recentEvents.pop();
    rel.lastInteractionTime = entry.timestamp;
  }

  private emitEvent(
    type: DiplomaticEventType,
    initiatorId: number,
    targetIds: number[],
    timestamp: number,
    context: string,
    outcome: string,
    effectSummary: string,
    message: string,
    tone: DiplomaticEvent['tone'] = 'info',
    unexpected = false
  ): DiplomaticEvent {
    const evt: DiplomaticEvent = {
      id: this.nextId++,
      type,
      initiatorId,
      targetIds,
      timestamp,
      context,
      outcome,
      effectSummary,
      message,
      tone,
      unexpected,
    };
    this.events.unshift(evt);
    if (this.events.length > MAX_EVENTS) this.events.pop();
    this.cb.onEvent?.(evt);
    return evt;
  }

  private recomputeStatus(rel: BilateralRelation, nations: DiplomacyNationState[], now: number): void {
    const wars = this.cb.getActiveWarsWith(rel.fromId);
    if (wars.includes(rel.toId)) {
      rel.status = 'war';
      return;
    }
    const protectorate = this.treaties.find(
      (t) =>
        t.active &&
        t.type === 'protectorate' &&
        ((t.nationA === rel.fromId && t.nationB === rel.toId) ||
          (t.nationA === rel.toId && t.nationB === rel.fromId))
    );
    if (protectorate) {
      rel.status = 'protectorate';
      return;
    }
    if (this.hasTreaty(rel.fromId, rel.toId, ['defensive_alliance', 'offensive_alliance'])) {
      rel.status = 'allied';
      return;
    }
    const a = nations[rel.fromId];
    if (a && a.allies.includes(rel.toId)) {
      rel.status = 'allied';
      return;
    }
    if (rel.hostility >= 68) rel.status = 'hostile';
    else if (rel.hostility >= 42 || (rel.territorialDispute >= 55 && rel.trust < 40)) rel.status = 'tense';
    else if (this.hasTreaty(rel.fromId, rel.toId, ['nap', 'neutrality', 'temp_cooperation']) && !this.isTruceActive(rel.fromId, rel.toId, now))
      rel.status = rel.friendliness >= 58 ? 'friendly' : 'cordial';
    else if (rel.friendliness >= 68 && rel.trust >= 58) rel.status = 'friendly';
    else if (rel.friendliness >= 54) rel.status = 'cordial';
    else rel.status = 'neutral';
  }

  private syncAlliesArray(a: DiplomacyNationState, b: DiplomacyNationState, allied: boolean): void {
    if (allied) {
      if (!a.allies.includes(b.id)) a.allies.push(b.id);
      if (!b.allies.includes(a.id)) b.allies.push(a.id);
    } else {
      a.allies = a.allies.filter((id) => id !== b.id);
      b.allies = b.allies.filter((id) => id !== a.id);
    }
  }

  private rollRandom(prob: number, criticalSurvival: boolean): boolean {
    if (!this.randomness.enabled || criticalSurvival) return false;
    return this.rng.next() < Math.max(0, Math.min(0.25, prob * this.randomness.scale));
  }

  /** Estimate military power including deployed/received support. */
  private effectivePower(n: DiplomacyNationState): number {
    return Math.max(100, n.troops + n.pixels * 18);
  }

  /** Simplified geopolitical forecast: checks whether target is rising into a hegemon. */
  public predictThreatLevel(observer: DiplomacyNationState, subject: DiplomacyNationState): number {
    const totalLand = Math.max(1, this.cb.getTotalLandPixels());
    const obsArea = observer.pixels / totalLand;
    const subArea = subject.pixels / totalLand;
    const powerRatio = this.effectivePower(subject) / Math.max(100, this.effectivePower(observer));
    const prof = this.getProfile(observer.id);

    // Imperfect perception: Sun Tzu / high-confidence nations forecast slightly better
    const noise =
      prof.primary === 'sun_tzu' || prof.primary === 'clausewitz'
        ? this.rng.range(-4, 4)
        : prof.primary === 'naive_peacekeeper'
        ? -24 + this.rng.range(-8, 4) // systematically underestimates threats!
        : this.rng.range(-10, 10);

    const nearBonus = this.cb.isNeighbor(observer.id, subject.id) ? 18 : 0;
    const hegemonBonus = subArea > 0.14 ? (subArea - 0.14) * 140 : 0;
    const aggressionBonus = this.getProfile(subject.id).traits.aggression * 0.25;
    const gap = (subArea - obsArea) * 65 + (powerRatio - 1) * 28;
    return clamp(22 + gap + nearBonus + hegemonBonus + aggressionBonus + noise);
  }

  /** Global reputation adjusted subtly by actions. */
  private adjustReputation(nationId: number, delta: number): void {
    const p = this.getProfile(nationId);
    p.reputation = clamp(p.reputation + delta);
  }

  /** Record that a nation attacked another — triggers treaty violations, betrayals, & world reactions! */
  public recordAttack(
    attacker: DiplomacyNationState,
    defender: DiplomacyNationState,
    nations: DiplomacyNationState[],
    now: number
  ): void {
    const relAD = this.getRelation(attacker.id, defender.id);
    const relDA = this.getRelation(defender.id, attacker.id);
    const atkProf = this.getProfile(attacker.id);
    const defProf = this.getProfile(defender.id);

    relAD.historicalConflicts++;
    relDA.historicalConflicts++;
    relDA.hostility = clamp(relDA.hostility + 22);
    relDA.friendliness = clamp(relDA.friendliness - 22);
    relDA.trust = clamp(relDA.trust - 24);
    relAD.hostility = clamp(relAD.hostility + 10);
    atkProf.traits.warFatigue = clamp(atkProf.traits.warFatigue + 1.2);
    defProf.traits.warFatigue = clamp(defProf.traits.warFatigue + 1.8);

    // Permanent threat-list memory: a nation that attacked you stays on your threat list even after peace!
    let tSet = this.threatLists.get(defender.id);
    if (!tSet) {
      tSet = new Set();
      this.threatLists.set(defender.id, tSet);
    }
    tSet.add(attacker.id);

    // Track attacker's peak army so Rule 2 (Finish a weakened attacker) detects >=40% loss!
    let fMap = this.failedAttackers.get(defender.id);
    if (!fMap) {
      fMap = new Map();
      this.failedAttackers.set(defender.id, fMap);
    }
    const existingRec = fMap.get(attacker.id);
    fMap.set(attacker.id, {
      attackerId: attacker.id,
      peakTroops: Math.max(existingRec?.peakTroops ?? 0, attacker.troops),
      failedAt: now,
    });

    // Check active truce or treaty violation (betrayal!)
    const violated = this.treaties.filter(
      (t) =>
        t.active &&
        ((t.nationA === attacker.id && t.nationB === defender.id) ||
          (t.nationA === defender.id && t.nationB === attacker.id))
    );
    const hadActiveTruce = this.isTruceActive(attacker.id, defender.id, now);
    const hadPeaceTreaty = hadActiveTruce || violated.some((t) => t.type === 'nap');
    const wasAlly = attacker.allies.includes(defender.id);

    // Classic Mode lock: AI nations may never betray or break an active alliance by attacking.
    const isLockedAiBetrayal =
      this.cb.onlyPlayerCanBreakAlliance === true &&
      !attacker.isPlayer &&
      (wasAlly || violated.some((t) => this.isAllianceTreatyType(t.type)));

    if (!isLockedAiBetrayal && (violated.length > 0 || wasAlly || hadActiveTruce)) {
      for (const t of violated) t.active = false;
      // Immediately clear the truce so the victim can retaliate freely!
      this.truces.delete(pairKey(attacker.id, defender.id));
      this.syncAlliesArray(attacker, defender, false);
      atkProf.betrayalsCommitted++;
      atkProf.treatiesBroken += Math.max(1, violated.length);
      this.adjustReputation(attacker.id, -24);
      relDA.betrayalCount++;
      relDA.trust = clamp(relDA.trust - 45);
      relDA.hostility = clamp(relDA.hostility + 48);
      relDA.allianceAcceptPenalty = Math.min(100, relDA.allianceAcceptPenalty + (hadPeaceTreaty ? 65 : 45));
      if (hadPeaceTreaty) {
        const pbKey = this.relKey(defender.id, attacker.id);
        this.peaceBetrayalCount.set(pbKey, (this.peaceBetrayalCount.get(pbKey) || 0) + 1);
      }
      relDA.betrayalMemory.unshift({
        id: this.nextId++,
        timestamp: now,
        perpetratorId: attacker.id,
        victimId: defender.id,
        terminationType: hadPeaceTreaty ? 'treaty_violation' : 'betrayal',
        approach: 'immediate',
        severity: hadPeaceTreaty ? 92 : 95,
        reason: hadPeaceTreaty
          ? `${attacker.name} broke an active peace treaty and invaded!`
          : `${attacker.name} betrayed our pact and attacked!`,
        allyWasUnderInvasion: this.cb.isUnderAttack(defender.id),
        allyWasLosing: defender.troops < attacker.troops,
        receivedPriorAid: false,
        defendedBefore: false,
        forgivenessProgress: 0,
      });
      if (relDA.betrayalMemory.length > 8) relDA.betrayalMemory.pop();
      this.pushMemory(relDA, {
        timestamp: now,
        kind: 'betrayal',
        impact: -48,
        summary: hadPeaceTreaty
          ? `${attacker.name} broke our peace treaty and attacked!`
          : `${attacker.name} betrayed our pact and attacked!`,
      });
      evolveProfileOnEvent(defProf, 'betrayed_by_ally');

      // Withdraw any active deployments between these two (real troops returned!)
      this.withdrawDeploymentsBetween(attacker.id, defender.id, nations, now, 'alliance collapsed due to betrayal');

      // World reaction: other nations lose trust in the betrayer!
      for (const other of nations) {
        if (!other.alive || other.id === attacker.id || other.id === defender.id) continue;
        const relOA = this.getRelation(other.id, attacker.id);
        const oProf = this.getProfile(other.id);
        const penalty = oProf.primary === 'honour_bound' ? 26 : oProf.primary === 'naive_peacekeeper' ? 4 : 14;
        relOA.trust = clamp(relOA.trust - penalty);
        if (other.allies.includes(defender.id)) {
          relOA.hostility = clamp(relOA.hostility + 24);
          this.pushMemory(relOA, {
            timestamp: now,
            kind: 'conflict',
            impact: -24,
            summary: `${attacker.name} betrayed our ally ${defender.name}.`,
          });
        }
      }

      this.emitEvent(
        'alliance_violated',
        attacker.id,
        [defender.id],
        now,
        'Treaty breach during active pact',
        'betrayed',
        'Treaties broken, alliances dissolved, global reputation dropped',
        `${attacker.name} betrayed ${defender.name} and violated their pact!`,
        'danger'
      );
    }

    // Evolve repeatedly invaded peaceful nations
    if (defProf.primary === 'naive_peacekeeper' || defProf.primary === 'intelligent_peacekeeper') {
      const note = evolveProfileOnEvent(defProf, 'repeated_invasion');
      if (note) {
        this.emitEvent(
          'doctrine_evolved',
          defender.id,
          [],
          now,
          'Repeated invasions',
          'evolved',
          note,
          `${defender.name}: ${note}`,
          'info'
        );
      }
    }

    // Record war memory on bilateral relation
    this.recomputeStatus(relAD, nations, now);
    this.recomputeStatus(relDA, nations, now);
  }

  /**
   * Form a formal treaty and sync live alliance state.
   */
  public signTreaty(
    type: TreatyType,
    a: DiplomacyNationState,
    b: DiplomacyNationState,
    now: number,
    options?: { durationSec?: number; leaderId?: number; targetEnemyId?: number }
  ): Treaty {
    // Prevent duplicate incompatible treaties
    const existing = this.treaties.find(
      (t) =>
        t.active &&
        t.type === type &&
        ((t.nationA === a.id && t.nationB === b.id) || (t.nationA === b.id && t.nationB === a.id))
    );
    if (existing) return existing;

    const defaultDur =
      options?.durationSec === undefined && this.isAllianceTreatyType(type)
        ? (this.cb.getAllianceDurationSec?.() ?? null)
        : null;
    const effectiveDur = options?.durationSec ?? defaultDur;

    const treaty: Treaty = {
      id: this.nextId++,
      type,
      nationA: a.id,
      nationB: b.id,
      leaderId: options?.leaderId,
      targetEnemyId: options?.targetEnemyId,
      createdAt: now,
      expiresAt: effectiveDur && effectiveDur > 0 ? now + effectiveDur : null,
      active: true,
    };
    this.treaties.push(treaty);

    const relAB = this.getRelation(a.id, b.id);
    const relBA = this.getRelation(b.id, a.id);
    relAB.treatyHistory.push(type);
    relBA.treatyHistory.push(type);
    relAB.historicalCooperation++;
    relBA.historicalCooperation++;
    relAB.trust = clamp(relAB.trust + 10);
    relBA.trust = clamp(relBA.trust + 10);
    relAB.friendliness = clamp(relAB.friendliness + 12);
    relBA.friendliness = clamp(relBA.friendliness + 12);
    relAB.hostility = clamp(relAB.hostility - 14);
    relBA.hostility = clamp(relBA.hostility - 14);

    if (type === 'defensive_alliance' || type === 'offensive_alliance' || type === 'protectorate') {
      this.syncAlliesArray(a, b, true);
      this.cb.cancelHostilities?.(a.id, b.id);
    }

    if (type === 'nap' || type === 'neutrality') {
      this.truces.set(pairKey(a.id, b.id), now + (options?.durationSec ?? 120));
      this.cb.setPeaceTruce?.(a.id, b.id, options?.durationSec ?? 120);
      this.cb.cancelHostilities?.(a.id, b.id);
    }

    this.pushMemory(relAB, { timestamp: now, kind: 'cooperation', impact: 14, summary: `Signed ${type.replace('_', ' ')} with ${b.name}.` });
    this.pushMemory(relBA, { timestamp: now, kind: 'cooperation', impact: 14, summary: `Signed ${type.replace('_', ' ')} with ${a.name}.` });
    this.adjustReputation(a.id, 1.5);
    this.adjustReputation(b.id, 1.5);
    this.getProfile(a.id).treatiesHonoured++;
    this.getProfile(b.id).treatiesHonoured++;

    const label =
      type === 'defensive_alliance'
        ? 'defensive alliance'
        : type === 'offensive_alliance'
        ? 'offensive alliance'
        : type === 'nap'
        ? 'non-aggression pact'
        : type === 'neutrality'
        ? 'neutrality pact'
        : type === 'military_access'
        ? 'military access pact'
        : type === 'protectorate'
        ? 'protectorate agreement'
        : 'temporary military pact';

    this.emitEvent(
      type === 'defensive_alliance' || type === 'offensive_alliance' ? 'alliance_accepted' : 'treaty_signed',
      a.id,
      [b.id],
      now,
      `${type} negotiation`,
      'accepted',
      `${a.name} and ${b.name} are now bound by a ${label}`,
      `${a.name} and ${b.name} signed a ${label}.`,
      'success'
    );

    return treaty;
  }

  public isAllianceTreatyType(type: TreatyType): boolean {
    return type === 'defensive_alliance' || type === 'offensive_alliance' || type === 'protectorate';
  }

  public getAllianceRenewalWindowSec(): number {
    return Math.max(10, Math.round(this.cb.allianceRenewalWindowSec ?? ALLIANCE_RENEWAL_WINDOW_SEC));
  }

  public getActiveAllianceTreaty(aId: number, bId: number): Treaty | undefined {
    return this.treaties.find(
      (t) =>
        t.active &&
        this.isAllianceTreatyType(t.type) &&
        ((t.nationA === aId && t.nationB === bId) || (t.nationA === bId && t.nationB === aId))
    );
  }

  /** Remaining seconds for a timed alliance treaty, or null if indefinite / not allied. */
  public getAllianceRemainingSec(aId: number, bId: number, now: number): number | null {
    const t = this.getActiveAllianceTreaty(aId, bId);
    if (!t || t.expiresAt === null) return null;
    return Math.max(0, t.expiresAt - now);
  }

  /** True when an active timed alliance is within the final renewal window (default 50s). */
  public canRenewAlliance(aId: number, bId: number, now: number): boolean {
    const rem = this.getAllianceRemainingSec(aId, bId, now);
    if (rem === null || rem <= 0) return false;
    return rem <= this.getAllianceRenewalWindowSec();
  }

  /** Renew an active timed alliance for another full duration term. */
  public renewAlliance(a: DiplomacyNationState, b: DiplomacyNationState, now: number): boolean {
    const t = this.getActiveAllianceTreaty(a.id, b.id);
    if (!t || t.expiresAt === null) return false;
    const rem = t.expiresAt - now;
    if (rem <= 0 || rem > this.getAllianceRenewalWindowSec()) return false;

    const durationSec = this.cb.getAllianceDurationSec?.() ?? 180;
    if (!durationSec || durationSec <= 0) return false;

    t.expiresAt = now + durationSec;
    this.renewalNotifiedByTreaty.delete(t.id);

    // Clear any pending renewal prompts for this pair
    for (const p of this.proposals) {
      if (
        p.kind === 'alliance_renewal' &&
        (p.status === 'pending' || p.status === 'delayed') &&
        ((p.fromId === a.id && p.toId === b.id) || (p.fromId === b.id && p.toId === a.id))
      ) {
        p.status = 'accepted';
      }
    }

    const relAB = this.getRelation(a.id, b.id);
    const relBA = this.getRelation(b.id, a.id);
    relAB.trust = clamp(relAB.trust + 4);
    relBA.trust = clamp(relBA.trust + 4);
    relAB.friendliness = clamp(relAB.friendliness + 4);
    relBA.friendliness = clamp(relBA.friendliness + 4);
    this.pushMemory(relAB, { timestamp: now, kind: 'cooperation', impact: 6, summary: `Renewed alliance with ${b.name}.` });
    this.pushMemory(relBA, { timestamp: now, kind: 'cooperation', impact: 6, summary: `Renewed alliance with ${a.name}.` });

    const mins = Math.floor(durationSec / 60);
    const secs = durationSec % 60;
    const durLabel = mins > 0 ? (secs > 0 ? `${mins}m ${secs}s` : `${mins}m`) : `${secs}s`;
    this.emitEvent(
      'alliance_renewed',
      a.id,
      [b.id],
      now,
      'alliance renewal',
      'renewed',
      `Extended for ${durLabel}`,
      `${a.name} and ${b.name} renewed their alliance for ${durLabel}.`,
      'success'
    );
    return true;
  }

  /**
   * Evaluate whether `receiver` should accept an alliance/treaty offer from `proposer`.
   * Implements all 20 acceptance factors and all 20 rejection factors!
   */
  public evaluateAllianceOffer(
    proposer: DiplomacyNationState,
    receiver: DiplomacyNationState,
    nations: DiplomacyNationState[],
    kind: TreatyType = 'defensive_alliance',
    now = 0
  ): { accept: boolean; score: number; reason: string; unexpected: boolean } {
    const rProf = this.getProfile(receiver.id);
    const pProf = this.getProfile(proposer.id);
    const rw = getEffectiveWeights(rProf);
    const rel = this.getRelation(receiver.id, proposer.id);
    const pPower = this.effectivePower(proposer);
    const rPower = this.effectivePower(receiver);

    // Hard incompatibility check
    if (this.cb.getActiveWarsWith(receiver.id).includes(proposer.id)) {
      return { accept: false, score: -100, reason: 'currently at war', unexpected: false };
    }

    const pWars = this.cb.getActiveWarsWith(proposer.id);
    const rWars = this.cb.getActiveWarsWith(receiver.id);
    const commonEnemies = pWars.filter((e) => rWars.includes(e));
    const proposerAlliedWithEnemy = rWars.some((e) => proposer.allies.includes(e));

    // Survival assessment: when a nation is clearly losing or collapsing, distrust & pride give way to survival!
    const strongestEnemyPower = rWars.reduce((mx, eid) => {
      const foe = nations[eid];
      return foe && foe.alive ? Math.max(mx, this.effectivePower(foe)) : mx;
    }, 0);
    const isUnderAtk = this.cb.isUnderAttack(receiver.id);
    const receiverLosingWar =
      (isUnderAtk || rWars.length > 0) &&
      (receiver.troops < receiver.troopCap * 0.42 ||
        strongestEnemyPower > rPower * 1.18 ||
        (receiver.pixels < 180 && strongestEnemyPower > rPower));
    const receiverLosingEverything =
      ((isUnderAtk || rWars.length > 0) &&
        (receiver.troops < receiver.troopCap * 0.26 || strongestEnemyPower > rPower * 1.55)) ||
      (receiver.troops < receiver.troopCap * 0.16 && receiver.pixels < 200);

    if (
      receiverLosingEverything &&
      !proposerAlliedWithEnemy &&
      (pPower >= rPower * 0.45 || commonEnemies.length > 0 || kind === 'nap' || kind === 'neutrality') &&
      kind !== 'offensive_alliance'
    ) {
      return { accept: true, score: 85, reason: 'desperate survival alliance', unexpected: false };
    }

    const penaltyScale = receiverLosingWar ? 0.25 : 1.0;

    let score = -6; // Realistic diplomatic baseline — alliances must be earned!
    const reasonsPos: string[] = [];
    const reasonsNeg: string[] = [];

    // Naive trust boost (other doctrines remain skeptical without proof!)
    const trustEffective = rel.trust + rw.naiveTrustBias * 38;
    const trustDelta = (trustEffective - 54) * 0.85;
    score += trustDelta < 0 ? trustDelta * penaltyScale : trustDelta;
    if (trustEffective > 68) reasonsPos.push('high trust');
    else if (trustEffective < 48) reasonsNeg.push('insufficient trust');

    // Proposer military strength & protection need
    const ratio = pPower / Math.max(100, rPower);
    if (ratio > 1.35) {
      score += (rProf.traits.fearSensitivity * 0.22) + (isUnderAtk ? 14 : 4);
      reasonsPos.push('strong partner for security');
    } else if (ratio < 0.6 && !this.cb.isUnderAttack(proposer.id)) {
      score -= 10 * penaltyScale;
      reasonsNeg.push('proposer military too weak');
    }

    // Common enemy (strongest natural driver!)
    if (commonEnemies.length > 0) {
      score += 34;
      reasonsPos.push('common enemy');
    }

    // Mutual threat / balance of power
    const threatFromOthers = nations
      .filter((n) => n.alive && n.id !== receiver.id && n.id !== proposer.id)
      .reduce((mx, n) => Math.max(mx, this.predictThreatLevel(receiver, n)), 0);
    if (threatFromOthers > 62) {
      score += 14 + rw.coalitionDrive * 12;
      reasonsPos.push('mutual external threat');
    }

    // Only grant modest isolation pull if receiver is actually weak or threatened
    if (receiver.allies.length === 0 && (isUnderAtk || threatFromOthers > 58)) {
      score += 10;
      reasonsPos.push('seeking protection');
    }

    // Weakened receiver seeks survival
    if (receiver.troops < receiver.troopCap * 0.35 || isUnderAtk) {
      score += receiverLosingWar ? 48 : 18;
      reasonsPos.push('urgent defense need');
    }

    // Proposer reputation & past alliance-breaking fallout!
    const repDelta = (pProf.reputation - 58) * 0.58 * (1 - rw.naiveTrustBias * 0.72);
    score += repDelta < 0 ? repDelta * penaltyScale : repDelta;
    if (pProf.reputation < 46 && rw.naiveTrustBias < 0.3) {
      score -= 18 * penaltyScale;
      reasonsNeg.push('unreliable reputation');
    }
    if (pProf.betrayalsCommitted > 0 && rw.naiveTrustBias < 0.45) {
      score -= pProf.betrayalsCommitted * (rProf.primary === 'honour_bound' ? 28 : 14) * penaltyScale;
      reasonsNeg.push('history of betraying allies');
    }

    // Long-term alliance acceptance penalty from previous break/betrayal memory!
    if (rel.allianceAcceptPenalty > 0) {
      score -= rel.allianceAcceptPenalty * (kind === 'nap' ? 0.35 : 1.0) * penaltyScale;
      reasonsNeg.push('remembers broken alliance');
    }

    // Territorial dispute friction
    if (rel.territorialDispute > 24 && rProf.primary !== 'naive_peacekeeper') {
      score -= (rel.territorialDispute - 20) * 0.55 * penaltyScale;
      reasonsNeg.push('border dispute');
    }

    // Rejection factors
    if (rel.hostility > 42) {
      score -= (rel.hostility - 26) * 0.9 * penaltyScale;
      reasonsNeg.push('historical rivalry');
    }
    if (rel.betrayalCount > 0 && rw.naiveTrustBias < 0.45) {
      score -= rel.betrayalCount * (rProf.primary === 'honour_bound' ? 56 : 32) * penaltyScale;
      reasonsNeg.push('past betrayal');
    }
    if (rel.historicalConflicts > 0 && rw.naiveTrustBias < 0.4) {
      score -= Math.min(38, rel.historicalConflicts * 15) * penaltyScale;
      reasonsNeg.push('prior conflicts');
    }
    // Conflicting alliance: proposer allied with receiver's enemy
    if (proposerAlliedWithEnemy) {
      score -= 44;
      reasonsNeg.push('allied with our enemy');
    }
    // Proposer perceived as expansionist threat
    const propThreat = this.predictThreatLevel(receiver, proposer);
    if (propThreat > 64 && rProf.primary !== 'opportunistic_survivor') {
      score -= (propThreat - 52) * 0.72 * penaltyScale;
      reasonsNeg.push('expansionist threat');
    }
    // Offensive alliance rejected by peaceful / defensive / isolationist nations!
    if (kind === 'offensive_alliance' && (rw.defensiveBias > 0.72 || rw.peaceDrive > 0.7)) {
      score -= 38;
      reasonsNeg.push('refuses offensive wars');
    }
    // Isolationist neutrality preference
    if (rw.neutralityDrive > 0.7) {
      score -= 38 * penaltyScale;
      reasonsNeg.push('prefers neutrality');
    }
    // Too many active wars
    if (rWars.length >= 2 && kind === 'offensive_alliance') {
      score -= 28;
      reasonsNeg.push('overstretched across multiple wars');
    }
    // Excessive demands without reciprocation
    if (rel.demandsMadeWithoutRecip >= 2) {
      score -= 22 * penaltyScale;
      reasonsNeg.push('exploitative past demands');
    }

    // Independence preference against dominant powers
    if (ratio > 2.0 && rProf.traits.independencePreference > 62 && kind !== 'protectorate') {
      score -= 22 * penaltyScale;
      reasonsNeg.push('guards independence');
    }

    // Strategic doctrine skepticism
    if (rProf.primary === 'opportunistic_manipulator' || rProf.primary === 'machiavellian') {
      if (pWars.length === 0 && rWars.length === 0 && rel.trust < 64) {
        score -= 16 * penaltyScale;
        reasonsNeg.push('no strategic advantage');
      }
    }
    if (rProf.primary === 'honour_bound' && pProf.reputation < 56) {
      score -= 20 * penaltyScale;
      reasonsNeg.push('demands honourable partner');
    }
    if (rProf.primary === 'hegemonic_superpower' && ratio > 0.85 && kind !== 'protectorate') {
      score -= 18 * penaltyScale;
      reasonsNeg.push('views you as a rival');
    }

    // Personality baseline
    score += (rw.allianceAccept - 0.56) * 48;

    // Distinct thresholds per treaty type so defensive alliances feel earned & NAPs are easier!
    const threshold =
      kind === 'offensive_alliance'
        ? 34
        : kind === 'nap' || kind === 'neutrality'
        ? 14
        : 24;

    const critical = isUnderAtk && receiver.troops < receiver.troopCap * 0.25;
    let accept = score >= threshold;
    let unexpected = false;

    // Controlled unpredictability (3-8% band)
    if (now - rProf.lastRandomEventTime > RANDOM_EVENT_COOLDOWN && !critical && !receiverLosingWar) {
      if (!accept && score > threshold - 16 && this.rollRandom(this.randomness.unexpectedAllianceOffer * 0.65, false)) {
        accept = true;
        unexpected = true;
        rProf.lastRandomEventTime = now;
      } else if (accept && score < threshold + 22 && this.rollRandom(this.randomness.unexpectedAllianceRejection, false)) {
        accept = false;
        unexpected = true;
        rProf.lastRandomEventTime = now;
      }
    }

    let reason = accept
      ? (unexpected ? 'unexpected diplomatic opening' : reasonsPos[0] || 'mutual strategic benefit')
      : (unexpected ? 'unexpected change of heart' : reasonsNeg[0] || 'insufficient strategic benefit');

    if (this.advancedPolicy?.evaluateAlliance) {
      const advRes = this.advancedPolicy.evaluateAlliance({
        proposer,
        receiver,
        kind,
        baseScore: score,
        baseAccept: accept,
        proposerReputation: pProf.reputation,
        betrayalCount: rel.betrayalCount,
        allianceAcceptPenalty: rel.allianceAcceptPenalty,
        hostility: rel.hostility,
        trust: rel.trust,
        receiverWars: rWars,
        proposerWars: pWars,
        proposerAlliedWithEnemy,
        commonEnemyCount: commonEnemies.length,
        isUnderAttack: isUnderAtk,
      });
      accept = advRes.accept;
      score += advRes.scoreDelta;
      reason = advRes.reason;
      unexpected = false;
    }

    return { accept, score, reason, unexpected };
  }

  /**
   * Anti-exploit peace treaty evaluation:
   * - Enforces spam cooldowns so players cannot hammer the peace button.
   * - Tracks broken peace treaties specifically against THIS nation:
   *   - 1 broken truce: refuses unless catastrophically crushed.
   *   - 2+ broken truces: permanently refuses (serial truce-breaker).
   * - Penalizes global broken-treaty reputation across all nations.
   * - Winning or evenly matched nations refuse convenient ceasefires.
   */
  public evaluatePeaceOffer(
    offerer: DiplomacyNationState,
    target: DiplomacyNationState,
    nations: DiplomacyNationState[],
    now: number
  ): { accept: boolean; reason: string } {
    if (!offerer.alive || !target.alive) {
      return { accept: false, reason: 'nation defeated' };
    }
    if (this.isTruceActive(offerer.id, target.id, now)) {
      return { accept: false, reason: 'a peace treaty is already active' };
    }

    const rel = this.getRelation(target.id, offerer.id);
    const offererProf = this.getProfile(offerer.id);
    const targetProf = this.getProfile(target.id);
    const pbKey = this.relKey(target.id, offerer.id);
    const peaceBreaks = this.peaceBetrayalCount.get(pbKey) || 0;
    const totalBetrayals = rel.betrayalCount;

    const offererPower = Math.max(100, offerer.troops + offerer.pixels * 4);
    const targetPower = Math.max(100, target.troops + target.pixels * 4);
    const activeWars = this.cb.getActiveWarsWith(target.id);
    const targetUnderAtk = this.cb.isUnderAttack(target.id) || activeWars.length > 0;
    const clearlyLosing =
      (targetUnderAtk &&
        (target.troops < offerer.troops * 0.58 ||
          targetPower < offererPower * 0.52 ||
          (target.troops < target.troopCap * 0.26 && target.troops < offerer.troops * 0.82))) ||
      (target.troops < offerer.troops * 0.46 && targetPower < offererPower * 0.52) ||
      (target.troops < target.troopCap * 0.24 && target.troops < offerer.troops * 0.65);
    const losingEverything =
      (targetUnderAtk &&
        (target.troops < offerer.troops * 0.34 ||
          targetPower < offererPower * 0.34 ||
          target.troops < target.troopCap * 0.16)) ||
      (target.troops < offerer.troops * 0.28 && target.pixels < offerer.pixels * 0.5);

    // Cooldown scales steeply with past betrayals to kill peace-button spamming,
    // EXCEPT when the nation is clearly losing / facing collapse and urgently needs terms!
    const requiredCooldown = losingEverything
      ? 3
      : clearlyLosing
      ? 8
      : peaceBreaks >= 2
      ? 120
      : peaceBreaks >= 1 || totalBetrayals >= 1
      ? 65
      : 25;
    const lastOffer = this.lastPeaceOfferTimes.get(this.relKey(offerer.id, target.id)) ?? -999;
    if (now - lastOffer < requiredCooldown) {
      const wait = Math.ceil(requiredCooldown - (now - lastOffer));
      return {
        accept: false,
        reason: peaceBreaks >= 1 ? `refuses to hear your envoy (${wait}s)` : `envoy rejected recently (${wait}s)`,
      };
    }
    this.lastPeaceOfferTimes.set(this.relKey(offerer.id, target.id), now);

    // 1. Serial truce-breaker (2+ broken peace treaties against this nation) refuses unless losing everything!
    if (peaceBreaks >= 2 && !losingEverything) {
      this.pushMemory(rel, {
        timestamp: now,
        kind: 'proposal_rejected',
        impact: -8,
        summary: `Rejected peace from serial truce-breaker ${offerer.name}.`,
      });
      return { accept: false, reason: 'will never trust a serial truce-breaker' };
    }

    // 2. Previously broke a peace treaty against this nation -> accepts if clearly losing!
    if (peaceBreaks === 1 && !clearlyLosing && !losingEverything) {
      this.pushMemory(rel, {
        timestamp: now,
        kind: 'proposal_rejected',
        impact: -6,
        summary: `Refused peace — ${offerer.name} broke our previous truce.`,
      });
      return { accept: false, reason: 'you broke our previous peace treaty' };
    }

    // 3. Past alliance betrayal memory blocks peace ONLY when not clearly losing
    if (totalBetrayals >= 1 && !clearlyLosing && !losingEverything && targetProf.primary !== 'naive_peacekeeper') {
      return { accept: false, reason: 'remembers your past betrayal' };
    }

    // 4. Survival override: when a nation is clearly losing / losing everything,
    //    survival overrides distrust, hostility, or broken-treaty reputation!
    if (losingEverything) {
      return { accept: true, reason: 'surrendering to avoid total collapse' };
    }
    if (clearlyLosing) {
      return { accept: true, reason: 'seeking peace while losing the war' };
    }

    // 5. Score-based evaluation using real power balance, war fatigue, fronts, and global reputation
    const multiFront = activeWars.length >= 2;
    let score = 0;

    if (targetPower < offererPower * 0.55) score += 38;
    else if (targetPower < offererPower * 0.85) score += 18;
    else if (targetPower > offererPower * 1.1) score -= 42;
    else score -= 18; // even match: fight for advantage rather than granting free pause!

    if (multiFront) score += 26;
    if (targetProf.traits.warFatigue > 55) score += 22;
    else if (targetProf.traits.warFatigue > 30) score += 10;

    score += (targetProf.traits.peacePreference - 50) * 0.35;
    score -= Math.max(0, rel.hostility - 45) * 0.55;
    score += (rel.trust - 50) * 0.3;

    // Global broken-treaty reputation severely hurts peace diplomacy when NOT losing!
    if (offererProf.treatiesBroken > 0 || offererProf.betrayalsCommitted > 0) {
      const repPenalty = Math.min(90, offererProf.treatiesBroken * 30 + offererProf.betrayalsCommitted * 18);
      score -= repPenalty;
      if (score < 22) {
        return { accept: false, reason: 'distrusts your broken-treaty reputation' };
      }
    }

    // Even a peace-loving nation won't hand free breathing room to an unprovoked aggressor it can beat
    const otherThreat = nations.some(
      (x) => x.alive && x.id !== target.id && x.id !== offerer.id && activeWars.includes(x.id)
    );
    if (!otherThreat && target.troops >= offerer.troops * 0.95 && score < 28) {
      return { accept: false, reason: 'sees no reason to give you peace' };
    }

    if (this.advancedPolicy?.evaluatePeace) {
      return this.advancedPolicy.evaluatePeace({
        offerer,
        target,
        peaceBreaks,
        targetActiveWars: activeWars.length,
        offererActiveWars: this.cb.getActiveWarsWith(offerer.id).length,
        isUnderAttack: this.cb.isUnderAttack(target.id),
      });
    }

    if (score >= 18) {
      return { accept: true, reason: multiFront ? 'exhausted by multiple fronts' : 'seeking recovery' };
    }
    return { accept: false, reason: 'refuses to stand down right now' };
  }

  /**
   * Immediately cancel an active peace treaty or non-aggression truce with explicit diplomatic penalties.
   */
  public withdrawPeaceTreaty(
    initiator: DiplomacyNationState,
    target: DiplomacyNationState,
    nations: DiplomacyNationState[],
    now: number
  ): {
    ok: boolean;
    reason?: string;
    trustDelta: number;
    hostilityDelta: number;
    reputationDelta: number;
  } {
    if (!initiator || !target || !initiator.alive || !target.alive || initiator.id === target.id) {
      return { ok: false, reason: 'invalid nation', trustDelta: 0, hostilityDelta: 0, reputationDelta: 0 };
    }

    const activePeaceTreaties = this.treaties.filter(
      (t) =>
        t.active &&
        (t.type === 'nap' || t.type === 'neutrality') &&
        ((t.nationA === initiator.id && t.nationB === target.id) ||
          (t.nationA === target.id && t.nationB === initiator.id))
    );
    const hadTruce = this.isTruceActive(initiator.id, target.id, now);

    if (!hadTruce && activePeaceTreaties.length === 0) {
      return { ok: false, reason: 'no active peace treaty', trustDelta: 0, hostilityDelta: 0, reputationDelta: 0 };
    }

    for (const t of activePeaceTreaties) {
      t.active = false;
    }
    this.truces.delete(pairKey(initiator.id, target.id));

    const trustDelta = -34;
    const hostilityDelta = 32;
    const reputationDelta = -16;

    const relTI = this.getRelation(target.id, initiator.id);
    const relIT = this.getRelation(initiator.id, target.id);
    const iProf = this.getProfile(initiator.id);
    const tProf = this.getProfile(target.id);

    relTI.trust = clamp(relTI.trust + trustDelta);
    relTI.hostility = clamp(relTI.hostility + hostilityDelta);
    relTI.friendliness = clamp(relTI.friendliness - 24);
    relTI.respect = clamp(relTI.respect - 12);
    relTI.cooperationWillingness = clamp(relTI.cooperationWillingness - 28);
    relTI.allianceAcceptPenalty = clamp(relTI.allianceAcceptPenalty + 40, 0, 80);
    relTI.betrayalCount++;

    relIT.hostility = clamp(relIT.hostility + 16);
    relIT.friendliness = clamp(relIT.friendliness - 16);

    const pbKey = this.relKey(target.id, initiator.id);
    this.peaceBetrayalCount.set(pbKey, (this.peaceBetrayalCount.get(pbKey) || 0) + 1);

    iProf.treatiesBroken++;
    this.adjustReputation(initiator.id, reputationDelta);
    if (tProf.primary === 'naive_peacekeeper') {
      evolveProfileOnEvent(tProf, 'betrayed_by_ally');
    }

    this.pushMemory(relTI, {
      timestamp: now,
      kind: 'peace_withdrawn',
      impact: -34,
      summary: `${initiator.name} withdrew from our peace treaty early.`,
    });
    this.pushMemory(relIT, {
      timestamp: now,
      kind: 'peace_withdrawn',
      impact: -14,
      summary: `Withdrew from peace treaty with ${target.name}.`,
    });

    // World third-party reaction weighted by doctrine
    for (const other of nations) {
      if (!other.alive || other.id === initiator.id || other.id === target.id) continue;
      const oProf = this.getProfile(other.id);
      const relOI = this.getRelation(other.id, initiator.id);
      const relOT = this.getRelation(other.id, target.id);
      const hatesTarget = relOT.hostility >= 55 || this.cb.getActiveWarsWith(other.id).includes(target.id);
      if (hatesTarget) {
        relOI.friendliness = clamp(relOI.friendliness + 4);
        continue;
      }
      const pen =
        oProf.primary === 'honour_bound'
          ? 18
          : oProf.primary === 'intelligent_peacekeeper'
          ? 13
          : oProf.primary === 'naive_peacekeeper'
          ? 4
          : oProf.primary === 'isolationist'
          ? 3
          : 9;
      relOI.trust = clamp(relOI.trust - pen);
      relOI.allianceAcceptPenalty = clamp(relOI.allianceAcceptPenalty + Math.round(pen * 0.7), 0, 80);
    }

    this.recomputeStatus(relTI, nations, now);
    this.recomputeStatus(relIT, nations, now);

    this.emitEvent(
      'peace_withdrawn',
      initiator.id,
      [target.id],
      now,
      'unilateral peace treaty withdrawal',
      'withdrawn',
      `Trust ${trustDelta}, Hostility +${hostilityDelta}, Reputation ${reputationDelta}`,
      `${initiator.name} withdrew from its peace treaty with ${target.name}!`,
      'danger'
    );

    return { ok: true, trustDelta, hostilityDelta, reputationDelta };
  }

  /**
   * Preview exact multi-dimensional consequences of breaking an alliance under any of the 7 approaches,
   * considering timing, prior aid, duration, doctrines, betrayal history, and geopolitical balance.
   */
  public evaluateTerminationConsequences(
    breaker: DiplomacyNationState,
    formerAlly: DiplomacyNationState,
    approach: TerminationApproach,
    nations: DiplomacyNationState[],
    now: number,
    options?: { attackingImmediately?: boolean; advanceNoticeGiven?: boolean; goldOffered?: number }
  ): TerminationOutcome {
    const bProf = this.getProfile(breaker.id);
    const fProf = this.getProfile(formerAlly.id);
    const relFB = this.getRelation(formerAlly.id, breaker.id);
    const relBF = this.getRelation(breaker.id, formerAlly.id);
    const allyWars = this.cb.getActiveWarsWith(formerAlly.id);
    const breakerUnderAtk = this.cb.isUnderAttack(breaker.id) && breaker.troops < breaker.troopCap * 0.48;
    const allyUnderInvasion = this.cb.isUnderAttack(formerAlly.id) || allyWars.length > 0;
    const allyLosing = allyUnderInvasion && formerAlly.troops < formerAlly.troopCap * 0.36;
    const sharedEnemy = this.cb.getActiveWarsWith(breaker.id).some((e) => allyWars.includes(e));
    const receivedPriorAid = relBF.assistanceGiven > 0;
    const defendedBefore = relBF.assistanceGiven >= 1500;
    const activeTreaty = this.treaties.find(
      (t) =>
        t.active &&
        (t.type === 'defensive_alliance' || t.type === 'offensive_alliance' || t.type === 'protectorate') &&
        ((t.nationA === breaker.id && t.nationB === formerAlly.id) ||
          (t.nationA === formerAlly.id && t.nationB === breaker.id))
    );
    const durationSec = activeTreaty ? now - activeTreaty.createdAt : 40;
    const inCoalitionTogether = this.coalitions.some(
      (c) => c.active && c.memberIds.includes(breaker.id) && c.memberIds.includes(formerAlly.id)
    );

    // 1. Classify exact termination type
    let classification: TerminationType = 'strategic_withdrawal';
    if (options?.attackingImmediately) classification = 'betrayal';
    else if (inCoalitionTogether && allyUnderInvasion) classification = 'coalition_defection';
    else if (approach === 'mutual_dissolution') classification = 'negotiated_dissolution';
    else if (approach === 'emergency' || breakerUnderAtk) classification = 'emergency_withdrawal';
    else if (allyUnderInvasion || sharedEnemy) classification = 'military_abandonment';
    else if (allyLosing) classification = 'opportunistic_abandonment';
    else if (activeTreaty?.expiresAt && now < activeTreaty.expiresAt) classification = 'treaty_violation';
    else if (durationSec > 120 && !receivedPriorAid && approach === 'advance_notice') classification = 'peaceful_withdrawal';

    // 2. Base severity from classification (0..100)
    const baseSeverityMap: Record<TerminationType, number> = {
      negotiated_dissolution: 8,
      peaceful_withdrawal: 16,
      emergency_withdrawal: 26,
      strategic_withdrawal: 40,
      treaty_violation: 62,
      opportunistic_abandonment: 68,
      coalition_defection: 78,
      military_abandonment: 86,
      betrayal: 98,
    };
    let severity = baseSeverityMap[classification];

    // Timing & obligation modifiers
    if (receivedPriorAid) severity += 12;
    if (defendedBefore) severity += 10;
    if (bProf.betrayalsCommitted > 0) severity += Math.min(18, bProf.betrayalsCommitted * 6);
    if (options?.advanceNoticeGiven || approach === 'advance_notice') severity -= 16;
    if (approach === 'renegotiate_nap') severity -= 14;
    if (approach === 'compensated' && (options?.goldOffered ?? 80_000) >= 60_000) severity -= 20;
    if (fProf.primary === 'honour_bound') severity += 18;
    else if (fProf.primary === 'naive_peacekeeper') severity -= 16;
    else if (fProf.primary === 'opportunistic_manipulator') severity += 4;
    severity = clamp(severity, 4, 100);

    // 3. Separate multi-dimensional consequences
    const trustDelta = -Math.round(severity * 0.62);
    const hostilityDelta = Math.round(severity * (classification === 'negotiated_dissolution' ? 0.1 : 0.56));
    const respectDelta = -Math.round(severity * (fProf.primary === 'honour_bound' ? 0.65 : 0.34));
    const reputationDelta = -Math.round(severity * 0.24 * (options?.advanceNoticeGiven ? 0.6 : 1));
    const cooperationDelta = -Math.round(severity * 0.72);
    const alliancePenaltyDelta = Math.round(severity * (fProf.primary === 'honour_bound' ? 0.75 : fProf.primary === 'naive_peacekeeper' ? 0.2 : 0.48));

    // Determine former ally reaction type
    let reactionKind: TerminationOutcome['reactionKind'] = 'neutral';
    if (classification === 'betrayal' || severity >= 88) reactionKind = 'retaliate';
    else if (severity >= 70) reactionKind = fProf.primary === 'opportunistic_survivor' ? 'rival_coalition' : 'hostile';
    else if (severity >= 52) reactionKind = 'warning';
    else if (severity >= 34) reactionKind = 'protest';
    else if (approach === 'renegotiate_nap' || (fProf.primary === 'intelligent_peacekeeper' && severity < 36)) reactionKind = 'nap_offer';
    else if (severity >= 18) reactionKind = 'cautious';

    // Check mutual dissolution acceptance
    let accepted = true;
    if (approach === 'mutual_dissolution') {
      accepted = !allyUnderInvasion && relFB.trust >= 28 && !receivedPriorAid;
    }

    const approvingNations: number[] = [];
    const disapprovingNations: number[] = [];
    for (const o of nations) {
      if (!o.alive || o.id === breaker.id || o.id === formerAlly.id) continue;
      const relOF = this.getRelation(o.id, formerAlly.id);
      if (relOF.hostility >= 52 || this.cb.getActiveWarsWith(o.id).includes(formerAlly.id)) {
        approvingNations.push(o.id);
      } else if (severity >= 30) {
        disapprovingNations.push(o.id);
      }
    }

    const goldPaid = approach === 'compensated' ? (options?.goldOffered ?? 80_000) : 0;
    const summary =
      classification === 'betrayal'
        ? `Extreme betrayal: ${formerAlly.name} will retaliate and remember this.`
        : classification === 'military_abandonment'
        ? `Abandoned ${formerAlly.name} during active war — severe fallout.`
        : classification === 'negotiated_dissolution'
        ? accepted
          ? `${formerAlly.name} agreed to dissolve the alliance peacefully.`
          : `${formerAlly.name} refused mutual dissolution — exiting would damage trust.`
        : `${classification.replace(/_/g, ' ')} (severity ${Math.round(severity)}/100).`;

    return {
      accepted,
      classification,
      approach,
      severity,
      trustDelta,
      hostilityDelta,
      respectDelta,
      reputationDelta,
      cooperationDelta,
      alliancePenaltyDelta,
      reactionKind,
      summary,
      dominoEvents: [],
      approvingNations,
      disapprovingNations,
      goldPaid,
      compensationDemanded: receivedPriorAid && severity > 45 ? 80_000 : undefined,
    };
  }

  /**
   * Execute an alliance termination with one of the 7 negotiation/explanation approaches.
   * Applies real game-state consequences, betrayal memory, asymmetric third-party reactions,
   * trade revocation, coalition exclusion, border militarisation, and domino ally reconsideration!
   */
  public terminateAllianceWithApproach(
    breaker: DiplomacyNationState,
    formerAlly: DiplomacyNationState,
    approach: TerminationApproach,
    nations: DiplomacyNationState[],
    now: number,
    options?: { reason?: string; attackingImmediately?: boolean; advanceNoticeGiven?: boolean; goldOffered?: number }
  ): TerminationOutcome {
    // Classic Mode lock: only the human player may break or terminate an alliance.
    if (this.cb.onlyPlayerCanBreakAlliance && !breaker.isPlayer) {
      return {
        accepted: false,
        classification: 'peaceful_withdrawal',
        approach,
        severity: 0,
        trustDelta: 0,
        hostilityDelta: 0,
        respectDelta: 0,
        reputationDelta: 0,
        cooperationDelta: 0,
        alliancePenaltyDelta: 0,
        reactionKind: 'neutral',
        summary: `${breaker.name} cannot break alliances in Classic Mode.`,
        dominoEvents: [],
        approvingNations: [],
        disapprovingNations: [],
        goldPaid: 0,
      };
    }

    const outcome = this.evaluateTerminationConsequences(breaker, formerAlly, approach, nations, now, options);

    // Advance notice delays actual termination & lowers penalties!
    if (approach === 'advance_notice' && !options?.advanceNoticeGiven) {
      this.pendingNotices.push({
        id: this.nextId++,
        fromId: breaker.id,
        toId: formerAlly.id,
        noticeGivenAt: now,
        effectiveAt: now + 30,
        reason: options?.reason || 'formal advance notice',
      });
      this.emitEvent(
        'alliance_notice_given',
        breaker.id,
        [formerAlly.id],
        now,
        'advance notice',
        'pending',
        'Alliance dissolves in 30s with reduced fallout',
        `${breaker.name} gave 30s advance notice to end its alliance with ${formerAlly.name}.`,
        'info'
      );
      return outcome;
    }

    // Pay compensation if chosen & affordable
    if (approach === 'compensated' && outcome.goldPaid > 0 && breaker.gold >= outcome.goldPaid) {
      breaker.gold -= outcome.goldPaid;
      formerAlly.gold += outcome.goldPaid;
      this.emitEvent(
        'alliance_compensation_paid',
        breaker.id,
        [formerAlly.id],
        now,
        'compensation',
        'paid',
        `Paid ${Math.round(outcome.goldPaid / 1000)}K gold to ease withdrawal`,
        `${breaker.name} paid ${Math.round(outcome.goldPaid / 1000)}K gold compensation to ${formerAlly.name}.`,
        'gold'
      );
    }

    // Dissolve treaties between the two nations
    const active = this.treaties.filter(
      (t) =>
        t.active &&
        ((t.nationA === breaker.id && t.nationB === formerAlly.id) ||
          (t.nationA === formerAlly.id && t.nationB === breaker.id))
    );
    for (const t of active) t.active = false;
    this.syncAlliesArray(breaker, formerAlly, false);

    // Revoke trade & economic privileges on hostile/high-severity exits
    if (outcome.severity >= 38) {
      breaker.tradingWith = breaker.tradingWith.filter((id) => id !== formerAlly.id);
      formerAlly.tradingWith = formerAlly.tradingWith.filter((id) => id !== breaker.id);
      if (outcome.severity >= 62) {
        if (!formerAlly.embargoed.includes(breaker.id)) formerAlly.embargoed.push(breaker.id);
      }
    }

    // Real troop withdrawal on BOTH sides (never deletes troops!)
    this.withdrawDeploymentsBetween(breaker.id, formerAlly.id, nations, now, outcome.classification.replace(/_/g, ' '));

    // Apply separate multi-dimensional relationship fallout to former ally
    const relFB = this.getRelation(formerAlly.id, breaker.id);
    const relBF = this.getRelation(breaker.id, formerAlly.id);
    const allyUnderInvasion = this.cb.isUnderAttack(formerAlly.id);
    const allyLosing = allyUnderInvasion && formerAlly.troops < formerAlly.troopCap * 0.36;

    relFB.trust = clamp(relFB.trust + outcome.trustDelta);
    relFB.hostility = clamp(relFB.hostility + outcome.hostilityDelta);
    relFB.respect = clamp(relFB.respect + outcome.respectDelta);
    relFB.friendliness = clamp(relFB.friendliness - Math.round(outcome.severity * 0.45));
    relFB.cooperationWillingness = clamp(relFB.cooperationWillingness + outcome.cooperationDelta);
    relFB.allianceAcceptPenalty = clamp(relFB.allianceAcceptPenalty + outcome.alliancePenaltyDelta, 0, 80);

    relBF.friendliness = clamp(relBF.friendliness - Math.round(outcome.severity * 0.22));
    relBF.cooperationWillingness = clamp(relBF.cooperationWillingness - Math.round(outcome.severity * 0.25));

    // Record permanent-ish Betrayal Memory!
    const memRec: BetrayalMemoryRecord = {
      id: this.nextId++,
      timestamp: now,
      perpetratorId: breaker.id,
      victimId: formerAlly.id,
      terminationType: outcome.classification,
      approach,
      severity: outcome.severity,
      reason: options?.reason || outcome.classification.replace(/_/g, ' '),
      allyWasUnderInvasion: allyUnderInvasion,
      allyWasLosing: allyLosing,
      receivedPriorAid: relBF.assistanceGiven > 0,
      defendedBefore: relBF.assistanceGiven >= 1500,
      forgivenessProgress: 0,
    };
    relFB.betrayalMemory.unshift(memRec);
    if (relFB.betrayalMemory.length > 8) relFB.betrayalMemory.pop();

    const bProf = this.getProfile(breaker.id);
    const fProf = this.getProfile(formerAlly.id);
    if (outcome.severity >= 52) {
      bProf.betrayalsCommitted++;
      bProf.treatiesBroken++;
      relFB.betrayalCount++;
      evolveProfileOnEvent(fProf, 'betrayed_by_ally');
    } else if (outcome.severity >= 28) {
      bProf.treatiesBroken++;
    }
    this.adjustReputation(breaker.id, outcome.reputationDelta);

    // Renegotiated NAP replacement treaty if requested & ally accepts
    if (approach === 'renegotiate_nap' && outcome.severity < 55) {
      this.signTreaty('nap', breaker, formerAlly, now, { durationSec: 120 });
      this.emitEvent(
        'alliance_renegotiated',
        breaker.id,
        [formerAlly.id],
        now,
        'downgraded to NAP',
        'renegotiated',
        'Replaced alliance with 120s Non-Aggression Pact',
        `${breaker.name} and ${formerAlly.name} replaced their alliance with a Non-Aggression Pact.`,
        'info'
      );
    }

    // Coalition exclusion on severe exit
    if (outcome.severity >= 58) {
      for (const c of this.coalitions) {
        if (c.active && c.memberIds.includes(breaker.id) && c.memberIds.includes(formerAlly.id)) {
          c.memberIds = c.memberIds.filter((id) => id !== breaker.id);
          outcome.dominoEvents.push(`Expelled from ${c.name}.`);
          if (c.memberIds.length < 2) c.active = false;
        }
      }
    }

    // Border militarisation response by former ally
    if (outcome.severity >= 48) {
      fProf.strategicPriorities.focusDefense = true;
      fProf.strategicPriorities.targetRivalId = breaker.id;
      this.emitEvent(
        'border_militarised',
        formerAlly.id,
        [breaker.id],
        now,
        'defensive mobilization',
        'militarised',
        `${formerAlly.name} reinforced its border against ${breaker.name}`,
        `${formerAlly.name} is reinforcing its borders after ${breaker.name}'s exit.`,
        'danger'
      );
    }

    // Asymmetric THIRD-PARTY reactions (each doctrine reacts individually; rivals of former ally APPROVE!)
    for (const other of nations) {
      if (!other.alive || other.id === breaker.id || other.id === formerAlly.id) continue;
      const oProf = this.getProfile(other.id);
      const relOB = this.getRelation(other.id, breaker.id);
      const relOF = this.getRelation(other.id, formerAlly.id);
      const hatesFormerAlly = relOF.hostility >= 52 || this.cb.getActiveWarsWith(other.id).includes(formerAlly.id);

      if (hatesFormerAlly && outcome.severity >= 28) {
        // Enemy of former ally APPROVES of breaking with their rival!
        relOB.friendliness = clamp(relOB.friendliness + 10);
        relOB.hostility = clamp(relOB.hostility - 8);
        relOB.trust = clamp(relOB.trust + 4);
        continue;
      }

      // Scale penalty by observer's doctrine personality!
      const doctrineMult =
        oProf.primary === 'honour_bound'
          ? 1.5
          : oProf.primary === 'intelligent_peacekeeper'
          ? 1.15
          : oProf.primary === 'naive_peacekeeper'
          ? 0.35
          : oProf.primary === 'isolationist'
          ? 0.25
          : oProf.primary === 'opportunistic_manipulator' || oProf.primary === 'machiavellian'
          ? 0.5
          : 0.85;

      const tPen = Math.round(outcome.severity * 0.26 * doctrineMult);
      if (tPen > 0) {
        relOB.trust = clamp(relOB.trust - tPen);
        relOB.allianceAcceptPenalty = clamp(relOB.allianceAcceptPenalty + Math.round(tPen * 0.8), 0, 80);
        relOB.cooperationWillingness = clamp(relOB.cooperationWillingness - Math.round(tPen * 0.7));
      }

      // Domino effect: existing allies reconsider their pact if severity is high!
      if (
        other.allies.includes(breaker.id) &&
        !other.isPlayer &&
        !this.cb.onlyPlayerCanBreakAlliance &&
        outcome.severity >= 64
      ) {
        const leaveChance =
          oProf.primary === 'honour_bound'
            ? 0.42
            : oProf.primary === 'opportunistic_survivor'
            ? 0.35
            : oProf.primary === 'intelligent_peacekeeper'
            ? 0.22
            : 0.1;
        if (this.rng.next() < leaveChance) {
          outcome.dominoEvents.push(`${other.name} also ended its alliance with ${breaker.name}!`);
          this.syncAlliesArray(breaker, other, false);
          this.withdrawDeploymentsBetween(breaker.id, other.id, nations, now, 'domino fallout');
          this.emitEvent(
            'alliance_cancelled',
            other.id,
            [breaker.id],
            now,
            'domino loss of trust',
            'cancelled',
            `${other.name} severed ties after watching ${formerAlly.name}'s abandonment`,
            `${other.name} terminated its alliance with ${breaker.name} over lost trust!`,
            'danger'
          );
        }
      }
    }

    this.pushMemory(relFB, {
      timestamp: now,
      kind: outcome.severity >= 52 ? 'betrayal' : 'treaty_broken',
      impact: -Math.round(outcome.severity * 0.5),
      summary: `${breaker.name} exited alliance (${outcome.classification.replace(/_/g, ' ')}, severity ${Math.round(outcome.severity)}).`,
    });
    this.recomputeStatus(relFB, nations, now);
    this.recomputeStatus(relBF, nations, now);

    this.terminationLog.unshift({ timestamp: now, fromId: breaker.id, toId: formerAlly.id, outcome });
    if (this.terminationLog.length > 40) this.terminationLog.pop();

    this.emitEvent(
      'alliance_cancelled',
      breaker.id,
      [formerAlly.id],
      now,
      outcome.classification.replace(/_/g, ' '),
      outcome.reactionKind,
      `Trust ${outcome.trustDelta}, Hostility +${outcome.hostilityDelta}, Rep ${outcome.reputationDelta}`,
      `${breaker.name} ended its alliance with ${formerAlly.name} (${outcome.classification.replace(/_/g, ' ')}).`,
      outcome.severity >= 52 ? 'danger' : 'info'
    );

    return outcome;
  }

  /**
   * Break an alliance cleanly using the full consequence system (works for both player & AI).
   */
  public breakAlliance(
    breaker: DiplomacyNationState,
    formerAlly: DiplomacyNationState,
    nations: DiplomacyNationState[],
    now: number,
    reason: string,
    unexpected = false
  ): TerminationOutcome {
    const approach: TerminationApproach = unexpected ? 'immediate' : 'formal';
    return this.terminateAllianceWithApproach(breaker, formerAlly, approach, nations, now, { reason });
  }

  /**
   * Switch allegiance away from a former ally/coalition toward a stronger/safer partner.
   * Respects cooldowns and triggers broad world reactions!
   */
  public switchAllegiance(
    switcher: DiplomacyNationState,
    oldAlly: DiplomacyNationState,
    newPartner: DiplomacyNationState,
    nations: DiplomacyNationState[],
    now: number,
    reason: string,
    unexpected = false
  ): boolean {
    if (this.cb.onlyPlayerCanBreakAlliance && !switcher.isPlayer) return false;
    const sProf = this.getProfile(switcher.id);
    if (now - sProf.lastAllegianceSwitchTime < SWITCH_COOLDOWN) return false;
    if (oldAlly.id === newPartner.id) return false;

    sProf.lastAllegianceSwitchTime = now;
    this.breakAlliance(switcher, oldAlly, nations, now, `switched allegiance to ${newPartner.name}`, unexpected);
    this.signTreaty('defensive_alliance', switcher, newPartner, now);

    // Leave any coalition fighting the new partner
    for (const c of this.coalitions) {
      if (c.active && c.memberIds.includes(switcher.id) && c.targetId === newPartner.id) {
        c.memberIds = c.memberIds.filter((id) => id !== switcher.id);
        if (c.memberIds.length < 2) c.active = false;
      }
    }

    const relOS = this.getRelation(oldAlly.id, switcher.id);
    relOS.betrayalCount++;
    relOS.hostility = clamp(relOS.hostility + 24);
    this.pushMemory(relOS, { timestamp: now, kind: 'allegiance_switch', impact: -34, summary: `${switcher.name} switched sides to ${newPartner.name}!` });
    this.adjustReputation(switcher.id, -14);

    // World reactions
    for (const other of nations) {
      if (!other.alive || other.id === switcher.id || other.id === oldAlly.id || other.id === newPartner.id) continue;
      const ro = this.getRelation(other.id, switcher.id);
      ro.trust = clamp(ro.trust - 8);
    }

    this.emitEvent(
      'allegiance_changed',
      switcher.id,
      [oldAlly.id, newPartner.id],
      now,
      reason,
      'switched',
      `${switcher.name} left ${oldAlly.name} and joined ${newPartner.name}`,
      `${switcher.name} switched allegiance from ${oldAlly.name} to ${newPartner.name}!`,
      'danger',
      unexpected
    );
    return true;
  }

  /**
   * Calculate realistic safe troop contribution tier & exact amount.
   * Never leaves sender capital undefended or sends more troops than safely available.
   */
  public computeSafeTroopContribution(
    sender: DiplomacyNationState,
    receiver: DiplomacyNationState,
    tier: AssistanceTier
  ): number {
    const wars = this.cb.getActiveWarsWith(sender.id);
    const underAtk = this.cb.isUnderAttack(sender.id);
    const prof = this.getProfile(sender.id);
    const reserveFrac =
      underAtk
        ? 0.85
        : wars.length > 0
        ? 0.65
        : prof.primary === 'defensive_fortress'
        ? 0.52
        : 0.36;

    const safelySpare = Math.max(0, sender.troops - sender.troopCap * reserveFrac * 0.55 - sender.troops * reserveFrac * 0.45);
    if (safelySpare < 400) return 0;

    const frac =
      tier === 'minimal'
        ? 0.14
        : tier === 'limited'
        ? 0.25
        : tier === 'moderate'
        ? 0.4
        : tier === 'major'
        ? 0.58
        : 0.72;

    const rel = this.getRelation(sender.id, receiver.id);
    const loyaltyScale = 0.65 + (prof.traits.loyalty / 100) * 0.45 + (rel.trust / 100) * 0.15;
    const raw = Math.floor(safelySpare * frac * Math.min(1.15, loyaltyScale));
    return Math.min(Math.floor(sender.troops * 0.42), Math.max(0, raw));
  }

  /**
   * Evaluate whether `sender` accepts a troop request or demand from `requester`.
   */
  public evaluateTroopRequest(
    requester: DiplomacyNationState,
    sender: DiplomacyNationState,
    isDemand: boolean,
    tier: AssistanceTier,
    purpose: TroopDeployment['purpose'],
    nations: DiplomacyNationState[],
    now: number
  ): { accept: boolean; amount: number; reason: string; unexpected: boolean } {
    if (this.cb.onlyPlayerCanSendTroops && !sender.isPlayer) {
      return { accept: false, amount: 0, reason: 'only player can send troops', unexpected: false };
    }
    const sProf = this.getProfile(sender.id);
    const sw = getEffectiveWeights(sProf);
    const rel = this.getRelation(sender.id, requester.id);
    const reqWars = this.cb.getActiveWarsWith(requester.id);
    const sWars = this.cb.getActiveWarsWith(sender.id);
    const capitalThreat = this.cb.isUnderAttack(sender.id) && sender.troops < sender.troopCap * 0.42;

    // Prevent duplicate overlapping deployments
    const existingDeploy = this.deployments.find(
      (d) => d.active && d.fromId === sender.id && d.toId === requester.id
    );
    if (existingDeploy) {
      return { accept: false, amount: 0, reason: 'already deployed troops there', unexpected: false };
    }

    const amount = this.computeSafeTroopContribution(sender, requester, tier);
    if (capitalThreat) {
      return { accept: false, amount: 0, reason: 'own capital is threatened', unexpected: false };
    }
    if (amount < 400) {
      return { accept: false, amount: 0, reason: 'insufficient spare troops', unexpected: false };
    }

    // Defensive alliance refuses offensive war requests!
    const onlyDefensive =
      this.hasTreaty(sender.id, requester.id, ['defensive_alliance']) &&
      !this.hasTreaty(sender.id, requester.id, ['offensive_alliance']);
    if (purpose === 'offensive' && onlyDefensive && sw.defensiveBias > 0.62) {
      return { accept: false, amount: 0, reason: 'defensive pact excludes offensive wars', unexpected: false };
    }

    // Isolationists strongly resist foreign troop requests
    if (sw.neutralityDrive > 0.78 && !isDemand) {
      return { accept: false, amount: 0, reason: 'prefers strict neutrality', unexpected: false };
    }

    let score = 0;
    score += (rel.trust - 40) * 0.55;
    score += (sProf.traits.loyalty - 45) * 0.5;
    score += (sw.troopAidDrive - 0.45) * 38;
    if (purpose === 'capital_defense' || purpose === 'defense') score += 22;
    if (this.cb.isUnderAttack(requester.id)) score += 16;
    if (reqWars.some((e) => sWars.includes(e))) score += 24;
    if (sWars.length >= 2) score -= 32;
    if (rel.assistanceRefused >= 2) score -= 18;
    if (isDemand && sProf.traits.independencePreference > 70) score -= 18;
    if (isDemand && this.effectivePower(requester) > this.effectivePower(sender) * 1.6) score += 14;
    if (sProf.traits.warFatigue > 62) score -= 22;
    if (sProf.primary === 'opportunistic_manipulator' && reqWars.length > 0 && !sWars.length) {
      // Manipulator delays major help to watch rivals weaken!
      score -= 18;
    }

    let accept = score >= 10;
    let unexpected = false;
    if (now - sProf.lastRandomEventTime > RANDOM_EVENT_COOLDOWN) {
      if (accept && score < 36 && this.rollRandom(this.randomness.unexpectedRequestRefusal, false)) {
        accept = false;
        unexpected = true;
        sProf.lastRandomEventTime = now;
      } else if (!accept && score > -18 && this.rollRandom(this.randomness.unexpectedVoluntaryAid, false)) {
        accept = true;
        unexpected = true;
        sProf.lastRandomEventTime = now;
      }
    }

    const reason = accept
      ? (unexpected ? 'unexpected show of solidarity' : 'fulfilling strategic commitment')
      : (unexpected ? 'unexpected refusal' : sWars.length > 0 ? 'tied down in own war' : rel.trust < 38 ? 'low trust in leadership' : 'preserving home reserves');

    if (accept) {
      const moved = this.deployTroops(sender, requester, amount, tier, purpose, now, nations);
      return { accept: moved > 0, amount: moved, reason, unexpected };
    }

    // Record refusal consequences (legitimacy of demand matters!)
    sProf.assistanceRefusedCount++;
    const relRS = this.getRelation(requester.id, sender.id);
    relRS.assistanceRefused++;
    if (isDemand) {
      relRS.demandsRefused++;
      const legitimate = this.cb.isUnderAttack(requester.id) || this.hasTreaty(sender.id, requester.id, ['protectorate']);
      relRS.trust = clamp(relRS.trust - (legitimate ? 16 : 6));
      relRS.hostility = clamp(relRS.hostility + (legitimate ? 12 : 5));
      if (!legitimate) {
        const relSR = this.getRelation(sender.id, requester.id);
        relSR.demandsMadeWithoutRecip++;
      }
    } else {
      relRS.trust = clamp(relRS.trust - 8);
    }
    this.pushMemory(relRS, {
      timestamp: now,
      kind: isDemand ? 'demand_refused' : 'assistance_refused',
      impact: isDemand ? -18 : -10,
      summary: `${sender.name} refused troops (${reason}).`,
    });
    this.emitEvent(
      'troop_request_refused',
      sender.id,
      [requester.id],
      now,
      reason,
      'refused',
      'No troops transferred; bilateral trust lowered',
      `${sender.name} refused to send troops to ${requester.name} (${reason}).`,
      'danger',
      unexpected
    );
    return { accept: false, amount: 0, reason, unexpected };
  }

  /**
   * Perform a REAL troop transfer from sender -> receiver and track the deployment for future withdrawal!
   */
  public deployTroops(
    sender: DiplomacyNationState,
    receiver: DiplomacyNationState,
    amount: number,
    tier: AssistanceTier,
    purpose: TroopDeployment['purpose'],
    now: number,
    nations: DiplomacyNationState[],
    unexpected = false
  ): number {
    if (this.cb.onlyPlayerCanSendTroops && !sender.isPlayer) return 0;
    const actual = this.cb.transferTroops(sender.id, receiver.id, amount, purpose);
    if (actual <= 0) return 0;
    this.cb.onAidTransfer?.(sender.id, receiver.id, actual, purpose);

    const dep: TroopDeployment = {
      id: this.nextId++,
      fromId: sender.id,
      toId: receiver.id,
      amount: actual,
      tier,
      purpose,
      deployedAt: now,
      expiresAt: now + 90,
      active: true,
    };
    this.deployments.push(dep);

    const sProf = this.getProfile(sender.id);
    sProf.assistanceSentCount++;
    const relRS = this.getRelation(receiver.id, sender.id);
    const relSR = this.getRelation(sender.id, receiver.id);
    relRS.assistanceGiven += actual;
    relRS.trust = clamp(relRS.trust + 12);
    relRS.friendliness = clamp(relRS.friendliness + 14);
    relRS.hostility = clamp(relRS.hostility - 10);
    relSR.historicalCooperation++;
    this.adjustReputation(sender.id, 3.5);
    this.pushMemory(relRS, {
      timestamp: now,
      kind: 'assistance_sent',
      impact: 18,
      summary: `${sender.name} deployed ${Math.round(actual / 1000)}K troops to aid us.`,
    });
    this.recomputeStatus(relRS, nations, now);

    this.emitEvent(
      'troops_deployed',
      sender.id,
      [receiver.id],
      now,
      `${tier} ${purpose} deployment`,
      'deployed',
      `Transferred ${Math.round(actual / 1000)}K real troops`,
      `${sender.name} deployed ${Math.round(actual / 1000)}K troops to support ${receiver.name}.`,
      'success',
      unexpected
    );
    return actual;
  }

  public withdrawDeployment(
    dep: TroopDeployment,
    nations: DiplomacyNationState[],
    now: number,
    reason: string,
    unexpected = false
  ): number {
    if (!dep.active) return 0;
    dep.active = false;
    const returned = this.cb.returnTroops(dep.fromId, dep.toId, dep.amount);
    const sender = nations[dep.fromId];
    const receiver = nations[dep.toId];
    if (sender && receiver) {
      const relRS = this.getRelation(receiver.id, sender.id);
      if (reason.includes('betray') || reason.includes('collapsed')) {
        relRS.trust = clamp(relRS.trust - 12);
      }
      this.emitEvent(
        'troops_withdrawn',
        sender.id,
        [receiver.id],
        now,
        reason,
        'withdrawn',
        `Returned ${Math.round(returned / 1000)}K troops to ${sender.name}`,
        `${sender.name} withdrew ${Math.round(returned / 1000)}K troops from ${receiver.name} (${reason}).`,
        'info',
        unexpected
      );
    }
    return returned;
  }

  private withdrawDeploymentsBetween(
    aId: number,
    bId: number,
    nations: DiplomacyNationState[],
    now: number,
    reason: string
  ): void {
    for (const d of this.deployments) {
      if (d.active && ((d.fromId === aId && d.toId === bId) || (d.fromId === bId && d.toId === aId))) {
        this.withdrawDeployment(d, nations, now, reason);
      }
    }
  }

  /**
   * Player responds to an incoming diplomatic proposal (Accept / Reject / Delay).
   */
  public resolveProposal(
    proposalId: number,
    decision: 'accept' | 'reject' | 'delay',
    nations: DiplomacyNationState[],
    now: number
  ): boolean {
    const p = this.proposals.find((x) => x.id === proposalId && x.status === 'pending');
    if (!p) return false;
    const from = nations[p.fromId];
    const to = nations[p.toId];
    if (!from || !to) return false;

    if (decision === 'delay') {
      p.status = 'delayed';
      p.expiresAt = now + 25;
      return true;
    }

    p.status = decision === 'accept' ? 'accepted' : 'rejected';

    if (decision === 'accept') {
      if (p.kind === 'defensive_alliance' || p.kind === 'offensive_alliance' || p.kind === 'nap' || p.kind === 'neutrality' || p.kind === 'military_access' || p.kind === 'protectorate') {
        this.signTreaty(p.kind, from, to, now, { leaderId: p.kind === 'protectorate' ? p.fromId : undefined, durationSec: p.kind === 'nap' ? 140 : undefined });
      } else if (p.kind === 'troop_request' || p.kind === 'troop_demand') {
        this.deployTroops(to, from, p.troopAmount || Math.floor(to.troops * 0.15), p.tier || 'limited', 'defense', now, nations);
      } else if (p.kind === 'peace_offer' || p.kind === 'reconciliation') {
        this.truces.set(pairKey(from.id, to.id), now + 120);
        this.cb.setPeaceTruce?.(from.id, to.id, 120);
        this.cb.cancelHostilities?.(from.id, to.id);
        const relFT = this.getRelation(from.id, to.id);
        const relTF = this.getRelation(to.id, from.id);
        relFT.hostility = clamp(relFT.hostility - 28);
        relTF.hostility = clamp(relTF.hostility - 28);
        relFT.friendliness = clamp(relFT.friendliness + 18);
        relTF.friendliness = clamp(relTF.friendliness + 18);
        this.emitEvent('peace_accepted', to.id, [from.id], now, p.kind, 'accepted', '120s ceasefire active', `${to.name} accepted ${from.name}'s peace offer.`, 'success');
      } else if (p.kind === 'coalition_invite' && p.coalitionId) {
        const c = this.coalitions.find((x) => x.id === p.coalitionId && x.active);
        if (c && !c.memberIds.includes(to.id)) {
          c.memberIds.push(to.id);
          this.emitEvent('coalition_formed', to.id, [c.targetId], now, 'joined coalition', 'accepted', `Joined ${c.name}`, `${to.name} joined ${c.name} against ${nations[c.targetId]?.name}.`, 'info');
        }
      } else if (p.kind === 'alliance_renewal') {
        this.renewAlliance(from, to, now);
      } else if (p.kind === 'ultimatum' && p.ultimatumDemand === 'sign_nap') {
        this.signTreaty('nap', from, to, now, { durationSec: 120 });
      }
    } else if (p.kind === 'alliance_renewal') {
      this.emitEvent(
        'alliance_expired',
        to.id,
        [from.id],
        now,
        'renewal declined',
        'declined',
        'Alliance will expire at end of current term',
        `${to.name} declined to renew the alliance with ${from.name}.`,
        'info'
      );
    } else {
      const relFT = this.getRelation(from.id, to.id);
      relFT.trust = clamp(relFT.trust - (p.kind === 'troop_demand' || p.kind === 'ultimatum' ? 14 : 4));
      relFT.hostility = clamp(relFT.hostility + (p.kind === 'ultimatum' ? 22 : p.kind === 'troop_demand' ? 10 : 2));
      this.pushMemory(relFT, {
        timestamp: now,
        kind: p.kind === 'troop_demand' ? 'demand_refused' : 'proposal_rejected',
        impact: -8,
        summary: `${to.name} rejected our ${p.kind.replace('_', ' ')}.`,
      });
      this.emitEvent(
        p.kind === 'peace_offer' ? 'peace_rejected' : p.kind === 'troop_request' || p.kind === 'troop_demand' ? 'troop_request_refused' : 'alliance_rejected',
        to.id,
        [from.id],
        now,
        'player decision',
        'rejected',
        'Proposal declined',
        `${to.name} declined ${from.name}'s ${p.kind.replace('_', ' ')}.`,
        'info'
      );
    }
    return true;
  }

  /**
   * Form or expand an anti-hegemon coalition when one nation becomes dangerously dominant.
   */
  public evaluateCoalitions(nations: DiplomacyNationState[], now: number): void {
    const alive = nations.filter((n) => n.alive);
    const totalLand = Math.max(1, this.cb.getTotalLandPixels());
    const top = [...alive].sort((a, b) => b.pixels - a.pixels)[0];
    if (!top) return;
    const topShare = top.pixels / totalLand;

    // Dissolve obsolete coalitions or run leadership dispute checks
    for (const c of this.coalitions) {
      if (!c.active) continue;
      c.memberIds = c.memberIds.filter((id) => nations[id]?.alive);
      if (!nations[c.targetId]?.alive || c.memberIds.length < 2) {
        c.active = false;
        this.emitEvent('coalition_dissolved', c.leaderId, [c.targetId], now, 'objective ended', 'dissolved', `${c.name} disbanded`, `${c.name} has dissolved.`, 'info');
        continue;
      }
      // Check leadership dispute
      const strongest = [...c.memberIds].sort((a, b) => this.effectivePower(nations[b]) - this.effectivePower(nations[a]))[0];
      if (strongest !== c.leaderId && this.effectivePower(nations[strongest]) > this.effectivePower(nations[c.leaderId]) * 1.45) {
        c.leadershipDispute = true;
        c.leaderId = strongest;
        c.cohesion = clamp(c.cohesion - 10);
        this.emitEvent('leadership_dispute', strongest, c.memberIds, now, 'power shift', 'new leader', `${nations[strongest].name} took command of ${c.name}`, `${nations[strongest].name} assumed leadership of ${c.name}.`, 'gold');
      }
      // Opportunistic survivors abandon collapsing coalitions!
      for (const mid of [...c.memberIds]) {
        const m = nations[mid];
        const mp = this.getProfile(mid);
        if (m.isPlayer) continue;
        if (mp.primary === 'opportunistic_survivor' && topShare > 0.35 && c.targetId === top.id && c.memberIds.length <= 3) {
          c.memberIds = c.memberIds.filter((x) => x !== mid);
          this.emitEvent('coalition_member_departed', mid, [c.targetId], now, 'coalition collapsing', 'departed', `${m.name} left ${c.name}`, `${m.name} abandoned ${c.name} to safeguard its survival.`, 'danger');
        }
      }
    }

    // Form new coalition against dominant power:
    //   - >= 50% existential hegemon: resisting leader outranks minor rivalries!
    //   - >= 35% dominant power: broad cooperation against leader
    //   - >= 22% rising threat: regional balance-of-power coalition
    if (topShare >= 0.22 && this.cb.getProtectionRemaining() <= 0) {
      const existing = this.coalitions.find((c) => c.active && c.targetId === top.id);
      if (existing) {
        // At 35%+ or 50%+, pull in additional alarmed nations who weren't inside yet!
        if (topShare >= 0.35) {
          for (const n of alive) {
            if (n.id === top.id || n.isPlayer || n.allies.includes(top.id) || existing.memberIds.includes(n.id)) continue;
            const w = getEffectiveWeights(this.getProfile(n.id));
            if (topShare >= 0.5 || w.coalitionDrive > 0.25) {
              existing.memberIds.push(n.id);
              this.signTreaty('temp_cooperation', nations[existing.leaderId], n, now, { targetEnemyId: top.id, durationSec: 220 });
            }
          }
        }
        return;
      }

      const candidates = alive.filter((n) => {
        if (n.id === top.id || n.allies.includes(top.id) || n.isPlayer) return false;
        const w = getEffectiveWeights(this.getProfile(n.id));
        if (topShare >= 0.5) return true; // Existential threat overrides rivalries & neutrality!
        if (topShare >= 0.35) return w.coalitionDrive > 0.25 && this.getProfile(n.id).primary !== 'naive_peacekeeper';
        if (w.neutralityDrive > 0.8) return false;
        if (this.getProfile(n.id).primary === 'naive_peacekeeper') return false;
        return this.predictThreatLevel(n, top) > 54 && w.coalitionDrive > 0.4;
      });

      if (candidates.length >= 2) {
        const members = candidates.slice(0, 4).map((c) => c.id);
        const leader = candidates.sort((a, b) => this.effectivePower(b) - this.effectivePower(a))[0];
        const coalition: Coalition = {
          id: this.nextId++,
          name: `Coalition vs ${top.name}`,
          targetId: top.id,
          leaderId: leader.id,
          memberIds: members,
          createdAt: now,
          cohesion: 72,
          leadershipDispute: false,
          active: true,
          purpose: 'anti_target',
          posture: 'defensive',
          contributionRule: 'voluntary',
          treasuryGold: 0,
          totalTroopsPooled: 0,
        };
        this.coalitions.push(coalition);
        for (let i = 0; i < members.length; i++) {
          for (let j = i + 1; j < members.length; j++) {
            this.signTreaty('temp_cooperation', nations[members[i]], nations[members[j]], now, { targetEnemyId: top.id, durationSec: 220 });
          }
        }
        this.emitEvent(
          'coalition_formed',
          leader.id,
          members.concat([top.id]),
          now,
          'anti-hegemon balance of power',
          'formed',
          `${members.length} nations united against ${top.name}`,
          `${members.map((id) => nations[id].name).slice(0, 3).join(', ')} formed a coalition against ${top.name}!`,
          'purple' as 'gold'
        );

        // Invite player if unallied with target and not already in coalition
        const player = nations.find((n) => n && n.isPlayer && n.alive);
        if (player && player.id !== top.id && !player.allies.includes(top.id) && !this.getCoalitionFor(player.id)) {
          this.sendPlayerProposal({
            kind: 'coalition_invite',
            fromId: leader.id,
            toId: player.id,
            coalitionId: coalition.id,
            targetEnemyId: top.id,
            message: `${leader.name} invites you to join a coalition against ${top.name}.`,
          }, now);
        }
      }
    }
  }

  private sendPlayerProposal(
    partial: Omit<DiplomaticProposal, 'id' | 'createdAt' | 'expiresAt' | 'status'>,
    now: number
  ): void {
    // Prevent proposal spam to the player (except urgent survival peace offers!)
    const pending = this.proposals.filter((p) => p.toId === partial.toId && p.status === 'pending');
    const isUrgent = partial.kind === 'peace_offer' || partial.kind === 'troop_request';
    if (!isUrgent && pending.length >= 4) return;
    if (pending.some((p) => p.fromId === partial.fromId && p.kind === partial.kind)) return;

    const proposal: DiplomaticProposal = {
      ...partial,
      id: this.nextId++,
      createdAt: now,
      expiresAt: now + 90,
      status: 'pending',
      toastRemaining: 5.0,
      filedInInbox: false,
    };
    this.proposals.push(proposal);
    this.cb.onPlayerProposal?.(proposal);
  }

  /**
   * Create a custom coalition (Military / Economic / Anti-Target; Defensive / Offensive / Balanced; Voluntary / Mandatory).
   */
  public createCustomCoalition(
    creator: DiplomacyNationState,
    opts: {
      name: string;
      purpose: CoalitionPurpose;
      posture: CoalitionPosture;
      contributionRule: CoalitionContributionRule;
      targetId?: number;
      mandatoryTroopPct?: number;
      mandatoryGoldAmt?: number;
      inviteIds?: number[];
    },
    nations: DiplomacyNationState[],
    now: number
  ): Coalition {
    const cleanName = opts.name.trim() || (
      opts.purpose === 'economic'
        ? `${creator.name} Trade Pact`
        : opts.purpose === 'anti_target' && opts.targetId !== undefined && nations[opts.targetId]
        ? `Coalition vs ${nations[opts.targetId].name}`
        : `${creator.name} ${opts.posture === 'offensive' ? 'Strike' : 'Defense'} Pact`
    );
    const coalition: Coalition = {
      id: this.nextId++,
      name: cleanName,
      targetId: opts.targetId ?? -1,
      leaderId: creator.id,
      memberIds: [creator.id],
      createdAt: now,
      cohesion: 82,
      leadershipDispute: false,
      active: true,
      purpose: opts.purpose,
      posture: opts.posture,
      contributionRule: opts.contributionRule,
      mandatoryTroopPct: opts.contributionRule === 'mandatory' ? (opts.mandatoryTroopPct ?? 10) : undefined,
      mandatoryGoldAmt: opts.contributionRule === 'mandatory' ? (opts.mandatoryGoldAmt ?? 40_000) : undefined,
      treasuryGold: 0,
      totalTroopsPooled: 0,
    };
    this.coalitions.push(coalition);

    // Evaluate invited AI nations immediately so coalitions actually form meaningfully!
    for (const tid of opts.inviteIds || []) {
      const target = nations[tid];
      if (!target || !target.alive || target.id === creator.id || target.id === coalition.targetId) continue;
      if (target.isPlayer) continue;
      const rel = this.getRelation(target.id, creator.id);
      const prof = this.getProfile(target.id);
      const w = getEffectiveWeights(prof);
      let score = rel.trust * 0.65 + rel.friendliness * 0.45 - rel.hostility * 0.9 + w.coalitionDrive * 24;
      if (coalition.purpose === 'economic') score += 18 + (1 - w.offensiveBias) * 14;
      if (coalition.purpose === 'anti_target' && coalition.targetId >= 0) {
        const enemy = nations[coalition.targetId];
        if (enemy && enemy.alive) score += this.predictThreatLevel(target, enemy) * 0.42;
      }
      if (coalition.contributionRule === 'mandatory') score -= 12;
      if (score >= 48) {
        coalition.memberIds.push(target.id);
        this.signTreaty(
          coalition.posture === 'offensive' ? 'offensive_alliance' : 'defensive_alliance',
          creator,
          target,
          now,
          { targetEnemyId: coalition.targetId >= 0 ? coalition.targetId : undefined, durationSec: 260 }
        );
      }
    }

    const desc = `${coalition.purpose.replace('_', ' ')} · ${coalition.posture} · ${coalition.contributionRule}`;
    this.emitEvent(
      'coalition_formed',
      creator.id,
      coalition.memberIds.slice(),
      now,
      desc,
      'formed',
      `${coalition.memberIds.length} member(s)`,
      `${creator.name} founded ${coalition.name} (${desc}).`,
      'gold'
    );
    return coalition;
  }

  public joinCoalition(nation: DiplomacyNationState, coalitionId: number, nations: DiplomacyNationState[], now: number): boolean {
    const c = this.coalitions.find((x) => x.id === coalitionId && x.active);
    if (!c || c.memberIds.includes(nation.id) || c.targetId === nation.id) return false;
    c.memberIds.push(nation.id);
    const leader = nations[c.leaderId];
    if (leader && leader.alive && leader.id !== nation.id) {
      this.signTreaty(
        c.posture === 'offensive' ? 'offensive_alliance' : 'defensive_alliance',
        nation,
        leader,
        now,
        { targetEnemyId: c.targetId >= 0 ? c.targetId : undefined, durationSec: 240 }
      );
    }
    this.emitEvent(
      'coalition_formed',
      nation.id,
      [c.leaderId],
      now,
      'joined coalition',
      'accepted',
      `Joined ${c.name}`,
      `${nation.name} joined ${c.name} (${c.purpose.replace('_', ' ')}, ${c.posture}).`,
      'success'
    );
    return true;
  }

  public leaveCoalition(nation: DiplomacyNationState, coalitionId: number, now: number): boolean {
    const c = this.coalitions.find((x) => x.id === coalitionId && x.active);
    if (!c || !c.memberIds.includes(nation.id)) return false;
    c.memberIds = c.memberIds.filter((id) => id !== nation.id);
    if (c.memberIds.length === 0) c.active = false;
    else if (c.leaderId === nation.id) c.leaderId = c.memberIds[0];
    this.emitEvent(
      'coalition_member_departed',
      nation.id,
      c.targetId >= 0 ? [c.targetId] : [c.leaderId],
      now,
      'voluntary exit',
      'departed',
      `Left ${c.name}`,
      `${nation.name} departed ${c.name}.`,
      'info'
    );
    return true;
  }

  /**
   * Immediate SOS & allied defense rally fired the moment a nation is attacked!
   * Stops weak nations from quietly perishing while allies sit idle.
   */
  public triggerUrgentAllyCall(
    defender: DiplomacyNationState,
    attacker: DiplomacyNationState,
    nations: DiplomacyNationState[],
    now: number
  ): void {
    if (!defender.alive || !attacker.alive || defender.id === attacker.id) return;
    const alive = nations.filter((n) => n && n.alive);
    const ratio = attacker.troops / Math.max(1, defender.troops);

    // 1. Call every existing ally & defensive/balanced coalition partner immediately!
    const partnerIds = new Set<number>(defender.allies);
    for (const c of this.coalitions) {
      if (!c.active || !c.memberIds.includes(defender.id)) continue;
      if (c.posture === 'defensive' || c.posture === 'balanced' || c.targetId === attacker.id) {
        for (const mid of c.memberIds) {
          if (mid !== defender.id && mid !== attacker.id) partnerIds.add(mid);
        }
      }
    }

    let called = 0;
    for (const pid of partnerIds) {
      const ally = nations[pid];
      if (!ally || !ally.alive || ally.id === attacker.id) continue;
      const rel = this.getRelation(defender.id, ally.id);
      if (now - rel.lastTroopRequestTime < 14) continue;
      rel.lastTroopRequestTime = now;

      const tier: AssistanceTier = ratio >= 1.8 || defender.troops < defender.troopCap * 0.3 ? 'emergency' : 'moderate';
      const purpose: TroopDeployment['purpose'] = tier === 'emergency' ? 'capital_defense' : 'defense';

      if (ally.isPlayer) {
        const sug = Math.max(1000, Math.floor(ally.troops * (tier === 'emergency' ? 0.18 : 0.12)));
        this.sendPlayerProposal({
          kind: 'troop_request',
          fromId: defender.id,
          toId: ally.id,
          tier,
          troopAmount: sug,
          message: `SOS! ${defender.name} is attacked by ${attacker.name} and requests ${Math.round(sug / 1000)}K troops!`,
        }, now);
        called++;
        continue;
      }

      const res = this.evaluateTroopRequest(defender, ally, false, tier, purpose, alive, now);
      if (res.accept) called++;
    }

    // 2. If weak defender has NO allies rushing to help, appeal urgently to strong neutral/friendly neighbors!
    if (called === 0 && (ratio >= 1.25 || defender.troops < defender.troopCap * 0.45)) {
      const candidates = alive
        .filter(
          (x) =>
            x.id !== defender.id &&
            x.id !== attacker.id &&
            !defender.allies.includes(x.id) &&
            !x.allies.includes(attacker.id) &&
            this.cb.isNeighbor(defender.id, x.id) &&
            this.getRelation(x.id, defender.id).hostility < 55
        )
        .sort((a, b) => this.effectivePower(b) - this.effectivePower(a));

      for (const helper of candidates.slice(0, 2)) {
        const rel = this.getRelation(defender.id, helper.id);
        if (now - rel.lastProposalTime < 22) continue;
        rel.lastProposalTime = now;
        if (helper.isPlayer) {
          this.sendPlayerProposal({
            kind: 'defensive_alliance',
            fromId: defender.id,
            toId: helper.id,
            message: `${defender.name} urgently asks for a defensive pact against ${attacker.name}!`,
          }, now);
          break;
        }
        const evalRes = this.evaluateAllianceOffer(defender, helper, alive, 'defensive_alliance', now);
        if (evalRes.accept) {
          this.signTreaty('defensive_alliance', defender, helper, now);
          if (!this.cb.onlyPlayerCanSendTroops) {
            const amt = this.computeSafeTroopContribution(helper, defender, 'moderate');
            if (amt >= 400) {
              this.deployTroops(helper, defender, amt, 'moderate', 'capital_defense', now, alive);
            }
          }
          break;
        }
      }
    }
  }

  /**
   * 13-step periodic strategic reassessment loop (staggered per nation for 60 FPS).
   */
  public step(nations: DiplomacyNationState[], now: number): void {
    // Expire old proposals & treaties & truces
    for (const p of this.proposals) {
      if ((p.status === 'pending' || p.status === 'delayed') && p.expiresAt <= now) {
        p.status = 'expired';
      }
    }
    this.proposals = this.proposals.filter((p) => p.status === 'pending' || now - p.createdAt < 120);

    const renewalWindow = this.getAllianceRenewalWindowSec();
    for (const t of this.treaties) {
      if (!t.active || t.expiresAt === null) continue;
      const remaining = t.expiresAt - now;
      if (remaining <= 0) {
        t.active = false;
        this.renewalNotifiedByTreaty.delete(t.id);
        if (this.isAllianceTreatyType(t.type)) {
          const a = nations[t.nationA];
          const b = nations[t.nationB];
          const stillHasAlliance = this.treaties.some(
            (o) =>
              o.active &&
              this.isAllianceTreatyType(o.type) &&
              ((o.nationA === t.nationA && o.nationB === t.nationB) ||
                (o.nationA === t.nationB && o.nationB === t.nationA))
          );
          if (!stillHasAlliance && a && b) {
            this.syncAlliesArray(a, b, false);
            this.withdrawDeploymentsBetween(a.id, b.id, nations, now, 'alliance term expired');
            for (const p of this.proposals) {
              if (
                p.kind === 'alliance_renewal' &&
                (p.status === 'pending' || p.status === 'delayed') &&
                ((p.fromId === a.id && p.toId === b.id) || (p.fromId === b.id && p.toId === a.id))
              ) {
                p.status = 'expired';
              }
            }
            this.emitEvent(
              'alliance_expired',
              a.id,
              [b.id],
              now,
              'term completed',
              'expired',
              'Expired peacefully — no betrayal penalty',
              `The alliance between ${a.name} and ${b.name} expired.`,
              'info'
            );
          }
        }
        continue;
      }

      // Within the final renewal window (default 50s): prompt player or auto-renew friendly AI-AI pacts
      if (this.isAllianceTreatyType(t.type) && remaining <= renewalWindow) {
        const lastNotifiedExpiry = this.renewalNotifiedByTreaty.get(t.id);
        if (lastNotifiedExpiry !== t.expiresAt) {
          this.renewalNotifiedByTreaty.set(t.id, t.expiresAt);
          const a = nations[t.nationA];
          const b = nations[t.nationB];
          if (a?.alive && b?.alive) {
            if (a.isPlayer || b.isPlayer) {
              const player = a.isPlayer ? a : b;
              const partner = a.isPlayer ? b : a;
              const alreadyPending = this.proposals.some(
                (p) =>
                  p.kind === 'alliance_renewal' &&
                  (p.status === 'pending' || p.status === 'delayed') &&
                  ((p.fromId === partner.id && p.toId === player.id) ||
                    (p.fromId === player.id && p.toId === partner.id))
              );
              if (!alreadyPending) {
                const proposal: DiplomaticProposal = {
                  id: this.nextId++,
                  kind: 'alliance_renewal',
                  fromId: partner.id,
                  toId: player.id,
                  createdAt: now,
                  expiresAt: t.expiresAt,
                  message: `${partner.name} offers to renew your alliance (${Math.ceil(remaining)}s remaining).`,
                  status: 'pending',
                  toastRemaining: 8.0,
                  filedInInbox: false,
                };
                this.proposals.push(proposal);
                this.cb.onPlayerProposal?.(proposal);
              }
            } else {
              const relAB = this.getRelation(a.id, b.id);
              const relBA = this.getRelation(b.id, a.id);
              if (relAB.trust >= 35 && relBA.trust >= 35 && relAB.hostility < 60 && relBA.hostility < 60) {
                this.renewAlliance(a, b, now);
              }
            }
          }
        }
      }
    }

    // Complete advance-notice alliance terminations once countdown expires!
    for (let i = this.pendingNotices.length - 1; i >= 0; i--) {
      const pn = this.pendingNotices[i];
      if (now >= pn.effectiveAt) {
        this.pendingNotices.splice(i, 1);
        const f = nations[pn.fromId];
        const t = nations[pn.toId];
        if (this.cb.onlyPlayerCanBreakAlliance && f && !f.isPlayer) continue;
        if (f?.alive && t?.alive && f.allies.includes(t.id)) {
          this.terminateAllianceWithApproach(f, t, 'advance_notice', nations, now, {
            reason: pn.reason,
            advanceNoticeGiven: true,
          });
        }
      }
    }

    // Memory decay, gradual betrayal forgiveness, & peaceful reconciliation tick every 12s
    if (now - this.lastMemoryDecayTime >= 12) {
      this.lastMemoryDecayTime = now;
      for (const rel of this.relations.values()) {
        const a = nations[rel.fromId];
        const b = nations[rel.toId];
        if (!a?.alive || !b?.alive) continue;
        const aProf = this.getProfile(a.id);
        const atWar = this.cb.getActiveWarsWith(a.id).includes(b.id);
        if (!atWar) {
          if (rel.hostility > 8) rel.hostility = clamp(rel.hostility - 1.1);
          if (rel.friendliness < 52 && rel.hostility < 30) rel.friendliness = clamp(rel.friendliness + 0.8);
          if (rel.trust < 48 && rel.betrayalCount === 0) rel.trust = clamp(rel.trust + 0.6);
          // Gradual forgiveness of allianceAcceptPenalty (Honour-bound forgives very slowly!)
          const forgiveSpeed =
            aProf.primary === 'honour_bound'
              ? 0.4
              : aProf.primary === 'naive_peacekeeper'
              ? 3.2
              : 1.1;
          if (rel.allianceAcceptPenalty > 0) {
            rel.allianceAcceptPenalty = Math.max(0, rel.allianceAcceptPenalty - forgiveSpeed);
          }
          if (rel.cooperationWillingness < 50) {
            rel.cooperationWillingness = clamp(rel.cooperationWillingness + forgiveSpeed * 0.8);
          }
          for (const bm of rel.betrayalMemory) {
            bm.forgivenessProgress = clamp(bm.forgivenessProgress + forgiveSpeed * 1.4);
          }
        }
        rel.fear = this.predictThreatLevel(a, b);
        this.recomputeStatus(rel, nations, now);
      }
      this.evaluateCoalitions(nations, now);
    }

    // Check active troop deployments for withdrawal conditions!
    for (const dep of this.deployments) {
      if (!dep.active) continue;
      const sender = nations[dep.fromId];
      const recv = nations[dep.toId];
      if (!sender?.alive || !recv?.alive) {
        dep.active = false;
        continue;
      }
      if (!sender.allies.includes(recv.id) && !this.hasTreaty(sender.id, recv.id)) {
        this.withdrawDeployment(dep, nations, now, 'alliance ended');
        continue;
      }
      if (this.cb.isUnderAttack(sender.id) && sender.troops < sender.troopCap * 0.45) {
        this.withdrawDeployment(dep, nations, now, 'homeland borders threatened');
        continue;
      }
      if (now >= dep.expiresAt) {
        this.withdrawDeployment(dep, nations, now, 'deployment term completed');
        continue;
      }
      if (
        !this.cb.isUnderAttack(recv.id) &&
        this.cb.getActiveWarsWith(recv.id).length === 0 &&
        now - dep.deployedAt > 35
      ) {
        this.withdrawDeployment(dep, nations, now, 'immediate threat passed');
        continue;
      }
      const sp = this.getProfile(sender.id);
      if (now - sp.lastRandomEventTime > RANDOM_EVENT_COOLDOWN && this.rollRandom(this.randomness.unexpectedWithdrawal, false)) {
        sp.lastRandomEventTime = now;
        this.withdrawDeployment(dep, nations, now, 'unexpected recall order', true);
      }
    }

    // Per-nation staggered autonomous diplomacy reassessment
    const alive: DiplomacyNationState[] = [];
    let cachedLeader: DiplomacyNationState | null = null;
    let bestLeaderPx = -1;
    for (let i = 0; i < nations.length; i++) {
      const x = nations[i];
      if (x && x.alive) {
        alive.push(x);
        if (x.pixels > bestLeaderPx) {
          bestLeaderPx = x.pixels;
          cachedLeader = x;
        }
      }
    }
    for (let ai = 0; ai < alive.length; ai++) {
      const n = alive[ai];
      if (n.isPlayer) continue;
      const prof = this.getProfile(n.id);
      const wars = this.cb.getActiveWarsWith(n.id);
      const interval = wars.length > 0 || this.cb.isUnderAttack(n.id) ? 1.6 : 4.0;
      if (now - prof.lastReassessmentTime < interval) continue;
      prof.lastReassessmentTime = now + this.rng.range(0, 0.6);
      if (wars.length > 0) {
        prof.warDurationSec += interval;
        prof.traits.warFatigue = clamp(prof.traits.warFatigue + 0.75);
        if (prof.traits.warFatigue > 72) evolveProfileOnEvent(prof, 'severe_war_fatigue');
      } else {
        prof.traits.warFatigue = clamp(prof.traits.warFatigue - 0.85);
      }

      // Check hegemon ascent
      const share = n.pixels / Math.max(1, this.cb.getTotalLandPixels());
      if (share > 0.22) evolveProfileOnEvent(prof, 'became_hegemon');

      this.evaluateNationDiplomacy(n, alive, wars, now, nations, cachedLeader);
    }
  }

  /** Record a failed attack (attacker lost army or wave stalled) so Rule 2 pursuit triggers cleanly. */
  public recordFailedAttack(defenderId: number, attackerId: number, peakTroops: number, now: number): void {
    let tSet = this.threatLists.get(defenderId);
    if (!tSet) {
      tSet = new Set();
      this.threatLists.set(defenderId, tSet);
    }
    tSet.add(attackerId);
    let fMap = this.failedAttackers.get(defenderId);
    if (!fMap) {
      fMap = new Map();
      this.failedAttackers.set(defenderId, fMap);
    }
    const prev = fMap.get(attackerId);
    fMap.set(attackerId, {
      attackerId,
      peakTroops: Math.max(prev?.peakTroops ?? 0, peakTroops),
      failedAt: now,
    });
  }

  public recordConquest(nationId: number, now: number): void {
    this.lastConquestTimes.set(nationId, now);
  }

  /**
   * Clean up all diplomatic state for an eliminated nation:
   * deactivate treaties, clear ally lists, expire pending proposals, deactivate deployments,
   * prune coalition seats, and clear truces / threat tracking.
   */
  public handleNationEliminated(
    nationId: number,
    nations: DiplomacyNationState[],
    now: number
  ): void {
    for (const t of this.treaties) {
      if (t.active && (t.nationA === nationId || t.nationB === nationId)) {
        t.active = false;
      }
    }

    const victim = nations[nationId];
    if (victim) {
      victim.allies = [];
      victim.tradingWith = [];
      victim.embargoed = [];
    }
    for (const other of nations) {
      if (!other || other.id === nationId) continue;
      other.allies = other.allies.filter((id) => id !== nationId);
      other.tradingWith = other.tradingWith.filter((id) => id !== nationId);
      other.embargoed = other.embargoed.filter((id) => id !== nationId);
    }

    for (const p of this.proposals) {
      if ((p.status === 'pending' || p.status === 'delayed') && (p.fromId === nationId || p.toId === nationId)) {
        p.status = 'expired';
      }
    }

    for (const d of this.deployments) {
      if (d.active && (d.fromId === nationId || d.toId === nationId)) {
        d.active = false;
      }
    }

    for (const c of this.coalitions) {
      if (!c.active) continue;
      c.memberIds = c.memberIds.filter((id) => id !== nationId && nations[id]?.alive);
      if (c.targetId === nationId || c.memberIds.length === 0 || (c.targetId >= 0 && c.memberIds.length < 2)) {
        c.active = false;
        this.emitEvent(
          'coalition_dissolved',
          c.leaderId,
          [c.targetId],
          now,
          'member or target eliminated',
          'dissolved',
          `${c.name} disbanded`,
          `${c.name} has dissolved.`,
          'info'
        );
      } else if (c.leaderId === nationId) {
        c.leaderId = c.memberIds[0];
      }
    }

    this.pendingNotices = this.pendingNotices.filter(
      (pn) => pn.fromId !== nationId && pn.toId !== nationId
    );

    this.threatLists.delete(nationId);
    for (const set of this.threatLists.values()) set.delete(nationId);

    this.failedAttackers.delete(nationId);
    for (const fMap of this.failedAttackers.values()) fMap.delete(nationId);

    this.decisions.delete(nationId);
    this.lastConquestTimes.delete(nationId);

    for (const k of Array.from(this.truces.keys())) {
      const [aStr, bStr] = k.split(':');
      if (Number(aStr) === nationId || Number(bStr) === nationId) {
        this.truces.delete(k);
      }
    }
    for (const k of Array.from(this.lastPeaceOfferTimes.keys())) {
      const [aStr, bStr] = k.split('>');
      if (Number(aStr) === nationId || Number(bStr) === nationId) {
        this.lastPeaceOfferTimes.delete(k);
      }
    }
  }

  public getDecisionTrace(nationId: number): NationAIDecisionTrace | undefined {
    return this.decisions.get(nationId);
  }

  public getAllDecisionTraces(): NationAIDecisionTrace[] {
    return Array.from(this.decisions.values()).sort((a, b) => a.priorityLevel - b.priorityLevel || b.score - a.score);
  }

  public setDecisionTrace(nationId: number, trace: NationAIDecisionTrace): void {
    this.decisions.set(nationId, trace);
  }

  public evaluateNationDecision(
    n: DiplomacyNationState,
    allNations: DiplomacyNationState[],
    now: number,
    cachedLeader?: DiplomacyNationState | null
  ): NationAIDecisionTrace {
    const prof = this.getProfile(n.id);
    const activeWars = this.cb.getActiveWarsWith(n.id);
    const isUnderAttack = this.cb.isUnderAttack(n.id);
    const neighbors: DiplomacyNationState[] = [];
    for (let i = 0; i < allNations.length; i++) {
      const x = allNations[i];
      if (x && x.alive && x.id !== n.id && this.cb.isNeighbor(n.id, x.id)) {
        neighbors.push(x);
      }
    }
    const coal = this.getCoalitionFor(n.id);
    const trace = evaluateStrategicDecision({
      nation: n,
      profile: prof,
      allNations,
      activeWars,
      isUnderAttack,
      neighbors,
      totalLandPixels: Math.max(1, this.cb.getTotalLandPixels()),
      threatList: this.threatLists.get(n.id) ?? new Set(),
      failedAttackers: this.failedAttackers.get(n.id) ?? new Map(),
      coalitionTargetId: coal?.targetId ?? null,
      lastConquestTime: this.lastConquestTimes.get(n.id) ?? -999,
      now,
      hasBunkerBonus: this.cb.hasBunkerBonus,
      isTruceActive: (a, b) => this.isTruceActive(a, b, now),
      isAllyWith: (a, b) => !!allNations[a]?.allies.includes(b),
      prevDecision: this.decisions.get(n.id),
      randomJitter: this.rng.range(-4, 4),
      cachedLeader,
    });
    this.decisions.set(n.id, trace);
    return trace;
  }

  private evaluateNationDiplomacy(
    n: DiplomacyNationState,
    alive: DiplomacyNationState[],
    wars: number[],
    now: number,
    allNations: DiplomacyNationState[],
    cachedLeader?: DiplomacyNationState | null
  ): void {
    const prof = this.getProfile(n.id);
    const w = getEffectiveWeights(prof);

    // Run unified 8-priority strategic decision loop and record traceable debug decision!
    const decision = this.evaluateNationDecision(n, allNations, now, cachedLeader);

    // Rule 1 & Rule 11: Near elimination -> pull ALL foreign troop deployments home to protect capital!
    if (decision.action === 'seek_peace_survival' || decision.action === 'retreat_consolidate') {
      for (const dep of this.deployments) {
        if (dep.active && dep.fromId === n.id) {
          this.withdrawDeployment(dep, allNations, now, 'near elimination — pulling troops home');
        }
      }
    }

    // Rule 5 (3+ fronts) & Rule 2 (ceasefire_pivot): Seek peace on another front —
    // EXCEPT never beg peace from a vastly weaker enemy you can crush effortlessly!
    if (
      (decision.action === 'seek_peace_multi_front' || decision.action === 'ceasefire_pivot') &&
      decision.targetId !== null
    ) {
      const targetFoe = alive.find((x) => x.id === decision.targetId);
      const triviallyStronger =
        !!targetFoe &&
        n.troops >= targetFoe.troops * 1.45 &&
        this.cb.isUnderAttack(n.id) &&
        wars.length <= 1;
      if (targetFoe && !triviallyStronger && n.troops < targetFoe.troops * 2.2 && !this.isTruceActive(n.id, targetFoe.id, now)) {
        const relT = this.getRelation(n.id, targetFoe.id);
        if (now - relT.lastProposalTime > 12) {
          relT.lastProposalTime = now;
          const label =
            decision.action === 'seek_peace_multi_front'
              ? `${n.name} is fighting ${decision.frontCount} fronts and urgently offers peace to ${targetFoe.name}!`
              : `${n.name} offers a ceasefire to ${targetFoe.name} to pivot to a greater threat!`;
          if (targetFoe.isPlayer) {
            this.sendPlayerProposal({ kind: 'peace_offer', fromId: n.id, toId: targetFoe.id, message: label }, now);
          } else {
            const fp = this.getProfile(targetFoe.id);
            const fw = getEffectiveWeights(fp);
            const collapsing = n.troops < targetFoe.troops * 0.28;
            if (!collapsing && (fw.peaceDrive > 0.35 || fp.traits.warFatigue > 30 || this.cb.getActiveWarsWith(targetFoe.id).length >= 2)) {
              this.truces.set(pairKey(n.id, targetFoe.id), now + 100);
              this.cb.setPeaceTruce?.(n.id, targetFoe.id, 100);
              this.cb.cancelHostilities?.(n.id, targetFoe.id);
              this.emitEvent('peace_accepted', n.id, [targetFoe.id], now, decision.action, 'accepted', '100s ceasefire', `${n.name} secured peace with ${targetFoe.name}.`, 'success');
            } else {
              this.emitEvent('peace_proposed', n.id, [targetFoe.id], now, decision.action, 'offered', label, label, 'info');
            }
          }
        }
      }
    }

    // PRIORITY 0: DESPERATE SURVIVAL STRATEGY!
    // When facing eventual defeat (under attack & severely outnumbered or depleted),
    // rigorously offer peace to the attacker AND urgently appeal to neighbors for aid/alliance!
    const underAtk = this.cb.isUnderAttack(n.id);
    if (underAtk && wars.length > 0) {
      const attackers = wars
        .map((id) => alive.find((x) => x.id === id))
        .filter((x): x is DiplomacyNationState => Boolean(x))
        .sort((a, b) => this.effectivePower(b) - this.effectivePower(a));
      const strongestFoe = attackers[0];
      const doomed =
        !!strongestFoe &&
        (n.troops < strongestFoe.troops * 0.55 || n.troops < n.troopCap * 0.28 || n.pixels < strongestFoe.pixels * 0.35);

      if (doomed && strongestFoe) {
        // (a) Rigorously seek peace / ceasefire with the attacker!
        const relF = this.getRelation(n.id, strongestFoe.id);
        if (!this.isTruceActive(n.id, strongestFoe.id, now) && now - relF.lastProposalTime > 16) {
          relF.lastProposalTime = now;
          if (strongestFoe.isPlayer) {
            this.sendPlayerProposal({
              kind: 'peace_offer',
              fromId: n.id,
              toId: strongestFoe.id,
              message: `${n.name} is facing defeat and urgently offers peace for a 120s truce!`,
            }, now);
          } else {
            const fp = this.getProfile(strongestFoe.id);
            const fw = getEffectiveWeights(fp);
            const attackerFinishingSafe = strongestFoe.troops > n.troops * 2.8 && this.cb.getActiveWarsWith(strongestFoe.id).length === 1;
            const advDecision = this.advancedPolicy?.evaluatePeace
              ? this.advancedPolicy.evaluatePeace({
                  offerer: n,
                  target: strongestFoe,
                  peaceBreaks: this.peaceBetrayalCount.get(this.relKey(strongestFoe.id, n.id)) || 0,
                  targetActiveWars: this.cb.getActiveWarsWith(strongestFoe.id).length,
                  offererActiveWars: wars.length,
                  isUnderAttack: this.cb.isUnderAttack(strongestFoe.id),
                })
              : null;
            const acceptDesperatePeace = advDecision
              ? advDecision.accept
              : !attackerFinishingSafe && (fw.peaceDrive > 0.5 || fp.traits.warFatigue > 52 || this.cb.getActiveWarsWith(strongestFoe.id).length >= 2);
            // Rule 8: Reject peace from a collapsing enemy if finishing it is safe!
            if (acceptDesperatePeace) {
              this.truces.set(pairKey(n.id, strongestFoe.id), now + 110);
              this.cb.setPeaceTruce?.(n.id, strongestFoe.id, 110);
              this.cb.cancelHostilities?.(n.id, strongestFoe.id);
              this.emitEvent('peace_accepted', n.id, [strongestFoe.id], now, 'desperate peace plea', 'accepted', '110s ceasefire', `${n.name} pleaded for peace and ${strongestFoe.name} accepted a truce.`, 'success');
              return;
            } else {
              this.emitEvent('peace_rejected', n.id, [strongestFoe.id], now, 'desperate peace plea', 'rejected', 'War continues', `${strongestFoe.name} rejected ${n.name}'s desperate peace offer!`, 'danger');
            }
          }
        }

        // (b) Urgently ask unallied neighbors (excluding recent betrayers!) for defensive alliance / intervention!
        const neighbors = alive.filter(
          (x) =>
            x.id !== n.id &&
            x.id !== strongestFoe.id &&
            !n.allies.includes(x.id) &&
            !x.allies.includes(strongestFoe.id) &&
            this.cb.isNeighbor(n.id, x.id) &&
            this.getRelation(n.id, x.id).betrayalMemory.length === 0 &&
            this.getRelation(x.id, n.id).betrayalMemory.length === 0 &&
            this.getRelation(n.id, x.id).allianceAcceptPenalty < 25
        );
        neighbors.sort((a, b) => this.effectivePower(b) - this.effectivePower(a));
        for (const nb of neighbors.slice(0, 2)) {
          const relN = this.getRelation(n.id, nb.id);
          if (now - relN.lastProposalTime < 18) continue;
          relN.lastProposalTime = now;
          if (nb.isPlayer) {
            this.sendPlayerProposal({
              kind: 'defensive_alliance',
              fromId: n.id,
              toId: nb.id,
              message: `${n.name} begs for your defensive alliance against ${strongestFoe.name}!`,
            }, now);
            return;
          }
          const evalRes = this.evaluateAllianceOffer(n, nb, alive, 'defensive_alliance', now);
          if (evalRes.accept) {
            this.signTreaty('defensive_alliance', n, nb, now);
            if (!this.cb.onlyPlayerCanSendTroops) {
              const aidAmt = this.computeSafeTroopContribution(nb, n, 'moderate');
              if (aidAmt >= 500) {
                this.deployTroops(nb, n, aidAmt, 'moderate', 'capital_defense', now, alive);
              }
              this.emitEvent('troops_deployed', nb.id, [n.id], now, 'answered desperate plea', 'intervened', `${nb.name} rushed to aid ${n.name}`, `${nb.name} rallied to save ${n.name} from ${strongestFoe.name}!`, 'gold');
            }
            return;
          }
        }
      }
    }

    // PRIORITY 1–2: Urgent capital/homeland defense -> request troops from allies!
    if (underAtk && n.troops < n.troopCap * 0.5) {
      for (const aid of n.allies) {
        const ally = alive.find((x) => x.id === aid);
        if (!ally) continue;
        if (this.cb.onlyPlayerCanSendTroops && !ally.isPlayer) continue;
        const rel = this.getRelation(n.id, ally.id);
        if (now - rel.lastTroopRequestTime < REQUEST_COOLDOWN) continue;
        rel.lastTroopRequestTime = now;
        const tier: AssistanceTier = n.troops < n.troopCap * 0.25 ? 'emergency' : 'moderate';
        const purpose: TroopDeployment['purpose'] = n.troops < n.troopCap * 0.25 ? 'capital_defense' : 'defense';

        if (ally.isPlayer) {
          const sug = Math.max(1000, Math.floor(ally.troops * 0.16));
          this.sendPlayerProposal({
            kind: 'troop_request',
            fromId: n.id,
            toId: ally.id,
            tier,
            troopAmount: sug,
            message: `${n.name} urgently requests ${Math.round(sug / 1000)}K reinforcements against invasion!`,
          }, now);
          return;
        }
        this.evaluateTroopRequest(n, ally, false, tier, purpose, alive, now);
        return;
      }
    }

    // PRIORITY 3: Voluntary troop assistance to struggling ally
    if (!this.cb.onlyPlayerCanSendTroops) {
      for (const aid of n.allies) {
        const ally = alive.find((x) => x.id === aid);
        if (!ally || !this.cb.isUnderAttack(ally.id)) continue;
        if (this.deployments.some((d) => d.active && d.fromId === n.id && d.toId === ally.id)) continue;
        if (w.troopAidDrive > 0.5 && this.rng.next() < w.troopAidDrive * 0.35) {
          const amt = this.computeSafeTroopContribution(n, ally, 'limited');
          if (amt >= 500) {
            this.deployTroops(n, ally, amt, 'limited', 'defense', now, alive);
            return;
          }
        }
      }
    }

    // PRIORITY 4: Dominant ally / Hegemon troop demand
    if (w.demandDrive > 0.62 && n.allies.length > 0 && wars.length > 0) {
      const weaker = n.allies
        .map((id) => alive.find((x) => x.id === id))
        .find((a) => a && (!this.cb.onlyPlayerCanSendTroops || a.isPlayer) && this.effectivePower(n) > this.effectivePower(a) * 1.45);
      if (weaker) {
        const rel = this.getRelation(n.id, weaker.id);
        if (now - rel.lastTroopRequestTime > REQUEST_COOLDOWN * 1.5) {
          rel.lastTroopRequestTime = now;
          if (weaker.isPlayer) {
            const amt = Math.max(1200, Math.floor(weaker.troops * 0.14));
            this.sendPlayerProposal({
              kind: 'troop_demand',
              fromId: n.id,
              toId: weaker.id,
              tier: 'limited',
              troopAmount: amt,
              message: `${n.name} demands ${Math.round(amt / 1000)}K troops under your alliance!`,
            }, now);
            return;
          }
          this.evaluateTroopRequest(n, weaker, true, 'limited', 'offensive', alive, now);
          return;
        }
      }
    }

    // PRIORITY 5: Peace negotiation when fatigued, outnumbered, or peacekeeper
    // Never offer peace to a much weaker enemy we can easily crush and eliminate!
    if (wars.length > 0 && (prof.traits.warFatigue > 42 || n.troops < n.troopCap * 0.3 || w.peaceDrive > 0.72)) {
      const foeId = wars[0];
      const foe = alive.find((x) => x.id === foeId);
      const canEasilyCrush = !!foe && n.troops >= foe.troops * 1.4 && wars.length <= 1;
      if (foe && !canEasilyCrush && !this.isTruceActive(n.id, foe.id, now)) {
        const rel = this.getRelation(n.id, foe.id);
        if (now - rel.lastProposalTime > PROPOSAL_COOLDOWN) {
          rel.lastProposalTime = now;
          if (foe.isPlayer) {
            this.sendPlayerProposal({
              kind: 'peace_offer',
              fromId: n.id,
              toId: foe.id,
              message: `${n.name} offers a ceasefire and 2-minute truce.`,
            }, now);
            return;
          }
          const fp = this.getProfile(foe.id);
          const fw = getEffectiveWeights(fp);
          const advDecision = this.advancedPolicy?.evaluatePeace
            ? this.advancedPolicy.evaluatePeace({
                offerer: n,
                target: foe,
                peaceBreaks: this.peaceBetrayalCount.get(this.relKey(foe.id, n.id)) || 0,
                targetActiveWars: this.cb.getActiveWarsWith(foe.id).length,
                offererActiveWars: wars.length,
                isUnderAttack: this.cb.isUnderAttack(foe.id),
              })
            : null;
          const acceptFatiguePeace = advDecision
            ? advDecision.accept
            : fw.peaceDrive > 0.48 || fp.traits.warFatigue > 48 || this.effectivePower(n) > this.effectivePower(foe) * 0.9;
          if (acceptFatiguePeace) {
            this.truces.set(pairKey(n.id, foe.id), now + 110);
            this.cb.setPeaceTruce?.(n.id, foe.id, 110);
            this.cb.cancelHostilities?.(n.id, foe.id);
            this.emitEvent('peace_accepted', n.id, [foe.id], now, 'mutual war fatigue', 'accepted', '110s ceasefire', `${n.name} and ${foe.name} signed a ceasefire.`, 'success');
            return;
          }
        }
      }
    }

    // PRIORITY 6: Reassess existing alliances (break / switch allegiance!)
    // Disabled in Classic Mode where only the human player may break or betray an alliance.
    if (!this.cb.onlyPlayerCanBreakAlliance) {
      for (const aid of [...n.allies]) {
        const ally = alive.find((x) => x.id === aid);
        if (!ally) continue;
        const rel = this.getRelation(n.id, ally.id);

        const breakTriggers =
          rel.assistanceRefused >= 3 ||
          rel.betrayalCount > 0 ||
          (w.betrayalThreshold < 0.42 && this.effectivePower(ally) < this.effectivePower(n) * 0.42 && this.cb.isUnderAttack(ally.id)) ||
          (rel.hostility > 58);

        if (breakTriggers && prof.primary !== 'honour_bound' && prof.primary !== 'naive_peacekeeper') {
          // Check if opportunistic survivor / manipulator wants to switch allegiance to stronger rival
          const rival = alive.find(
            (x) =>
              x.id !== n.id &&
              x.id !== ally.id &&
              !n.allies.includes(x.id) &&
              this.effectivePower(x) > this.effectivePower(ally) * 1.4
          );
          if (rival && prof.traits.opportunism > 68 && this.rng.next() < 0.45) {
            if (this.switchAllegiance(n, ally, rival, alive, now, 'better strategic opportunity')) return;
          } else {
            this.breakAlliance(n, ally, alive, now, rel.assistanceRefused >= 3 ? 'repeated refusals of aid' : rel.betrayalCount > 0 ? 'betrayal' : 'strategic divergence');
            return;
          }
        } else if (
          now - prof.lastRandomEventTime > RANDOM_EVENT_COOLDOWN &&
          prof.primary !== 'honour_bound' &&
          this.rollRandom(this.randomness.unexpectedAllianceTermination, false)
        ) {
          prof.lastRandomEventTime = now;
          this.breakAlliance(n, ally, alive, now, 'unexpected policy shift', true);
          return;
        }
      }
    }

    // PRIORITY 7: Intelligent Peacekeeper mediation between two fighting neighbors
    if (prof.primary === 'intelligent_peacekeeper' && this.rng.next() < 0.25) {
      for (const a of alive) {
        if (a.id === n.id || a.isPlayer) continue;
        const aWars = this.cb.getActiveWarsWith(a.id);
        if (aWars.length === 0) continue;
        const b = alive.find((x) => x.id === aWars[0] && !x.isPlayer);
        if (!b) continue;
        if (this.rng.next() < 0.45) {
          this.truces.set(pairKey(a.id, b.id), now + 90);
          this.cb.setPeaceTruce?.(a.id, b.id, 90);
          this.cb.cancelHostilities?.(a.id, b.id);
          this.emitEvent('mediation_attempted', n.id, [a.id, b.id], now, 'peacekeeping', 'succeeded', '90s truce brokered', `${n.name} mediated a ceasefire between ${a.name} and ${b.name}.`, 'success');
          return;
        }
      }
    }

    // PRIORITY 8: Proactive diplomatic warnings against aggressive expanding neighbors
    const dangerousNeighbor = alive.find(
      (x) =>
        x.id !== n.id &&
        !n.allies.includes(x.id) &&
        this.cb.isNeighbor(n.id, x.id) &&
        this.predictThreatLevel(n, x) > 68
    );
    if (dangerousNeighbor && w.neutralityDrive < 0.7 && prof.primary !== 'naive_peacekeeper') {
      const rel = this.getRelation(n.id, dangerousNeighbor.id);
      if (now - rel.lastWarningTime > WARNING_COOLDOWN && this.rng.next() < 0.35) {
        rel.lastWarningTime = now;
        rel.hostility = clamp(rel.hostility + 8);
        this.pushMemory(rel, { timestamp: now, kind: 'warning', impact: -6, summary: `Warned ${dangerousNeighbor.name} over expansion.` });
        this.emitEvent('warning_issued', n.id, [dangerousNeighbor.id], now, 'border threat', 'warned', 'Diplomatic tensions rose', `${n.name} issued a diplomatic warning to ${dangerousNeighbor.name}.`, 'info');
      }
    }

    // PRIORITY 9: Offer alliances / NAPs / protectorates proactively!
    if (n.allies.length >= 3 || w.allianceSeek < 0.25) return;
    if (this.rng.next() > w.allianceSeek * 0.42) return;

    const candidates = alive.filter(
      (x) =>
        x.id !== n.id &&
        !n.allies.includes(x.id) &&
        !this.cb.getActiveWarsWith(n.id).includes(x.id) &&
        !(this.getRelation(n.id, x.id).hostility > 35 && n.troops >= x.troops * 1.45) &&
        now - this.getRelation(n.id, x.id).lastProposalTime > PROPOSAL_COOLDOWN
    );
    if (candidates.length === 0) return;

    // Prefer nearby or strong partners
    candidates.sort((a, b) => {
      const ra = this.getRelation(n.id, a.id);
      const rb = this.getRelation(n.id, b.id);
      const sa = ra.trust + ra.friendliness + (this.cb.isNeighbor(n.id, a.id) ? 20 : 0);
      const sb = rb.trust + rb.friendliness + (this.cb.isNeighbor(n.id, b.id) ? 20 : 0);
      return sb - sa;
    });

    const target = candidates[0];
    const rel = this.getRelation(n.id, target.id);
    rel.lastProposalTime = now;

    const kind: TreatyType =
      w.offensiveBias > 0.78 && this.rng.next() < 0.45
        ? 'offensive_alliance'
        : w.peaceDrive > 0.72 && this.rng.next() < 0.55
        ? 'nap'
        : this.effectivePower(target) > this.effectivePower(n) * 2.1 && prof.primary === 'opportunistic_survivor'
        ? 'protectorate'
        : 'defensive_alliance';

    if (target.isPlayer) {
      this.sendPlayerProposal({
        kind: kind as ProposalKind,
        fromId: n.id,
        toId: target.id,
        message: `${n.name} (${DOCTRINES[prof.primary].shortName}) proposes a ${kind.replace('_', ' ')}.`,
      }, now);
      return;
    }

    const res = this.evaluateAllianceOffer(n, target, alive, kind, now);
    if (res.accept) {
      this.signTreaty(kind, n, target, now, {
        durationSec: kind === 'nap' ? 140 : undefined,
        leaderId: kind === 'protectorate' ? target.id : undefined,
      });
    } else {
      rel.trust = clamp(rel.trust - 2);
      this.pushMemory(rel, { timestamp: now, kind: 'proposal_rejected', impact: -4, summary: `${target.name} rejected ${kind} (${res.reason}).` });
    }
  }

  /**
   * Used by military target selection AI in BlitzSimulation!
   * Determines whether nation `a` is willing to attack nation `b` given its doctrine & treaties.
   */
  public getAttackScoreModifier(
    attacker: DiplomacyNationState,
    defender: DiplomacyNationState,
    nations: DiplomacyNationState[],
    now: number
  ): number {
    if (attacker.allies.includes(defender.id)) return -1e9;
    if (this.isTruceActive(attacker.id, defender.id, now)) return -1e9;

    const ap = this.getProfile(attacker.id);
    const aw = getEffectiveWeights(ap);
    const rel = this.getRelation(attacker.id, defender.id);
    const defWars = this.cb.getActiveWarsWith(defender.id);
    const atkWars = this.cb.getActiveWarsWith(attacker.id);
    const isRetaliating = atkWars.includes(defender.id);
    const ratio = attacker.troops / Math.max(80, defender.troops);

    // ALWAYS retaliate and fight back vigorously if defender attacked us!
    if (isRetaliating) {
      return 55 + Math.min(40, (ratio - 0.6) * 24);
    }

    // Honour-bound & naive peacekeepers strongly respect peace unless overwhelmingly provoked
    if (ap.primary === 'naive_peacekeeper') return -65;
    if (ap.primary === 'isolationist') return ratio > 3.5 ? 10 : -45;
    if (ap.primary === 'honour_bound' && rel.hostility < 35 && ratio < 2.8) return -28;

    let mod = (aw.offensiveBias - 0.42) * 52;
    mod += (rel.hostility - 20) * 0.45;

    // Decisive crush bonus: smart nations NEVER leave a massively weaker rival alive next door!
    if (ratio >= 2.2) {
      mod += Math.min(68, 28 + (ratio - 2.0) * 14);
    } else if (ratio >= 1.45) {
      mod += 18;
    }

    if (defWars.length > 0) {
      // Opportunistic manipulator & Sun Tzu LOVE striking distracted/exhausted foes!
      mod += aw.indirectPref * 48;
    }
    if (ap.primary === 'napoleon' && ratio > 1.1) {
      mod += 32;
    }
    if (ap.primary === 'opportunistic_manipulator' || ap.primary === 'machiavellian') {
      // Only wait for neighbors to fight if defender isn't already an easy crush!
      if (defWars.length === 0 && ratio < 1.55) {
        mod -= 24;
      } else if (ratio >= 1.55) {
        mod += 28;
      }
    }
    if (ap.primary === 'hegemonic_superpower') {
      const share = defender.pixels / Math.max(1, this.cb.getTotalLandPixels());
      if (share > 0.1) mod += 25; // contain rising competitor!
    }
    if (ap.traits.warFatigue > 68 && ratio < 2.2) mod -= 28;
    // Slight caution when defender has many allies (unless vastly weaker)
    const defAllies = defender.allies.filter((id) => nations[id]?.alive).length;
    if (ap.primary !== 'napoleon' && ratio < 2.5) mod -= defAllies * 10;

    return mod;
  }
}
