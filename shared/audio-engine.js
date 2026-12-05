/**
 * タップ励ましサイト共通の音声再生エンジン。
 * Web Audio API の GainNode でフェードアウトを行う。
 * (iOS Safari は <audio>.volume を無視するため HTMLAudioElement は使わない)
 */

// 次に鳴らす音声を何件先まで読み込んでおくか(連打しても読み込み待ちが出にくい件数)
const PREFETCH_AHEAD = 2;
// 読み込み済み音声を保持する上限。数秒の音声は展開後1件あたり約0.5〜1MBなので、8件で10MB弱。
// 同じ音声は一巡するまで鳴らさない仕様のため、多く保持しても再利用されずメモリを食うだけになる。
const CACHE_LIMIT = 8;

export class CheerAudioEngine {
  constructor({ manifestUrl, basePath, fadeOutMs = 150 }) {
    this.manifestUrl = manifestUrl;
    this.basePath = basePath;
    this.fadeOutMs = fadeOutMs;

    this.ctx = null;
    this.genres = null;
    this.currentGenreKey = null;

    this.currentSource = null;
    this.currentGain = null;

    // url -> { bytes: Promise<ArrayBuffer>, buffer: Promise<AudioBuffer>|null } (挿入順 = 古い順)
    this.cache = new Map();
    this.playedByGenre = new Map(); // genreKey -> Set<number> (今の一巡で再生済み)
    this.queueByGenre = new Map(); // genreKey -> number[] (次に鳴らす予定。先読み対象)
    this.lastPlayedByGenre = new Map(); // genreKey -> number
    this.playToken = 0;
  }

  async loadManifest() {
    const res = await fetch(this.manifestUrl, { cache: 'no-store' });
    if (!res.ok) {
      throw new Error('音声リストの読み込みに失敗しました');
    }
    this.genres = await res.json();
    return this.genres;
  }

  getGenreKeys() {
    return Object.keys(this.genres || {});
  }

  getGenreLabel(key) {
    return this.genres?.[key]?.label ?? key;
  }

  setGenre(key) {
    if (!this.genres || !this.genres[key]) {
      throw new Error(`未知のジャンルです: ${key}`);
    }
    this.currentGenreKey = key;
    this._prefetch(key);
  }

