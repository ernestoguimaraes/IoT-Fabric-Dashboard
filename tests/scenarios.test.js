import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createEnergyAssets, createEnergySimulation } from '../app/src/scenarios/energy.js';
import { createMiningAssets, createMiningSimulation } from '../app/src/scenarios/mining.js';
import { createPharmaAssets, createPharmaSimulation } from '../app/src/scenarios/pharma.js';
import { getScenario, setActiveScenario } from '../app/src/scenarios/index.js';

function byId(devices) {
  return Object.fromEntries(devices.map((device) => [device.id, device]));
}

function miningMass(devices) {
  return devices.reduce((sum, device) => sum + (device.inventoryT || 0) + (device.payloadT || 0)
    + (device.tailingsT || 0) + (device.type === 'distribution-center' ? device.deliveredT : 0), 0);
}

test('all additional scenario profiles are registered and preserve their catalog sizes', () => {
  assert.equal(createEnergyAssets().length, 40);
  assert.equal(createMiningAssets().length, 21);
  assert.equal(createPharmaAssets().length, 8);
  for (const id of ['energy', 'mining', 'pharma']) {
    assert.equal(getScenario(id).id, id);
    assert.equal(setActiveScenario(id).id, id);
  }
  setActiveScenario('factory');
});

test('energy balances served load against the urban circuit and stops water generation without flow', () => {
  const devices = createEnergyAssets();
  const state = byId(devices);
  const simulation = createEnergySimulation(devices);
  simulation.step(1);
  const served = devices.filter((device) => ['residential', 'charging'].includes(device.family))
    .reduce((sum, device) => sum + (device.servedKw || 0), 0);
  assert.ok(Math.abs(served - state['RED-CID-001'].powerKw) < 1e-8);
  assert.ok(served <= (state['RED-SOL-001'].powerKw + state['RED-HID-001'].powerKw) * 0.98 + 1e-8);
  for (const turbine of devices.filter((device) => device.type === 'hydro-turbine')) turbine.params.mode = 'off';
  simulation.step(1);
  assert.ok(devices.filter((device) => device.type === 'hydro-turbine')
    .every((device) => device.flowM3s === 0 && device.powerKw === 0));
});

test('energy vehicles only charge through an available urban circuit and compatible charger', () => {
  const devices = createEnergyAssets();
  const state = byId(devices);
  const simulation = createEnergySimulation(devices);
  state['RED-CID-001'].params.mode = 'off';
  state['RED-CID-001'].params.speed = 0;
  simulation.step(1);
  assert.ok(devices.filter((device) => device.family === 'mobility')
    .every((vehicle) => vehicle.chargeKw === 0 && vehicle.vehicleState !== 'charging'));

  state['RED-CID-001'].params.mode = 'auto';
  state['RED-CID-001'].params.speed = 100;
  simulation.step(2);
  const chargingVehicle = devices.find((device) => device.family === 'mobility' && device.vehicleState === 'charging');
  assert.ok(chargingVehicle?.chargeKw > 0);
  assert.ok(state[chargingVehicle.chargerId].servedKw > 0);

  devices.filter((device) => device.family === 'charging'
    && device.type.includes(chargingVehicle.type === 'electric-truck' ? 'truck' : 'car'))
    .forEach((charger) => {
      charger.params.mode = 'off';
      charger.params.speed = 0;
    });
  simulation.step(1);
  assert.equal(chargingVehicle.chargeKw, 0);
  assert.notEqual(chargingVehicle.vehicleState, 'charging');
});

test('mining conserves mass through transport, processing, tailings and final delivery', () => {
  const devices = createMiningAssets();
  const state = byId(devices);
  const simulation = createMiningSimulation(devices);
  for (let second = 0; second < 300; second++) {
    simulation.step(1);
    assert.ok(Math.abs(miningMass(devices) - state['MIN-EXC-001'].extractedT) < 1e-8);
    for (const device of devices) {
      for (const key of ['inventoryT', 'payloadT']) if (Number.isFinite(device[key])) {
        assert.ok(device[key] >= -1e-9 && device[key] <= device.capacityT + 1e-9, `${device.id}.${key}`);
      }
    }
  }
  assert.ok(state['MIN-TER-001'].deliveredT > 50);
  assert.ok(state['MIN-PRC-001'].tailingsT > 0);
});

test('pharma batches advance, fifth lot is quarantined, and unit totals are conserved', () => {
  const devices = createPharmaAssets();
  const simulation = createPharmaSimulation(devices);
  simulation.step(120);
  assert.equal(simulation.receivedUnits, 1000);
  assert.ok(simulation.quarantinedUnits >= 100);
  assert.equal(simulation.receivedUnits, simulation.inProcessUnits
    + simulation.deliveredUnits + simulation.quarantinedUnits);
  assert.ok(devices.every((stage) => stage.inventoryUnits <= stage.capacityUnits));
});
