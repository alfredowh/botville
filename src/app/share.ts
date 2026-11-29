import { validateLayout } from "../core/scenario";
import type { Layout } from "../core/types";

/** Share links: the home and fleet, deflated and base64url-encoded in the URL hash
 * (`#home=...`), so a link works on any static host and nothing is uploaded anywhere. */

const PREFIX = "#home=";

function toB64url(bytes: Uint8Array): string {
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromB64url(s: string): Uint8Array {
  const b = atob(s.replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(b, (c) => c.charCodeAt(0));
}

async function pipe(bytes: Uint8Array, t: CompressionStream | DecompressionStream) {
  const stream = new Blob([bytes as BlobPart]).stream().pipeThrough(t);
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

export async function shareLink(layout: Layout, fleet: string[]): Promise<string> {
  const json = new TextEncoder().encode(JSON.stringify({ layout, fleet }));
  const packed = await pipe(json, new CompressionStream("deflate-raw"));
  const url = new URL(window.location.href);
  url.hash = "";
  url.search = "";
  return `${url.toString().replace(/#$/, "")}${PREFIX}${toB64url(packed)}`;
}

/** The home in the current URL, if any (and valid). */
export async function sharedHome(): Promise<{ layout: Layout; fleet: string[] } | null> {
  const h = window.location.hash;
  if (!h.startsWith(PREFIX)) return null;
  try {
    const bytes = await pipe(
      fromB64url(h.slice(PREFIX.length)),
      new DecompressionStream("deflate-raw"),
    );
    const data = JSON.parse(new TextDecoder().decode(bytes)) as {
      layout?: unknown;
      fleet?: unknown;
    };
    if (validateLayout(data.layout)) return null;
    const fleet = Array.isArray(data.fleet) ? data.fleet.filter((f) => typeof f === "string") : [];
    return { layout: data.layout as Layout, fleet };
  } catch {
    return null;
  }
}
