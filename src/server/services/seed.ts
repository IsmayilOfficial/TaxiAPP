import bcrypt from 'bcryptjs';
import { count } from 'drizzle-orm';
import { db } from '../../db/index.ts';
import {
  bookings,
  driverProfiles,
  emergencyContacts,
  notifications,
  payments,
  promotions,
  ratings,
  savedLocations,
  transactions,
  users,
  vehicles,
} from '../../db/schema.ts';

let seedPromise: Promise<void> | null = null;

export async function ensureSeeded(): Promise<void> {
  if (seedPromise) return seedPromise;
  seedPromise = runSeed().catch((err) => {
    seedPromise = null;
    throw err;
  });
  return seedPromise;
}

async function runSeed(): Promise<void> {
  const [{ total }] = await db.select({ total: count() }).from(users);
  if (Number(total) > 0) return;

  const passwordHash = bcrypt.hashSync('somePassword', 10);

  // 1. Seed Demo Customer
  const [customer] = await db
    .insert(users)
    .values({
      email: 'customer@bar.com',
      passwordHash,
      fullName: 'Elena Kask',
      mobileNumber: '+372 555 0100',
      avatarUrl: '/images/driver_avatar_portrait_1797065439892.jpg',
      roleId: 1,
      role: 'customer',
      walletBalance: 85.0,
    })
    .returning();

  // 2. Seed Drivers + Profiles + Vehicles across all 5 categories
  const driverSeeds = [
    {
      email: 'driver1@bar.com',
      fullName: 'Marcus Tamm',
      mobileNumber: '+372 555 0201',
      lat: 58.378,
      lng: 26.729,
      status: 'Available',
      verification: 'verified',
      rating: 4.92,
      ratingCount: 124,
      acceptanceRate: 98.0,
      totalRides: 412,
      license: 'EST-DRV-8841',
      vehicle: {
        make: 'Polestar',
        model: '2 Long Range',
        year: 2024,
        color: 'Magnesium Silver',
        plateNumber: '482 EVX',
        category: 'Economy',
        capacity: 4,
      },
    },
    {
      email: 'driver2@bar.com',
      fullName: 'Laura Sepp',
      mobileNumber: '+372 555 0202',
      lat: 58.3812,
      lng: 26.7348,
      status: 'Available',
      verification: 'verified',
      rating: 4.88,
      ratingCount: 89,
      acceptanceRate: 96.5,
      totalRides: 268,
      license: 'EST-DRV-9104',
      vehicle: {
        make: 'Tesla',
        model: 'Model 3 Highland',
        year: 2024,
        color: 'Stealth Grey',
        plateNumber: '719 TSL',
        category: 'Comfort',
        capacity: 4,
      },
    },
    {
      email: 'driver3@bar.com',
      fullName: 'Kristjan Ilves',
      mobileNumber: '+372 555 0203',
      lat: 58.3745,
      lng: 26.7215,
      status: 'Available',
      verification: 'verified',
      rating: 4.95,
      ratingCount: 162,
      acceptanceRate: 99.1,
      totalRides: 530,
      license: 'EST-DRV-7732',
      vehicle: {
        make: 'BMW',
        model: 'i5 eDrive40',
        year: 2025,
        color: 'Sapphire Black',
        plateNumber: '105 BMW',
        category: 'Business',
        capacity: 4,
      },
    },
    {
      email: 'driver4@bar.com',
      fullName: 'Andres Mägi',
      mobileNumber: '+372 555 0204',
      lat: 58.3845,
      lng: 26.741,
      status: 'Available',
      verification: 'verified',
      rating: 4.97,
      ratingCount: 74,
      acceptanceRate: 97.4,
      totalRides: 195,
      license: 'EST-DRV-6509',
      vehicle: {
        make: 'Mercedes-Benz',
        model: 'EQE 350+',
        year: 2025,
        color: 'Obsidian Black',
        plateNumber: '009 EQS',
        category: 'Premium',
        capacity: 4,
      },
    },
    {
      email: 'driver5@bar.com',
      fullName: 'Sofia Saar',
      mobileNumber: '+372 555 0205',
      lat: 58.3798,
      lng: 26.7188,
      status: 'Available',
      verification: 'pending',
      rating: 4.82,
      ratingCount: 31,
      acceptanceRate: 94.0,
      totalRides: 87,
      license: 'EST-DRV-5420',
      vehicle: {
        make: 'Mercedes-Benz',
        model: 'EQV 300',
        year: 2024,
        color: 'Graphite Metallic',
        plateNumber: '842 VAN',
        category: 'XL',
        capacity: 6,
      },
    },
  ];

  const createdDrivers: Array<{ userId: number; vehicleId: number; fullName: string }> = [];
  for (const d of driverSeeds) {
    const [dUser] = await db
      .insert(users)
      .values({
        email: d.email,
        passwordHash,
        fullName: d.fullName,
        mobileNumber: d.mobileNumber,
        avatarUrl: '/images/driver_avatar_portrait_1797065439892.jpg',
        roleId: 2,
        role: 'driver',
        walletBalance: 145.5,
      })
      .returning();

    const [profile] = await db
      .insert(driverProfiles)
      .values({
        userId: dUser.id,
        licenseNumber: d.license,
        verificationStatus: d.verification,
        availabilityStatus: d.status,
        latitude: d.lat,
        longitude: d.lng,
        averageRating: d.rating,
        ratingCount: d.ratingCount,
        acceptanceRate: d.acceptanceRate,
        totalRides: d.totalRides,
      })
      .returning();

    const [vehicle] = await db
      .insert(vehicles)
      .values({
        driverProfileId: profile.id,
        ...d.vehicle,
      })
      .returning();

    createdDrivers.push({ userId: dUser.id, vehicleId: vehicle.id, fullName: d.fullName });
  }

  // 3. Seed Saved Locations for Demo Customer
  await db.insert(savedLocations).values([
    {
      userId: customer.id,
      label: 'Home',
      address: 'Raekoja plats 1, 51003 Tartu',
      lat: 58.3801,
      lng: 26.7221,
    },
    {
      userId: customer.id,
      label: 'Work',
      address: 'Narva mnt 18, Delta Centre, Tartu',
      lat: 58.3854,
      lng: 26.7253,
    },
    {
      userId: customer.id,
      label: 'Airport',
      address: 'Lennujaama tee 4, Ülenurme, Tartu',
      lat: 58.3075,
      lng: 26.6904,
    },
  ]);

  // 4. Seed Promotions
  await db.insert(promotions).values([
    {
      code: 'WELCOME15',
      title: '15% Off First Three Rides',
      description: 'Valid on Economy and Comfort categories across Tartu.',
      discountPercent: 15,
      maxDiscount: 8.0,
      isActive: true,
    },
    {
      code: 'BUSINESS20',
      title: '20% Off Executive Transfers',
      description: 'Priority Business & Premium fleet discount for weekday rides.',
      discountPercent: 20,
      maxDiscount: 15.0,
      isActive: true,
    },
    {
      code: 'AIRPORT10',
      title: '10% Airport Shuttle',
      description: 'Guaranteed flat discount on rides to and from Tartu Airport.',
      discountPercent: 10,
      maxDiscount: 6.0,
      isActive: true,
    },
  ]);

  // 5. Seed Historical Completed Rides + Payments + Transactions + Ratings
  const sampleTrips = [
    {
      code: 'TX-2401',
      driver: createdDrivers[0],
      category: 'Economy',
      pickup: 'Raekoja plats 1, Tartu',
      pickupLat: 58.3801,
      pickupLng: 26.7221,
      dest: 'Delta Centre, Narva mnt 18, Tartu',
      destLat: 58.3854,
      destLng: 26.7253,
      distText: '2.1 km',
      distM: 2100,
      durText: '6 mins',
      durS: 360,
      fare: 5.04,
      method: 'wallet',
      score: 5,
      comment: 'Spotless electric sedan and smooth route across the bridge.',
    },
    {
      code: 'TX-2402',
      driver: createdDrivers[1],
      category: 'Comfort',
      pickup: 'Lõunakeskus, Ringtee 75, Tartu',
      pickupLat: 58.358,
      pickupLng: 26.678,
      dest: 'Tartu Bus Station, Turu 2',
      destLat: 58.3775,
      destLng: 26.7322,
      distText: '4.6 km',
      distM: 4600,
      durText: '11 mins',
      durS: 660,
      fare: 10.43,
      method: 'card',
      score: 5,
      comment: 'Punctual pickup and quiet cabin.',
    },
    {
      code: 'TX-2403',
      driver: createdDrivers[2],
      category: 'Business',
      pickup: 'Tartu Train Station, Vaksali 6',
      pickupLat: 58.3736,
      pickupLng: 26.7068,
      dest: 'Tartu Airport, Ülenurme',
      destLat: 58.3075,
      destLng: 26.6904,
      distText: '9.4 km',
      distM: 9400,
      durText: '15 mins',
      durS: 900,
      fare: 22.83,
      method: 'wallet',
      score: 5,
      comment: 'Executive service directly to departures.',
    },
  ];

  for (const t of sampleTrips) {
    const [b] = await db
      .insert(bookings)
      .values({
        bookingCode: t.code,
        customerId: customer.id,
        driverId: t.driver.userId,
        vehicleId: t.driver.vehicleId,
        vehicleCategory: t.category,
        pickupAddress: t.pickup,
        pickupLat: t.pickupLat,
        pickupLng: t.pickupLng,
        destinationAddress: t.dest,
        destinationLat: t.destLat,
        destinationLng: t.destLng,
        distanceText: t.distText,
        distanceMeters: t.distM,
        durationText: t.durText,
        durationSeconds: t.durS,
        estimatedFare: t.fare,
        finalFare: t.fare,
        paymentMethod: t.method,
        paymentStatus: 'paid',
        status: 'COMPLETED',
      })
      .returning();

    await db.insert(payments).values({
      bookingId: b.id,
      userId: customer.id,
      amount: t.fare,
      currency: 'EUR',
      method: t.method,
      provider: 'internal',
      status: 'captured',
    });

    const commission = Number((t.fare * 0.15).toFixed(2));
    const driverPayout = Number((t.fare - commission).toFixed(2));

    await db.insert(transactions).values([
      {
        userId: customer.id,
        bookingId: b.id,
        type: 'ride_payment',
        amount: t.fare,
        platformCommission: commission,
        driverPayout,
        description: `Trip ${t.code}: ${t.pickup} → ${t.dest}`,
      },
      {
        userId: t.driver.userId,
        bookingId: b.id,
        type: 'driver_earning',
        amount: driverPayout,
        platformCommission: commission,
        driverPayout,
        description: `Driver payout for ${t.code}`,
      },
    ]);

    await db.insert(ratings).values({
      bookingId: b.id,
      customerId: customer.id,
      driverId: t.driver.userId,
      score: t.score,
      comment: t.comment,
    });
  }

  // 6. Seed Initial Notifications
  await db.insert(notifications).values([
    {
      userId: customer.id,
      title: 'Welcome to TAXIAPP Next-Gen',
      message: 'Your wallet is credited with €85.00. Apply code WELCOME15 for 15% off.',
      type: 'system',
    },
    {
      userId: createdDrivers[0].userId,
      title: 'Driver Verification Approved',
      message: 'Your Polestar 2 Long Range is active and ready for Economy & Comfort dispatches.',
      type: 'driver',
    },
  ]);

  // 7. Seed Initial Emergency Contact for Customer
  await db.insert(emergencyContacts).values([
    {
      userId: customer.id,
      name: 'Helena Tammsaar',
      phone: '+372 5551 2345',
      relationship: 'Family / Spouse',
      notifyOnSos: true,
    },
  ]);
}
