// An exported file carries its icons inside it and asks the network for
// none: once these are set, an icon comes from here or is drawn as a mark.
let icons: Record<string, string> | null = null

export function setEmbeddedIcons(next: Record<string, string>) {
  icons = next
}

// The icon for a host, an empty string when the file carries none for it,
// or null on the live page, where icons are asked of a public index.
export function embeddedIcon(host: string): string | null {
  return icons ? (icons[host] ?? '') : null
}
