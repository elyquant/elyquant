import type { MetadataRoute } from "next";
import { BRAND } from "@/config/brand";

const ROUTES = ["/", "/rounds", "/contributors", "/raffle", "/evidence", "/docs", "/roadmap", "/token"];

export default function sitemap(): MetadataRoute.Sitemap {
  return ROUTES.map((p) => ({ url: `${BRAND.url}${p === "/" ? "" : p}` }));
}
