import { CheerAudioEngine } from './audio-engine.js';

/**
 * 5つのデザイン案で共通利用するアプリ初期化処理。
 * デザインごとの見た目・DOM構造の違いはコールバック側で吸収する。
 *
 * @param {Object} opts
 * @param {HTMLElement} opts.tapTarget - タップ/クリックで音声再生する要素
 * @param {(genres: {key:string,label:string}[], activeKey: string) => void} opts.onGenreRender
 * @param {(activeKey: string) => void} [opts.onGenreChange]
 * @param {(result: {file: string, text?: string}) => void} [opts.onPlay] - 再生が開始したときのみ
 * @param {(error: Error) => void} [opts.onError]
 * @param {() => void} [opts.onReady] - 準備完了時
 */
export async function initCheerApp(opts) {
  const {
    tapTarget,
    onGenreRender,
    onGenreChange,
    onPlay,
    onError,
    onReady,
  } = opts;

  const engine = new CheerAudioEngine({
    manifestUrl: '/assets/audio/manifest.json',
    basePath: '/assets/audio/',
  });

  try {
    await engine.loadManifest();
  } catch (err) {
    onError?.(err);
    throw err;
  }

  const keys = engine.getGenreKeys();
  if (keys.length === 0) {
    const err = new Error('音声ジャンルが1件も見つかりませんでした');
    onError?.(err);
    throw err;
  }
  engine.setGenre(keys[0]);

  onGenreRender?.(
    keys.map((key) => ({ key, label: engine.getGenreLabel(key) })),
    keys[0]
  );

  const api = {
    engine,
    selectGenre(key) {
      engine.setGenre(key);
      onGenreChange?.(key);
    },
    async tap() {
      try {
        const result = await engine.playRandom();
        // 連打で破棄された古い処理は null を返す。最新の字幕・エラー表示に触れない。
        if (result !== null) onPlay?.(result);
      } catch (err) {
        onError?.(err);
      }
    },
  };

  if (tapTarget) {
    // click は touch/mouse 双方をカバーし、モバイルでも確実にユーザー操作として扱われる
    tapTarget.addEventListener('click', (e) => {
      e.preventDefault();
      api.tap();
    });

    // タップ領域はボタン要素ではないため、キーボード操作(Enter/Space)を明示的に処理する
    if (tapTarget.tagName !== 'BUTTON') {
      if (!tapTarget.hasAttribute('role')) tapTarget.setAttribute('role', 'button');
      if (!tapTarget.hasAttribute('tabindex')) tapTarget.setAttribute('tabindex', '0');
      tapTarget.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ' || e.key === 'Spacebar') {
          e.preventDefault();
          api.tap();
        }
      });
    }
  }

  onReady?.(api);
  return api;
}
