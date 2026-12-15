/** URL-safe form of a name, used for client links, project anchors and Pandle references. */
export function safeURL(value: string) {
  return encodeURIComponent(value.replaceAll(' ', '-').toLowerCase())
}
