const pattern = /https?:\/\/(www\.)?[-a-zA-Z0-9@:%._+~#=]{1,256}\.[a-zA-Z0-9()]{1,6}\b([-a-zA-Z0-9()@:%_+.~#?&//=]*)/

export const validURL = (value: string) => pattern.test(value)

/** "https://www.example.com/a/b" -> "www.example.com". Anything that is not a URL comes back unchanged. */
export function formatURL(value: string) {
  try {
    return new URL(value).host
  } catch {
    return value
  }
}
