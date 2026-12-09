"use client";

import { Toast } from "@heroui/react";
import type { ReactNode } from "react";
import { fontVars } from "./fonts";
import { Bag } from "./bag";
import { QaOverlay } from "./qa-overlay";

import { ShopProvider } from "./shop";

export function Providers({ children }: { children: ReactNode }) {
  return (
    <ShopProvider>
      {children}
      <Bag />
      <QaOverlay />
      <Toast.Provider placement="bottom start" className={`${fontVars} lab-overlay`} />
    </ShopProvider>
  );
}
