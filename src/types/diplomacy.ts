/**
 * Core types for the Advanced National Strategic Doctrine, Geopolitical Personality,
 * and Autonomous Bilateral Diplomacy & Military Cooperation AI System.
 */

export type DoctrineId =
  | 'opportunistic_manipulator'
  | 'intelligent_peacekeeper'
  | 'naive_peacekeeper'
  | 'intelligent_aggressor'
  | 'sun_tzu'
  | 'clausewitz'
  | 'machiavellian'
  | 'napoleon'
  | 'defensive_fortress'
  | 'hegemonic_superpower'
  | 'isolationist'
  | 'opportunistic_survivor'
  | 'honour_bound'
  | 'revolutionary_expansionist';

export type StrategicAmbition =
  | 'survival'
  | 'regional_stability'
  | 'border_security'
  | 'territorial_expansion'
  | 'regional_hegemony'
  | 'balance_of_power'
  | 'diplomatic_influence'
  | 'economic_dominance';

export interface PersonalityTraits {
  aggression: number;             // 0..100
  ambition: number;               // 0..100
  loyalty: number;                // 0..100
  opportunism: number;            // 0..100
  fearSensitivity: number;        // 0..100
  militaryConfidence: number;     // 0..100
  riskTolerance: number;          // 0..100
  warFatigue: number;             // 0..100 (dynamic!)
  diplomaticInfluence: number;    // 0..100 (derived + dynamic)
  independencePreference: number; // 0..100
  peacePreference: number;        // 0..100
}

export interface DoctrineDecisionWeights {
  allianceSeek: number;
  allianceAccept: number;
  defensiveBias: number;
  offensiveBias: number;
  betrayalThreshold: number;   // higher = harder to betray
  manipulationDrive: number;   // drive to let neighbors fight & exploit
  indirectPref: number;        // wait for distracted/weakened targets
  peaceDrive: number;          // willingness to seek/accept peace
  trustBaseline: number;       // initial trust attitude (0..100)
  naiveTrustBias: number;      // over-trusts unreliable partners
  reputationValue: number;     // cares about diplomatic credibility
  demandDrive: number;         // likelihood to demand troops from weaker allies
  troopAidDrive: number;       // willingness to send voluntary reinforcements
  coalitionDrive: number;      // anti-hegemon coalition drive
  neutralityDrive: number;     // avoids foreign entanglements
  shortTermFocus: number;      // 0..1 (1 = short-term, 0 = long-term)
}

export interface DoctrineDefinition {
  id: DoctrineId;
  name: string;
  shortName: string;
  philosophy: string;
  color: string;
  warfareStyle: string;
  diplomacyStyle: string;
  weight: number; // distribution weight matching reference bar chart
  baseTraits: Omit<PersonalityTraits, 'warFatigue' | 'diplomaticInfluence'>;
  weights: DoctrineDecisionWeights;
  compatibleSecondaries: DoctrineId[];
}

export interface NationDoctrineProfile {
  primary: DoctrineId;
  secondary: DoctrineId | null;
  ambition: StrategicAmbition;
  traits: PersonalityTraits;
  reputation: number; // 0..100 (global reliability score)
  warDurationSec: number;
  totalLosses: number;
  betrayalsCommitted: number;
  betrayalsSuffered: number;
  treatiesHonoured: number;
  treatiesBroken: number;
  assistanceSentCount: number;
  assistanceRefusedCount: number;
  lastReassessmentTime: number;
  lastAllegianceSwitchTime: number;
  lastRandomEventTime: number;
  evolutionNotes: string[];
  strategicPriorities: {
    targetRivalId: number | null;
    protectTargetId: number | null;
    avoidWarUntil: number;
    focusDefense: boolean;
  };
}

export type TreatyType =
  | 'defensive_alliance'
  | 'offensive_alliance'
  | 'nap'
  | 'neutrality'
  | 'military_access'
  | 'temp_cooperation'
  | 'protectorate';

export type DiplomaticStatus =
  | 'war'
  | 'hostile'
  | 'tense'
  | 'neutral'
  | 'cordial'
  | 'friendly'
  | 'allied'
  | 'protectorate';

export interface DiplomaticMemoryEntry {
  timestamp: number;
  kind:
    | 'cooperation'
    | 'conflict'
    | 'assistance_sent'
    | 'assistance_refused'
    | 'betrayal'
    | 'treaty_honoured'
    | 'treaty_broken'
    | 'ultimatum'
    | 'warning'
    | 'demand_refused'
    | 'reconciliation'
    | 'proposal_rejected'
    | 'allegiance_switch'
    | 'peace_signed'
    | 'peace_withdrawn';
  impact: number; // negative = harmful, positive = helpful
  summary: string;
}

