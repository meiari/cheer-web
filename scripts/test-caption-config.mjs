import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import test from 'node:test';

const root = new URL('../', import.meta.url);
const manifest = JSON.parse(await readFile(new URL('assets/audio/manifest.json', root), 'utf8'));
const genres = [['iyashi', '癒し系'], ['cool', 'クール'], ['anime', 'アニメ']];
const sampleFiles = ['sample-01.wav', 'sample-02.wav', 'sample-03.wav', 'sample-04.wav'];

// This source edition deliberately contains synthesized tones and fresh sample
// captions. The hosted project's 300-voice corpus is not a public test fixture.
test('manifest exposes the three ordered sample genres with usable captions', () => {
  assert.deepEqual(Object.entries(manifest).map(([key, value]) => [key, value.label]), genres);
  for (const [genre] of genres) {
    const { items } = manifest[genre];
    assert.deepEqual(items.map((item) => item.file), sampleFiles, genre);
    for (const item of items) {
      assert.equal(typeof item.text, 'string');
      assert.ok(item.text.trim(), `${genre}/${item.file} requires a caption`);
      assert.ok(item.text.split(/\r?\n/).every((line) => [...line].length <= 13),
        `${genre}/${item.file} exceeds the documented 13-character line width`);
      assert.ok(!/[\\/]|\.\./.test(item.file), 'audio names must stay within their genre path');
    }
  }
});

test('all sample paths resolve to mono PCM WAV files without bundled voice packs', async () => {
  for (const [genre] of genres) {
    const folder = new URL(`assets/audio/${genre}/`, root);
    assert.deepEqual((await readdir(folder)).sort(), sampleFiles, genre);
    for (const { file } of manifest[genre].items) {
      const bytes = await readFile(new URL(file, folder));
      assert.equal(bytes.subarray(0, 4).toString('ascii'), 'RIFF');
      assert.equal(bytes.subarray(8, 12).toString('ascii'), 'WAVE');
      assert.equal(bytes.subarray(12, 16).toString('ascii'), 'fmt ');
      assert.equal(bytes.readUInt16LE(20), 1, 'PCM');
      assert.equal(bytes.readUInt16LE(22), 1, 'mono');
      assert.equal(bytes.readUInt32LE(24), 22050, 'sample rate');
      assert.equal(bytes.readUInt16LE(34), 16, '16-bit samples');
      assert.equal(bytes.subarray(36, 40).toString('ascii'), 'data');
      assert.equal(bytes.readUInt32LE(40), 39690, '0.9-second tone data');
      assert.equal(bytes.length, 39734, '44-byte header and complete PCM data');
    }
  }
});

// Small source-level CSS guard. Browser layout/animation is deliberately not
// claimed by these checks; they protect the requested duration and design rules.
function cssBlock(css, selector) {
  const offset = css.indexOf(`${selector} {`);
  assert.ok(offset >= 0, `Missing CSS rule: ${selector}`);
  const start = css.indexOf('{', offset);
  let depth = 1;
  let end = start + 1;
  for (; end < css.length && depth; end++) {
    if (css[end] === '{') depth++;
    if (css[end] === '}') depth--;
  }
  assert.equal(depth, 0, `Unclosed CSS rule: ${selector}`);
  return css.slice(start + 1, end - 1).replace(/\s+/g, ' ').trim();
}

test('letter reveal stays at 1.8 seconds with unchanged reveal shape, font and paper geometry', async () => {
  const css = (await readFile(new URL('app/style.css', root), 'utf8')).replace(/\/\*[\s\S]*?\*\//g, '');
  assert.equal(cssBlock(css, '[data-theme="tegami"] .phrase.is-entering'),
    'animation: write 1.8s cubic-bezier(0.3, 0.7, 0.3, 1);');
  assert.equal(cssBlock(css, '@keyframes write'),
    'from { clip-path: inset(0 100% 0 0); } to { clip-path: inset(0 0 0 0); }');
  assert.match(cssBlock(css, '.phrase'),
    /font-family: "Hiragino Mincho ProN", "Yu Mincho", "Noto Serif JP", serif;/);
  assert.equal(cssBlock(css, '[data-theme="tegami"] .phrase'),
    'font-size: 1em; line-height: 2.2em; letter-spacing: 0.04em;');
  const letter = cssBlock(css, '[data-theme="tegami"] .letter');
  assert.match(letter, /width: min\(86vw, 400px\);/);
  assert.match(letter, /padding: 34px 28px 26px;/);
  assert.match(letter, /border-radius: 4px;/);
  assert.equal(cssBlock(css, '[data-theme="hotaru"] .phrase.is-entering'),
    'animation: kindle 0.9s ease-out;');
  assert.equal(cssBlock(css, '[data-theme="iki"] .phrase.is-entering'),
    'animation: fade-drift 0.55s ease-out;');
});
