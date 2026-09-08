import { Recursive } from "next/font/google";

import { HypermeshPortal } from "./hypermesh-portal";
import "./hypermesh-instrument.css";

const recursive = Recursive({
  subsets: ["latin"],
  display: "swap",
  variable: "--font-hm-recursive",
  axes: ["CASL", "CRSV", "MONO", "slnt"],
});

export default function Page() {
  return (
    <div className={recursive.variable}>
      <HypermeshPortal />
    </div>
  );
}
