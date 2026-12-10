/** Whether a typed confirmation matches a name, ignoring case and extra spaces (deleting a household). */
export function confirmsName(typed: string, name: string): boolean {
  const norm = (s: string) => s.trim().replace(/\s+/g, ' ').toLowerCase()
  return norm(typed) !== '' && norm(typed) === norm(name)
}
