/** False where WebGL is off. Then there is no map, and the pages draw a plan instead. */
export const canDraw = () => { try { return !!document.createElement("canvas").getContext("webgl2"); } catch { return false; } };
