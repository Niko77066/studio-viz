// Kuleshov 制片厂 · 矢量图标库（24×24 SVG path）
// 同一份 path 两用：Canvas 经 Path2D 绘制，DOM 内联 <svg>。不用任何 emoji。
var KULESHOV_ICONS = {
  // 十二阶段
  case:    { d: 'M5 8h14a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2zm7-4h2a2 2 0 0 1 2 2v2h-8V6a2 2 0 0 1 2-2z' },
  archive: { d: 'M4 3h16v18H4z M6 8h12v2.4H6z M6 14h12v2.4H6z', rule: 'evenodd' },
  pen:     { d: 'M4 20l1.2-4.6L16.7 3.9a2.05 2.05 0 0 1 2.9 2.9L8.1 18.3 4 20z' },
  frame:   { d: 'M3 5h18v14H3z M6 8h12v8H6z', rule: 'evenodd' },
  mic:     { d: 'M12 2.5a3 3 0 0 1 3 3v5a3 3 0 0 1-6 0v-5a3 3 0 0 1 3-3z M5.5 10.5a6.5 6.5 0 0 0 13 0h2a8.5 8.5 0 0 1-7.5 8.4V21h3v2H8v-2h3v-2.1a8.5 8.5 0 0 1-7.5-8.4h2z' },
  clapper: { d: 'M3 9.5h18V19a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 19V9.5z M2.7 4.7l16.5-2.4 1.2 4.4-16.5 2.4z' },
  box:     { d: 'M12 2l9 4.8v10.4l-9 4.8-9-4.8V6.8L12 2z' },
  camera:  { d: 'M3.5 7h11A1.5 1.5 0 0 1 16 8.5v7a1.5 1.5 0 0 1-1.5 1.5h-11A1.5 1.5 0 0 1 2 15.5v-7A1.5 1.5 0 0 1 3.5 7z M17.5 10.2l4.5-2v7.6l-4.5-2z' },
  film:    { d: 'M2 5h20v14H2z M4.5 7.5h2v2h-2z M4.5 11h2v2h-2z M4.5 14.5h2v2h-2z M17.5 7.5h2v2h-2z M17.5 11h2v2h-2z M17.5 14.5h2v2h-2z M8.5 7h7v10h-7z', rule: 'evenodd' },
  server:  { d: 'M4 4h16v6.4H4z M4 13.6h16V20H4z M7 6.2h2.2v2.2H7z M7 15.8h2.2V18H7z', rule: 'evenodd' },
  screen:  { d: 'M3 4h18v12.5H3z M10 7.5l5.5 3.25L10 14z M11 17.5h2V20h3v2H8v-2h3v-2.5z', rule: 'evenodd' },
  flag:    { d: 'M5 2.5h2.2V21H5z M8.5 4H19l-3 4 3 4H8.5z' },
  // UI 辅助
  bolt:    { d: 'M13 2L4.5 14H10l-1 8L18.5 10H12l1-8z' },
  book:    { d: 'M4 4.5h6.5a2.5 2.5 0 0 1 1.5.6 2.5 2.5 0 0 1 1.5-.6H20V19h-6.5a2.5 2.5 0 0 0-1.5.6 2.5 2.5 0 0 0-1.5-.6H4V4.5z' },
  search:  { d: 'M10 2a8 8 0 1 0 4.9 14.3l4.9 4.9 1.4-1.4-4.9-4.9A8 8 0 0 0 10 2z M10 4.5a5.5 5.5 0 1 1 0 11 5.5 5.5 0 0 1 0-11z', rule: 'evenodd' },
  desk:    { d: 'M6 2h9l5.5 5.5V21a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V3a1 1 0 0 1 1-1z M13.5 3v5h5z' },
  check:   { d: 'M9.5 16.2L5.3 12l-1.4 1.4 5.6 5.6 12-12-1.4-1.4z' },
  cross:   { d: 'M18.3 5.7L12 12l6.3 6.3-1.4 1.4L10.6 13.4 4.3 19.7 2.9 18.3 9.2 12 2.9 5.7 4.3 4.3l6.3 6.3 6.3-6.3z' }
};
if (typeof window !== 'undefined') { window.KULESHOV_ICONS = KULESHOV_ICONS; }
if (typeof module !== 'undefined') { module.exports = KULESHOV_ICONS; }
