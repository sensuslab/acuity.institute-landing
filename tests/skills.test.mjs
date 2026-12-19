import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { parseHTML } from 'linkedom';
import JSZip from 'jszip';

test('Marketplace separates example chats from installation and matches the six published skill archives', async () => {
  const page = path => parseHTML(readFileSync('dist/skills/' + path + 'index.html', 'utf8')).document;
  const catalog = page('');
  const docs = page('docs/');
  assert.equal(catalog.querySelector('link[rel=canonical]').href, 'https://acuity.institute/skills/');
  assert.equal(docs.querySelector('link[rel=canonical]').href, 'https://acuity.institute/skills/docs/');
  const hero = catalog.querySelector('.skills-hero');
  assert.equal(hero.querySelector('.mcp-action').textContent, 'Copy marketplace setup prompt');
  assert.ok(hero.querySelector('.hero-question').textContent);
  assert.ok(hero.querySelector('.hero-reply').textContent);
  const guideText = docs.querySelector('main').textContent;
  assert.ok(guideText.includes('codex plugin marketplace add "https://github.com/ethanjamesfarrell/acuity-skills"'));
  assert.ok(guideText.includes('/plugin marketplace add ethanjamesfarrell/acuity-skills'));
  const cards = [...catalog.querySelectorAll('.skill-card')];
  assert.equal(cards.length, 7);
  const protectedNames = ['Acuity Sacred Texts', 'Acuity.Institute Discovery', 'LumenHarmony', 'myAeon'];
  for (const card of cards) {
    const name = card.querySelector('h2').textContent;
    assert.equal(card.querySelectorAll('.sample-list button').length, 3, name);
    assert.ok(card.querySelector('.phone-screen .chat-reply').textContent);
    assert.equal(card.querySelector('code'), null);
    assert.equal(card.textContent.includes('Acuity.Auth Required'), protectedNames.includes(name), name);
    if (name === 'Acuity.One') {
      assert.match(card.textContent, /Coming soon/);
      assert.equal(card.querySelector('.mcp-action'), null);
      continue;
    }
    assert.equal(card.querySelector('.skill-buttons button').textContent, 'Copy prompt');
    const id = card.querySelector('.story-actions a').href.split('#')[1];
    const section = docs.getElementById(id);
    assert.equal(section.querySelector('h2').textContent, name);
    const path = section.querySelector('a[download]').href;
    const zip = await JSZip.loadAsync(readFileSync('dist' + path));
    const skill = await zip.file(id + '/SKILL.md').async('string');
    assert.ok(skill.includes('name: ' + id));
    assert.equal(card.querySelectorAll('.skill-features dt').length, 4);
    assert.ok(card.querySelector('.skill-features p').textContent.length > 40);
    for (const action of ['use', 'add']) {
      assert.ok(section.textContent.includes(`npx skills ${action} "https://github.com/ethanjamesfarrell/acuity-skills" --skill "${id}"`));
    }
  }
});
