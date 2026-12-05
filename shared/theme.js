/*
 * テーマ(デザイン+配色の組み合わせ)の適用と切り替えボタン。
 * <head> 内で通常の <script>(module ではない)として読み込み、描画前にテーマを確定させる。
 *
 * 優先順位: URLの ?theme=xxx > 前回選んだテーマ(localStorage) > <html data-theme> の初期値
 * #theme-switcher 要素があれば、そこに切り替えボタンを描画する(テーマ名は表示しない)。
 */
(function () {
  // 並び順 = 画面上のボタンの並び(左から)。初期テーマは index.html の data-theme で指定
  // base: ボタンの地色 / dot: ボタン中央の差し色 / label: 読み上げ用(画面には出さない)
  var THEMES = [
    { key: 'iki', label: 'いき', base: '#dfeaf7', dot: '#5a8fc6' },
    { key: 'tegami', label: 'てがみ', base: '#f1ebe0', dot: '#a88f6f' },
    { key: 'hotaru', label: 'ほたる', base: '#1c2334', dot: '#d6bd82' },
  ];
  var STORAGE_KEY = 'cheer-theme';
  var root = document.documentElement;

  function isValid(key) {
    return THEMES.some(function (t) {
      return t.key === key;
    });
  }

  function readStored() {
    try {
      return localStorage.getItem(STORAGE_KEY);
    } catch (e) {
      return null;
    }
  }

  function apply(key) {
    root.dataset.theme = key;
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) {
      var bg = getComputedStyle(root).getPropertyValue('--bg-1').trim();
      if (bg) meta.content = bg;
    }
    document.dispatchEvent(new CustomEvent('cheer:themechange', { detail: { theme: key } }));
  }

  function select(key) {
    apply(key);
    try {
      localStorage.setItem(STORAGE_KEY, key);
    } catch (e) {}
    var url = new URL(location.href);
    url.searchParams.set('theme', key);
    history.replaceState(null, '', url);
  }

  var fromUrl = new URLSearchParams(location.search).get('theme');
  var initial = [fromUrl, readStored(), root.dataset.theme].filter(isValid)[0] || THEMES[0].key;
  root.dataset.theme = initial;

  function renderSwitcher() {
    var container = document.getElementById('theme-switcher');
    if (!container) return;
    container.innerHTML = '';
    THEMES.forEach(function (t) {
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'theme-btn';
      btn.style.setProperty('--base', t.base);
      btn.style.setProperty('--dot', t.dot);
      btn.setAttribute('aria-label', 'テーマ: ' + t.label);
      btn.setAttribute('aria-pressed', t.key === root.dataset.theme ? 'true' : 'false');
      btn.classList.toggle('is-active', t.key === root.dataset.theme);
      btn.addEventListener('click', function (e) {
        e.stopPropagation();
        select(t.key);
        Array.prototype.forEach.call(container.children, function (c) {
          var active = c === btn;
          c.classList.toggle('is-active', active);
          c.setAttribute('aria-pressed', active ? 'true' : 'false');
        });
      });
      container.appendChild(btn);
    });
    apply(root.dataset.theme); // CSS読込後の値で meta theme-color を確定させる
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', renderSwitcher);
  } else {
    renderSwitcher();
  }

  window.CheerTheme = { themes: THEMES, select: select };
})();
