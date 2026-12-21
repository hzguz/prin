/** Rough perceived brightness, used to pick a legible mark over a swatch. */
export function isLightColor(hex: string): boolean {
  const channels = parseHex(hex);
  if (!channels) return false;
  const [r, g, b] = channels;

  // Rec. 601 luma: green dominates perceived brightness.
  return (r * 299 + g * 587 + b * 114) / 1000 > 140;
}

const LIGHT_INK = '#ffffff';
const DARK_INK = '#111114';
/** WCAG AAA for body text; vision models misread low contrast as people do. */
const LABEL_CONTRAST = 7;
const SHADE_STEP = 0.06;

type Channels = [number, number, number];

function parseHex(hex: string): Channels | null {
  const digits = hex.replace('#', '');
  if (!/^[0-9a-f]{6}$/i.test(digits)) return null;
  return [0, 2, 4].map((start) => parseInt(digits.slice(start, start + 2), 16)) as Channels;
}

function relativeLuminance(channels: Channels): number {
  const [r, g, b] = channels.map((channel) => {
    const value = channel / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrastRatio(first: string, second: string): number {
  const [darker, lighter] = [first, second]
    .map((hex) => relativeLuminance(parseHex(hex) ?? [0, 0, 0]))
    .sort((a, b) => a - b);
  return (lighter + 0.05) / (darker + 0.05);
}

export interface LabelColors {
  background: string;
  ink: string;
}

/**
 * Label colours in the hue of a mark, shaded just enough to read easily.
 * The mark itself keeps the colour the user picked.
 */
export function labelColors(color: string): LabelColors {
  const channels = parseHex(color);
  // A colour still being typed has no usable hue yet.
  if (!channels) return { background: DARK_INK, ink: LIGHT_INK };

  const ink = isLightColor(color) ? DARK_INK : LIGHT_INK;
  const target = ink === DARK_INK ? 255 : 0;
  let background = color;
  for (let amount = SHADE_STEP; contrastRatio(background, ink) < LABEL_CONTRAST; amount += SHADE_STEP) {
    background = `#${channels
      .map((channel) => Math.round(channel + (target - channel) * Math.min(1, amount)))
      .map((channel) => channel.toString(16).padStart(2, '0'))
      .join('')}`;
  }
  return { background, ink };
}
