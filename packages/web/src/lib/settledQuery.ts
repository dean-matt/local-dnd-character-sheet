import type { UseQueryResult } from "@tanstack/react-query";
import { ApiError } from "./api.ts";

/** A row the catalog does not hold, as a typed race's, which grants nothing rather than block. */
export const gone = (query: UseQueryResult) =>
  query.error instanceof ApiError && query.error.status === 404;

/** Read, gone, or never asked for, as a homebrew row's. */
export const settled = (query: UseQueryResult) =>
  query.isSuccess || gone(query) || (query.isPending && query.fetchStatus === "idle");
