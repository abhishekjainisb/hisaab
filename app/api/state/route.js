import { requireUser, json, handle } from '../../../lib/auth.js';
import { getState } from '../../../lib/store.js';
export const dynamic = 'force-dynamic';
export const GET = handle(async () => json(await getState(await requireUser())));
