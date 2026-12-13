import { useEffect, useRef, useState } from 'react';
import { CATS, DAILY_JOE_MENU, FIXED_DELIVERY_FEE, PICKUP_LOCATIONS, DROPOFF_LOCATIONS } from '../../data.js';
import restaurantMenusXml from '../../data/restaurant_menus.xml?raw';
import './CreatePage.css';

const STEPS = [
  { title: 'Your request', description: 'Choose a category and tell us what you need.' },
  { title: 'Delivery route', description: 'Tell your courier where to pick up and deliver.' },
  { title: 'Review & payment', description: 'Check the details before posting your request.' },
];

const CATEGORY_OPTIONS = [
  { id: 'food', icon: 'fa-burger', drinksIcon: 'fa-mug-hot', label: 'Food & Drinks', cls: 'c-food' },
  { id: 'supplies', icon: 'fa-pen-ruler', label: 'Supplies', cls: 'c-supplies' },
  { id: 'errands', icon: 'fa-person-running', label: 'Errands', cls: 'c-errands' },
];

const PAYMENT_OPTIONS = [
  { id: 'Cash', icon: 'fa-money-bill-wave', label: 'Cash' },
  { id: 'E-Wallet', icon: 'fa-wallet', label: 'E-Wallet' },
];

function parseRestaurantMenus(xml) {
  const document = new DOMParser().parseFromString(xml, 'application/xml');
  return Array.from(document.querySelectorAll('restaurant')).map(restaurant => ({
    id: restaurant.getAttribute('id'),
    name: restaurant.getAttribute('name'),
    categories: Array.from(restaurant.querySelectorAll(':scope > menu > category')).map(category => ({
      id: category.getAttribute('id'),
      name: category.getAttribute('name'),
      heading: category.getAttribute('heading') || category.getAttribute('name'),
      items: Array.from(category.querySelectorAll(':scope > item'))
        .filter(item => item.querySelector(':scope > availability')?.textContent.trim() !== 'unavailable')
        .map(item => {
          const id = item.getAttribute('id');
          const name = item.querySelector(':scope > name')?.textContent.trim() || 'Unnamed item';
          const directPrice = item.querySelector(':scope > price');
          const variants = Array.from(item.querySelectorAll(':scope > variants > variant')).map(variant => ({
            id: `${id}::${variant.getAttribute('name')}`,
            name: variant.getAttribute('name'),
            price: Number(variant.querySelector(':scope > price')?.textContent || 0) || null,
          }));

          return {
            id,
            name,
            price: directPrice ? Number(directPrice.textContent) : null,
            variants,
          };
        }),
    })),
  }));
}

const XML_RESTAURANT_MENUS = parseRestaurantMenus(restaurantMenusXml);

const DAILY_JOE_BRANCH = {
  id: 'daily_joe',
  name: 'Daily Joe',
  categories: [{ id: 'daily-joe-drinks', name: 'Drinks', heading: 'Daily Joe', items: DAILY_JOE_MENU }],
};

function getMenuBranch(branchId) {
  if (branchId === 'daily_joe') return DAILY_JOE_BRANCH;
  return XML_RESTAURANT_MENUS.find(branch => branch.id === branchId);
}

function getMenuItems(branch) {
  return branch?.categories.flatMap(category => category.items) || [];
}

function formatMenuItems(qtyMap, menuItems) {
  return menuItems
    .flatMap(item => item.variants?.length
      ? item.variants.map(variant => ({ key: variant.id, name: `${item.name} (${variant.name})`, price: variant.price }))
      : [{ key: item.id, name: item.name, price: item.price }])
    .filter(item => (qtyMap[item.key] || 0) > 0)
    .map(item => {
      const qty = qtyMap[item.key];
      return qty > 1 ? `${qty}x ${item.name}` : item.name;
    })
    .join(', ');
}

function getMenuSubtotal(qtyMap, menuItems) {
  return menuItems.flatMap(item => item.variants?.length
    ? item.variants.map(variant => ({ key: variant.id, price: variant.price }))
    : [{ key: item.id, price: item.price }])
    .reduce((sum, item) => sum + ((item.price || 0) * (qtyMap[item.key] || 0)), 0);
}