  /** 初回タップ(ユーザー操作)の同期処理内で呼ぶこと。iOS の再生ロック解除に必要。 */
  ensureContext() {
    if (!this.ctx) {
      const AudioContextClass = window.AudioContext || window.webkitAudioContext;
      this.ctx = new AudioContextClass();
    }
    // suspended に加え、iOS で着信などにより中断された interrupted からもタップで復帰させる
    if (this.ctx.state !== 'running') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  _setOf(map, key, init) {
    let v = map.get(key);
    if (!v) {
      v = init();
      map.set(key, v);
    }
    return v;
  }

  /** 次に鳴らす予定の音声を PREFETCH_AHEAD 件になるまで抽選して積む */
  _fillQueue(key) {
    const total = this.genres[key].items.length;
    if (!total) return;
    const played = this._setOf(this.playedByGenre, key, () => new Set());
    const queue = this._setOf(this.queueByGenre, key, () => []);

    while (queue.length < Math.min(PREFETCH_AHEAD, total)) {
      let candidates = [];
      for (let i = 0; i < total; i++) {
        if (!played.has(i) && !queue.includes(i)) candidates.push(i);
      }
      if (candidates.length === 0) {
        if (queue.length > 0) break; // 今の一巡の残りがまだ予定に入っている
        // 全部再生済み: 履歴をリセットして次の一巡へ。直前の音声がすぐ続けて鳴らないよう除外する
        played.clear();
        const last = this.lastPlayedByGenre.get(key);
        for (let i = 0; i < total; i++) {
          if (i !== last || total === 1) candidates.push(i);
        }
      }
      queue.push(candidates[Math.floor(Math.random() * candidates.length)]);
    }
  }

  _takeNext(key) {
    this._fillQueue(key);
    const idx = this.queueByGenre.get(key)?.shift();
    if (idx === undefined) return -1;
    this.playedByGenre.get(key).add(idx);
    this.lastPlayedByGenre.set(key, idx);
    return idx;
  }

  _url(key, idx) {
    return `${this.basePath}${key}/${this.genres[key].items[idx].file}`;
  }

  /** 音声ファイルを取得してキャッシュに入れる(古いものから CACHE_LIMIT 件を超えた分を捨てる) */
  _load(url) {
    let entry = this.cache.get(url);
    if (entry) {
      this.cache.delete(url); // 最近使ったものとして末尾へ移す
    } else {
      entry = {
        bytes: fetch(url).then((res) => {
          if (!res.ok) throw new Error(`音声の取得に失敗しました: ${url}`);
          return res.arrayBuffer();
        }),
        buffer: null,
      };
      entry.bytes.catch(() => this.cache.get(url) === entry && this.cache.delete(url));
    }
    this.cache.set(url, entry);
    while (this.cache.size > CACHE_LIMIT) {
      this.cache.delete(this.cache.keys().next().value);
    }
    // 展開(decode)には AudioContext が要るため、初回タップまでは取得だけしておく
    if (!entry.buffer && this.ctx) {
      entry.buffer = entry.bytes.then((bytes) => this.ctx.decodeAudioData(bytes));
      entry.buffer.catch(() => this.cache.get(url) === entry && this.cache.delete(url));
    }
    return entry;
  }

  _prefetch(key) {
    this._fillQueue(key);
    for (const idx of this.queueByGenre.get(key) || []) {
      this._load(this._url(key, idx));
    }
  }

  /** 再生中の音声をフェードアウトしながら止める */
  _stopCurrent() {
    if (!this.currentSource || !this.currentGain) return;
    const ctx = this.ctx;
    const gain = this.currentGain;
    const source = this.currentSource;
    const now = ctx.currentTime;
    const fadeSec = this.fadeOutMs / 1000;

    try {
      gain.gain.cancelScheduledValues(now);
      gain.gain.setValueAtTime(Math.max(gain.gain.value, 0.0001), now);
      gain.gain.linearRampToValueAtTime(0.0001, now + fadeSec);
      source.stop(now + fadeSec + 0.02);
    } catch (e) {
      // 既に停止している場合は無視
    }
    this.currentSource = null;
    this.currentGain = null;
  }

  /**
   * ランダムな1音声を再生する。
   * 連続タップ時は前の音声をフェードアウトしてから新しい音声を再生する。
   * @returns {Promise<{file: string, text?: string}|null>} 再生した音声情報 (再生できなければ null)
   */
  async playRandom() {
    if (!this.currentGenreKey) throw new Error('ジャンルが選択されていません');

    // ユーザー操作の同期コールスタック内でコンテキストを起こす
    this.ensureContext();
    this._stopCurrent();

    const myToken = ++this.playToken;
    const genreKey = this.currentGenreKey;
    const idx = this._takeNext(genreKey);
    if (idx < 0) return null;

    const item = this.genres[genreKey].items[idx];
    const entry = this._load(this._url(genreKey, idx));
    this._prefetch(genreKey); // 次の分の読み込みを先に始めておく

    let buffer;
    try {
      buffer = await entry.buffer;
    } catch (e) {
      if (myToken === this.playToken) throw e;
      return null;
    }

    // 読み込み待ちの間にさらにタップされていたら、この再生は破棄する
    if (myToken !== this.playToken) return null;

    const ctx = this.ctx;
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(1, ctx.currentTime);
    source.connect(gain).connect(ctx.destination);
    source.start();

    this.currentSource = source;
    this.currentGain = gain;

    source.onended = () => {
      if (this.currentSource === source) {
        this.currentSource = null;
        this.currentGain = null;
      }
    };

    return { file: item.file, text: item.text };
  }
}
