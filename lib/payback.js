// Spotting "expenses" that were really someone paying someone back. Shared by server and client.
const WORDS = /\b(settle|settled|settlement|pay ?back|paid back|repay|repaid|return(ed)?|refund|transfer(red)?|sent|owed?|udhaar|hisaab)\b/i;

export function titleLooksLikePayback(title) { return WORDS.test(title || ''); }

export function looksLikePayback(e) {
  if (!e || e.type !== 'expense' || e.personal) return false;
  const payers = Object.keys(e.paidBy || {}), owed = Object.keys(e.owed || {});
  const oneToOne = payers.length === 1 && owed.length === 1 && owed[0] !== payers[0];
  return oneToOne || (payers.length === 1 && titleLooksLikePayback(e.title));
}

/** Best guess of who paid whom, and whether converting leaves balances exactly as they are. */
export function suggestedPair(e) {
  const payers = Object.entries(e.paidBy || {}).sort((a, b) => b[1] - a[1]);
  const from = payers[0]?.[0];
  const others = Object.entries(e.owed || {}).filter(([id]) => id !== from).sort((a, b) => b[1] - a[1]);
  const to = others[0]?.[0];
  const owedKeys = Object.keys(e.owed || {});
  const exact = payers.length === 1 && owedKeys.length === 1 && owedKeys[0] === to;
  return { from, to, exact };
}
