// ─────────────────────────────────────────────────────────────
//  TRIP CONFIG — edit this file, then redeploy.
//  PINs are NOT here. Set them in the Vercel env var TRIP_PINS
//  e.g.  TRIP_PINS = abhishek:4821,ayush:7302,neelabh:1199,ishan:5560,sanyam:2718
// ─────────────────────────────────────────────────────────────

export const TRIP = {
  appName: 'Hisaab', // the app's name — home-screen icon, title, login
  name: 'Sri Lanka', // the trip, shown as a tag under the app name
  subtitle: 'Dec 2026',
  startDate: '2026-12-14', // YYYY-MM-DD — used for "Day 3 of 9" and per-day charts
  endDate: '2026-12-22',

  // Admin: the only person who can change trip settings (rates, markup, budget).
  admin: 'abhishek',

  // Everything is settled in this currency.
  baseCurrency: 'INR',

  // Quick-pick currencies at the top of the currency list. ANY currency can still be
  // picked from "All currencies" — it uses the live rate (+ markup for card/UPI).
  currencies: ['LKR', 'INR', 'USD', 'EUR'],

  // Up to 8 people. `id` is the login handle (lowercase, no spaces).
  // Avatar colours are assigned automatically in this order.
  members: [
    { id: 'abhishek', name: 'Abhishek' },
    { id: 'ayush', name: 'Ayush' },
    { id: 'neelabh', name: 'Neelabh' },
    { id: 'ishan', name: 'Ishan' },
    { id: 'sanyam', name: 'Sanyam' },
  ],

  // Quick-pick chips on the add screen. Free text also allowed.
  places: ['Colombo', 'Sigiriya', 'Kandy', 'Nuwara Eliya', 'Ella', 'Yala', 'Mirissa', 'Galle', 'Airport'],

  // Starting values for trip settings. After first launch these live in the
  // database and are edited from Settings inside the app.
  defaults: {
    markupPct: 3.5, // % added on top of the live mid-market rate for CARD / UPI payments
    budgetPerPerson: 0, // INR, 0 = no budget
    // "Locked" rates: 1 unit of currency = `rate` INR. Add e.g. a USD cash rate in Settings if you carry dollars.
    fixedRates: [
      // Cash payments use the locked rate whose label contains "Cash". Card/UPI use live + markup.
      { id: 'fx-cash-lkr', currency: 'LKR', label: 'Cash (money changer)', rate: 0.29 },
      { id: 'fx-cash-usd', currency: 'USD', label: 'Cash (money changer)', rate: 94 },
    ],
  },
};

// Categories → tiles on the add screen. Order = display order.
export const CATEGORIES = [
  { id: 'food', label: 'Food', emoji: '🍛' },
  { id: 'drinks', label: 'Drinks', emoji: '🍹' },
  { id: 'stay', label: 'Stay', emoji: '🏨' },
  { id: 'tuk', label: 'Tuk-tuk', emoji: '🛺' },
  { id: 'car', label: 'Car rental', emoji: '🚙' },
  { id: 'fuel', label: 'Fuel / Tolls', emoji: '⛽' },
  { id: 'train', label: 'Train/Bus', emoji: '🚂' },
  { id: 'flights', label: 'Flights', emoji: '✈️' },
  { id: 'activity', label: 'Activities', emoji: '🐘' },
  { id: 'tickets', label: 'Tickets', emoji: '🎟️' },
  { id: 'groceries', label: 'Groceries', emoji: '🛒' },
  { id: 'shopping', label: 'Shopping', emoji: '🛍️' },
  { id: 'sim', label: 'SIM / Data', emoji: '📶' },
  { id: 'visa', label: 'Visa / ETA', emoji: '🛂' },
  { id: 'tips', label: 'Tips', emoji: '🙏' },
  { id: 'fees', label: 'Fees / ATM', emoji: '🏧' },
  { id: 'other', label: 'Other', emoji: '📦' },
];

export const METHODS = [
  { id: 'cash', label: 'Cash', emoji: '💵' },
  { id: 'card', label: 'Card', emoji: '💳' },
  { id: 'upi', label: 'UPI', emoji: '📲' },
  { id: 'other', label: 'Other', emoji: '•' },
];

export const CURRENCY_META = {
  INR: { symbol: '₹', name: 'Indian Rupee', flag: '🇮🇳', decimals: 0 },
  LKR: { symbol: 'Rs', name: 'Sri Lankan Rupee', flag: '🇱🇰', decimals: 0 },
  USD: { symbol: '$', name: 'US Dollar', flag: '🇺🇸', decimals: 2 },
  EUR: { symbol: '€', name: 'Euro', flag: '🇪🇺', decimals: 2 },
  AED: { symbol: 'AED', name: 'UAE Dirham', flag: '🇦🇪', decimals: 2 },
  THB: { symbol: '฿', name: 'Thai Baht', flag: '🇹🇭', decimals: 0 },
  SGD: { symbol: 'S$', name: 'Singapore Dollar', flag: '🇸🇬', decimals: 2 },
};

// Categorical palette (validated for colour-blind separation), assigned to members in order.
export const MEMBER_COLORS = ['#257de0', '#f47230', '#00b894', '#d28e05', '#e24d8b', '#008a17', '#6a4ce2', '#ec4647'];

export function membersWithColors() {
  return TRIP.members.map((m, i) => ({ ...m, color: MEMBER_COLORS[i % MEMBER_COLORS.length], initial: m.name.trim()[0].toUpperCase() }));
}
