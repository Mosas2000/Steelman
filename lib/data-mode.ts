export type DataMode = "fixture" | "live";

export function parseDataMode(value: string | undefined): DataMode {
  if (value === undefined || value === "fixture") return "fixture";
  if (value === "live") return "live";
  throw new Error("CENTAUR_DATA_MODE must be fixture or live");
}
