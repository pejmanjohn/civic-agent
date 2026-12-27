import { UserError } from "./errors.ts";
import { correctCard } from "./corrected.ts";
import type { Card } from "./place.ts";

export function cardFile(id: string) {
  let hash = 0x811c9dc5;
  for (const byte of new TextEncoder().encode(id)) hash = Math.imul(hash ^ byte, 0x01000193);
  return "/cards/" + id.split("/")[0] + "/" + (hash & 63).toString(16).padStart(2, "0") + ".json";
}

export async function cardFor(assets: Fetcher, id: string) {
  // The asset binding only uses the path. Vite also checks that the host is local.
  const response = await assets.fetch("http://localhost" + cardFile(id));
  if (!response.ok) throw new UserError("The place directory is unavailable. Try again later.");
  const card = (await response.json<Record<string, Card>>())[id];
  if (!card) throw new UserError("Unknown place. Give its name and state, or its exact id.");
  return correctCard(card);
}
