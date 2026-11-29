import { formatOrderId } from '../../data.js';

export const ADMIN_SESSION_KEY = 'knights_admin_session';
export const ADMIN_OVERRIDES_KEY = 'knights_admin_orders_override';
const ORDER_CACHE_KEY = 'knights_order_details_cache';

export const ADMIN_CREDENTIALS = [
  {
    username: 'admin1',
    password: 'admin1',
    fullName: 'Neil (Operations Admin)',
    role: 'Super Admin',
    email: 'admin1@knightsdelivery.adnu.edu.ph',
  },
];

export const KNOWN_RIDERS = [
  { id: 'RDR-101', name: 'Marco Reyes', phone: '0917 441 2890', email: 'mreyes@gbox.adnu.edu.ph', status: 'Online', trips: 14 },
  { id: 'RDR-102', name: 'Paolo Santos', phone: '0918 552 9104', email: 'psantos@gbox.adnu.edu.ph', status: 'Online', trips: 9 },
  { id: 'RDR-103', name: 'Aira Mendoza', phone: '0995 310 7742', email: 'amendoza@gbox.adnu.edu.ph', status: 'Busy', trips: 21 },
  { id: 'RDR-104', name: 'Kevin Villanueva', phone: '0927 814 3305', email: 'kvillanueva@gbox.adnu.edu.ph', status: 'Offline', trips: 6 },
];

export const SEED_ADMIN_ORDERS = [
  {
    id: 'ORD-ADNU-9041',
    shortId: '#9041',
    cat: 'food',
    items: '2 pcs Chicken Curry w/ Rice, 1 Iced Tea',
    pickup: "Bam-Bam's Canteen",
    dropoff: 'Phelan',
    status: 'delivered',
    fee: 25,
    tip: 10,
    payment: 'Cash',
    time: '10:15 AM',
    date: 'Today',
    student: 'Miggy Dela Cruz',
    studentEmail: 'mdelacruz@gbox.adnu.edu.ph',
    phone: '0917 204 8811',
    courierName: 'Marco Reyes',
    courierId: 'RDR-101',
    courierPhone: '0917 441 2890',
    notes: 'Extra gravy please, waiting near Phelan 2F lobby.',
    reviewed: true,
    adminNote: 'Verified completed handoff.',
  },
  {
    id: 'ORD-ADNU-9042',
    shortId: '#9042',
    cat: 'printing',
    items: 'Thesis Chapter 1-3 (35 pages, colored)',
    pickup: 'Cyberdome Graphics',
    dropoff: 'Alingal',
    status: 'in_progress',
    fee: 15,
    tip: 5,
    payment: 'E-Wallet',
    time: '11:40 AM',
    date: 'Today',
    student: 'Clarisse Bautista',
    studentEmail: 'cbautista@gbox.adnu.edu.ph',
    phone: '0919 630 4412',
    courierName: 'Aira Mendoza',
    courierId: 'RDR-103',
    courierPhone: '0995 310 7742',
    notes: 'Ringbind with clear acetate cover.',
    reviewed: false,
    adminNote: '',
  },
  {
    id: 'ORD-ADNU-9043',
    shortId: '#9043',
    cat: 'food',
    items: 'Iced Caramel Macchiato + Tuna Sandwich',
    pickup: 'Daily Joe',
    dropoff: 'Xavier Hall',
    status: 'accepted',
    fee: 25,
    tip: 0,
    payment: 'E-Wallet',
    time: '12:05 PM',
    date: 'Today',
    student: 'Rafael Torres',
    studentEmail: 'rtorres@gbox.adnu.edu.ph',
    phone: '0928 772 1903',
    courierName: 'Paolo Santos',
    courierId: 'RDR-102',
    courierPhone: '0918 552 9104',
    notes: 'Less ice.',
    reviewed: false,
    adminNote: '',
  },
  {
    id: 'ORD-ADNU-9044',
    shortId: '#9044',
    cat: 'supplies',
    items: '2 Blue Books, 1 Black G-Tec 0.4',
    pickup: 'Funhan Mart',
    dropoff: 'Santos',
    status: 'finding',
    fee: 20,
    tip: 5,
    payment: 'Cash',
    time: '12:22 PM',
    date: 'Today',
    student: 'Bianca Lim',
    studentEmail: 'blim@gbox.adnu.edu.ph',
    phone: '0917 889 5541',
    courierName: null,
    courierId: null,
    courierPhone: '',
    notes: 'Urgent before 1:00 PM exam.',
    reviewed: false,
    adminNote: '',
  },
  {
    id: 'ORD-ADNU-9045',
    shortId: '#9045',
    cat: 'errands',
    items: 'Pick up PE Uniform & Bottled Water',
    pickup: 'Canteen (Bonoan)',
    dropoff: 'Covered Court',
    status: 'cancelled',
    fee: 30,
    tip: 0,
    payment: 'Cash',
    time: 'Yesterday',
    date: 'Yesterday',
    student: 'Josh Navarro',
    studentEmail: 'jnavarro@gbox.adnu.edu.ph',
    phone: '0998 412 6670',
    courierName: null,
    courierId: null,
    courierPhone: '',
    notes: 'Cancelled by student before pickup.',
    reviewed: true,
    adminNote: 'Cancelled prior to rider assignment. No charge.',
  },
];

export function getStoredAdminSession() {
  try {
    const raw = localStorage.getItem(ADMIN_SESSION_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function setStoredAdminSession(session) {
  try {
    if (!session) {
      localStorage.removeItem(ADMIN_SESSION_KEY);
    } else {
      localStorage.setItem(ADMIN_SESSION_KEY, JSON.stringify(session));
    }
  } catch {
    // ignore storage errors
  }
}

export function getAdminOverrides() {
  try {
    const raw = localStorage.getItem(ADMIN_OVERRIDES_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

export function saveAdminOverride(orderId, patch) {
  if (!orderId) return {};
  try {
    const current = getAdminOverrides();
    const updated = {
      ...current,
      [orderId]: {
        ...(current[orderId] || {}),
        ...patch,
        updatedAt: new Date().toISOString(),
      },
    };
    localStorage.setItem(ADMIN_OVERRIDES_KEY, JSON.stringify(updated));
    return updated;
  } catch {
    return {};
  }
}

export function loadCachedLocalOrders() {
  try {
    const raw = localStorage.getItem(ORDER_CACHE_KEY);
    const cache = raw ? JSON.parse(raw) : {};
    return Object.entries(cache).map(([id, entry]) => ({
      id,
      shortId: formatOrderId(id),
      cat: entry.cat || 'food',
      items: entry.items || entry.title || 'Delivery Order',
      pickup: entry.pickup || "Bam-Bam's Canteen",
      dropoff: entry.dropoff || 'Phelan',
      status: entry.status || 'finding',
      fee: Number(entry.fee) || 25,
      tip: Number(entry.tip) || 0,
      payment: entry.payment || 'Cash',
      time: entry.time || 'Recent',
      date: 'Session',
      student: entry.customerName || 'Student',
      studentEmail: entry.customerEmail || '',
      phone: entry.customerPhone || '',
      courierName: entry.courierName || null,
      courierId: entry.courierId || null,
      courierPhone: entry.courierPhone || '',
      notes: entry.notes || '',
      reviewed: false,
      adminNote: '',
      source: 'local',
    }));
  } catch {
    return [];
  }
}
