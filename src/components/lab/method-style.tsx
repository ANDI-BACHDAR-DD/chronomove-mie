import type { Method } from "@/lib/lab/reconstruct";

/**
 * Colour and stroke of a method on the map. Any two of the colours can be told apart by colour-blind readers, and the dashes
 * (in units of the line's width, as MapLibre wants them) say the same for everyone else.
 */
export const METHOD_STYLE: Record<Method, { color: string; dash?: [number, number]; width: number }> = {
  ACGI2: { color: "#6223b8", width: 4.2 },
  MAP_MATCH: { color: "#1d6230", dash: [2.4, 1.6], width: 2.6 },
  LINEAR: { color: "#3f86ee", dash: [5, 1.4], width: 2.6 },
  ACGI: { color: "#e0208a", dash: [1, 1], width: 2.6 },
  NEAREST: { color: "#b37c0f", width: 1.8 },
};

export const MethodMark = ({ method }: { method: Method }) => {
  const { color, dash, width } = METHOD_STYLE[method];
  return <svg viewBox="0 0 34 8" className="h-2 w-8.5 shrink-0" aria-hidden><path d="M1 4H33" stroke={color} strokeWidth={width + 0.4} strokeDasharray={dash?.map((d) => d * width).join(" ")} /></svg>;
};
