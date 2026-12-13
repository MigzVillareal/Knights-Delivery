// Customer / Student Requests API Service

import { apiRequest } from './client.js';
import { DAILY_JOE_MENU, FIXED_DELIVERY_FEE, formatOrderId } from '../data.js';
import restaurantMenusXml from '../data/restaurant_menus.xml?raw';
export { formatOrderId };

const MENU_PRICE_LOOKUP = (() => {
  const byRestaurant = new Map();
  const globalPrices = new Map();

  const dailyJoeMap = new Map();
  for (const item of DAILY_JOE_MENU) {
    const key = item.name.toLowerCase();
    dailyJoeMap.set(key, item.price);
    globalPrices.set(key, item.price);
  }
  byRestaurant.set('daily joe', dailyJoeMap);

  if (typeof DOMParser !== 'undefined' && restaurantMenusXml) {
    try {
      const doc = new DOMParser().parseFromString(restaurantMenusXml, 'application/xml');
      for (const restaurant of doc.querySelectorAll('restaurant')) {
        const restaurantName = (restaurant.getAttribute('name') || '').trim().toLowerCase();
        const rMap = new Map();
        for (const item of restaurant.querySelectorAll('item')) {
          const itemName = (item.querySelector(':scope > name')?.textContent || '').trim();
          if (!itemName) continue;
          const directPrice = Number(item.querySelector(':scope > price')?.textContent || 0);
          if (directPrice > 0) {
            const key = itemName.toLowerCase();
            rMap.set(key, directPrice);
            if (!globalPrices.has(key)) globalPrices.set(key, directPrice);
          }
          for (const variant of item.querySelectorAll(':scope > variants > variant')) {
            const variantName = (variant.getAttribute('name') || '').trim();
            const variantPrice = Number(variant.querySelector(':scope > price')?.textContent || 0);
            if (variantName && variantPrice > 0) {
              const key = `${itemName} (${variantName})`.toLowerCase();
              rMap.set(key, variantPrice);
              if (!globalPrices.has(key)) globalPrices.set(key, variantPrice);
            }
          }
        }
        if (restaurantName) byRestaurant.set(restaurantName, rMap);
      }
    } catch {
      // ignore XML parse errors
    }
  }

  return { byRestaurant, globalPrices };
})();

export function computeMenuSubtotal(itemsText, pickupAddress = '') {
  if (!itemsText || typeof itemsText !== 'string') return 0;
  const rMap = pickupAddress
    ? MENU_PRICE_LOOKUP.byRestaurant.get(String(pickupAddress).trim().toLowerCase())
    : null;
  let total = 0;
  for (const part of itemsText.split(',')) {
    const trimmed = part.trim();
    const match = trimmed.match(/^(?:(\d+)\s*x\s+)?(.+)$/i);
    const qty = match && match[1] ? Number(match[1]) : 1;
    const name = (match ? match[2] : trimmed).trim().toLowerCase();
    const price = rMap?.get(name) ?? MENU_PRICE_LOOKUP.globalPrices.get(name);
    if (price) total += price * qty;
  }
  return total;
}

const STATUS_STAGE_MAP = {
  finding: 0,
  accepted: 2,
  picked: 3,
  in_progress: 4,
  on_way: 4,
  arriving: 4,
  delivered: 5,
  completed: 5,
  cancelled: 0,
};

const ORDER_CACHE_KEY = 'knights_order_details_cache';

export function getCachedOrder(id) {
  if (!id) return null;
  try {
    const raw = localStorage.getItem(ORDER_CACHE_KEY);
    const cache = raw ? JSON.parse(raw) : {};
    return cache[id] || null;
  } catch {
    return null;
  }
}

export function cacheOrderDetails(id, details) {
  if (!id || !details) return;
  try {
    const raw = localStorage.getItem(ORDER_CACHE_KEY);
    const cache = raw ? JSON.parse(raw) : {};
    cache[id] = { ...(cache[id] || {}), ...details };
    localStorage.setItem(ORDER_CACHE_KEY, JSON.stringify(cache));
  } catch {
    // ignore local storage errors
  }
}

