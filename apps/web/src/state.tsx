import { createContext, useContext, type ReactNode } from "react";
import type { Data } from "./types";
export const AppContext = createContext<{
  data: Data;
  busy: boolean;
  refresh: () => Promise<void>;
  run: (
    task: () => Promise<unknown>,
    message: string,
    close?: boolean,
  ) => Promise<boolean>;
  modal: (content: ReactNode) => void;
  close: () => void;
  print: (content: ReactNode) => void;
  go: (route: string) => void;
}>(null!);
export const useApp = () => useContext(AppContext);
