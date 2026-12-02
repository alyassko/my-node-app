const { test } = require('node:test');
const assert = require('node:assert/strict');
const { cpuUsage, memoryInfo, maskMac, warnings, snapshot } = require('../system');

test('загрузка CPU рассчитывается по разнице между замерами', () => {
  assert.equal(cpuUsage({ total: 100, idle: 50 }, { total: 200, idle: 75 }), 75);
  assert.equal(cpuUsage({ total: 100, idle: 50 }, { total: 100, idle: 50 }), 0);
});

test('расход памяти, предупреждение и критическая нагрузка', () => {
  assert.equal(memoryInfo(100, 9).freePercent, 9);
  assert.deepEqual(warnings(50, 10), []);
  assert.match(warnings(51, 15)[0], /Загрузка CPU/);
  assert.deepEqual(warnings(81, 9), ['Критическая загрузка CPU: 81.0%', 'Свободно менее 10% памяти: 9.0%']);
});

test('MAC в отчёте замаскирован, снимок содержит все разделы', () => {
  assert.equal(maskMac('AA:BB:CC:00:11:22'), 'AA:BB:CC:**:**:**');
  const info = snapshot();
  assert.ok(info.timestamp && info.group && info.system.platform && info.network.user.username);
  assert.ok(info.resources.memory.total > 0);
});