const DEFAULT_PICKUPS = {
  food: "Bam-Bam's Canteen",
  supplies: 'Daily Joe',
  errands: 'Xavier Hall',
};

const DEFAULT_DROPOFFS = {
  food: 'Phelan',
  supplies: 'Alingal',
  errands: 'Bonoan',
};

/**
 * Normalizes backend request record into the format expected by the frontend UI
 */
export function normalizeRequest(raw) {
  if (!raw || typeof raw !== 'object') return null;

  // The API uses `open` for posted requests; the UI calls that state `finding`.
  const status = raw.status === 'open' ? 'finding' : (raw.status || 'finding');

  let rawFee = FIXED_DELIVERY_FEE;
  const quoteMinor = raw.quote?.deliveryFeeMinor ?? raw.quote?.delivery_fee_minor ?? raw.fee_snapshot?.delivery_fee_minor;
  if (quoteMinor !== undefined && quoteMinor !== null) {
    rawFee = Math.round(Number(quoteMinor) / 100) || FIXED_DELIVERY_FEE;
  } else if (raw.fee !== undefined && raw.fee !== null) {
    rawFee = Number(raw.fee) || FIXED_DELIVERY_FEE;
  }
  const fee = rawFee;
  const tip = 0;

  let formattedTime = 'Just now';
  const createdDate = raw.createdAt || raw.created_at;
  if (createdDate) {
    try {
      const d = new Date(createdDate);
      formattedTime = d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
    } catch {
      formattedTime = 'Recent';
    }
  }

  const cat = String(raw.category || raw.cat || 'food').toLowerCase().trim();

  const cached = raw.id ? getCachedOrder(raw.id) : null;

  let items = raw.item_details || raw.itemDetails || null;
  if (!items && cached?.items) {
    items = cached.items;
  }
  if (!items) {
    const rawSummary = raw.itemSummary || raw.item_summary;
    if (rawSummary && !rawSummary.startsWith('Request in ')) {
      items = rawSummary;
    } else {
      items = 'Order details pending';
    }
  }
  const title = (raw.title && !raw.title.startsWith('Request in '))
    ? raw.title
    : (cached?.title && !cached.title.startsWith('Request in ') ? cached.title : items);

  let pickup = null;
  if (typeof raw.pickup === 'object' && raw.pickup?.address) {
    pickup = raw.pickup.address;
  } else if (typeof raw.pickup === 'string' && raw.pickup.trim() && raw.pickup !== 'Campus Pickup') {
    pickup = raw.pickup.trim();
  } else if (raw.pickupAddress && raw.pickupAddress !== 'Campus Pickup') {
    pickup = raw.pickupAddress;
  } else if (raw.pickup_address && raw.pickup_address !== 'Campus Pickup') {
    pickup = raw.pickup_address;
  } else if (raw.pickupArea && raw.pickupArea !== 'Campus Pickup') {
    pickup = raw.pickupArea;
  } else if (raw.pickup_area && raw.pickup_area !== 'Campus Pickup') {
    pickup = raw.pickup_area;
  }

  if ((!pickup || pickup === 'Campus Pickup') && cached?.pickup) {
    pickup = cached.pickup;
  }
  if (!pickup || pickup === 'Campus Pickup') {
    pickup = 'Pickup not specified';
  }

  let dropoff = null;
  if (typeof raw.dropoff === 'object' && raw.dropoff?.address) {
    dropoff = raw.dropoff.address;
  } else if (typeof raw.dropoff === 'string' && raw.dropoff.trim() && !raw.dropoff.startsWith('Campus Drop')) {
    dropoff = raw.dropoff.trim();
  } else if (raw.dropoffAddress && !raw.dropoffAddress.startsWith('Campus Drop')) {
    dropoff = raw.dropoffAddress;
  } else if (raw.dropoff_address && !raw.dropoff_address.startsWith('Campus Drop')) {
    dropoff = raw.dropoff_address;
  } else if (raw.dropoffArea && !raw.dropoffArea.startsWith('Campus Drop')) {
    dropoff = raw.dropoffArea;
  } else if (raw.dropoff_area && !raw.dropoff_area.startsWith('Campus Drop')) {
    dropoff = raw.dropoff_area;
  }

  if ((!dropoff || dropoff.startsWith('Campus Drop')) && cached?.dropoff) {
    dropoff = cached.dropoff;
  }
  if (!dropoff || dropoff.startsWith('Campus Drop')) {
    dropoff = 'Drop-off not specified';
  }

  const customerId = raw.customer_id || raw.customerId || cached?.customerId || null;

  const courierName = raw.courier_name
    || raw.courierName
    || raw.runner_name
    || raw.runnerName
    || raw.courier?.displayName
    || raw.courier?.display_name
    || raw.courier?.name
    || raw.runner?.displayName
    || raw.runner?.display_name
    || raw.runner?.name
    || null;

  const courierPhone = raw.courier_phone
    || raw.courierPhone
    || raw.runner_phone
    || raw.runnerPhone
    || raw.courier?.phone
    || raw.runner?.phone
    || '';

  const estimateMinor = raw.customerEstimateMinor ?? raw.customer_estimate_minor ?? raw.customerEstimate?.amountMinor;
  const estimatePhp = estimateMinor !== undefined && estimateMinor !== null ? Math.round(Number(estimateMinor) / 100) : 0;
  let itemTotal = Number(raw.itemTotal ?? raw.item_total ?? cached?.itemTotal ?? 0) || 0;
  if (!itemTotal && estimatePhp > fee) {
    itemTotal = estimatePhp - fee;
  }
  if (!itemTotal) {
    itemTotal = computeMenuSubtotal(items, pickup);
  }
  const totalAmount = itemTotal > 0 ? itemTotal + fee : fee;

  const customerName = raw.customer_name
    || raw.customerName
    || raw.customer?.name
    || raw.customer?.displayName
    || raw.customer?.display_name
    || (raw.student && raw.student !== 'Student' ? raw.student : null)
    || cached?.customerName
    || null;

  const customerPhone = raw.customer_phone
    || raw.customerPhone
    || raw.customer?.phone
    || raw.phone
    || cached?.customerPhone
    || '';

  const id = raw.id || `REQ-${Date.now()}`;

  return {
    id,
    shortId: formatOrderId(id),
    title,
    cat,
    items,
    pickup,
    pickupInstructions: typeof raw.pickup === 'object' ? (raw.pickup?.instructions || '') : (raw.pickup_instructions || ''),
    dropoff,
    dropoffInstructions: typeof raw.dropoff === 'object' ? (raw.dropoff?.instructions || '') : (raw.dropoff_instructions || ''),
    status,
    stage: STATUS_STAGE_MAP[status] ?? 0,
    fee,
    itemTotal,
    totalAmount,
    tip,
    time: raw.time || formattedTime,
    notes: raw.handoff_note || raw.handoffNote || '',
    runnerId: raw.assigned_runner_id || raw.assignedRunnerId || raw.courier?.id || raw.runner?.id || null,
    courierName,
    courierPhone,
    customerId,
    customerName,
    customerPhone,
    student: customerName || 'Student',
    phone: customerPhone,
    deliveryPinVerifiedAt: raw.delivery_pin_verified_at || raw.deliveryPinVerifiedAt || null,
    raw,
  };
}

