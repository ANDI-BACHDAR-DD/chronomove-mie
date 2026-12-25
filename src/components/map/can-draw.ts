import { useSyncExternalStore } from "react";

let answer: boolean | undefined;
/** False where WebGL is off. Then there is no map, and the pages draw a plan instead. */
export const canDraw = () => {
  try { return (answer ??= !!document.createElement("canvas").getContext("webgl2")); } catch { return false; }
};
const never = () => () => {};
/** The same for pages that are rendered on the server first, where nobody knows yet: null. */
export const useCanDraw = () => useSyncExternalStore<boolean | null>(never, canDraw, () => null);
