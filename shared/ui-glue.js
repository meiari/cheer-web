import { initCheerApp } from './app-core.js';
import { formatCaptionForDisplay } from './caption-text.js';

/**
 * ページとアプリ本体のDOM結線。ページ側は以下のidを用意すれば、このスクリプト1本で動作する。
 *   #tap-area       : 画面全体のタップ対象 (button要素ではなく role="button" のdiv等)
 *   #phrase         : 再生中のセリフを表示する要素 (テキストを差し込む)
 *   #genre-switcher : ジャンル切り替えボタンを差し込むコンテナ
 *   #status (任意)   : エラー/読み込み状態を表示する要素
 *
 * タップ時は #tap-area に "is-triggered" クラスを一瞬付与し、
 * <body> に "has-played" クラスを付与する(初回タップ前のヒント表示切替用)。
 * デザイン側はCSSの @keyframes / .is-triggered / .has-played で演出を付けられる。
 * タップ位置は #tap-area の CSS変数 --tap-x / --tap-y に入る(波紋・キラッの位置に使う)。
 */

const tapArea = document.getElementById('tap-area');
const phraseEl = document.getElementById('phrase');
const genreSwitcher = document.getElementById('genre-switcher');
const statusEl = document.getElementById('status');

function setStatus(text) {
  if (statusEl) statusEl.textContent = text || '';
}

function renderGenres(genres, activeKey, app) {
  if (!genreSwitcher) return;
  genreSwitcher.innerHTML = '';
  genres.forEach(({ key, label }) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'genre-btn';
    btn.textContent = label;
    btn.dataset.key = key;
    btn.setAttribute('aria-pressed', key === activeKey ? 'true' : 'false');
    if (key === activeKey) btn.classList.add('is-active');
    btn.addEventListener('click', (e) => {
      e.stopPropagation(); // #tap-area への伝播でタップ再生が発火しないように
      app.selectGenre(key);
      [...genreSwitcher.children].forEach((child) => {
        const isActive = child === btn;
        child.classList.toggle('is-active', isActive);
        child.setAttribute('aria-pressed', isActive ? 'true' : 'false');
      });
    });
    genreSwitcher.appendChild(btn);
  });
}

function showPhrase(text) {
  if (!phraseEl) return;
  phraseEl.classList.remove('is-entering');
  void phraseEl.offsetWidth; // アニメーション再始動用リフロー
  phraseEl.textContent = formatCaptionForDisplay(text);
  phraseEl.classList.add('is-entering');
}

// タップ位置を --tap-x / --tap-y (タップ面内のpx) として公開し、波紋などの演出に使えるようにする
let lastTap = null;

function setTapPoint(x, y) {
  lastTap = { x, y };
  tapArea.style.setProperty('--tap-x', `${x}px`);
  tapArea.style.setProperty('--tap-y', `${y}px`);
}

if (tapArea) {
  tapArea.addEventListener('pointerdown', (e) => {
    const rect = tapArea.getBoundingClientRect();
    setTapPoint(e.clientX - rect.left, e.clientY - rect.top);
  });
  tapArea.addEventListener('keydown', () => {
    setTapPoint(tapArea.clientWidth / 2, tapArea.clientHeight / 2);
  });
}

function triggerTapAnimation() {
  if (!tapArea) return;
  if (!lastTap) setTapPoint(tapArea.clientWidth / 2, tapArea.clientHeight / 2);
  tapArea.classList.remove('is-triggered');
  void tapArea.offsetWidth;
  tapArea.classList.add('is-triggered');
}

initCheerApp({
  tapTarget: tapArea,
  onPlay: (result) => {
    triggerTapAnimation();
    showPhrase(result?.text);
    document.body.classList.add('has-played');
    setStatus('');
  },
  onError: (err) => {
    console.error(err);
    setStatus('エラーが発生しました: ' + err.message);
  },
})
  .then((app) => {
    const keys = app.engine.getGenreKeys();
    renderGenres(
      keys.map((key) => ({ key, label: app.engine.getGenreLabel(key) })),
      keys[0],
      app
    );
    setStatus('');
  })
  .catch(() => {
    setStatus('読み込みに失敗しました。ページを再読み込みしてください。');
  });