/**
 * Fetch caller's list of requests
 */
export async function fetchRequests({ limit = 20, cursor } = {}) {
  const query = new URLSearchParams();
  if (limit) query.set('limit', String(limit));
  if (cursor) query.set('cursor', String(cursor));

  const endpoint = `/requests${query.toString() ? `?${query.toString()}` : ''}`;
  const response = await apiRequest(endpoint, { method: 'GET' });
  const list = Array.isArray(response) ? response : (response?.data || []);
  const normalizedList = list.map(normalizeRequest).filter(Boolean);
  normalizedList.forEach(item => {
    if (item?.id) {
      cacheOrderDetails(item.id, {
        pickup: item.pickup,
        dropoff: item.dropoff,
        items: item.items,
        cat: item.cat,
        customerId: item.customerId,
      });
    }
  });
  return normalizedList;
}

/**
 * Fetch single request details by ID
 */
export async function fetchRequestById(requestId) {
  const response = await apiRequest(`/requests/${requestId}`, { method: 'GET' });
  const normalized = normalizeRequest(response?.data || response);
  if (normalized?.id) {
    cacheOrderDetails(normalized.id, {
      pickup: normalized.pickup,
      dropoff: normalized.dropoff,
      items: normalized.items,
      cat: normalized.cat,
      customerId: normalized.customerId,
    });
  }
  return normalized;
}

