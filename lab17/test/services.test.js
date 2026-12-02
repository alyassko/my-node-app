import { describe, it } from 'mocha';
import assert from 'node:assert/strict';
import { render } from '../services/reports.js';
import { validateName } from '../services/project.js';

describe('сервисы', () => {
  it('проверяет допустимость имени без записи на диск', () => {
    assert.equal(validateName('my-app'), 'my-app');
    assert.throws(() => validateName('../my-app'), /названии/);
  });
  it('формирует JSON, HTML, CSV и PDF', () => {
    assert.deepEqual(JSON.parse(render({ group: 478 }, 'json')), { group: 478 });
    assert.match(render({ text: '<script>' }, 'html'), /&lt;script&gt;/);
    assert.match(render({ field: 'a,b' }, 'csv'), /"a,b"/);
    assert.equal(render({ lab: 17 }, 'pdf').subarray(0, 8).toString(), '%PDF-1.4');
    assert.throws(() => render({}, 'xml'), /Недопустимый/);
  });
});
