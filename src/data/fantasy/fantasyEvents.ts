/**
 * Dynamic Fantasy event templates & dragon lore roster.
 */

export interface FantasyEventTemplate {
  id: string;
  category: 'war' | 'politics' | 'dragon' | 'siege' | 'trade' | 'winter' | 'dynasty';
  tone: 'gold' | 'info' | 'danger' | 'success' | 'purple' | 'ice';
  title: string;
  body: string;
}

export const FANTASY_DRAGON_POOL = [
  { name: 'Drogon', color: '#DC2626', temperament: 'fierce' as const },
  { name: 'Rhaegal', color: '#16A34A', temperament: 'proud' as const },
  { name: 'Viserion', color: '#FDE68A', temperament: 'cunning' as const },
  { name: 'Vermithor', color: '#B45309', temperament: 'fierce' as const },
  { name: 'Silverwing', color: '#CBD5E1', temperament: 'proud' as const },
  { name: 'Dreamfyre', color: '#38BDF8', temperament: 'cunning' as const },
  { name: 'Moondancer', color: '#A3E635', temperament: 'wild' as const },
  { name: 'Cannibal', color: '#18181B', temperament: 'wild' as const },
];

export const WINTER_PHASE_LABELS: Record<number, string> = {
  0: 'Phase 0 · Signs of Winter',
  1: 'Phase 1 · Gathering of the Dead',
  2: 'Phase 2 · Fall of the Wall',
  3: 'Phase 3 · The Dead March South',
  4: 'Phase 4 · The Great War',
  5: 'Phase 5 · Final Confrontation',
  6: 'Phase 6 · Aftermath & Dawn',
};

export const FANTASY_AMBIENT_EVENTS: FantasyEventTemplate[] = [
  {
    id: 'iron_bank_boom', category: 'trade', tone: 'gold',
    title: 'Braavosi Merchant Boom',
    body: 'Silver flows through the Narrow Sea; harbor towns earn elevated trade profits.',
  },
  {
    id: 'long_harvest', category: 'dynasty', tone: 'success',
    title: 'Autumn Harvest',
    body: 'Granaries across the Reach and Riverlands overflow before the coming cold.',
  },
  {
    id: 'disputed_heir', category: 'politics', tone: 'purple',
    title: 'Rumors of Disputed Succession',
    body: 'Bannermen whisper of forged letters and rival claims across the realm.',
  },
  {
    id: 'stepstones_raid', category: 'trade', tone: 'danger',
    title: 'Stepstones Corsair Surge',
    body: 'Privateers raid merchant cogs; blockaded ports open hidden smuggling coves.',
  },
  {
    id: 'valyrian_cache', category: 'dynasty', tone: 'gold',
    title: 'Valyrian Steel Discovery',
    body: 'An ancient heirloom blade surfaces at auction, boosting noble prestige.',
  },
];
