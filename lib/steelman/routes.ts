import type { Direction } from "../centaur/contracts";

export function casePath(assetId: number, side: Direction) {
  return `/case/${assetId}/${side}`;
}

export function readIntent(asset: string, side: string | undefined): { asset: string; side: Direction } {
  const query = asset.trim();
  const phrase = /^(long|short)\s+(\S.{0,63})$/i.exec(query);
  return { asset: (phrase?.[2] ?? query).trim().slice(0, 64), side: (phrase?.[1].toLowerCase() ?? side) === "short" ? "short" : "long" };
}

export function utcTime(value: string) {
  return `${new Date(value).toISOString().slice(0, 16).replace("T", " ")} UTC`;
}
