const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync, existsSync } = require('node:fs');
const { resolve } = require('node:path');
const root = resolve(__dirname, '..');
const read = name => readFileSync(resolve(root, name), 'utf8');
test('each page uses unique ids and working, subpath-safe local references', () => {
  for (const name of ['index.html','demo.html','journal.css','demo.css']) {
    const page = read(name);
    const ids = [...page.matchAll(/\sid="([^"]+)"/g)].map(match => match[1]);
    assert.equal(new Set(ids).size, ids.length);
    for (const [,url] of page.matchAll(/(?:src="|href="|url\(['"]?)([^"')]+)/g)) {
      if (url.startsWith('#')) assert.ok(ids.includes(url.slice(1)),url);
      else if (!url.startsWith('https:')) assert.ok(url.startsWith('./') && existsSync(resolve(root, url)),url);
    }
  }
});
test('the retail buttons and book metadata point to the same journal', () => {
  const html = read('index.html');
  const metadata = JSON.parse(html.match(/application\/ld\+json">([\s\S]+?)<\/script>/)[1]);
  const urls = [...html.matchAll(/href="(https:[^"]+)"/g)].map(m=>m[1]);
  assert.equal(metadata.name, 'The Goals Ledger');
  assert.equal(metadata.sameAs, 'https://www.amazon.com/dp/B0G4STFY5T');
  assert.deepEqual(urls, [metadata.sameAs,metadata.sameAs]);
});
