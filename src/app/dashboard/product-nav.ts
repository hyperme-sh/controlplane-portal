import { aiuditorNavManifest } from "@/app/dashboard/aiuditor/nav-manifest";
import { hypermeshNavManifest } from "@/app/dashboard/hypermesh/nav-manifest";
import type { ProductNavManifest } from "@/lib/console-nav";

/**
 * Product sections registered with the console shell, in display order.
 * Each product owns its manifest; registering a product is one entry here.
 */
export const PRODUCT_NAV_MANIFESTS: readonly ProductNavManifest[] = [
  hypermeshNavManifest,
  aiuditorNavManifest,
];
