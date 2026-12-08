/* contact@alphaboard.xyz is reachable from the footer, About, Privacy, Terms, schema and llms.txt. */
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const E = 'contact@alphaboard.xyz';

test('contact email is linked everywhere a visitor or crawler looks for it', () => {
  for (const f of ['src/components/Footer.tsx', 'src/app/about/page.tsx', 'src/app/privacy/page.tsx', 'src/app/terms/page.tsx']) {
    assert.ok(fs.readFileSync(f, 'utf8').includes(`mailto:${E}`), f);
  }
  assert.ok(fs.readFileSync('src/lib/schema.ts', 'utf8').includes(`email: '${E}'`));
  assert.ok(fs.readFileSync('public/llms.txt', 'utf8').includes(E));
});