/**
 * Fetch the delivery PIN for the caller's own accepted request.
 * The PIN is intentionally never cached in local storage.
 */
export async function fetchDeliveryPin(requestId) {
  const response = await apiRequest(`/requests/${requestId}/delivery-pin`, { method: 'GET' });
  const pin = response?.data?.pin ?? response?.pin;
  if (typeof pin !== 'string' || !/^[0-9]{4}$/.test(pin)) {
    const error = new Error('Delivery PIN is not available.');
    error.code = 'DELIVERY_PIN_NOT_AVAILABLE';
    throw error;
  }
  return pin;
}

/**
 * Create a new delivery request
 */
export async function createRequest({
  category = 'food',
  itemDetails,
  pickupAddress,
  pickupInstructions = null,
  dropoffAddress,
  dropoffInstructions = null,
  handoffNote = null,
  customerEstimate = { amountMinor: 2000, currency: 'PHP' },
}) {
  const cat = String(category || 'food').toLowerCase().trim();
  const defaultPickup = DEFAULT_PICKUPS[cat] || "Bam-Bam's Canteen";
  const defaultDropoff = DEFAULT_DROPOFFS[cat] || 'Phelan';

  const chosenPickup = String(pickupAddress || defaultPickup).trim();
  const chosenDropoff = String(dropoffAddress || defaultDropoff).trim();

  const payload = {
    category: cat,
    itemDetails: String(itemDetails || '').trim(),
    pickup: {
      address: chosenPickup,
      instructions: pickupInstructions ? String(pickupInstructions).trim() : null,
    },
    dropoff: {
      address: chosenDropoff,
      instructions: dropoffInstructions ? String(dropoffInstructions).trim() : null,
    },
    handoffNote: handoffNote ? String(handoffNote).trim() : null,
    customerEstimate: {
      amountMinor: Math.round(Number(customerEstimate?.amountMinor) || 2000),
      currency: customerEstimate?.currency || 'PHP',
    },
  };

  const response = await apiRequest('/requests', {
    method: 'POST',
    body: payload,
  });

  const normalized = normalizeRequest(response?.data || response);
  if (normalized?.id) {
    cacheOrderDetails(normalized.id, {
      pickup: chosenPickup,
      dropoff: chosenDropoff,
      items: payload.itemDetails,
      title: payload.itemDetails,
      cat: payload.category,
    });
    normalized.pickup = chosenPickup;
    normalized.dropoff = chosenDropoff;
    normalized.items = payload.itemDetails;
    normalized.title = payload.itemDetails;
  }

  return normalized;
}

export async function cancelRequest(requestId) {
  const response = await apiRequest(`/requests/${requestId}/cancel`, { method: 'POST' });
  return normalizeRequest(response?.data || response);
}

/**
 * Fetch request lifecycle events/timeline
 */
export async function fetchRequestEvents(requestId) {
  const response = await apiRequest(`/requests/${requestId}/events`, { method: 'GET' });
  return Array.isArray(response) ? response : (response?.data || []);
}

/**
 * Report an issue on an order
 */
export async function reportRequestIssue(requestId, { reason, description }) {
  const response = await apiRequest(`/requests/${requestId}/issues`, {
    method: 'POST',
    body: { reason, description },
  });
  return normalizeRequest(response?.data || response);
}
