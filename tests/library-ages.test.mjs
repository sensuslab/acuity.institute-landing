import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import path from 'node:path';
import { test } from 'node:test';
import { build } from 'esbuild';
import { parseHTML } from 'linkedom';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { StaticRouter } from 'react-router-dom/server.js';

const output = path.resolve('node_modules/.cache/library-ages-test.cjs');
await build({ entryPoints: ['src/pages/LibraryTimelinePage.tsx'], outfile: output, bundle: true, platform: 'node', format: 'cjs',
  jsx: 'automatic', packages: 'external', loader: { '.css': 'empty' } });
const { default: Timeline } = createRequire(import.meta.url)(output);

function openTimeline(params) {
  const url = '/library/timeline/?' + new URLSearchParams(params);
  const html = renderToStaticMarkup(createElement(StaticRouter, { location: url }, createElement(Timeline)));
  return parseHTML(html).document;
}

test('Editions added in the codebase appear in the atlas and the timeline index', () => {
  const atlas = openTimeline({ layout: 'atlas', view: 'content', q: 'Sixth Ennead' });
  assert.match(atlas.querySelector('.ages-tally').textContent, /^1 title · Content chronology$/);
  assert.equal(atlas.querySelector('.ages-shelf-title').textContent, 'The Enneads, Vol. 5 (On the One and Good: The Sixth Ennead)');
  assert.equal(atlas.querySelector('.ages-star-tag strong').textContent, 'The Enneads, Vol. 5 (On the One and Good: The Sixth Ennead)');
  const index = openTimeline({ view: 'content', q: 'Sixth Ennead' });
  assert.equal(index.querySelector('.timeline-total').textContent, '1 record');
  assert.equal(index.querySelector('.timeline-entry h4 button').textContent, 'The Enneads, Vol. 5 (On the One and Good: The Sixth Ennead)');
  const journey = openTimeline({ layout: 'journey', view: 'content', period: 'antiquity', q: 'Sixth Ennead' });
  assert.match(journey.querySelector('.journey-reading-head h2').textContent, /^1 work in this period$/);
  assert.equal(journey.querySelector('.journey-book-caption strong').textContent, 'The Enneads, Vol. 5 (On the One and Good: The Sixth Ennead)');
});

test('The illustrated atlas preserves the date basis and collection when returning to the index', () => {
  const page = openTimeline({ layout: 'atlas', view: 'content', collection: 'Scripture', period: 'early-antiquity' });
  assert.equal(page.querySelector('h1').textContent, 'Atlas of Ages');
  assert.equal(page.querySelector('.ages-scene-head h2').textContent, 'Early antiquity');
  assert.equal(page.querySelector('#ages-slider').getAttribute('value'), '0');
  assert.match(page.querySelector('.ages-tally').textContent, /^[1-9]\d* titles? · Content chronology$/);
  const route = new URL(page.querySelector('a.timeline-atlas-link').getAttribute('href'), 'https://acuity.institute');
  assert.deepEqual(Object.fromEntries(route.searchParams), { view: 'content', collection: 'Scripture', period: 'early-antiquity' });
  const index = openTimeline(Object.fromEntries(route.searchParams));
  assert.ok(index.getElementById('timeline-results'));
  assert.equal(index.querySelector('.timeline-switch button[aria-pressed="true"]').textContent.trim(), 'Content');
});

test('Selecting an empty publication period keeps the period in view and places no titles on its axis', () => {
  const page = openTimeline({ layout: 'atlas', period: 'early-antiquity' });
  assert.match(page.querySelector('.ages-tally').textContent, /^0 titles · Publication chronology$/);
  assert.equal(page.querySelectorAll('.ages-star-hit').length, 0);
  assert.equal(page.querySelectorAll('.ages-rail button').length, 9);
  assert.ok(page.querySelector('.ages-chart-empty'));
});

test('The immersive journey exposes all periods and preserves the selected dates and collection across layouts', () => {
  const page = openTimeline({ layout: 'journey', view: 'content', collection: 'Sacred Texts', period: '500-1499' });
  assert.equal(page.querySelector('h1').textContent, 'Journey through time');
  assert.equal(page.querySelector('.journey-date').textContent, '500–1499');
  assert.equal(page.querySelector('[aria-label="Period"]').getAttribute('value'), '2');
  assert.equal(page.querySelectorAll('.journey-periods button').length, 9);
  assert.equal(page.querySelector('.journey-periods [aria-pressed="true"]').getAttribute('aria-label'), '500–1499');
  const [atlas, index] = [...page.querySelectorAll('.journey-links a')].map(link => new URL(link.getAttribute('href'), 'https://acuity.institute'));
  assert.deepEqual(Object.fromEntries(atlas.searchParams), { layout: 'atlas', view: 'content', collection: 'Sacred Texts', period: '500-1499' });
  atlas.searchParams.delete('layout');
  assert.deepEqual(Object.fromEntries(index.searchParams), Object.fromEntries(atlas.searchParams));
});

test('Cover timeline preserves Journey filters and can show every dated title across periods', () => {
  const params = { layout: 'journey', view: 'content', collection: 'Scripture', period: 'antiquity' };
  const journey = openTimeline(params);
  const linked = new URL(journey.querySelector('.journey-layout-toggle a').getAttribute('href'), 'https://acuity.institute');
  assert.deepEqual(Object.fromEntries(linked.searchParams), { ...params, layout: 'covers' });
  const period = openTimeline(Object.fromEntries(linked.searchParams));
  assert.equal(period.querySelectorAll('.cover-section').length, 1);
  assert.ok(period.querySelectorAll('.cover-pin').length > 0);
  linked.searchParams.set('scope', 'all');
  const allTime = openTimeline(Object.fromEntries(linked.searchParams));
  assert.ok(allTime.querySelectorAll('.cover-section').length > 1);
  assert.ok(allTime.querySelectorAll('.cover-pin').length > period.querySelectorAll('.cover-pin').length);
  assert.equal(allTime.querySelector('.cover-periods > button').getAttribute('aria-pressed'), 'true');
  const back = new URL(allTime.querySelector('.journey-layout-toggle a').getAttribute('href'), 'https://acuity.institute');
  assert.deepEqual(Object.fromEntries(back.searchParams), { ...params, scope: 'all' });
});
