// ほたるテーマの背景で漂う光の粒を生成する(表示/非表示はCSSの [data-theme] で制御)
const COUNT = 18;
const motes = document.getElementById('motes');
const rand = (min, max) => min + Math.random() * (max - min);

for (let i = 0; i < COUNT; i++) {
  const m = document.createElement('span');
  m.className = 'mote';
  m.style.left = `${rand(0, 100)}%`;
  m.style.top = `${rand(10, 100)}%`;
  m.style.setProperty('--size', `${rand(3, 7)}px`);
  m.style.animationDuration = `${rand(9, 16)}s, ${rand(2.5, 5)}s`;
  m.style.animationDelay = `${-rand(0, 16)}s, ${-rand(0, 5)}s`;
  motes.appendChild(m);
}
