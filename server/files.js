import { rename } from 'node:fs/promises';
import { setTimeout as pause } from 'node:timers/promises';

const BUSY = new Set(['EPERM', 'EACCES', 'EBUSY']);
const ATTEMPTS = 6;

/** Puts a finished file in the place of the old one. On Windows an antivirus can hold the old file for a moment. */
export async function replaceFile(from, to, { move = rename, wait = 40 } = {}) {
  for (let attempt = 1; ; attempt += 1) {
    try {
      return await move(from, to);
    } catch (error) {
      if (attempt === ATTEMPTS || !BUSY.has(error.code)) throw error;
      await pause(wait * 2 ** (attempt - 1));
    }
  }
}