export interface BilateralRelation {
  fromId: number;
  toId: number;
  trust: number;                  // 0..100
  friendliness: number;           // 0..100
  hostility: number;              // 0..100
  fear: number;                   // 0..100
  respect: number;                // 0..100
  historicalCooperation: number;  // count
  historicalConflicts: number;    // count
  assistanceGiven: number;        // total troop count or count
  assistanceRefused: number;      // times refused
  demandsRefused: number;         // times refused demands
  demandsMadeWithoutRecip: number;
  betrayalCount: number;
  territorialDispute: number;     // 0..100
  cooperationWillingness: number; // 0..100 (separate military cooperation willingness!)
  allianceAcceptPenalty: number;  // 0..80 (separate long-term alliance acceptance penalty!)
  betrayalMemory: BetrayalMemoryRecord[];
  status: DiplomaticStatus;
  lastInteractionTime: number;
  lastProposalTime: number;
  lastTroopRequestTime: number;
  lastWarningTime: number;
  treatyHistory: TreatyType[];
  recentEvents: DiplomaticMemoryEntry[];
}

export type TerminationType =
  | 'peaceful_withdrawal'
  | 'negotiated_dissolution'
  | 'strategic_withdrawal'
  | 'opportunistic_abandonment'
  | 'emergency_withdrawal'
  | 'military_abandonment'
  | 'betrayal'
  | 'treaty_violation'
  | 'coalition_defection';

export type TerminationApproach =
  | 'formal'
  | 'advance_notice'
  | 'mutual_dissolution'
  | 'emergency'
  | 'renegotiate_nap'
  | 'compensated'
  | 'immediate';

export interface BetrayalMemoryRecord {
  id: number;
  timestamp: number;
  perpetratorId: number;
  victimId: number;
  terminationType: TerminationType;
  approach: TerminationApproach;
  severity: number; // 0..100
  reason: string;
  allyWasUnderInvasion: boolean;
  allyWasLosing: boolean;
  receivedPriorAid: boolean;
  defendedBefore: boolean;
  forgivenessProgress: number; // 0..100
}

export interface PendingExitNotice {
  id: number;
  fromId: number;
  toId: number;
  noticeGivenAt: number;
  effectiveAt: number;
  reason: string;
}

export interface TerminationOutcome {
  accepted: boolean;
  classification: TerminationType;
  approach: TerminationApproach;
  severity: number; // 0..100
  trustDelta: number;
  hostilityDelta: number;
  respectDelta: number;
  reputationDelta: number;
  cooperationDelta: number;
  alliancePenaltyDelta: number;
  reactionKind: 'hostile' | 'protest' | 'warning' | 'cautious' | 'neutral' | 'nap_offer' | 'retaliate' | 'rival_coalition';
  summary: string;
  dominoEvents: string[];
  approvingNations: number[];
  disapprovingNations: number[];
  goldPaid: number;
  compensationDemanded?: number;
}

export interface Treaty {
  id: number;
  type: TreatyType;
  nationA: number;
  nationB: number;
  leaderId?: number; // for protectorate (protector)
  targetEnemyId?: number; // for offensive_alliance / temp_cooperation
  createdAt: number;
  expiresAt: number | null; // null = indefinite
  active: boolean;
}

export type CoalitionPurpose = 'military' | 'economic' | 'anti_target';
export type CoalitionPosture = 'defensive' | 'offensive' | 'balanced';
export type CoalitionContributionRule = 'voluntary' | 'mandatory';

export interface Coalition {
  id: number;
  name: string;
  targetId: number; // primary enemy / hegemon (-1 for general economic/military pacts)
  leaderId: number;
  memberIds: number[];
  createdAt: number;
  cohesion: number; // 0..100
  leadershipDispute: boolean;
  active: boolean;
  purpose: CoalitionPurpose;
  posture: CoalitionPosture;
  contributionRule: CoalitionContributionRule;
  mandatoryTroopPct?: number; // e.g. 10%
  mandatoryGoldAmt?: number; // e.g. 40_000
  treasuryGold?: number;
  totalTroopsPooled?: number;
}

export type AssistanceTier = 'minimal' | 'limited' | 'moderate' | 'major' | 'emergency';

