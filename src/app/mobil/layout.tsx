import type { Metadata } from "next";
import type { ReactNode } from "react";

export const metadata: Metadata = {
  title: "App",
  description: "ColdChain Control App – Touren buchen, Preise sehen und live verfolgen",
};

export default function MobileLayout({ children }: { children: ReactNode }) {
  return children;
}
