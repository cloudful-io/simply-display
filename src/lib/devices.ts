/** Rules for tablet names, shared by the approval page and the Devices page. */

export const MAX_DEVICE_NAME = 40

/** The name as the owner typed it (trimmed, spaces collapsed), or a message saying what's wrong. */
export function checkDeviceName(input: string): { ok: true; name: string } | { ok: false; error: string } {
  const name = input.replace(/\s+/g, ' ').trim()
  if (!name) return { ok: false, error: 'Give the tablet a name, such as “Kitchen tablet”.' }
  if ([...name].length > MAX_DEVICE_NAME) return { ok: false, error: `Use up to ${MAX_DEVICE_NAME} characters.` }
  if (/[\u0000-\u001f\u007f]/.test(name)) return { ok: false, error: 'Use letters, numbers and punctuation only.' }
  return { ok: true, name }
}

/** Shown for a code that's wrong, expired or already used: the page doesn't say which. */
export const CODE_DIDNT_MATCH = 'That code didn’t match. Check the code on the tablet and try again.'
