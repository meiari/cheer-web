import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { formatCaptionForDisplay } from '../shared/caption-text.js';

const cases = [
  ['LF: comma before line break', '大丈夫、\nあなたなら。', '大丈夫\nあなたなら。'],
  ['LF: period before line break', '休もう。\nまた明日。', '休もう\nまた明日。'],
  ['CRLF preserves the line ending', '大丈夫、\r\n休もう。\r\nまた明日。', '大丈夫\r\n休もう\r\nまた明日。'],
  ['interior and final punctuation remain', '今日は、ゆっくり。大丈夫。', '今日は、ゆっくり。大丈夫。'],
  ['final comma without a following break remains', 'だから、', 'だから、'],
  ['only immediately adjacent punctuation is removed', '大丈夫、 \n休もう。\t\n', '大丈夫、 \n休もう。\t\n'],
  ['other punctuation remains', '大丈夫！\nそう？\n待って…\nOkay,\nDone.\n', '大丈夫！\nそう？\n待って…\nOkay,\nDone.\n'],
  ['blank lines and trailing line break remain', '大丈夫。\n\n休もう、\n', '大丈夫\n\n休もう\n'],
  ['bare CR is not an explicit LF or CRLF break', '大丈夫。\r休もう、', '大丈夫。\r休もう、'],
  ['line break without punctuation remains', 'あなたなら\n大丈夫', 'あなたなら\n大丈夫'],
  ['empty caption', '', ''],
  ['missing caption', undefined, ''],
  ['null caption', null, ''],
];

for (const [name, input, expected] of cases) {
  test(name, () => assert.equal(formatCaptionForDisplay(input), expected));
}

test('all manifest captions preserve their source and non-boundary characters', async () => {
  const manifest = JSON.parse(await readFile(new URL('../assets/audio/manifest.json', import.meta.url), 'utf8'));
  const original = JSON.stringify(manifest);
  let changed = 0;
  for (const { items } of Object.values(manifest)) {
    for (const item of items) {
      const source = item.text;
      const display = formatCaptionForDisplay(source);
      // Independent character-by-character oracle, rather than repeating the regex.
      const expected = [...source].filter((char, index, chars) => {
        const punctuation = char === '、' || char === '。';
        const beforeBreak = chars[index + 1] === '\n' ||
          (chars[index + 1] === '\r' && chars[index + 2] === '\n');
        return !(punctuation && beforeBreak);
      }).join('');
      assert.equal(display, expected, item.file);
      assert.deepEqual(display.match(/\r?\n/g), source.match(/\r?\n/g), item.file);
      assert.ok(display.length > 0, item.file);
      if (display !== source) changed++;
    }
  }
  assert.ok(changed > 0, 'the manifest exercises the punctuation rule');
  assert.equal(JSON.stringify(manifest), original, 'source data is unchanged');
});
