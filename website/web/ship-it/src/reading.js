// How long a message has to stay on the display to be read once, in seconds.
// People read a dot display slower than a page, and in pinball their eyes are on the ball:
// about three and a half words a second, plus a moment to find the display at all.
// A long joke is capped, so one message never owns the display for a quarter of a minute.
export function readSeconds(main = '', sub = '') {
  const words = `${main} ${sub}`.trim().split(/\s+/).filter(Boolean).length;
  return Math.max(1.4, Math.min(9, 0.9 + words * 0.28));
}
