// Conversions to sRGB, from the formulas in CSS Color 4. Computed styles report
// a modern palette as oklch() or lab(); these let verification compare that
// with the rgb() a colour well writes, without the page.

/** Linear-light sRGB, each 0–1 when in gamut. */
export type Linear = [number, number, number];

/** Polar to rectangular, for lch() and oklch(); `hue` in radians. */
export const lchToLab = (chroma: number, hue: number): [number, number] => [
  chroma * Math.cos(hue),
  chroma * Math.sin(hue),
];

export function oklabToRgb(l: number, a: number, b: number): Linear {
  const lms = [
    l + 0.3963377774 * a + 0.2158037573 * b,
    l - 0.1055613458 * a - 0.0638541728 * b,
    l - 0.0894841775 * a - 1.291485548 * b,
  ];
  const [x, y, z] = lms.map((v) => v ** 3);
  return [
    4.0767416621 * x - 3.3077115913 * y + 0.2309699292 * z,
    -1.2684380046 * x + 2.6097574011 * y - 0.3413193965 * z,
    -0.0041960863 * x - 0.7034186147 * y + 1.707614701 * z,
  ];
}

/** Linear sRGB as OKLab, the way back from `oklabToRgb`; a channel outside 0 to 1 is kept. */
export function rgbToOklab([r, g, b]: Linear): [number, number, number] {
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
}

/** How far outside 0 to 1 a channel may be and still count as one a standard screen shows: the sums' own rounding. */
const GAMUT_SLACK = 0.0005;

/** Whether a standard (sRGB) screen can show the colour. */
export const inGamut = (rgb: Linear): boolean => rgb.every((c) => c >= -GAMUT_SLACK && c <= 1 + GAMUT_SLACK);

const LAB_E = 216 / 24389;
const LAB_K = 24389 / 27;
const cubedOrLinear = (f: number) => (f ** 3 > LAB_E ? f ** 3 : (116 * f - 16) / LAB_K);

/** CIE Lab, whose white is D50, as linear sRGB (D65): the matrix does both steps at once. */
export function labToRgb(l: number, a: number, b: number): Linear {
  const fy = (l + 16) / 116;
  const x = cubedOrLinear(a / 500 + fy) * 0.9642956764295677;
  const y = l > LAB_K * LAB_E ? fy ** 3 : l / LAB_K;
  const z = cubedOrLinear(fy - b / 200) * 0.8251046025104602;
  return [
    3.1341359569958707 * x - 1.6173863321612538 * y - 0.4906619460083532 * z,
    -0.978795502912089 * x + 1.916254567259524 * y + 0.03344273116131949 * z,
    0.07195537988411677 * x - 0.2289768264158322 * y + 1.405386058324125 * z,
  ];
}

/** Linear Display P3 (the sRGB curve, wider primaries) as linear sRGB. */
export const p3ToRgb = (r: number, g: number, b: number): Linear => [
  1.2249401763 * r - 0.2249401763 * g,
  -0.0420569547 * r + 1.0420569547 * g,
  -0.0196375546 * r - 0.0786360455 * g + 1.0982736001 * b,
];

/** A gamma-encoded 0–1 channel as linear light; one below 0, which `color(srgb …)` can write, mirrors one above. */
export const toLinear = (v: number): number =>
  Math.abs(v) <= 0.04045 ? v / 12.92 : Math.sign(v) * ((Math.abs(v) + 0.055) / 1.055) ** 2.4;

/** Linear sRGB as CIE Lab with a D50 white, the space `lab()` and `lch()` are written in. */
export function rgbToLab(r: number, g: number, b: number): [number, number, number] {
  const f = (t: number) => (t > LAB_E ? Math.cbrt(t) : (LAB_K * t + 16) / 116);
  const x = f((0.4360747 * r + 0.3850649 * g + 0.1430804 * b) / 0.9642956764295677);
  const y = f(0.2225045 * r + 0.7168786 * g + 0.0606169 * b);
  const z = f((0.0139322 * r + 0.0971045 * g + 0.7141733 * b) / 0.8251046025104602);
  return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
}

/** A linear channel as a gamma-encoded 0–255 value, under 0 or over 255 for one that is outside sRGB. */
export function linearToWide(channel: number): number {
  const c = Math.abs(channel);
  return Math.sign(channel) * 255 * (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055);
}

/** The same clipped to the gamut. */
export const linearToByte = (channel: number): number => linearToWide(Math.max(0, Math.min(1, channel)));

export const round = (n: number, places: number): number => {
  const k = 10 ** places;
  return Math.round(n * k) / k;
};

/** sRGB channels (0–255) as `hsl()` has them: hue in degrees, saturation and lightness 0–100. */
export function rgbToHsl(r: number, g: number, b: number): [number, number, number] {
  const [x, y, z] = [r, g, b].map((n) => n / 255);
  const max = Math.max(x, y, z);
  const min = Math.min(x, y, z);
  const l = (max + min) / 2;
  const d = max - min;
  if (d === 0) return [0, 0, l * 100];
  const s = d / (1 - Math.abs(2 * l - 1));
  const h = max === x ? ((y - z) / d) % 6 : max === y ? (z - x) / d + 2 : (x - y) / d + 4;
  return [(h * 60 + 360) % 360, s * 100, l * 100];
}
