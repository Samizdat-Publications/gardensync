// Gardens from older versions. Only people who have one ever download this.
import { fromV7, readV7 } from './v7';
import { fromV8, readV8, type Brought } from './v8';

/** A saved file from version 7 or 8, or null when it is neither. */
export const fromOld = (data: unknown, year: number): Brought | null => fromV8(data) ?? fromV7(data, year);
/** What version 7 or 8 left in this browser. The newer one wins; neither is changed. */
export const readOld = (kv: Pick<Storage, 'getItem'>, year: number): Brought | null => readV8(kv) ?? readV7(kv, year);
