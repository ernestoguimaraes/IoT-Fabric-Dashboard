export const EXTRA_TELEMETRY_KEYS = [
  'fuel', 'humidity', 'nh3', 'activity', 'outside', 'speedKmh', 'headcount',
  'powerKw', 'demandKw', 'unservedKw', 'supplyPct', 'servedKw', 'energyKwh',
  'dirtPct', 'powerFactor', 'flowM3s', 'levelM', 'spillM3s', 'currentA', 'queue',
  'loadPct', 'voltageV', 'batteryPct', 'batteryKwh', 'chargeKw', 'positionX',
  'positionZ', 'vehicleState', 'chargerId', 'inventoryT', 'capacityT', 'payloadT',
  'extractedT', 'tailingsT', 'throughputTph', 'deliveredT', 'inventoryUnits',
  'capacityUnits', 'throughputUnitsPerHour', 'lotId', 'blockedUnits',
  'quarantinedUnits', 'processedBatches', 'batchId', 'batchStatus',
  'deliveredUnits', 'receivedUnits',
];

export function extraTelemetry(source) {
  const result = {};
  for (const key of EXTRA_TELEMETRY_KEYS) {
    const value = source[key];
    if (Number.isFinite(value) || typeof value === 'string' || typeof value === 'boolean') result[key] = value;
  }
  return result;
}
