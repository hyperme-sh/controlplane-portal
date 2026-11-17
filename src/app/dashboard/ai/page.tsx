export const metadata = { title: "Inference" };
import { NeutralInference } from "@/components/neutral-accounting-actions";
import { ConductorRecipe } from "./conductor-recipe";
export default function Page() { return <div className="space-y-6"><NeutralInference /><ConductorRecipe /></div>; }