export interface TroopDeployment {
  id: number;
  fromId: number;
  toId: number;
  amount: number;
  tier: AssistanceTier;
  purpose: 'defense' | 'capital_defense' | 'offensive' | 'coalition' | 'deterrence';
  deployedAt: number;
  expiresAt: number;
  active: boolean;
}

export type ProposalKind =
  | 'defensive_alliance'
  | 'offensive_alliance'
  | 'alliance_renewal'
  | 'nap'
  | 'neutrality'
  | 'military_access'
  | 'protectorate'
  | 'coalition_invite'
  | 'troop_request'
  | 'troop_demand'
  | 'peace_offer'
  | 'ultimatum'
  | 'mediation'
  | 'reconciliation';

export interface DiplomaticProposal {
  id: number;
  kind: ProposalKind;
  fromId: number;
  toId: number;
  createdAt: number;
  expiresAt: number;
  message: string;
  tier?: AssistanceTier;
  troopAmount?: number;
  coalitionId?: number;
  targetEnemyId?: number;
  ultimatumDemand?: 'stop_war' | 'end_alliance' | 'sign_nap' | 'send_troops';
  status: 'pending' | 'accepted' | 'rejected' | 'delayed' | 'expired';
  toastRemaining?: number; // 5s on-screen quick action countdown before filing into Notifications tab
  filedInInbox?: boolean;
}

export interface AidTransferToast {
  id: number;
  kind: 'troops_received' | 'troops_sent' | 'gold_received' | 'gold_sent';
  fromId: number;
  toId: number;
  amount: number;
  purpose: string;
  timestamp: number;
  timer: number; // auto-dismisses on-screen after ~5.5s (remains logged inside Notifications -> Aid)
}

export type DiplomaticEventType =
  | 'alliance_offered'
  | 'alliance_accepted'
  | 'alliance_rejected'
  | 'alliance_renewed'
  | 'alliance_expired'
  | 'alliance_cancelled'
  | 'alliance_violated'
  | 'allegiance_changed'
  | 'assistance_requested'
  | 'assistance_offered'
  | 'troop_demand_issued'
  | 'troop_request_accepted'
  | 'troop_request_refused'
  | 'troops_deployed'
  | 'troops_withdrawn'
  | 'coalition_formed'
  | 'coalition_member_departed'
  | 'coalition_dissolved'
  | 'leadership_dispute'
  | 'warning_issued'
  | 'ultimatum_issued'
  | 'peace_proposed'
  | 'peace_accepted'
  | 'peace_rejected'
  | 'peace_withdrawn'
  | 'mediation_attempted'
  | 'reconciliation_achieved'
  | 'treaty_signed'
  | 'treaty_violated'
  | 'doctrine_evolved'
  | 'alliance_notice_given'
  | 'alliance_renegotiated'
  | 'alliance_compensation_paid'
  | 'border_militarised'
  | 'economic_sanction';

export interface DiplomaticEvent {
  id: number;
  type: DiplomaticEventType;
  initiatorId: number;
  targetIds: number[];
  timestamp: number;
  context: string;
  outcome: string;
  effectSummary: string;
  message: string;
  tone: 'info' | 'gold' | 'danger' | 'success';
  unexpected?: boolean;
}

export interface DiplomacyRandomnessConfig {
  enabled: boolean;
  scale: number; // 0..2 (1 = default experimental probability bands)
  unexpectedAllianceOffer: number;      // default 0.05 (3-8%)
  unexpectedAllianceRejection: number;  // default 0.05 (3-8%)
  unexpectedVoluntaryAid: number;       // default 0.05 (3-8%)
  unexpectedRequestRefusal: number;     // default 0.05 (3-8%)
  unexpectedWithdrawal: number;         // default 0.025 (1-4%)
  unexpectedAllianceTermination: number;// default 0.02 (1-3%)
  unexpectedAllegianceSwitch: number;   // default 0.012 (0.5-2%)
  unexpectedReconciliation: number;     // default 0.035 (2-5%)
}

export const DEFAULT_RANDOMNESS_CONFIG: DiplomacyRandomnessConfig = {
  enabled: true,
  scale: 1.0,
  unexpectedAllianceOffer: 0.055,
  unexpectedAllianceRejection: 0.05,
  unexpectedVoluntaryAid: 0.05,
  unexpectedRequestRefusal: 0.05,
  unexpectedWithdrawal: 0.025,
  unexpectedAllianceTermination: 0.02,
  unexpectedAllegianceSwitch: 0.012,
  unexpectedReconciliation: 0.035,
};
