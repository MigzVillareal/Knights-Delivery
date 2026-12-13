import { useState } from 'react';
import { CATS, formatOrderId } from '../../data.js';
import './ActivityPage.css';

const STATUS_ALL_LABEL = {
  awaiting_policy: 'Pending policy',
  finding:   'Finding courier',
  accepted:  'Heading to pickup',
  picked:    'Order picked up',
  in_progress: 'Picked up · heading to drop-off',
  on_way:    'Picked up · heading to drop-off',
  arriving:  'Picked up · heading to drop-off',
  delivered: 'Delivered',
  completed: 'Delivered',
  cancelled: 'Cancelled',
};

const STATUS_ALL_CLS = {
  awaiting_policy: 'st-finding',
  finding:   'st-finding',
  accepted:  'st-accepted',
  picked:    'st-onway',
  in_progress: 'st-onway',
  on_way:    'st-onway',
  arriving:  'st-onway',
  delivered: 'st-delivered',
  completed: 'st-delivered',
  cancelled: 'st-cancelled',
};

const ONGOING = ['awaiting_policy', 'finding', 'accepted', 'picked', 'in_progress', 'on_way', 'arriving'];
const COMPLETED = ['delivered', 'completed'];
const CANCELLED = ['cancelled'];

export default function ActivityPage({ state, onNavigate }) {
  const [tab, setTab] = useState('all');
  const orders = state.orders || [];

  const filtered = tab === 'all'
    ? orders
    : tab === 'ongoing'
    ? orders.filter(o => ONGOING.includes(o.status))
    : tab === 'completed'
    ? orders.filter(o => COMPLETED.includes(o.status))
    : orders.filter(o => CANCELLED.includes(o.status));

  const stats = [
    { icon: 'fa-box',          iconClass: 'stat-icon-total',     label: 'Total Orders',  value: orders.length, delta: '' },
    { icon: 'fa-circle-check', iconClass: 'stat-icon-completed', label: 'Completed',     value: orders.filter(o => COMPLETED.includes(o.status)).length, delta: '' },
    { icon: 'fa-peso-sign',    iconClass: 'stat-icon-spent',     label: 'Total Spent',   value: `₱${orders.reduce((acc, o) => acc + (Number(o.fee) || 0) + (Number(o.tip) || 0), 0)}`, delta: '' },
  ];

  return (
    <section className="page active" id="page-activity">
      {/* Stat cards */}
      <div className="statgrid" id="statGrid">
        {stats.map(s => (
          <div key={s.label} className="statcard">
            <div className={`sicon ${s.iconClass}`}>
              <i className={`fa-solid ${s.icon}`} />
            </div>
            <div>
              <b>{s.value}</b>
              <small>{s.label}</small>
              {s.delta && <span className="sdelta">{s.delta}</span>}
            </div>
          </div>
        ))}
      </div>

      {/* Tabs */}
      <div className="tabs" id="actTabs">
        {['all','ongoing','completed','cancelled'].map(t => (
          <button key={t} className={`filterchip${tab === t ? ' active' : ''}`} onClick={() => setTab(t)}>
            {t.charAt(0).toUpperCase() + t.slice(1)}
          </button>
        ))}
      </div>

      {/* Table */}
      <div className="panel activity-panel">
        <div className="thead">
          <span>Order</span><span>Category</span><span>Status</span><span>Date</span><span>Total</span><span />
        </div>
        <div id="actList">
          {filtered.length === 0 ? (
            <div className="emptydesk activity-empty">
              <div className="esi"><i className="fa-solid fa-inbox" /></div>
              <h3>No orders here</h3>
            </div>
          ) : filtered.map(order => {
            const cat = CATS[order.cat];
            return (
              <div
                key={order.id}
                className={`trow${onNavigate ? ' is-clickable' : ''}`}
                onClick={() => onNavigate && onNavigate('tracking', order.id)}
              >
                <div className="tcell">
                  <b>{order.shortId || formatOrderId(order.id)}</b>
                  <small>{order.items}</small>
                </div>
                <div className="tcell">
                  <span
                    className={`badge bg-${cat?.cls === 'food' ? 'yellow' : cat?.cls === 'errands' ? 'ok' : 'info'}`}
                    title={cat?.name || 'Other'}
                    aria-label={cat?.name || 'Other'}
                    style={{ padding: '6px 10px' }}
                  >
                    <i className={`fa-solid fa-${cat?.desktop_icon || 'box'}`} />
                    {cat?.drinksIcon && <i className={cat.drinksIcon} />}
                  </span>
                </div>
                <div className="tcell">
                  <span className={`status ${STATUS_ALL_CLS[order.status] || 'st-finding'}`}>
                    {STATUS_ALL_LABEL[order.status] || order.status}
                  </span>
                </div>
                <div className="tcell">
                  <span className="rdate">{order.time}</span>
                </div>
                <div className="tcell">
                  <span className="amount">₱{(order.fee || 0) + (order.tip || 0)}</span>
                </div>
                <div>
                  <button
                    className="minibtn"
                    type="button"
                    onClick={e => {
                      e.stopPropagation();
                      if (onNavigate) onNavigate('tracking', order.id);
                    }}
                  >
                    View
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
