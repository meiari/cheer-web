import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { setImmediate } from 'node:timers/promises';
import { describe, test } from 'node:test';
import { CheerAudioEngine } from '../shared/audio-engine.js';

// Integration tests for the real ui-glue -> app-core -> audio-engine modules.
// Only the DOM, transport and Web Audio API are mocked. Actual sample manifest/audio
// bytes are read up front; this does not test CSS or browser audio decoding.
const root = new URL('../', import.meta.url);
const manifestBytes = await readFile(new URL('assets/audio/manifest.json', root));
const manifest = JSON.parse(manifestBytes);
const assets = new Map([['/assets/audio/manifest.json', manifestBytes]]);
await Promise.all(Object.entries(manifest).flatMap(([genre, { items }]) =>
  items.map(async ({ file }) => {
    const url = `/assets/audio/${genre}/${file}`;
    assets.set(url, await readFile(new URL(url.slice(1), root)));
  })
));
const audioUrl = (genre, index) => `/assets/audio/${genre}/${manifest[genre].items[index].file}`;
const genreKeys = ['iyashi', 'cool', 'anime'];

function deferred() {
  let resolve;
  let reject;
  const promise = new Promise((res, rej) => { resolve = res; reject = rej; });
  return { promise, resolve, reject };
}

// With file I/O completed above, all playback work is in promise microtasks or
// an explicit gate below. An event-loop turn drains runnable callbacks without
// a fixed-duration sleep or timing-dependent polling.
async function settle() {
  await setImmediate();
}

class FakeElement {
  constructor(tagName = 'DIV') {
    this.tagName = tagName;
    this.children = [];
    this.listeners = new Map();
    this.dataset = {};
    this.attributes = new Map();
    this._textContent = '';
    this.textWrites = [];
    this.clientWidth = 360;
    this.clientHeight = 640;
    this.offsetWidth = 360;
    const classes = new Set();
    this.classList = {
      add: (...names) => names.forEach((name) => classes.add(name)),
      remove: (...names) => names.forEach((name) => classes.delete(name)),
      toggle: (name, force) => force ? classes.add(name) : classes.delete(name),
      contains: (name) => classes.has(name),
    };
    this.style = { setProperty() {} };
  }

  get textContent() { return this._textContent; }
  set textContent(value) { this._textContent = value; this.textWrites.push(value); }
  set innerHTML(value) { this.children = []; }
  setAttribute(name, value) { this.attributes.set(name, value); }
  hasAttribute(name) { return this.attributes.has(name); }
  appendChild(child) { this.children.push(child); return child; }
  getBoundingClientRect() { return { left: 0, top: 0 }; }

  addEventListener(type, listener) {
    if (!this.listeners.has(type)) this.listeners.set(type, []);
    this.listeners.get(type).push(listener);
  }

  click() {
    for (const listener of this.listeners.get('click') || []) {
      listener({ preventDefault() {}, stopPropagation() {} });
    }
  }
}

