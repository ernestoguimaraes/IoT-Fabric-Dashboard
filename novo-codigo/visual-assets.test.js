import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createPharmaAssets, pharmaKb, pharmaParamSchema, PHARMA_STAGES } from '../app/src/usecases/pharma/catalog.js';
import { createPharmaSimulation } from '../app/src/usecases/pharma/simulation.js';
import { pharmaProfile } from '../app/src/usecases/pharma/profile.js';
import { evaluate } from '../app/src/domain/rules.js';
import { metricOver } from '../app/src/domain/metrics.js';
import { extraTelemetry } from '../app/src/domain/telemetry.js';
import { resetScenario, applyTelemetry, setConnection, store } from '../app/src/core/state.js';
import { buildContext, machineSnapshot } from '../app/src/integration/agent/context.js';
import { answer } from '../app/src/integration/agent/mock.js';
import { createMockSource } from '../app/src/integration/telemetry/mock.js';
import { createDeviceControl } from '../server/deviceControl.js';

function setup() {
  const devices = createPharmaAssets();
  return { devices, simulation: createPharmaSimulation(devices) };
}
const accounted = (devices) => devices.reduce((sum, asset) => sum + asset.inventoryUnits + asset.quarantinedUnits + asset.deliveredUnits, 0);

test('pharma catalog covers all eight stages with isolated instances, schemas and knowledge', () => {
  const { devices, simulation } = setup();
  assert.equal(devices.length, 8);
  assert.equal(new Set(devices.map((asset) => asset.id)).size, 8);
  assert.equal(simulation.snapshot().length, 8);
  for (const asset of devices) {
    assert.ok(pharmaKb[asset.type]);
    assert.equal(asset.metrics.length, 3);
    for (const [key, spec] of Object.entries(pharmaParamSchema(asset.type))) {
      assert.ok(key in asset.params, `${asset.id}.${key}`);
      if (spec.kind !== 'select') assert.ok(asset.params[key] >= spec.min && asset.params[key] <= spec.max);
    }
  }
  devices[0].params.speed = 0;
  assert.equal(createPharmaAssets()[0].params.speed, 100);
  assert.throws(() => createPharmaSimulation(devices.slice(1)), /incompleto/);
  for (const dt of [-1, NaN, Infinity, 3601]) assert.throws(() => simulation.step(dt), /inválido/);
});

test('linked batches conserve units, respect capacities, reach the consumer and retain their ID', () => {
  const { devices, simulation } = setup();
  const visited = new Set();
  let delivered = 0;
  for (let second = 0; second < 600; second++) {
    simulation.step(1);
    assert.equal(accounted(devices), devices[0].receivedUnits);
    for (const asset of devices) {
      assert.ok(asset.inventoryUnits >= 0 && asset.inventoryUnits <= asset.capacityUnits, asset.id);
      if (asset.batchId === 'LOT-00001') visited.add(asset.id);
    }
    assert.ok(devices.at(-1).deliveredUnits >= delivered);
    delivered = devices.at(-1).deliveredUnits;
  }
  assert.equal(visited.size, 8);
  assert.ok(delivered >= 1000, String(delivered));
  assert.ok(devices[2].quarantinedUnits >= 100);
  assert.equal(devices.filter((asset) => asset.cold).reduce((sum, asset) => sum + asset.quarantinedUnits, 0), 0);
});

test('every fifth lot is blocked by quality and cannot enter packaging', () => {
  const { devices, simulation } = setup();
  for (let second = 0; second < 400; second++) {
    simulation.step(1);
    for (const asset of devices.slice(3)) {
      if (asset.batchId) assert.notEqual(Number(asset.batchId.slice(4)) % 5, 0, asset.id);
    }
  }
  assert.ok(devices[2].quarantinedUnits > 0);
  assert.equal(evaluate(devices[2]).status, 'alert');
});

test('paused, off, disconnected and zero-speed stages cannot receive or process lots', () => {
  for (const condition of ['paused', 'off', 'disconnected', 'zero']) {
    for (let index = 0; index < PHARMA_STAGES.length; index++) {
      const { devices, simulation } = setup();
      simulation.step(100);
      const asset = devices[index];
      const before = asset.inventoryUnits + asset.quarantinedUnits;
      const processed = asset.processedBatches, delivered = asset.deliveredUnits;
      if (condition === 'disconnected') asset.commLost = true;
      else if (condition === 'zero') asset.params.speed = 0;
      else asset.params.mode = condition;
      const readings = simulation.step(10);
      assert.equal(asset.inventoryUnits + asset.quarantinedUnits, before, `${asset.id} ${condition}`);
      assert.equal(asset.processedBatches, processed);
      assert.equal(asset.deliveredUnits, delivered);
      assert.equal(asset.isRunning, false);
      if (condition === 'disconnected') assert.ok(!readings.some((reading) => reading.machineId === asset.id));
      assert.equal(accounted(devices), devices[0].receivedUnits);
    }
  }
});

