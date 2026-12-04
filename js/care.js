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
  return events.filter(item => item.vehicleId === vehicleId && item.type === type && item.source === 'Reported')
    .toReversed().sort((a, b) => (b.date || '').localeCompare(a.date || ''))[0] || null;
}

export function pressureLevel(psi, target) {
  if (psi === null) return 'Not recorded';
  if (!target) return 'No door-label target saved';
  if (psi < target) return 'Below saved target';
  if (psi > target) return 'Above saved target';
  return 'Matches saved target';
}