let fixtureNumber = 0;
async function createUI(t, { genre = 'iyashi', delayFirst = null, secondFails = false } = {}) {
  const firstUrl = audioUrl(genre, 0);
  const secondUrl = audioUrl(genre, 1);
  const savedGlobals = new Map(['fetch', 'window', 'document'].map((name) =>
    [name, Object.getOwnPropertyDescriptor(globalThis, name)]
  ));
  const originalRandom = Math.random;
  const originalConsoleError = console.error;
  const gate = deferred();
  const byteUrls = new WeakMap();
  const started = [];
  const requests = [];
  const errors = [];
  const loadedManifests = [];
  const elements = Object.fromEntries(
    ['tap-area', 'phrase', 'genre-switcher', 'status'].map((id) => [id, new FakeElement()])
  );
  const body = new FakeElement('BODY');

  t.after(async () => {
    // Release unfinished work before restoring globals, including on failure.
    gate.resolve();
    await settle();
    for (const [name, descriptor] of savedGlobals) {
      if (descriptor) Object.defineProperty(globalThis, name, descriptor);
      else delete globalThis[name];
    }
    Math.random = originalRandom;
    console.error = originalConsoleError;
  });

  Math.random = () => 0;
  console.error = (error) => errors.push(error.message);
  globalThis.document = {
    getElementById: (id) => elements[id],
    createElement: (tag) => new FakeElement(tag.toUpperCase()),
    body,
  };
  globalThis.fetch = async (url) => {
    url = String(url);
    requests.push(url);
    if (url === firstUrl && delayFirst === 'fetch') await gate.promise;
    if (url === secondUrl && secondFails) return { ok: false };
    const bytes = assets.get(url);
    assert.ok(bytes, `Unexpected fixture request: ${url}`);
    const buffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
    byteUrls.set(buffer, url);
    return {
      ok: true,
      json: async () => {
        const data = JSON.parse(bytes);
        if (url === '/assets/audio/manifest.json') loadedManifests.push(data);
        return data;
      },
      arrayBuffer: async () => buffer,
    };
  };

  class FakeAudioContext {
    constructor() {
      this.state = 'running';
      this.currentTime = 1;
      this.destination = {};
      this.stopped = [];
      this.gains = [];
      this.resumes = 0;
    }
    resume() { this.resumes++; this.state = 'running'; return Promise.resolve(); }
    async decodeAudioData(bytes) {
      const url = byteUrls.get(bytes);
      assert.ok(url, 'Decoder received bytes from the fixture transport');
      if (url === firstUrl && delayFirst === 'decode') await gate.promise;
      return { url };
    }
    createBufferSource() {
      const ctx = this;
      return {
        connect(gain) { return gain; },
        start() { started.push(this.buffer.url); },
        stop(time) { ctx.stopped.push(time); },
      };
    }
    createGain() {
      const events = [];
      this.gains.push(events);
      return {
        connect() { return this; },
        gain: {
          value: 1,
          cancelScheduledValues(time) { events.push(['cancel', time]); },
          setValueAtTime(value, time) { this.value = value; events.push(['set', value, time]); },
          linearRampToValueAtTime(value, time) { events.push(['ramp', value, time]); },
        },
      };
    }
  }
  globalThis.window = { AudioContext: FakeAudioContext };

  // Each import executes ui-glue's real wiring against a fresh DOM. Its imported
  // app/engine modules are unchanged and create their normal independent state.
  const moduleUrl = new URL('shared/ui-glue.js', root);
  moduleUrl.searchParams.set('playback-test', String(++fixtureNumber));
  await import(moduleUrl.href);
  await settle();
  assert.equal(elements['genre-switcher'].children.length, Object.keys(manifest).length);

  const ui = {
    gate,
    started,
    requests,
    errors,
    manifest: loadedManifests[0],
    elements,
    body,
    tap: () => elements['tap-area'].click(),
    caption: () => elements.phrase.textContent,
    status: () => elements.status.textContent,
    selectGenre(key) {
      const button = elements['genre-switcher'].children.find((child) => child.dataset.key === key);
      assert.ok(button, `Missing genre button: ${key}`);
      button.click();
    },
  };
  ui.selectGenre(genre);
  return ui;
}

function assertSecondIsVisible(ui, genre) {
  assert.equal(ui.caption(), expectedDisplay(manifest[genre].items[1].text));
  assert.deepEqual(ui.started, [audioUrl(genre, 1)]);
  assert.equal(ui.status(), '');
}

