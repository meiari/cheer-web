/**
 * 表示用の明示改行 (LF / CRLF) の直前にある句読点だけを省く。
 * 元の台本・音声用テキストは変更せず、文中・文末の句読点は保持する。
 */
export function formatCaptionForDisplay(text) {
  return (text || '').replace(/[、。](?=\r?\n)/g, '');
}
