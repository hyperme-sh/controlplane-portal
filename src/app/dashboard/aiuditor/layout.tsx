import { Recursive } from "next/font/google";
import type { ReactNode } from "react";

import { AiuditorAppShell } from "./app-shell";
import "../hypermesh/hypermesh-instrument.css";

const recursive = Recursive({
  subsets: ["latin"],
  display: "swap",
  variable: "--font-hm-recursive",
  axes: ["CASL", "CRSV", "MONO", "slnt"],
});

export default function AiuditorLayout({ children }: { children: ReactNode }) {
  return (
    <div className={recursive.variable}>
      <AiuditorAppShell>{children}</AiuditorAppShell>
    </div>
  );
}
