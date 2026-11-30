import wordmark from '../assets/brand/ironbow-wordmark.svg?raw';
import wordmarkSmall from '../assets/brand/ironbow-wordmark-small.svg?raw';
import mark from '../assets/brand/ironbow-mark.svg?raw';
import markSmall from '../assets/brand/ironbow-mark-small.svg?raw';

// Decorative copies: the surrounding link or heading carries the accessible name.
const decorative = (svg: string) =>
  svg.replace(/\srole="img"/, '').replace(/\saria-label="[^"]*"/, ' aria-hidden="true" focusable="false"');

export const svgWordmark = decorative(wordmark);
export const svgWordmarkSmall = decorative(wordmarkSmall);
export const svgMark = decorative(mark);
export const svgMarkSmall = decorative(markSmall);
export const wordmarkDataUri = `url("data:image/svg+xml;utf8,${encodeURIComponent(wordmark.replace('currentColor', '#000'))}")`;
