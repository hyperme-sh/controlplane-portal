import { Recursive } from "next/font/google";
import type { ReactNode } from "react";

import { HypermeshAppShell } from "./app-shell";
import "./hypermesh-instrument.css";

const recursive = Recursive({
  subsets: ["latin"],
  display: "swap",
  variable: "--font-hm-recursive",
  axes: ["CASL", "CRSV", "MONO", "slnt"],
});

export default function HypermeshLayout({ children }: { children: ReactNode }) {
  return (
    <div className={recursive.variable}>
      <HypermeshAppShell>{children}</HypermeshAppShell>
    </div>
  );
}
