import { requireUser, json, handle } from '../../../lib/auth.js';
import { updateSettings } from '../../../lib/store.js';
export const dynamic = 'force-dynamic';
export const PUT = handle(async (req) => json({ settings: await updateSettings(await requireUser(), await req.json()) }));
