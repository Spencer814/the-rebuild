// WCAG 2.2 contrast between two colors, for the token test. Colors are #rgb, #rrggbb or rgb(r g b / a).

export interface Color {
  r: number;
  g: number;
  b: number;
  a: number;
}

export function parseColor(input: string): Color {
  const text = input.trim().toLowerCase();
  const hex = /^#([0-9a-f]{3}|[0-9a-f]{6})$/.exec(text)?.[1];
  if (hex !== undefined) {
    const digits = hex.length === 3 ? [...hex].map((d) => d + d).join('') : hex;
    const part = (at: number) => parseInt(digits.slice(at, at + 2), 16);
    return { r: part(0), g: part(2), b: part(4), a: 1 };
  }
  const rgb = /^rgb\(\s*(\d+)\s+(\d+)\s+(\d+)\s*(?:\/\s*([\d.]+))?\s*\)$/.exec(text);
  if (rgb) {
    return { r: Number(rgb[1]), g: Number(rgb[2]), b: Number(rgb[3]), a: rgb[4] === undefined ? 1 : Number(rgb[4]) };
  }
  throw new Error(`Not a color the test can read: ${input}`);
}

function luminance(color: Color): number {
  const channel = (value: number) => {
    const s = value / 255;
    return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(color.r) + 0.7152 * channel(color.g) + 0.0722 * channel(color.b);
}

/** Contrast ratio from 1 to 21. Both colors must be opaque. */
export function contrast(first: string, second: string): number {
  const a = parseColor(first);
  const b = parseColor(second);
  if (a.a !== 1 || b.a !== 1) throw new Error(`Contrast needs opaque colors: ${first}, ${second}`);
  const [one, two] = [luminance(a), luminance(b)];
  return (Math.max(one, two) + 0.05) / (Math.min(one, two) + 0.05);
}
