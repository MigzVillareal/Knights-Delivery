// Shared data constants for Knights Delivery

export const CATS = {
  food:     { name: 'Food & Drinks', icon: 'fa-solid fa-burger',         drinksIcon: 'fa-solid fa-mug-hot', cls: 'food',     desktop_icon: 'burger' },
  supplies: { name: 'Supplies',      icon: 'fa-solid fa-pen-ruler',      cls: 'supplies', desktop_icon: 'pen-ruler' },
  errands:  { name: 'Errands',       icon: 'fa-solid fa-person-running', cls: 'errands',  desktop_icon: 'person-running' },
};

export function catCls(cat) {
  return `t-${CATS[cat]?.cls || 'neutral'}`;
}

export function formatOrderId(id) {
  if (!id) return '';
  const str = String(id).trim();
  const cleaned = str.replace(/[^a-zA-Z0-9]/g, '');
  if (cleaned.length >= 4) {
    return `#${cleaned.slice(-4).toUpperCase()}`;
  }
  return `#${str.toUpperCase()}`;
}

export const STAGES = [
  { label: 'Request posted',              sub: 'We received your request' },
  { label: 'Courier accepted',            sub: '{courier} accepted your request' },
  { label: 'Courier heading to pickup',   sub: '{courier} is heading to {pickup}' },
  { label: 'Order picked up',              sub: '{courier} picked up your order' },
  { label: 'Courier heading to drop-off', sub: '{courier} is heading to {dropoff}' },
  { label: 'Delivered',                    sub: 'Enjoy! Please rate your courier' },
];

export const STATUS_UI = {
  finding:     { label: 'Finding a courier…',                cls: 'st-finding',   icon: 'fa-circle-dot' },
  accepted:    { label: 'Courier heading to pickup',         cls: 'st-accepted',  icon: 'fa-person-running' },
  picked:      { label: 'Order picked up',                   cls: 'st-onway',     icon: 'fa-box' },
  in_progress: { label: 'Order picked up · heading to drop-off', cls: 'st-onway',     icon: 'fa-person-running' },
  on_way:      { label: 'Order picked up · heading to drop-off', cls: 'st-onway',     icon: 'fa-person-running' },
  arriving:    { label: 'Order picked up · heading to drop-off', cls: 'st-onway',     icon: 'fa-person-running' },
  delivered:   { label: 'Delivered',                          cls: 'st-delivered', icon: 'fa-circle-check' },
  completed:   { label: 'Delivered',                          cls: 'st-delivered', icon: 'fa-circle-check' },
  cancelled:   { label: 'Cancelled',                          cls: 'st-cancelled', icon: 'fa-circle-xmark' },
};

export const COURIER = {
  name: 'Knight Courier',
  initials: 'KC',
};

export const PICKUP_LOCATIONS = [
  "Bam-Bam's Canteen",
  'Daily Joe',
  "Caldi's Kitchen",
  'Bean & Blend',
  'Kitchen Garage',
  "La Playa's",
  'Funhan Mart',
  'Xavier Hall',
  'Canteen (Bonoan)',
];

export const DAILY_JOE_MENU = [
  { id: 'spanish-latte', name: 'Spanish Latte (16oz / Hot)', price: 55 },
  { id: 'caramel-macchiato', name: 'Caramel Macchiato (16oz)', price: 55 },
  { id: 'coco-latte', name: 'Coco Latte (16oz)', price: 55 },
  { id: 'mocha-latte', name: 'Mocha Latte (16oz)', price: 55 },
  { id: 'vanilla-americano', name: 'Vanilla Americano (16oz)', price: 55 },
  { id: 'matcha-latte', name: 'Matcha Latte (16oz / Hot)', price: 55 },
  { id: 'ube-latte', name: 'Ube Latte (16oz)', price: 55 },
  { id: 'strawberry-latte', name: 'Strawberry Latte (16oz)', price: 55 },
];

export const DROPOFF_LOCATIONS = [
  'Phelan',
  'Alingal',
  'Arrupe',
  'Xavier Hall',
  'Covered Court',
  'Santos',
  'Bonoan',
];

export const TIME_OPTIONS = [
  'ASAP (30–45 min)',
  'Today, 6:00pm – 6:30pm',
  'Tomorrow, 9:00am – 9:30am',
];

export const FIXED_DELIVERY_FEE = 20;
export const FEE_BASE = { food: 20, supplies: 20, errands: 20 };

export const FAQ_ITEMS = [
  { q: 'How is the delivery fee calculated?', a: 'All campus deliveries have a fixed delivery fee of ₱20.' },
  { q: 'Can I cancel my order?', a: 'Yes — free cancellation until a courier accepts your request. After acceptance, a ₱10 cancellation fee may apply.' },
  { q: 'What if my item is wrong or missing?', a: 'Tap "Report issue" on your order screen. Our support team responds within 2 minutes, 8am–8pm.' },
];

export const DEFAULT_STATE = () => ({
  user: { id: null, fullName: '', first: '', email: '', sid: '', phone: '' },
  role: 'student',
  dark: false,
  push: true,
  orderUpdates: true,
  loggedIn: false,
  promoDismissed: false,
  trackingOrderId: null,
  reqTab: 'ongoing',
  actTab: 'all',
  courierSubTab: 'available',
  courierOnline: false,
  courierEarnings: 0,
  courierTrips: 0,
  activeCourierOrderId: null,
  availableOrders: [],
  courierTripsLog: [],
  orders: [],
  addresses: [],
  defaultPayment: 'Cash',
  chat: [],
  notifs: [],
  // Loading / error states
  loadingRequests: false,
  requestsError: null,
  loadingCourierQueue: false,
  courierQueueError: null,
  loadingProfile: false,
});
