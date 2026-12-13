import { fileURLToPath } from 'node:url';
import { checkReceipts } from './receipts.mjs';

const count = checkReceipts(fileURLToPath(new URL('../../', import.meta.url)));
console.log('Receipt schema passed for ' + count + ' files.');
