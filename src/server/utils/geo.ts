export interface VehicleCategoryInfo {
  id: 'Economy' | 'Comfort' | 'Business' | 'Premium' | 'XL';
  name: string;
  capacity: number;
  baseFare: number;
  perKm: number;
  perMin: number;
  etaOffsetMin: number;
  description: string;
}

export const VEHICLE_CATEGORIES: VehicleCategoryInfo[] = [
  {
    id: 'Economy',
    name: 'Economy',
    capacity: 4,
    baseFare: 2.5,
    perKm: 0.78,
    perMin: 0.15,
    etaOffsetMin: 2,
    description: 'Affordable everyday city rides in compact electric and hybrid sedans.',
  },
  {
    id: 'Comfort',
    name: 'Comfort',
    capacity: 4,
    baseFare: 3.4,
    perKm: 1.05,
    perMin: 0.2,
    etaOffsetMin: 3,
    description: 'Extra legroom, newer climate-controlled sedans, and top-rated drivers.',
  },
  {
    id: 'Business',
    name: 'Business',
    capacity: 4,
    baseFare: 5.0,
    perKm: 1.45,
    perMin: 0.28,
    etaOffsetMin: 4,
    description: 'Executive black-car service with quiet cabin preference for work travel.',
  },
  {
    id: 'Premium',
    name: 'Premium',
    capacity: 4,
    baseFare: 6.8,
    perKm: 1.85,
    perMin: 0.35,
    etaOffsetMin: 5,
    description: 'Flagship luxury electric sedans with white-glove chauffeur hospitality.',
  },
  {
    id: 'XL',
    name: 'XL',
    capacity: 6,
    baseFare: 4.5,
    perKm: 1.35,
    perMin: 0.25,
    etaOffsetMin: 5,
    description: 'Spacious SUVs and vans for up to 6 passengers or airport luggage.',
  },
];

export function haversineMeters(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371000;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) *
      Math.cos(toRad(lat2)) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export function parseDistanceMeters(distanceStr?: string): number {
  if (!distanceStr || typeof distanceStr !== 'string') return 2200;
  const parts = distanceStr.trim().split(/\s+/);
  const value = parseFloat(parts[0].replace(',', '.'));
  if (Number.isNaN(value)) return 2200;
  const unit = (parts[1] || 'km').toLowerCase();
  if (unit === 'm') return Math.round(value);
  return Math.round(value * 1000);
}

export function calculateServerFare(
  category: string,
  distanceMeters: number,
  durationSeconds: number,
  discountPercent = 0,
  maxDiscount = 0
): number {
  const tier = VEHICLE_CATEGORIES.find((c) => c.id === category) || VEHICLE_CATEGORIES[0];
  const km = Math.max(0.5, distanceMeters / 1000);
  const mins = Math.max(2, durationSeconds / 60);
  const raw = tier.baseFare + km * tier.perKm + mins * tier.perMin;
  if (discountPercent > 0) {
    const disc = Math.min(maxDiscount || raw, (raw * discountPercent) / 100);
    return Number(Math.max(2.0, raw - disc).toFixed(2));
  }
  return Number(raw.toFixed(2));
}

export function estimateAllCategories(distanceMeters: number, durationSeconds: number) {
  return VEHICLE_CATEGORIES.map((tier) => ({
    ...tier,
    estimatedFare: calculateServerFare(tier.id, distanceMeters, durationSeconds),
    estimatedArrivalMin: tier.etaOffsetMin,
  }));
}
