import assert from 'node:assert/strict';
import {existsSync, readFileSync} from 'node:fs';
import test from 'node:test';

const root = new URL('../', import.meta.url);
const read = (name) => readFileSync(new URL(name, root), 'utf8');

test('the signed-in health surface no longer publishes or renders 6551 usage', () => {
  const banner = read('components/health-banner.tsx');
  const health = read('app/api/v1/system/health/route.ts');
  for (const source of [banner, health]) {
    assert.equal(source.includes('6551'), false);
    assert.equal(source.includes('今日调用'), false);
    assert.equal(source.includes('推文补抓'), false);
    assert.equal(source.includes('今日尚无调用'), false);
    assert.equal(source.includes('provider_6551'), false);
    assert.equal(source.includes('provider-check'), false);
    assert.equal(source.includes('6551-status.json'), false);
  }
  assert.equal(banner.includes('<details'), false);
  assert.equal(existsSync(new URL('lib/provider-6551-health.ts', root)), false);
  assert.equal(existsSync(new URL('app/api/v1/system/provider-check/route.ts', root)), false);
});