test('cold excursions permanently block exposed lots despite relaxed limits and restart', () => {
  for (const index of [4, 5, 6, 7]) {
    for (const temperature of [1, 12]) {
      const { devices, simulation } = setup();
      const asset = devices[index];
      for (let seconds = 0; seconds < 200 && !asset.inventoryUnits; seconds++) simulation.step(1);
      assert.ok(asset.inventoryUnits > 0, asset.id);
      const units = asset.inventoryUnits;
      asset.temp = temperature;
      asset.params.tempLimit = 50;
      asset.params.tempMin = -10;
      simulation.step(0.1);
      assert.equal(asset.quarantinedUnits, units);
      assert.equal(asset.inventoryUnits, 0);
      asset.temp = 5;
      asset.params.mode = 'auto';
      simulation.step(100);
      assert.equal(asset.quarantinedUnits, units);
      assert.equal(accounted(devices), devices[0].receivedUnits);
    }
  }
});

test('truck pauses in place with its lot and returns continuously before collecting another', () => {
  const { devices, simulation } = setup();
  const truck = devices[5];
  for (let seconds = 0; seconds < 200 && truck.vehicleState !== 'delivering'; seconds++) simulation.step(0.5);
  assert.equal(truck.vehicleState, 'delivering');
  truck.params.mode = 'paused';
  const before = [truck.positionX, truck.inventoryUnits, truck.batchId];
  simulation.step(5);
  assert.deepEqual([truck.positionX, truck.inventoryUnits, truck.batchId], before);
  truck.params.mode = 'auto';
  let returned = false, delivered = false;
  for (let second = 0; second < 100; second++) {
    const x = truck.positionX;
    simulation.step(0.5);
    assert.ok(Math.abs(truck.positionX - x) <= 2.01);
    returned ||= truck.vehicleState === 'returning';
    delivered ||= devices[7].deliveredUnits > 0;
  }
  assert.ok(returned && delivered);
});

test('temperature bounds and persistent quarantine appear in rules and metric highlighting', () => {
  const asset = createPharmaAssets()[4];
  asset.temp = 1;
  assert.match(evaluate(asset).reasons[0].text, /baixa/);
  assert.equal(metricOver(asset, asset.metrics[1]), true);
  asset.temp = 9;
  assert.match(evaluate(asset).reasons[0].text, /Temperatura/);
  asset.temp = 5;
  asset.quarantinedUnits = 100;
  assert.match(evaluate(asset).reasons[0].text, /bloqueadas/);
  asset.commLost = true;
  assert.equal(evaluate(asset).status, 'offline');
});

test('pharma telemetry, assistant context and missing measurements never substitute seed values', () => {
  const { devices, simulation } = setup();
  resetScenario(createPharmaAssets(), pharmaProfile.initialKpis, { scenario: 'pharma' });
  simulation.step(100);
  applyTelemetry(simulation.snapshot());
  const context = buildContext(store.state);
  assert.equal(context.scenario, 'pharma');
  const quality = machineSnapshot(store.state.byId['PHA-QUA-001']);
  const result = answer('Por que PHA-QUA-001 está em alerta?', context, () => quality, {
    kb: pharmaKb, ...pharmaProfile.assistant,
  });
  assert.match(result, /não são liberados/);
  assert.ok(!result.includes('Reduza a velocidade'));
  assert.deepEqual(extraTelemetry({ inventoryUnits: NaN, batchId: 3 }), {});
  assert.equal(context.machines[0].telemetry.receivedUnits, devices[0].receivedUnits);
  setConnection({ mode: 'fabric' });
  applyTelemetry([{ machineId: 'PHA-QUA-001', temp: 22, vib: 0, usage: 0, commLost: false }]);
  assert.equal(store.state.byId['PHA-QUA-001'].batchId, undefined);
  assert.equal(pharmaProfile.kpiRows(store.state).find((row) => row.label === 'Unidades bloqueadas').value, '—');
  assert.match(pharmaProfile.assistant.summary(buildContext(store.state)), /incompletas/);
});

test('device controls preserve pharmaceutical schema and simulator-only commands', () => {
  const control = createDeviceControl(createPharmaAssets);
  const asset = control.devices['PHA-ARM-001'];
  control.command(asset.id, 'EMERGENCY_STOP');
  assert.equal(asset.params.mode, 'off');
  control.command(asset.id, 'RESUME');
  assert.equal(asset.params.speed, 100);
  assert.equal(asset.params.tempMin, 2);
  assert.equal(asset.params.tempLimit, 8);
});

test('browser mock source emits the pharmaceutical snapshot contract', async (t) => {
  const source = createMockSource(createPharmaAssets(), { intervalMs: 100, createSimulation: createPharmaSimulation });
  t.after(() => source.stop());
  const readings = await new Promise((resolve, reject) => {
    const timeout = setTimeout(() => reject(new Error('Sem telemetria Pharma')), 5000);
    source.start({ onTelemetry(items) { clearTimeout(timeout); resolve(items); } });
  });
  assert.equal(readings.length, 8);
  assert.ok(readings.every((reading) => typeof reading.isRunning === 'boolean' && reading.inventoryUnits === 0));
});
