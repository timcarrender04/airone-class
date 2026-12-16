"use client";

import { Toast } from "@heroui/react";
import type { ReactNode } from "react";
import { fontVars } from "./fonts";
import { Bag } from "./bag";

import { ShopProvider } from "./shop";
import { StockProvider } from "./stock";

export function Providers({ children }: { children: ReactNode }) {
  return (
    <ShopProvider>
      <StockProvider>
        {children}
        <Bag />
        <Toast.Provider placement="bottom start" className={`${fontVars} lab-overlay`} />
      </StockProvider>
    </ShopProvider>
  );
}
