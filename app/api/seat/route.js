import { requireUser, json, handle } from '../../../lib/auth.js';
import { frontSeat } from '../../../lib/store.js';
export const dynamic = 'force-dynamic';
export const POST = handle(async (req) => json({ draw: await frontSeat(await requireUser(), await req.json()) }));
