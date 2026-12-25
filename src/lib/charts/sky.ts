/** Sky over a day, as three colours from the zenith to the horizon. Height is time in a space-time cube, and in the sky the horizon is where a day begins. */
type Rgb = readonly [number, number, number];
export type Sky = { top: string; middle: string; low: string };
const HOURS: readonly (readonly [hour: number, top: Rgb, middle: Rgb, low: Rgb])[] = [
  [4.5, [150, 164, 222], [203, 192, 231], [247, 196, 178]],
  [6.5, [184, 203, 243], [240, 219, 229], [255, 206, 168]],
  [9, [170, 208, 252], [219, 235, 254], [255, 243, 224]],
  [12.5, [156, 203, 255], [212, 233, 255], [246, 251, 255]],
  [16, [170, 206, 250], [233, 236, 244], [255, 231, 192]],
  [18.2, [170, 181, 236], [243, 206, 212], [255, 190, 140]],
  [20, [142, 155, 216], [192, 180, 226], [240, 178, 164]],
];
const css = ([r, g, b]: Rgb) => `rgb(${Math.round(r)} ${Math.round(g)} ${Math.round(b)})`;

export function skyColours(seconds: number): readonly [Rgb, Rgb, Rgb] {
  const hour = Math.min(HOURS.at(-1)![0], Math.max(HOURS[0]![0], seconds / 3600));
  const next = Math.max(1, HOURS.findIndex(([h]) => h >= hour));
  const [a, b] = [HOURS[next - 1]!, HOURS[next]!];
  const f = (hour - a[0]) / (b[0] - a[0]);
  const mix = (x: Rgb, y: Rgb): Rgb => [0, 1, 2].map((i) => x[i]! + (y[i]! - x[i]!) * f) as unknown as Rgb;
  return [mix(a[1], b[1]), mix(a[2], b[2]), mix(a[3], b[3])];
}
export function skyAt(seconds: number): Sky {
  const [top, middle, low] = skyColours(seconds);
  return { top: css(top), middle: css(middle), low: css(low) };
}
export const skyGradient = ({ top, middle, low }: Sky) => `linear-gradient(${top}, ${middle} 58%, ${low})`;
