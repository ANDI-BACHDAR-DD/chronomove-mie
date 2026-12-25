"use client";

import dynamic from "next/dynamic";
import type { ComponentProps } from "react";
import type { CubeExplorer as ExplorerType } from "./cube-explorer";

/** The cube needs WebGL and the size of the window, so it is drawn only in the browser. */
const Explorer = dynamic(() => import("./cube-explorer").then((m) => m.CubeExplorer), { ssr: false, loading: () => <p role="status" className="min-h-[48rem] text-muted">Opening the cube.</p> });
export const CubeExplorerLoader = (props: ComponentProps<typeof ExplorerType>) => <Explorer key={props.city} {...props} />;
