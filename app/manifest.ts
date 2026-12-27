import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "BattiGayi — Live Jammu Power Outage Map",
    short_name: "BattiGayi",
    description:
      "Crowdsourced live power outage tracker for Jammu with 1-hour auto-escalation to JPDCL.",
    start_url: "/",
    display: "standalone",
    background_color: "#0b1120",
    theme_color: "#0b1120",
    icons: [
      {
        src: "/icon.svg",
        sizes: "any",
        type: "image/svg+xml",
      },
    ],
  };
}
