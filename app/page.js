import { currentUser } from '../lib/auth.js';
import { getState } from '../lib/store.js';
import { membersWithColors, TRIP } from '../trip.config.js';
import App from '../components/App.js';
import Login from '../components/Login.js';

export const dynamic = 'force-dynamic';

export default async function Page() {
  const me = await currentUser();
  if (!me) return <Login members={membersWithColors()} appName={TRIP.appName} tripName={TRIP.name} subtitle={TRIP.subtitle} />;
  let initial = null;
  try { initial = await getState(me); } catch (e) { console.error(e); }
  return <App initial={initial} me={me} />;
}
