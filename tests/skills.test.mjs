import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { parseHTML } from 'linkedom';
import JSZip from 'jszip';
import { build } from 'esbuild';

test('Setup prompts separate registration from installing the selected GitHub skill', async () => {
  const outfile = 'node_modules/.cache/skills-prompts.mjs';
  await build({ entryPoints: ['src/data/extensions.ts'], outfile, bundle: true, format: 'esm', platform: 'node', packages: 'external' });
  const { extensions, marketplacePrompt, setupPrompt } = await import('../' + outfile);
  const repo = 'ethanjamesfarrell/acuity-skills';
  const raw = `https://raw.githubusercontent.com/${repo}/main`;
  assert.ok(marketplacePrompt.includes(`npx -y skills add ${repo} --list`));
  assert.ok(marketplacePrompt.includes(`${raw}/README.md`));
  assert.doesNotMatch(marketplacePrompt, /plugin (add|install) /);
  for (const item of extensions) {
    if (!item.skill) {
      assert.equal(setupPrompt(item), '');
      continue;
    }
    const { id, plugin, servers } = item.skill;
    const zip = id === 'acuity-sacred-texts' ? 'sacred-texts' : id;
    for (const [question] of item.examples) {
      const prompt = setupPrompt(item, question);
      for (const expected of [
        `codex plugin add ${plugin}@acuity-skills`, `/plugin install ${plugin}@acuity-skills`,
        `npx skills add "https://github.com/${repo}" --skill "${id}" -g`,
        `${raw}/dist/${zip}.zip`, `${raw}/skills/${id}/SKILL.md`, question,
        ...servers.flatMap(server => [server.url, server.probe]),
      ]) assert.ok(prompt.includes(expected), `${id}: missing ${expected}`);
    }
  }
});

test('Marketplace separates example chats from installation and matches the six published skill archives', async () => {
  const page = path => parseHTML(readFileSync('dist/skills/' + path + 'index.html', 'utf8')).document;
  const catalog = page('');
  const docs = page('docs/');
  assert.equal(catalog.querySelector('link[rel=canonical]').href, 'https://acuity.institute/skills/');
  assert.equal(docs.querySelector('link[rel=canonical]').href, 'https://acuity.institute/skills/docs/');
  const authLink = catalog.querySelector('header a.acuity-auth-btn');
  assert.ok(authLink, 'Expected Acuity.Auth button in /skills header');
  assert.equal(authLink.getAttribute('href'), 'https://auth.acuity.institute');
  assert.ok(authLink.textContent.includes('Acuity.Auth'));
  assert.equal(authLink.getAttribute('target'), '_blank');
  assert.equal(authLink.getAttribute('rel'), 'noopener noreferrer');
  assert.ok(authLink.querySelector('svg'), 'Expected padlock icon in Acuity.Auth button');
  assert.equal(catalog.querySelector('header > a.library-brand')?.getAttribute('href'), '/', 'Expected brand link on the left of /skills header');
  assert.equal(catalog.querySelector('header .skills-nav-end')?.lastElementChild, authLink, 'Expected Acuity.Auth button last in top-right header group');
  assert.equal(docs.querySelector('.acuity-auth-btn'), null, 'Acuity.Auth button should only appear on /skills in this update');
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
