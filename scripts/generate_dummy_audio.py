#!/usr/bin/env python3
"""
開発用のダミー音声(WAV)とマニフェストを生成するスクリプト。
公開ソース版の動作確認用。音声ではなく合成トーンです。
サンプルの音と字幕は CC0-1.0、スクリプト自体は MIT。

使い方:
    python3 scripts/generate_dummy_audio.py

生成物:
    assets/audio/<genre>/sample-XX.wav
    assets/audio/manifest.json
"""
import json
import math
import os
import struct
import wave

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
AUDIO_DIR = os.path.join(ROOT, "assets", "audio")

SAMPLE_RATE = 22050
DURATION_SEC = 0.9

# ジャンルごとに基準周波数を変えて、耳で聞き分けやすいダミー音にする
# text はダミーの励まし文言(本番ではナレーション原稿として管理する)
# 改行位置は \n で指定する。1行は全角13文字以内(幅360pxのスマホでも自動折り返しが起きない長さ)
# ファイルはtextの件数ぶん、1件ずつ生成する
MAX_LINE_CHARS = 13
GENRES = [
    ("iyashi", "癒し系", 550.0, [
        "ひと息ついて、\nゆっくりいこう",
        "今日の小さな一歩を、\n大切にしよう",
        "静かな時間も、\n大事にしてね",
        "ここまで進んだね。\n少し休もう",
    ]),
    ("cool", "クール", 440.0, [
        "落ち着いて、\n一つずつ進もう",
        "急がなくていい。\n自分のペースで",
        "準備ができたら、\n次の一歩へ",
        "今日はここまで。\n続きはまた明日",
    ]),
    ("anime", "アニメ", 660.0, [
        "小さな一歩、\n踏み出してみよう！",
        "今日の挑戦に、\n拍手を送るよ！",
        "ちょっと休んで、\nまた始めよう！",
        "自分らしく、\n進んでいこう！",
    ]),
]


def make_tone(path, freq, duration=DURATION_SEC, sample_rate=SAMPLE_RATE):
    n_samples = int(duration * sample_rate)
    fade_samples = int(0.05 * sample_rate)  # クリックノイズ防止のフェード
    with wave.open(path, "w") as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(sample_rate)
        frames = bytearray()
        for i in range(n_samples):
            t = i / sample_rate
            envelope = 1.0
            if i < fade_samples:
                envelope = i / fade_samples
            elif i > n_samples - fade_samples:
                envelope = (n_samples - i) / fade_samples
            # 少し倍音を混ぜて単調なビープ感を減らす
            sample = (
                math.sin(2 * math.pi * freq * t) * 0.7
                + math.sin(2 * math.pi * freq * 2 * t) * 0.2
            ) * envelope
            value = int(max(-1.0, min(1.0, sample)) * 32767 * 0.6)
            frames += struct.pack("<h", value)
        wf.writeframes(bytes(frames))


def main():
    manifest = {}
    for key, label, base_freq, texts in GENRES:
        genre_dir = os.path.join(AUDIO_DIR, key)
        os.makedirs(genre_dir, exist_ok=True)
        items = []
        for i, text in enumerate(texts, start=1):
            for line in text.split("\n"):
                if len(line) > MAX_LINE_CHARS:
                    print(f"警告: 1行が{MAX_LINE_CHARS}文字を超えています: {line}")
            filename = f"sample-{i:02d}.wav"
            freq = base_freq * (1 + (i - 1) * 0.08)
            make_tone(os.path.join(genre_dir, filename), freq)
            items.append({"file": filename, "text": text})
        manifest[key] = {"label": label, "items": items}

    manifest_path = os.path.join(AUDIO_DIR, "manifest.json")
    with open(manifest_path, "w", encoding="utf-8") as f:
        json.dump(manifest, f, ensure_ascii=False, indent=2)
        f.write("\n")

    print(f"生成完了: {manifest_path}")
    for key, data in manifest.items():
        print(f"  {key} ({data['label']}): {len(data['items'])} 件")


if __name__ == "__main__":
    main()
