"use client";

import dynamic from "next/dynamic";
import type { ComponentProps } from "react";
import type { SandboxView as ViewType } from "./sandbox-view";

/** The sandbox needs a worker and WebGL, so it is drawn only in the browser. */
const View = dynamic(() => import("./sandbox-view").then((m) => m.SandboxView), { ssr: false, loading: () => <p role="status" className="min-h-[40rem] text-muted">Opening the sandbox.</p> });
export const SandboxLoader = (props: ComponentProps<typeof ViewType>) => <View key={`${props.city}-${props.label}`} {...props} />;
