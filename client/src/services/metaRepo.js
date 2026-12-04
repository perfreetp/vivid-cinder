import { getDB } from './db.js';
import { STORES } from '../utils/constants.js';

export async function getMeta(key) {
  const row = await (await getDB()).get(STORES.META, key);
  return row ? row.value : undefined;
}

export async function setMeta(key, value) {
  await (await getDB()).put(STORES.META, { key, value });
}
