import assert from 'node:assert/strict';
import test from 'node:test';
import { createSingleFlightRefresher } from './refresh-coordinator.ts';

test('createSingleFlightRefresher shares one refresh call across concurrent 401 failures', async () => {
  let calls = 0;
  const refresh = createSingleFlightRefresher(async () => {
    calls += 1;
    await new Promise((r) => setTimeout(r, 15));
    return `token-${calls}`;
  });

  const [a, b, c] = await Promise.all([refresh(), refresh(), refresh()]);
  assert.equal(calls, 1);
  assert.equal(a, 'token-1');
  assert.equal(b, 'token-1');
  assert.equal(c, 'token-1');

  const d = await refresh();
  assert.equal(calls, 2);
  assert.equal(d, 'token-2');
});

test('createSingleFlightRefresher clears in-flight promise after rejection so next login can refresh cleanly', async () => {
  let calls = 0;
  const refresh = createSingleFlightRefresher(async () => {
    calls += 1;
    if (calls === 1) throw new Error('expired');
    return 'recovered';
  });

  await assert.rejects(() => Promise.all([refresh(), refresh()]), /expired/);
  assert.equal(calls, 1);
  assert.equal(await refresh(), 'recovered');
  assert.equal(calls, 2);
});
