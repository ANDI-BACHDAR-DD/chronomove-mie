"use client";

import dynamic from "next/dynamic";
import type { ComponentProps } from "react";
import type { Lab as LabType } from "./lab";

/** The lab needs a worker and WebGL, so it is drawn only in the browser. */
const Lab = dynamic(() => import("./lab").then((m) => m.Lab), { ssr: false, loading: () => <p role="status" className="min-h-[40rem] text-muted">Opening the lab.</p> });
export const LabLoader = (props: ComponentProps<typeof LabType>) => <Lab key={props.chosen.id} {...props} />;
