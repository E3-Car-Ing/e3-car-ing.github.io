export const tirePositions = [
  { key: 'frontLeft', en: 'Front left', es: 'Delantera izquierda', axle: 'front' },
  { key: 'frontRight', en: 'Front right', es: 'Delantera derecha', axle: 'front' },
  { key: 'rearLeft', en: 'Rear left', es: 'Trasera izquierda', axle: 'rear' },
  { key: 'rearRight', en: 'Rear right', es: 'Trasera derecha', axle: 'rear' },
];

export const careGuidance = {
  tires: 'https://www.nhtsa.gov/vehicle-safety/tires',
  brakes: 'https://www.toyota.com/knowledge-center/car-maintenance/signs-new-brake-pads',
};

export const validPsi = value => value === null || (typeof value === 'number' && Number.isFinite(value) &&
  value >= 0 && value <= 150 && Number.isInteger(value * 10));
export const validTargetPsi = value => validPsi(value) && value !== 0;

export function latestReplacement(events, vehicleId, type) {
  const matches = events.filter(item => item?.vehicleId === vehicleId && item.type === type && item.source === 'Reported');
  if (!matches.length) return null;
  const dated = matches.filter(item => validDay(item.date)).toSorted((a, b) => {
    const byDate = b.date.localeCompare(a.date);
    if (byDate) return byDate;
    if (Number.isInteger(a.mileageKm) && Number.isInteger(b.mileageKm)) return b.mileageKm - a.mileageKm;
    return 0;
  });
  const lastDated = dated[0];
  const undatedByMileage = matches.filter(item => !item.date && Number.isInteger(item.mileageKm))
    .toSorted((a, b) => b.mileageKm - a.mileageKm);
  if (undatedByMileage.length && (!lastDated || (Number.isInteger(lastDated.mileageKm) &&
      undatedByMileage[0].mileageKm > lastDated.mileageKm))) return undatedByMileage[0];
  return lastDated || matches.at(-1);
}

function validDay(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return parsed.toJSON()?.slice(0, 10) === value;
}

function localDayParts(value) {
  const date = value instanceof Date ? value : new Date(value);
  if (!Number.isFinite(date.getTime())) return null;
  return { year: date.getFullYear(), month: date.getMonth() + 1, day: date.getDate() };
}

/**
 * Calculate elapsed calendar months and distance from a logged replacement.
 * Distance is intentionally gated to a reported odometer or the explicitly
 * unknown local demo scenario; a synthetic normal-scenario odometer is not
 * treated as a real user reading.
 */
export function replacementUsage(vehicle, replacement, now = new Date()) {
  const result = { months: null, distanceKm: null };
  if (!vehicle || !replacement || (replacement.vehicleId && replacement.vehicleId !== vehicle.id)) return result;
  const end = localDayParts(now);
  if (!end) return result;

  // A malformed stored date must not be ignored while calculating usage.
  if (replacement.date != null && !validDay(replacement.date)) return result;
  const start = validDay(replacement.date) ? localDayParts(`${replacement.date}T00:00:00`) : null;
  if (start && (start.year > end.year || (start.year === end.year && (start.month > end.month ||
      (start.month === end.month && start.day > end.day))))) return result;

  if (start) {
    let months = (end.year - start.year) * 12 + end.month - start.month;
    if (end.day < start.day) months--;
    if (months >= 0) result.months = months;
  }

  const trustedOdometer = vehicle.odometerReported === true || vehicle.demoScenario === 'unknown';
  if (trustedOdometer && Number.isInteger(vehicle.odometerKm) && Number.isInteger(replacement.mileageKm) &&
      vehicle.odometerKm >= replacement.mileageKm && vehicle.odometerKm <= 2000000 && replacement.mileageKm >= 0) {
    result.distanceKm = vehicle.odometerKm - replacement.mileageKm;
  }
  return result;
}

export function pressureLevel(psi, target) {
  if (psi === null) return 'Not recorded';
  if (!target) return 'No door-label target saved';
  if (psi < target) return 'Below saved target';
  if (psi > target) return 'Above saved target';
  return 'Matches saved target';
}
