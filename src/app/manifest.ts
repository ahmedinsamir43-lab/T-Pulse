import type { MetadataRoute } from "next";

/** Web-App-Manifest: Die Handy-App lässt sich auf dem Startbildschirm installieren. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "ColdChain Control App",
    short_name: "ColdChain",
    description: "Kühlketten-Touren buchen, Preise sehen und live verfolgen",
    lang: "de",
    start_url: "/mobil",
    scope: "/mobil",
    display: "standalone",
    orientation: "portrait",
    background_color: "#06101a",
    theme_color: "#06101a",
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
      {
        src: "/icons/icon-maskable-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
    ],
  };
}
