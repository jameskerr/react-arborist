import React, { createContext, useContext } from "react";
import type { TreeApi } from "./interfaces/tree-api.js";

export const TreeApiContext = createContext<TreeApi<any> | null>(null);

export function useTreeApi<T>() {
  const value = useContext<TreeApi<T> | null>(
    TreeApiContext as unknown as React.Context<TreeApi<T> | null>,
  );
  if (value === null) throw new Error("No Tree Api Provided");
  return value;
}

export const DataUpdatesContext = createContext<number>(0);

export function useDataUpdates() {
  useContext(DataUpdatesContext);
}
