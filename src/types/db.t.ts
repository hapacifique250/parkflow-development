import { type db } from '@/db/index.js';

export type Tx = typeof db | Parameters<Parameters<typeof db.transaction>[0]>[0];