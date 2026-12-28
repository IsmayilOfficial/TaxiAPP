export const DRIVER_COMPLIMENT_BADGES = [
  {
    id: 'smooth_operator',
    label: 'Smooth Operator',
    icon: 'directions_car',
    hint: 'Gentle acceleration & braking',
  },
  {
    id: 'spotless_cabin',
    label: 'Spotless Cabin',
    icon: 'auto_awesome',
    hint: 'Fresh & immaculate interior',
  },
  {
    id: 'always_on_time',
    label: 'Always On Time',
    icon: 'schedule',
    hint: 'Prompt pickup & handoff',
  },
  {
    id: 'city_navigator',
    label: 'City Navigator',
    icon: 'explore',
    hint: 'Smart traffic-free route',
  },
  {
    id: 'great_conversation',
    label: 'Great Company',
    icon: 'forum',
    hint: 'Warm & welcoming hospitality',
  },
  {
    id: 'above_and_beyond',
    label: 'Above & Beyond',
    icon: 'workspace_premium',
    hint: 'Extra care with luggage or doors',
  },
];

export const COMPLIMENT_BADGE_MAP = DRIVER_COMPLIMENT_BADGES.reduce((acc, badge) => {
  acc[badge.id] = badge;
  return acc;
}, {});

export function getComplimentMeta(id) {
  return (
    COMPLIMENT_BADGE_MAP[id] || {
      id,
      label: String(id || '').replace(/_/g, ' '),
      icon: 'verified',
      hint: '',
    }
  );
}
