import { requireUser, json, handle } from '../../../lib/auth.js';
import { getRates } from '../../../lib/rates.js';
export const dynamic = 'force-dynamic';
export const POST = handle(async () => { await requireUser(); return json(await getRates(true)); });