// DOM and browser globals are shared by these tests, so run them sequentially.
describe('caption playback integration', { concurrency: false }, () => {
  test('sequential successful taps display each matching caption', async (t) => {
    const ui = await createUI(t);
    ui.tap();
    await settle();
    assert.equal(ui.caption(), expectedDisplay(manifest.iyashi.items[0].text));
    ui.tap();
    await settle();
    assert.equal(ui.caption(), expectedDisplay(manifest.iyashi.items[1].text));
    assert.deepEqual(ui.started, [audioUrl('iyashi', 0), audioUrl('iyashi', 1)]);
    assert.deepEqual(ui.errors, []);
  });

  for (const genre of genreKeys) {
    for (const stage of ['fetch', 'decode']) {
      test(`${genre}: older successful ${stage} completion cannot clear the newer caption`, async (t) => {
        const ui = await createUI(t, { genre, delayFirst: stage });
        ui.tap();
        ui.tap();
        await settle();
        assertSecondIsVisible(ui, genre);
        const writesBefore = [...ui.elements.phrase.textWrites];
        ui.gate.resolve();
        await settle();
        assertSecondIsVisible(ui, genre);
        assert.deepEqual(ui.elements.phrase.textWrites, writesBefore, 'stale null must not render');
        assert.deepEqual(ui.errors, []);
      });

      test(`${genre}: older failed ${stage} completion cannot clear the newer caption`, async (t) => {
        const ui = await createUI(t, { genre, delayFirst: stage });
        ui.tap();
        ui.tap();
        await settle();
        assertSecondIsVisible(ui, genre);
        ui.gate.reject(new Error(`older ${stage} failed`));
        await settle();
        assertSecondIsVisible(ui, genre);
        assert.deepEqual(ui.errors, [], 'superseded errors are not reported');
        assert.equal(ui.elements.phrase.textWrites.length, 1);
      });
    }
  }

  test('older null completion preserves a newer genuine error status', async (t) => {
    const ui = await createUI(t, { delayFirst: 'fetch', secondFails: true });
    ui.tap();
    ui.tap();
    await settle();
    const message = `音声の取得に失敗しました: ${audioUrl('iyashi', 1)}`;
    const expectedStatus = `エラーが発生しました: ${message}`;
    assert.equal(ui.status(), expectedStatus);
    assert.deepEqual(ui.errors, [message]);
    ui.gate.resolve();
    await settle();
    assert.equal(ui.status(), expectedStatus);
    assert.deepEqual(ui.started, []);
    assert.deepEqual(ui.elements.phrase.textWrites, [], 'no playback means no caption render');
    assert.equal(ui.body.classList.contains('has-played'), false);
  });

  for (const [from, to] of [['iyashi', 'cool'], ['cool', 'anime'], ['anime', 'iyashi']]) {
    test(`${from} -> ${to}: older completion preserves the new voice caption and audio path`, async (t) => {
      const ui = await createUI(t, { genre: from, delayFirst: 'fetch' });
      ui.tap();
      ui.selectGenre(to);
      ui.tap();
      await settle();
      const expectedCaption = expectedDisplay(manifest[to].items[0].text);
      assert.equal(ui.caption(), expectedCaption);
      ui.gate.resolve();
      await settle();
      assert.equal(ui.caption(), expectedCaption);
      assert.deepEqual(ui.started, [audioUrl(to, 0)]);
      assert.equal(ui.elements.phrase.textWrites.length, 1);
      assert.deepEqual(ui.errors, []);
    });
  }

  for (const genre of genreKeys) {
    test(`${genre}: 25 simultaneous taps start and render only the latest request`, async (t) => {
      const ui = await createUI(t, { genre });
      for (let i = 0; i < 25; i++) ui.tap();
      await settle();
      assert.deepEqual(ui.started, [audioUrl(genre, 24 % manifest[genre].items.length)]);
      assert.equal(ui.caption(), expectedDisplay(manifest[genre].items[24 % manifest[genre].items.length].text));
      assert.deepEqual(ui.elements.phrase.textWrites, [ui.caption()]);
      assert.deepEqual(ui.errors, []);
    });
  }

  test('exactly three voice buttons have correct labels and exclusive accessible selection', async (t) => {
    const ui = await createUI(t);
    const buttons = ui.elements['genre-switcher'].children;
    assert.deepEqual(buttons.map((button) => [button.dataset.key, button.textContent]), [
      ['iyashi', '癒し系'], ['cool', 'クール'], ['anime', 'アニメ'],
    ]);
    for (const key of [...genreKeys, 'iyashi']) {
      ui.selectGenre(key);
      for (const button of buttons) {
        assert.equal(button.attributes.get('aria-pressed'), String(button.dataset.key === key));
        assert.equal(button.classList.contains('is-active'), button.dataset.key === key);
      }
    }
    assert.deepEqual(ui.started, [], 'switching voices does not trigger playback');
  });

  test('actual UI wiring formats every manifest caption and preserves source/audio correspondence', async (t) => {
    const ui = await createUI(t);
    const sourceBefore = JSON.stringify(ui.manifest);
    let rendered = 0;
    let changed = 0;
    for (const [genre, { items }] of Object.entries(manifest)) {
      ui.selectGenre(genre);
      for (let i = 0; i < items.length; i++) {
        const item = items[i];
        const expected = expectedDisplay(item.text);
        ui.tap();
        await settle();
        assert.equal(ui.started.length, rendered + 1, item.file);
        assert.equal(ui.started.at(-1), audioUrl(genre, i), item.file);
        assert.equal(ui.caption(), expected, item.file);
        if (expected !== item.text) changed++;
        rendered++;
      }
    }
    assert.equal(rendered, Object.values(manifest).reduce((sum, genre) => sum + genre.items.length, 0),
      'all sample captions must be rendered');
    assert.ok(changed > 0, 'the manifest exercises boundary punctuation removal');
    assert.equal(JSON.stringify(ui.manifest), sourceBefore);
    assert.deepEqual(ui.errors, []);
  });
});

