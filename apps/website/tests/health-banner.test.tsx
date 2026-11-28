import assert from 'node:assert/strict';
import test from 'node:test';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {HealthBannerView} from '../components/health-banner.tsx';

test('service alert still renders real problems and has no usage panel', () => {
  const html = renderToStaticMarkup(<HealthBannerView errors={['追踪监听中断']} onClose={() => {}} />);
  assert.match(html, /服务异常：追踪监听中断/);
  assert.match(html, /role="alert"/);
  assert.doesNotMatch(html, /6551|今日调用|今日尚无调用|推文补抓|补抓|details/);
});

test('an empty problem list leaves no placeholder', () => {
  assert.equal(renderToStaticMarkup(<HealthBannerView errors={[]} onClose={() => {}} />), '');
});