export default function CreatePage({ initialCategory = '', onSubmit, previewOnly = false }) {
  const [step, setStep] = useState(1);
  const [items, setItems] = useState('');
  const [cat, setCat] = useState(initialCategory || '');
  const [foodBranch, setFoodBranch] = useState('');
  const [showBranchModal, setShowBranchModal] = useState(false);
  const [menuQty, setMenuQty] = useState({});
  const [openMenuCategories, setOpenMenuCategories] = useState({});
  const [pickup, setPickup] = useState(
    initialCategory === 'errands' || initialCategory === 'supplies' ? '' : "Bam-Bam's Canteen"
  );
  const [pickupFocused, setPickupFocused] = useState(false);
  const [activePickupIndex, setActivePickupIndex] = useState(-1);
  const [pickupInstructions, setPickupInstructions] = useState('');
  const [drop, setDrop] = useState('');
  const [dropFocused, setDropFocused] = useState(false);
  const [activeDropIndex, setActiveDropIndex] = useState(-1);
  const [dropFloor, setDropFloor] = useState('');
  const [dropRoom, setDropRoom] = useState('');
  const [dropInstructions, setDropInstructions] = useState('');
  const [notes, setNotes] = useState('');
  const [payment, setPayment] = useState('Cash');
  const [errors, setErrors] = useState({});
  const stepHeadingRef = useRef(null);

  const fee = FIXED_DELIVERY_FEE;
  const isFoodAndDrinks = cat === 'food';
  const isDailyJoe = isFoodAndDrinks && foodBranch === 'daily_joe';
  const isCustomFood = isFoodAndDrinks && foodBranch === 'custom';
  const activeMenuBranch = isFoodAndDrinks ? getMenuBranch(foodBranch) : null;
  const activeMenuItems = getMenuItems(activeMenuBranch);
  const isMenuBranch = Boolean(activeMenuBranch);
  const selectedMenuEntries = isMenuBranch
    ? activeMenuItems.flatMap(item => item.variants?.length
      ? item.variants.map(variant => ({ key: variant.id, name: `${item.name} (${variant.name})`, price: variant.price }))
      : [{ key: item.id, name: item.name, price: item.price }])
      .filter(item => (menuQty[item.key] || 0) > 0)
    : [];
  const menuSubtotal = isMenuBranch ? getMenuSubtotal(menuQty, activeMenuItems) : 0;
  const finalTotal = menuSubtotal + fee;

  useEffect(() => {
    const branch = foodBranch ? getMenuBranch(foodBranch) : null;
    if (branch?.categories?.length === 1) {
      setOpenMenuCategories({ [branch.categories[0].id]: true });
    } else {
      setOpenMenuCategories({});
    }
  }, [foodBranch]);

  function toggleMenuCategory(categoryId) {
    setOpenMenuCategories(prev => ({
      ...prev,
      [categoryId]: !prev[categoryId],
    }));
  }

  const catInfo = CATS[cat];
  const isFlexiblePickup = cat === 'errands' || cat === 'supplies';
  const pickupMatches = isFoodAndDrinks
    ? PICKUP_LOCATIONS.filter(location => location.toLowerCase().includes(pickup.trim().toLowerCase()))
    : [];
  const dropMatches = DROPOFF_LOCATIONS.filter(location =>
    location.toLowerCase().includes(drop.trim().toLowerCase())
  );

  useEffect(() => {
    if (initialCategory && initialCategory !== 'printing') {
      setCat(initialCategory);
      if (initialCategory === 'errands' || initialCategory === 'supplies') setPickup('');
      setErrors(current => ({ ...current, cat: '' }));
    }
  }, [initialCategory]);

  useEffect(() => {
    stepHeadingRef.current?.focus();
    const scrollBehavior = window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth';
    stepHeadingRef.current?.scrollIntoView({ behavior: scrollBehavior, block: 'start' });
  }, [step]);

  function handleSelectCategory(nextCat) {
    setCat(nextCat);
    setErrors(current => ({ ...current, cat: '', foodBranch: '', items: '', pickup: '' }));
    if (nextCat !== 'food') {
      setFoodBranch('');
      setMenuQty({});
      setPickup('');
    }
  }

  function handleSelectBranch(branch) {
    setFoodBranch(branch);
    setShowBranchModal(false);
    setErrors(current => ({ ...current, foodBranch: '', items: '', pickup: '' }));
    const selectedBranch = getMenuBranch(branch);
    if (selectedBranch) {
      setPickup(selectedBranch.name);
      setMenuQty({});
      setItems('');
    } else {
      setMenuQty({});
      setPickup(prev => (prev === 'Daily Joe' || prev === "Bam-Bam's Canteen" ? '' : prev));
      setItems('');
    }
  }

  function updateMenuItemQty(itemId, delta) {
    setMenuQty(prev => {
      const currentQty = prev[itemId] || 0;
      const nextQty = Math.max(0, currentQty + delta);
      const nextMap = { ...prev };
      if (nextQty === 0) {
        delete nextMap[itemId];
      } else {
        nextMap[itemId] = nextQty;
      }
      setItems(formatMenuItems(nextMap, activeMenuItems));
      setErrors(current => ({ ...current, items: '' }));
      return nextMap;
    });
  }

  function toggleMenuItem(itemId) {
    const currentQty = menuQty[itemId] || 0;
    updateMenuItemQty(itemId, currentQty > 0 ? -currentQty : 1);
  }

  function validateStep(stepToValidate) {
    const nextErrors = {};

    if (stepToValidate === 1) {
      if (!cat) nextErrors.cat = 'Please pick a category.';
      if (cat === 'food') {
        if (!foodBranch) {
          nextErrors.foodBranch = 'Please select a branch.';
          } else if (isMenuBranch) {
          if (selectedMenuEntries.length === 0) {
              nextErrors.items = 'Please choose at least one item from the menu.';
          }
        } else if (foodBranch === 'custom') {
          if (!pickup.trim()) nextErrors.pickup = 'Please enter the branch name.';
        }
      } else if (!items.trim()) {
        nextErrors.items = 'Tell us what to get or do.';
      }
    }

    if (stepToValidate === 2) {
      if (!pickup.trim()) nextErrors.pickup = 'Where should the courier pick this up?';
      if (isCustomFood && !items.trim()) nextErrors.items = 'Tell us what to order.';
      if (!drop.trim()) nextErrors.drop = 'Where should we deliver it?';
    }

    setErrors(nextErrors);
    return Object.keys(nextErrors).length === 0;
  }

  function goToStep(nextStep) {
    if (nextStep < step) {
      setErrors({});
      setStep(nextStep);
      return;
    }

    if (nextStep === step + 1 && validateStep(step)) {
      setStep(nextStep);
    }
  }

  function handlePost() {
    if (!validateStep(3)) return;

    onSubmit({
      items,
      cat,
      pickup,
      pickupInstructions,
      drop,
      dropFloor,
      dropRoom,
      dropInstructions,
      notes,
      payment,
      fee,
      itemTotal: menuSubtotal,
      totalAmount: finalTotal,
    });

    setItems('');
    setCat('');
    setFoodBranch('');
    setMenuQty({});
    setPickup("Bam-Bam's Canteen");
    setDrop('');
    setDropFloor('');
    setDropRoom('');
    setDropInstructions('');
    setNotes('');
    setErrors({});
    setStep(1);
  }

  function updateLocation(setLocation, field) {
    return value => {
      setLocation(value);
      setErrors(current => ({ ...current, [field]: '' }));
    };
  }

  function handlePickupKeyDown(event) {
    if (event.key === 'ArrowDown' && pickupMatches.length) {
      event.preventDefault();
      setActivePickupIndex(index => (index + 1) % pickupMatches.length);
    } else if (event.key === 'ArrowUp' && pickupMatches.length) {
      event.preventDefault();
      setActivePickupIndex(index => index <= 0 ? pickupMatches.length - 1 : index - 1);
    } else if (event.key === 'Enter' && activePickupIndex >= 0 && pickupMatches[activePickupIndex]) {
      event.preventDefault();
      updateLocation(setPickup, 'pickup')(pickupMatches[activePickupIndex]);
      setPickupFocused(false);
      setActivePickupIndex(-1);
    } else if (event.key === 'Escape') {
      setPickupFocused(false);
      setActivePickupIndex(-1);
    }
  }

  function handleDropKeyDown(event) {
    if (event.key === 'ArrowDown' && dropMatches.length) {
      event.preventDefault();
      setActiveDropIndex(index => (index + 1) % dropMatches.length);
    } else if (event.key === 'ArrowUp' && dropMatches.length) {
      event.preventDefault();
      setActiveDropIndex(index => index <= 0 ? dropMatches.length - 1 : index - 1);
    } else if (event.key === 'Enter' && activeDropIndex >= 0 && dropMatches[activeDropIndex]) {
      event.preventDefault();
      updateLocation(setDrop, 'drop')(dropMatches[activeDropIndex]);
      setDropFocused(false);
      setActiveDropIndex(-1);
    } else if (event.key === 'Escape') {
      setDropFocused(false);
      setActiveDropIndex(-1);
    }
  }

  return (
    <section className="page active" id="page-create">
      <div className="create-wizard">
        <header className="create-intro">
          <span className="create-eyebrow"><i className="fa-solid fa-bolt" /> QUICK & EASY</span>
          <h1>Create a delivery request</h1>
          <p>Just three quick steps and a Knight will take it from here.</p>
        </header>

        <nav className="create-stepper" aria-label="Request creation steps">
          <ol>
            {STEPS.map((item, index) => {
              const stepNumber = index + 1;
              const isComplete = stepNumber < step;
              const isCurrent = stepNumber === step;

              return (
                <li key={item.title} className={isCurrent ? 'is-current' : isComplete ? 'is-complete' : ''}>
                  <button
                    className="create-step-button"
                    type="button"
                    aria-current={isCurrent ? 'step' : undefined}
                    aria-label={`Step ${stepNumber}: ${item.title}${isComplete ? ', completed' : ''}`}
                    disabled={stepNumber > step}
                    onClick={() => goToStep(stepNumber)}
                  >
                    <span className="create-step-number">
                      {isComplete ? <i className="fa-solid fa-check" /> : stepNumber}
                    </span>
                    <span className="create-step-label">{item.title}</span>
                  </button>
                </li>
              );
            })}
          </ol>
        </nav>

        <div className="panel create-step-panel">
          <div className="create-step-heading">
            <span className="create-step-kicker">STEP {step} OF {STEPS.length}</span>
            <h2 ref={stepHeadingRef} tabIndex={-1}>{STEPS[step - 1].title}</h2>
            <p>{STEPS[step - 1].description}</p>
          </div>

          {step === 1 && (
            <div className="create-step-content">
              <div className="field create-category-field">
                <label id="create-category-label">What kind of request is this? <span className="req">*</span></label>
                <div className="catrow create-category-options" role="group" aria-labelledby="create-category-label" aria-describedby={errors.cat ? 'create-category-error' : undefined}>
                  {CATEGORY_OPTIONS.map(option => (
                    <button
                      key={option.id}
                      className={`cat ${option.cls}${cat === option.id ? ' sel' : ''}`}
                      type="button"
                      aria-pressed={cat === option.id}
                      onClick={() => handleSelectCategory(option.id)}
                    >
                      <span className="catcheck"><i className="fa-solid fa-check" /></span>
                      {option.drinksIcon ? (
                        <div className="cat-icons" aria-hidden="true">
                          <i className={`fa-solid ${option.icon}`} />
                          <i className={`fa-solid ${option.drinksIcon}`} />
                        </div>
                      ) : (
                        <i className={`fa-solid ${option.icon}`} />
                      )}
                      <span>{option.label}</span>
                    </button>
                  ))}
                </div>
                {errors.cat && <div className="hint show" id="create-category-error" role="alert">{errors.cat}</div>}
              </div>

              {isFoodAndDrinks ? (
                <>
                  <div className="field">
                    <label>Select branch <span className="req">*</span></label>
                    <button
                      type="button"
                      className={`selectrow create-branch-select${errors.foodBranch ? ' invalid' : ''}`}
                      onClick={() => setShowBranchModal(true)}
                      style={{ width: '100%', textAlign: 'left' }}
                    >
                      <div className="tile t-food" style={{ width: 42, height: 42, borderRadius: 13 }}>
                        <i className={`fa-solid ${isDailyJoe ? 'fa-mug-hot' : isMenuBranch ? 'fa-utensils' : 'fa-store'}`} style={{ fontSize: 18 }} />
                      </div>
                      <div className={`grow${!foodBranch ? ' ph' : ''}`}>
                        {activeMenuBranch?.name || (isCustomFood ? 'Custom' : 'Select branch')}
                      </div>
                      <i className="fa-solid fa-chevron-down" style={{ color: 'var(--muted)', fontSize: 16 }} />
                    </button>
                    {errors.foodBranch && <div className="hint show" role="alert">{errors.foodBranch}</div>}
                  </div>

                  {isMenuBranch && (
                    <div className="field">
                      <label>{activeMenuBranch.name} Menu <span className="req">*</span></label>
                      {activeMenuBranch.categories.map(category => {
                        const isOpen = Boolean(openMenuCategories[category.id]);
                        const selectedInCategory = category.items.reduce((sum, item) => {
                          if (item.variants?.length) {
                            return sum + item.variants.reduce((vSum, v) => vSum + (menuQty[v.id] || 0), 0);
                          }
                          return sum + (menuQty[item.id] || 0);
                        }, 0);
                        return (
                        <div className={`create-menu-category${isOpen ? ' is-open' : ''}`} key={category.id}>
                          <button
                            type="button"
                            className="create-menu-cat-toggle"
                            aria-expanded={isOpen}
                            onClick={() => toggleMenuCategory(category.id)}
                          >
                            <span className="create-menu-cat-title">{category.heading}</span>
                            <span className="create-menu-cat-right">
                              {selectedInCategory > 0 && (
                                <span className="create-menu-cat-selected">{selectedInCategory} selected</span>
                              )}
                              <span className="create-menu-cat-count">{category.items.length} items</span>
                              <i className="fa-solid fa-chevron-down create-menu-cat-chevron" aria-hidden="true" />
                            </span>
                          </button>
                          {isOpen && (
                          <div className="create-menu-grid">
                            {category.items.map(item => {
                              const choices = item.variants?.length
                                ? item.variants.map(variant => ({
                                    key: variant.id,
                                    label: variant.name,
                                    price: variant.price,
                                  }))
                                : [{ key: item.id, label: '', price: item.price }];

                              return choices.map(choice => {
                                const qty = menuQty[choice.key] || 0;
                                const isSelected = qty > 0;
                                const displayName = choice.label ? `${item.name} (${choice.label})` : item.name;
                                return (
                                  <div
                                    key={choice.key}
                                    className={`create-menu-card${isSelected ? ' is-selected' : ''}`}
                                    onClick={() => toggleMenuItem(choice.key)}
                                    role="button"
                                    tabIndex={0}
                                    onKeyDown={e => {
                                      if (e.key === 'Enter' || e.key === ' ') {
                                        e.preventDefault();
                                        toggleMenuItem(choice.key);
                                      }
                                    }}
                                  >
                                    <div className="create-menu-info">
                                      <b>{displayName}</b>
                                      <span>{choice.price ? `₱${choice.price}` : 'Price unavailable'}</span>
                                    </div>
                                    {isSelected ? (
                                      <div className="create-menu-qty" onClick={e => e.stopPropagation()}>
                                        <button type="button" aria-label={`Decrease ${displayName}`} onClick={() => updateMenuItemQty(choice.key, -1)}>
                                          <i className="fa-solid fa-minus" />
                                        </button>
                                        <span>{qty}</span>
                                        <button type="button" aria-label={`Increase ${displayName}`} onClick={() => updateMenuItemQty(choice.key, 1)}>
                                          <i className="fa-solid fa-plus" />
                                        </button>
                                      </div>
                                    ) : (
                                      <span className="create-menu-add"><i className="fa-solid fa-plus" /></span>
                                    )}
                                  </div>
                                );
                              });
                            })}
                          </div>
                          )}
                        </div>
                        );
                      })}
                      {errors.items && <div className="hint show" id="cs-items-error" role="alert">{errors.items}</div>}
                      {menuSubtotal > 0 && (
                        <div className="create-menu-subtotal">
                          <span>Selected items subtotal:</span>
                          <b>₱{menuSubtotal}</b>
                        </div>
                      )}
                    </div>
                  )}

                  {isCustomFood && (
                    <div className="field">
                      <label htmlFor="cs-custom-branch">Branch name <span className="req">*</span></label>
                      <div className="inputwrap">
                        <span className="lead"><i className="fa-solid fa-store" /></span>
                        <input
                          className={`input has-lead${errors.pickup ? ' invalid' : ''}`}
                          id="cs-custom-branch"
                          placeholder="e.g. Bam-Bam's Canteen, Funhan Mart"
                          value={pickup}
                          onChange={event => {
                            setPickup(event.target.value);
                            setErrors(current => ({ ...current, pickup: '' }));
                          }}
                        />
                      </div>
                      {errors.pickup && <div className="hint show" role="alert">{errors.pickup}</div>}
                    </div>
                  )}
                </>
              ) : (
                <div className="field">
                  <label htmlFor="cs-items">What do you need? <span className="req">*</span></label>
                  <textarea
                    className={`input${errors.items ? ' invalid' : ''}`}
                    id="cs-items"
                    rows={4}
                    placeholder="e.g. 2 pcs. lechon manok, 1 rice"
                    value={items}
                    aria-invalid={Boolean(errors.items)}
                    aria-describedby={errors.items ? 'cs-items-error' : undefined}
                    onChange={event => {
                      setItems(event.target.value);
                      setErrors(current => ({ ...current, items: '' }));
                    }}
                  />
                  {errors.items && <div className="hint show" id="cs-items-error" role="alert">{errors.items}</div>}
                  <p className="create-field-note">Include quantities or any details that will help your courier.</p>
                </div>
              )}
            </div>
          )}

          {step === 2 && (
            <div className="create-step-content">
              <div className="field">
                <label htmlFor="cs-pickup">
                  Pickup location <span className="req">*</span>
                  {isMenuBranch && <span className="create-optional"> (locked to selected branch)</span>}
                </label>
                <div className="inputwrap">
                  <span className="lead"><i className={`fa-solid ${isMenuBranch ? 'fa-lock' : 'fa-store'}`} /></span>
                  <input
                    className={`input has-lead${errors.pickup ? ' invalid' : ''}${isMenuBranch ? ' is-locked' : ''}`}
                    id="cs-pickup"
                    placeholder={isFlexiblePickup
                      ? 'Enter any shop, building, or pickup point'
                      : 'Search stores by name'}
                    value={pickup}
                    readOnly={isMenuBranch}
                    disabled={isMenuBranch}
                    aria-invalid={Boolean(errors.pickup)}
                    aria-describedby={errors.pickup ? 'cs-pickup-error' : undefined}
                    role={isMenuBranch ? undefined : 'combobox'}
                    aria-autocomplete={isMenuBranch ? undefined : 'list'}
                    aria-expanded={isMenuBranch ? undefined : (pickupFocused && pickupMatches.length > 0)}
                    aria-controls={isMenuBranch ? undefined : 'cs-pickup-options'}
                    aria-activedescendant={isMenuBranch ? undefined : (pickupMatches[activePickupIndex] ? `cs-pickup-option-${activePickupIndex}` : undefined)}
                    onFocus={() => {
                      if (!isMenuBranch) setPickupFocused(true);
                    }}
                    onBlur={() => {
                      setPickupFocused(false);
                      setActivePickupIndex(-1);
                    }}
                    onKeyDown={event => {
                      if (!isMenuBranch) handlePickupKeyDown(event);
                    }}
                    onChange={event => {
                      if (isMenuBranch) return;
                      updateLocation(setPickup, 'pickup')(event.target.value);
                      setActivePickupIndex(0);
                    }}
                  />
                  {!isMenuBranch && pickupFocused && pickupMatches.length > 0 && (
                    <ul className="create-autocomplete-options" id="cs-pickup-options" role="listbox" aria-label="Optional pickup suggestions">
                      {pickupMatches.map((location, index) => (
                        <li
                          key={location}
                          id={`cs-pickup-option-${index}`}
                          role="option"
                          aria-selected={index === activePickupIndex}
                          className={index === activePickupIndex ? 'is-active' : ''}
                          onMouseDown={event => event.preventDefault()}
                          onClick={() => {
                            updateLocation(setPickup, 'pickup')(location);
                            setPickupFocused(false);
                            setActivePickupIndex(-1);
                          }}
                        >
                          {location}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
                {errors.pickup && <div className="hint show" id="cs-pickup-error" role="alert">{errors.pickup}</div>}
                {isFlexiblePickup && (
                  <p className="create-field-note">
                    Enter any pickup point near Ateneo Avenue, such as a shop, building, or landmark.
                  </p>
                )}
                <label className="create-optional-label" htmlFor="cs-pickup-instructions">Pickup instructions <span>(optional)</span></label>
                <input
                  className="input"
                  id="cs-pickup-instructions"
                  placeholder={isFlexiblePickup ? 'e.g. Meet me at the entrance or ask for the item at the counter' : 'e.g. Ask for my prepaid order'}
                  value={pickupInstructions}
                  onChange={event => setPickupInstructions(event.target.value)}
                />
              </div>

              {isCustomFood && (
                <div className="field">
                  <label htmlFor="cs-items">Your order <span className="req">*</span></label>
                  <textarea
                    className={`input${errors.items ? ' invalid' : ''}`}
                    id="cs-items"
                    rows={3}
                    placeholder="e.g. 2 pcs. lechon manok, 1 rice"
                    value={items}
                    aria-invalid={Boolean(errors.items)}
                    aria-describedby={errors.items ? 'cs-items-error' : undefined}
                    onChange={event => {
                      setItems(event.target.value);
                      setErrors(current => ({ ...current, items: '' }));
                    }}
                  />
                  {errors.items && <div className="hint show" id="cs-items-error" role="alert">{errors.items}</div>}
                  <p className="create-field-note">Include quantities or any details that will help your courier.</p>
                </div>
              )}

              <div className="field create-drop-field">
                <label htmlFor="cs-drop">Drop-off location <span className="req">*</span></label>
                <div className="inputwrap">
                  <span className="lead"><i className="fa-solid fa-location-dot" /></span>
                  <input
                    className={`input has-lead${errors.drop ? ' invalid' : ''}`}
                    id="cs-drop"
                    placeholder="Search campus locations"
                    value={drop}
                    aria-invalid={Boolean(errors.drop)}
                    aria-describedby={errors.drop ? 'cs-drop-error' : undefined}
                    role="combobox"
                    aria-autocomplete="list"
                    aria-expanded={dropFocused && dropMatches.length > 0}
                    aria-controls="cs-drop-options"
                    aria-activedescendant={dropMatches[activeDropIndex] ? `cs-drop-option-${activeDropIndex}` : undefined}
                    onFocus={() => setDropFocused(true)}
                    onBlur={() => {
                      setDropFocused(false);
                      setActiveDropIndex(-1);
                    }}
                    onKeyDown={handleDropKeyDown}
                    onChange={event => {
                      updateLocation(setDrop, 'drop')(event.target.value);
                      setActiveDropIndex(0);
                    }}
                  />
                  {dropFocused && dropMatches.length > 0 && (
                    <ul className="create-autocomplete-options" id="cs-drop-options" role="listbox" aria-label="Matching campus locations">
                      {dropMatches.map((location, index) => (
                        <li
                          key={location}
                          id={`cs-drop-option-${index}`}
                          role="option"
                          aria-selected={index === activeDropIndex}
                          className={index === activeDropIndex ? 'is-active' : ''}
                          onMouseDown={event => event.preventDefault()}
                          onClick={() => {
                            updateLocation(setDrop, 'drop')(location);
                            setDropFocused(false);
                            setActiveDropIndex(-1);
                          }}
                        >
                          {location}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
                {errors.drop && <div className="hint show" id="cs-drop-error" role="alert">{errors.drop}</div>}
                <div className="create-dropoff-details">
                  <div className="field">
                    <label htmlFor="cs-drop-floor">Floor <span className="create-optional">(optional)</span></label>
                    <input
                      className="input"
                      id="cs-drop-floor"
                      placeholder="e.g. 2 or Ground"
                      value={dropFloor}
                      onChange={event => setDropFloor(event.target.value)}
                    />
                  </div>
                  <div className="field">
                    <label htmlFor="cs-drop-room">Room number <span className="create-optional">(optional)</span></label>
                    <input
                      className="input"
                      id="cs-drop-room"
                      placeholder="e.g. P114"
                      value={dropRoom}
                      onChange={event => setDropRoom(event.target.value)}
                    />
                  </div>
                </div>
                <label className="create-optional-label" htmlFor="cs-drop-instructions">Drop-off instructions <span>(optional)</span></label>
                <input
                  className="input"
                  id="cs-drop-instructions"
                  placeholder="e.g. Leave it with the front desk"
                  value={dropInstructions}
                  onChange={event => setDropInstructions(event.target.value)}
                />
              </div>
            </div>
          )}

          {step === 3 && (
            <div className="create-step-content">
              <section className="create-review-card" aria-label="Request details">
                <div className="create-review-heading">
                  <span className={`tile create-review-icon ${catInfo ? `t-${catInfo.cls}` : 't-neutral'}`}>
                    <i className={`fa-solid fa-${catInfo?.desktop_icon || 'box'}`} />
                  </span>
                  <div>
                    <span className="create-review-label">YOUR REQUEST</span>
                    <h3>{catInfo?.name || 'Delivery request'}</h3>
                  </div>
                  <button className="create-edit-button" type="button" onClick={() => goToStep(1)}>Edit</button>
                </div>
                <p className="create-review-items">{items}</p>
                <div className="create-review-route">
                  <div><i className="fa-solid fa-store" /><span>{pickup}</span></div>
                  <div className="create-route-line" aria-hidden="true" />
                  <div>
                    <i className="fa-solid fa-location-dot" />
                    <span>
                      {drop}
                      {dropFloor.trim() && ` · Floor: ${dropFloor.trim()}`}
                      {dropRoom.trim() && ` · Room: ${dropRoom.trim()}`}
                    </span>
                  </div>
                </div>
                {pickupInstructions && <p className="create-review-note"><b>Pickup note:</b> {pickupInstructions}</p>}
                {dropInstructions && <p className="create-review-note"><b>Drop-off note:</b> {dropInstructions}</p>}
              </section>

              <div className="field">
                <label>Payment method</label>
                <div className="payseg create-payment-options">
                  {PAYMENT_OPTIONS.map(option => (
                    <button
                      key={option.id}
                      className={payment === option.id ? 'sel' : ''}
                      type="button"
                      aria-pressed={payment === option.id}
                      onClick={() => setPayment(option.id)}
                    >
                      <i className={`fa-solid ${option.icon}`} /> {option.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="field">
                <label htmlFor="cs-notes">Anything else for your courier? <span className="create-optional">(optional)</span></label>
                <textarea
                  className="input"
                  id="cs-notes"
                  rows={3}
                  placeholder="e.g. Please get extra chilli oil. Thanks!"
                  value={notes}
                  onChange={event => setNotes(event.target.value)}
                />
              </div>

              <div className="feebox create-fee-box">
                {menuSubtotal > 0 ? (
                  <div style={{ width: '100%' }}>
                    <div className="create-fee-breakdown">
                      <span>Order subtotal</span>
                      <span>₱{menuSubtotal}</span>
                    </div>
                    <div className="create-fee-breakdown">
                      <span>Delivery fee</span>
                      <span>₱{fee}</span>
                    </div>
                    <div className="create-fee-total">
                      <small>Total amount</small>
                      <b>₱{finalTotal}</b>
                    </div>
                  </div>
                ) : (
                  <>
                    <div>
                      <small>Fixed delivery fee</small>
                      <b>₱{fee}</b>
                    </div>
                    <i className="fa-solid fa-receipt" />
                  </>
                )}
              </div>
              <p className="smallnote create-cancellation-note">Free cancellation until a courier picks up your items.</p>
            </div>
          )}

          {previewOnly && (
            <p className="create-field-note" role="status">
              This preview is for checking the form only. No request will be sent.
            </p>
          )}

          <div className={`create-step-actions${step === 1 ? ' is-first-step' : ''}`}>
            {step > 1 ? (
              <button className="btn btn-ghost create-back-button" type="button" onClick={() => goToStep(step - 1)}>
                <i className="fa-solid fa-arrow-left" /> Back
              </button>
            ) : <span />}
            {step < STEPS.length ? (
              <button className="btn btn-primary create-next-button" type="button" onClick={() => goToStep(step + 1)}>
                Continue <i className="fa-solid fa-arrow-right" />
              </button>
            ) : (
              <button className="btn btn-primary create-next-button" type="button" onClick={handlePost} disabled={previewOnly}>
                <i className="fa-solid fa-box" /> {previewOnly ? 'Preview only' : 'Post Request'}
              </button>
            )}
          </div>
        </div>

        <p className="create-trust-note"><i className="fa-solid fa-shield-halved" /> Campus delivery by trusted ADNU student couriers</p>
        <span className="create-step-announcement" aria-live="polite" aria-atomic="true">
          Step {step} of {STEPS.length}: {STEPS[step - 1].title}
        </span>
      </div>

      {/* Select branch modal dropdown */}
      {showBranchModal && (
        <div
          style={{ position: 'fixed', inset: 0, zIndex: 70, background: 'rgba(14,12,36,.5)', backdropFilter: 'blur(2px)' }}
          onClick={() => setShowBranchModal(false)}
        >
          <div
            style={{
              position: 'fixed',
              left: '50%',
              top: '50%',
              transform: 'translate(-50%,-50%)',
              background: 'var(--surface)',
              borderRadius: 24,
              padding: '24px 20px 26px',
              width: 'calc(100vw - 32px)',
              maxWidth: 380,
              maxHeight: 'calc(100vh - 32px)',
              overflowY: 'auto',
              boxSizing: 'border-box',
              boxShadow: 'var(--shadow-pop)',
            }}
            onClick={e => e.stopPropagation()}
          >
            <h2 style={{ fontFamily: 'var(--font-display)', fontSize: 19, color: 'var(--ink)', marginBottom: 14 }}>
              Select branch
            </h2>
            {[
              { id: 'daily_joe', label: 'Daily Joe', sub: 'Choose drinks from Daily Joe menu', icon: 'fa-mug-hot' },
              ...XML_RESTAURANT_MENUS.map(branch => ({
                id: branch.id,
                label: branch.name,
                sub: `${branch.categories.length} menu categories`,
                icon: 'fa-utensils',
              })),
              { id: 'custom', label: 'Custom', sub: 'Enter any branch name and order', icon: 'fa-store' },
            ].map(opt => (
              <div
                key={opt.id}
                className="mrowz"
                style={{ cursor: 'pointer', padding: '13px 8px' }}
                onClick={() => handleSelectBranch(opt.id)}
              >
                <span className="tile t-food" style={{ width: 44, height: 44 }}>
                  <i className={`fa-solid ${opt.icon}`} style={{ fontSize: 18 }} />
                </span>
                <div className="grow">
                  <b>{opt.label}</b>
                  <small>{opt.sub}</small>
                </div>
                {foodBranch === opt.id && <i className="fa-solid fa-check" style={{ color: 'var(--navy)', fontSize: 16 }} />}
              </div>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}