// Run the real engine with the same real-byte transport and Web Audio mocks.
// This is deterministic algorithm/source-path QA, not actual audio decoding.
async function createEngine(t) {
  const ui = await createUI(t);
  const engine = new CheerAudioEngine({
    manifestUrl: '/assets/audio/manifest.json', basePath: '/assets/audio/',
  });
  await engine.loadManifest();
  return { engine, ui };
}

function seededRandom(seed) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

describe('three-voice engine regressions', { concurrency: false }, () => {
  for (const [genreIndex, genre] of genreKeys.entries()) {
    test(`${genre}: three complete sample cycles preserve file/text/decoded URL correspondence`, async (t) => {
      const { engine, ui } = await createEngine(t);
      Math.random = seededRandom(20261002 + genreIndex);
      engine.setGenre(genre);
      assert.equal(engine.ctx, null, 'prefetch does not require an audio context');
      assert.equal(engine.queueByGenre.get(genre).length, 2);
      assert.equal(engine.cache.size, 2);
      assert.ok([...engine.cache.values()].every((entry) => entry.buffer === null));
      const played = [];
      const cycleLength = manifest[genre].items.length;
      const expectedFiles = manifest[genre].items.map((item) => item.file).sort();
      const expectedByFile = new Map(manifest[genre].items.map((item) => [item.file, item]));
      for (let i = 0; i < cycleLength * 3 + 1; i++) {
        const result = await engine.playRandom();
        played.push(result.file);
        assert.deepEqual(result, expectedByFile.get(result.file), `${genre} play ${i}`);
        assert.equal(engine.currentSource.buffer.url, `/assets/audio/${genre}/${result.file}`);
        assert.ok(engine.cache.size <= 8, 'decoded/byte cache remains bounded');
        assert.ok(engine.queueByGenre.get(genre).length <= 2, 'prefetch stays bounded');
      }
      for (let cycle = 0; cycle < 3; cycle++) {
        assert.deepEqual(played.slice(cycle * cycleLength, (cycle + 1) * cycleLength).sort(), expectedFiles);
        assert.notEqual(played[(cycle + 1) * cycleLength - 1], played[(cycle + 1) * cycleLength],
          'cycle boundary cannot immediately repeat the last voice line');
      }
      assert.equal(ui.started.length, cycleLength * 3 + 1);
      assert.equal(engine.cache.size, Math.min(8, cycleLength));
      assert.deepEqual(ui.errors, []);
    });
  }

  test('all three voices keep independent history and queue when switching away and back', async (t) => {
    const { engine, ui } = await createEngine(t);
    const snapshots = new Map();
    for (const genre of genreKeys) {
      engine.setGenre(genre);
      for (let i = 0; i < Math.min(17, manifest[genre].items.length - 1); i++) {
        const result = await engine.playRandom();
        assert.equal(result.file, manifest[genre].items[i].file);
      }
      snapshots.set(genre, {
        played: [...engine.playedByGenre.get(genre)],
        queue: [...engine.queueByGenre.get(genre)],
        last: engine.lastPlayedByGenre.get(genre),
      });
    }
    assert.equal(new Set(genreKeys.map((key) => engine.playedByGenre.get(key))).size, 3);
    assert.equal(new Set(genreKeys.map((key) => engine.queueByGenre.get(key))).size, 3);
    for (const genre of [...genreKeys].reverse()) {
      engine.setGenre(genre);
      const snapshot = snapshots.get(genre);
      assert.deepEqual([...engine.playedByGenre.get(genre)], snapshot.played);
      assert.deepEqual([...engine.queueByGenre.get(genre)], snapshot.queue);
      assert.equal(engine.lastPlayedByGenre.get(genre), snapshot.last);
      const result = await engine.playRandom();
      assert.equal(result.file, manifest[genre].items[snapshot.queue[0]].file);
      assert.equal(ui.started.at(-1), `/assets/audio/${genre}/${result.file}`);
    }
  });

  test('identical source IDs are cached under distinct genre paths', async (t) => {
    const { engine, ui } = await createEngine(t);
    for (const genre of genreKeys) {
      engine.setGenre(genre);
      const result = await engine.playRandom();
      assert.equal(result.file, 'sample-01.wav');
      assert.equal(engine.currentSource.buffer.url, audioUrl(genre, 0));
      assert.equal(result.text, manifest[genre].items[0].text);
    }
    assert.deepEqual(ui.started, genreKeys.map((genre) => audioUrl(genre, 0)));
    assert.ok(engine.cache.size <= 8);
    const url = engine._url('anime', engine.queueByGenre.get('anime')[0]);
    const before = ui.requests.length;
    const first = engine._load(url);
    const second = engine._load(url);
    assert.equal(first, second);
    assert.equal(ui.requests.length, before, 'a cache hit does not fetch again');
  });

  test('150ms fade, 20ms stop margin and suspended/interrupted resume are preserved', async (t) => {
    const { engine } = await createEngine(t);
    engine.setGenre('cool');
    await engine.playRandom();
    await engine.playRandom();
    const ctx = engine.ctx;
    assert.ok(ctx.gains[0].some(([type, value, time]) =>
      type === 'ramp' && value === 0.0001 && Math.abs(time - 1.15) < 1e-9));
    assert.ok(Math.abs(ctx.stopped[0] - 1.17) < 1e-9);
    for (const state of ['suspended', 'interrupted']) {
      ctx.state = state;
      const before = ctx.resumes;
      const pending = engine.playRandom();
      assert.equal(ctx.resumes, before + 1, 'resume must happen synchronously with the tap');
      await pending;
    }
  });

  test('new engine starts with empty history; removed/unknown genres are rejected', async (t) => {
    const { engine } = await createEngine(t);
    assert.deepEqual(engine.getGenreKeys(), genreKeys);
    assert.deepEqual(genreKeys.map((key) => engine.getGenreLabel(key)), ['癒し系', 'クール', 'アニメ']);
    for (const genre of genreKeys) {
      engine.setGenre(genre);
      await engine.playRandom();
    }
    const fresh = new CheerAudioEngine({
      manifestUrl: '/assets/audio/manifest.json', basePath: '/assets/audio/',
    });
    await fresh.loadManifest();
    assert.equal(fresh.playedByGenre.size, 0);
    assert.equal(fresh.queueByGenre.size, 0);
    assert.equal(fresh.lastPlayedByGenre.size, 0);
    for (const key of ['onee', 'tsundere', 'imouto', 'sensei', 'unknown']) {
      assert.throws(() => fresh.setGenre(key), /未知のジャンル/);
    }
  });
});

// Independent character-by-character oracle; do not import the formatter under
// test or repeat its regex when checking the real display integration.
function expectedDisplay(text) {
  return [...text].filter((char, index, chars) => {
    const punctuation = char === '、' || char === '。';
    const beforeBreak = chars[index + 1] === '\n' ||
      (chars[index + 1] === '\r' && chars[index + 2] === '\n');
    return !(punctuation && beforeBreak);
  }).join('');
}
