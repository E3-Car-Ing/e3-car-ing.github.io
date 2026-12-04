import { routes, route } from './router.js';
import { carePlanTypes, createStore, newId, nullableKm, storageKey, validCarePlan, validTireCheck, validVehicle } from './store.js?v=20261204b';
import { tirePositions } from './care.js?v=20261204b';
import { action, dateText, empty, escape, gauge, icon, localDay, number, title } from './ui.js?v=20261204b';
import { evaluateSnapshot, simulateScan, systems, vehicleHealth } from './health.js?v=20261204b';
import { downloadFile, mechanicReport, reportsView, systemDetail } from './reports.js?v=20261204b';
import { createChat } from './chat.js?v=20261204b';
import { createPassport } from './passport.js?v=20261204b';

const storage = {
  getItem: key => localStorage.getItem(key),
  setItem: (key, value) => localStorage.setItem(key, value),
};
const store = createStore(storage);
const chat = createChat(store, render);
const app = document.querySelector('#app');
const dialog = document.createElement('dialog');
document.body.append(dialog);
const labels = { home: 'Home', reports: 'Reports', history: 'History', settings: 'Settings' };
let lastFocus;
let scan;
let scanNotice;
let nextChatSystem;
let previousPage;
let previousVehicleId;

const selected = () => {
  const state = store.getState();
  return state.vehicles.find(vehicle => vehicle.id === state.activeId);
};
const passport = createPassport({
  store, dialog, modal, render, selected,
  onReset() {
    endScan(false);
    scanNotice = undefined;
    chat.clear();
  },
});

const alertIcon = { battery: 'battery', cooling: 'temp', service: 'wrench', engine: 'activity' };

function alertRow(alert) {
  return '<div class="alert-row"><div class="tile ' + escape(alert.severity) + '">' +
    icon(alertIcon[alert.system]) + '</div><div><h3>' + escape(alert.label) + '</h3><p>' +
    escape(alert.explanation) + '</p><small>' + escape(alert.evidence) + '</small></div>' +
    '<button class="button secondary" type="button" id="explain-' + escape(alert.id) + '" data-action="explain" data-system="' +
    escape(alert.system) + '">Explain this</button></div>';
}

function nav(page) {
  const emojis = { home: '🏠', reports: '📋', history: '📔', settings: '⚙️' };
  return '<nav class="nav" aria-label="Primary">' + routes.map(key =>
    '<a href="#' + key + '"' + (key === page ? ' aria-current="page"' : '') + '>' +
    '<span class="nav-emoji" aria-hidden="true">' + emojis[key] + '</span><span>' + labels[key] + '</span></a>').join('') + '</nav>';
}

function garage(state, vehicle) {
  return '<div class="garage-select"><label for="vehicle">Vehicle</label><div class="select-line">' +
    '<select id="vehicle"' + (vehicle ? '' : ' disabled') + '>' +
    (vehicle ? state.vehicles.map(item => '<option value="' + escape(item.id) + '"' +
      (item.id === vehicle.id ? ' selected' : '') + '>' + escape(title(item)) + '</option>').join('') :
      '<option>No vehicles</option>') + '</select>' +
    action('Manage garage', 'garage', { icon: 'car', id: 'manage-garage' }) + '</div></div>';
}

function home(vehicle, health) {
  const scanning = scan?.vehicleId === vehicle?.id && Boolean(scan);
  const scanStatus = scanning ? '<div class="scan-progress"><progress value="' + scan.step +
    '" max="3" aria-label="Scan progress"></progress><p role="status">' + escape(scan.label) + '</p></div>' :
    scanNotice?.vehicleId === vehicle?.id && scanNotice ?
      '<p class="scan-progress" role="status">' + escape(scanNotice.text) + '</p>' : '';
  return '<div class="section-title"><div><p class="eyebrow">Your vehicle overview</p><h1>' + escape(title(vehicle)) +
    '</h1></div>' + (vehicle ? '<span class="connection"><i></i>' +
      (vehicle.demoScenario === 'unknown' ? 'No readings yet' : 'Preloaded records') + '</span>' : '') + '</div>' +
    '<div class="home-grid"><section class="panel health-card"><div class="card-heading"><div class="tile">' +
    icon('activity') + '</div><div><h2>Vehicle health</h2><p>What the readings show</p></div></div>' +
    gauge(health.score, health.status, health.tone) +
    '<p class="health-note">' + escape(health.body) + '</p><p class="coverage">Coverage ' + health.coverage +
    '/5 · ' + (health.current ? 'Snapshot ' + dateText(health.current.timestamp) : 'Snapshot unavailable') + '</p>' +
    action("Understand my car's health", 'health', { icon: 'info', id: 'understand-health' }) + '</section>' +
    '<section class="panel check-card"><div class="card-heading"><div class="tile">' + icon('car') +
    '</div><div><h2>Check My Car</h2><p>Review the readings you have</p></div></div>' +
    '<p>' + (health.current ? 'Review the records available for this car.' :
      'There are no readings for this car yet. You can still keep track of services and receipts.') + '</p>' +
    (vehicle && health.coverage ? scanning ? action('Cancel scan', 'cancel-scan', { id: 'cancel-scan' }) :
      action('Check My Car', 'scan', { className: 'primary', icon: 'activity', id: 'scan-button' }) : '') + scanStatus +
    '<div class="odometer"><span>Odometer</span><strong>' + (vehicle?.odometerKm != null ? number(vehicle.odometerKm) + ' <small>km</small>' : 'Not recorded') +
    '</strong></div></section></div>' +
    '<section class="panel attention-card"><div class="section-row"><h2>Needs attention</h2><a href="#reports">View reports ' +
    icon('chevron') + '</a></div>' +
    (health.alerts.length ? health.alerts.map(alertRow).join('') :
      empty(health.score === null ? 'No readings to review' : 'No urgent alerts', health.body)) + '</section>';
}

function render() {
  const state = store.getState();
  const vehicle = state.vehicles.find(item => item.id === state.activeId);
  const health = vehicleHealth(state, vehicle);
  const page = route(location.hash);
  const sameView = previousPage === page && previousVehicleId === vehicle?.id;
  const scroll = sameView ? app.querySelector('.workspace')?.scrollTop || 0 : 0;
  previousPage = page;
  previousVehicleId = vehicle?.id;
  const passportViews = passport.currentState(state, vehicle);
  const active = document.activeElement;
  const focusId = app.contains(active) ? active.id : '';
  const focusRoute = active?.getAttribute('href');
  const focusSelector = active?.closest('.nav') ? '.nav a' : 'a';
  const warning = [store.getWarning(), passport.warning()].filter(Boolean).join(' ');
  document.title = labels[page] + ' · Car-ing';
  app.innerHTML = '<aside class="sidebar"><a class="brand" href="#home" aria-label="Car-ing home">' +
    '<img src="./references/car-ing-logo.png" alt=""><span>Car-ing<small>Vehicle wellness</small></span></a>' +
    nav(page) + '<div class="sidebar-footer">' + icon('shield') + '<span>Your car space<small>Your records stay on this device</small></span></div></aside>' +
    '<div class="workspace"><header class="topbar"><div class="top-inner"><div class="breadcrumb"><span>Workspace</span>' +
    icon('chevron') + '<strong>' + labels[page] + '</strong></div><a class="mobile-brand" href="#home" aria-label="Car-ing home">' +
    '<img src="./references/car-ing-logo.png" alt="">Car-ing</a>' + garage(state, vehicle) + '</div></header>' +
    '<main id="main">' +
    (warning ? '<p class="warning" role="alert">' + escape(warning) + '</p>' : '') +
    (page === 'home' ? home(vehicle, health) : page === 'history' ? passportViews.history() :
      '<div class="section-title"><div><p class="eyebrow">' +
      escape(title(vehicle)) + '</p><h1>' + labels[page] + '</h1></div></div>' +
      (page === 'reports' ? reportsView(vehicle, health, state.events) : passportViews[page]())) +
    '</main></div>' + (page === 'home' && vehicle ? action('Ask Car-ing', 'chat', { className: 'fab', icon: 'chat', id: 'chat-open' }) : '');
  if (sameView) app.querySelector('.workspace').scrollTop = scroll;
  else window.scrollTo(0, 0);
  passport.afterRender(page, state);
  if (focusId) document.getElementById(focusId)?.focus();
  else if (focusRoute) [...app.querySelectorAll(focusSelector)].find(link =>
    link.getAttribute('href') === focusRoute && link.getClientRects().length)?.focus();
}

function modal(heading, content, trigger) {
  chat.close();
  passport.invalidatePreview();
  if (!dialog.open) lastFocus = trigger || document.activeElement;
  dialog.innerHTML = '<div class="dialog-head"><h2 id="dialog-title">' + escape(heading) +
    '</h2><button type="button" data-action="close" class="icon-button" aria-label="Close">' +
    icon('close') + '</button></div>' + content;
  dialog.setAttribute('aria-labelledby', 'dialog-title');
  dialog.className = '';
  if (!dialog.open) dialog.showModal();
  (dialog.querySelector('[autofocus]') || dialog.querySelector('button'))?.focus();
}

dialog.addEventListener('close', () => {
  if (dialog.open) return;
  chat.close();
  passport.invalidatePreview();
  if (lastFocus?.isConnected) lastFocus.focus();
  else if (lastFocus?.id) document.getElementById(lastFocus.id)?.focus();
  else if (lastFocus?.dataset.id) [...app.querySelectorAll('[data-id]')].find(button =>
    button.dataset.id === lastFocus.dataset.id && button.dataset.action === lastFocus.dataset.action)?.focus();
  else document.querySelector('#manage-garage')?.focus();
});

function manageGarage(trigger) {
  const vehicle = selected();
  modal('Manage garage', '<p>' + (vehicle ? escape(title(vehicle)) : 'Your garage is empty.') + '</p>' +
    '<div class="dialog-actions">' + action('Add vehicle', 'add', { className: 'primary', icon: 'plus' }) +
    (vehicle ? action('Edit vehicle', 'edit') + action('Remove vehicle', 'remove') : '') + '</div>', trigger);
}

function showAssistant(vehicle, system, trigger) {
  if (!vehicle) return;
  modal('Ask Car-ing', chat.shell(vehicle, system), trigger);
  dialog.classList.add('chat-dialog');
  chat.mount(dialog.querySelector('.chat'), vehicle);
}

function vehicleForm(vehicle) {
  const field = (label, name, attrs = '') => '<label>' + label +
    '<input name="' + name + '" value="' + escape(vehicle?.[name]) + '" ' + attrs + '></label>';
  modal(vehicle ? 'Edit vehicle' : 'Add vehicle', '<form id="vehicle-form" data-id="' + escape(vehicle?.id) +
    '"><div class="form-grid">' + field('Make', 'make', 'required maxlength="60" autofocus') +
    field('Model', 'model', 'required maxlength="60"') +
    field('Year', 'year', 'required type="number" min="1886" max="' + (new Date().getFullYear() + 2) + '"') +
    field('Odometer (km)', 'odometerKm', 'type="number" min="0" max="2000000"') +
    field('City', 'city', 'maxlength="80"') + '<label>Driving profile<select name="drivingProfile">' +
    [['', 'Optional'], ['mixed', 'Mixed'], ['urban', 'Urban'], ['highway', 'Highway']].map(([value, name]) =>
      '<option value="' + value + '"' + (vehicle?.drivingProfile === value ? ' selected' : '') + '>' + name + '</option>').join('') +
    '</select></label></div><p class="form-error" role="alert"></p><div class="dialog-actions">' +
    '<button class="button primary">Save vehicle</button>' + action('Cancel', 'garage') + '</div></form>');
}

document.addEventListener('submit', event => {
  if (passport.submit(event)) return;
  if (event.target.id === 'care-plan-form') {
    event.preventDefault();
    const form = event.target;
    const values = new FormData(form);
    const readNumber = name => values.get(name) === '' ? null : Number(values.get(name));
    const mileage = readNumber('odometerKm');
    const type = form.dataset.type;
    const plan = { distanceKm: readNumber('distanceKm'), months: readNumber('months') };
    const error = form.querySelector('.form-error');
    if (!carePlanTypes.includes(type) || !nullableKm(mileage) || !validCarePlan(plan)) {
      error.textContent = 'Enter whole numbers in the ranges shown.';
      return;
    }
    const saved = store.dispatch(state => {
      if (state.activeId !== form.dataset.vehicleId) return;
      const active = state.vehicles.find(vehicle => vehicle.id === state.activeId);
      if (!active) return;
      if (mileage !== null) {
        active.odometerKm = mileage;
        active.odometerReported = true;
      }
      active.carePlans ||= {};
      if (plan.distanceKm !== null || plan.months !== null) active.carePlans[type] = plan;
      else delete active.carePlans[type];
      return state;
    }, { durable: true });
    if (!saved) {
      error.textContent = 'We couldn’t save your maintenance settings. Check the selected car and try again.';
      return;
    }
    render();
    const system = type === 'brake-replacement' ? 'brakes' : 'tires';
    document.querySelector('[data-action="system-detail"][data-system="' + system + '"]')?.click();
    return;
  }
  if (event.target.id === 'tire-pressure-form') {
    event.preventDefault();
    const form = event.target;
    const values = new FormData(form);
    const readPsi = name => values.get(name) ? Number(values.get(name)) : null;
    const psi = Object.fromEntries(tirePositions.map(({ key }) => [key, readPsi(key)]));
    const check = { psi, date: values.get('date'), target: { front: readPsi('front'), rear: readPsi('rear') } };
    const error = form.querySelector('.form-error');
    if (!validTireCheck(check) || check.date > localDay(new Date())) {
      error.textContent = 'Choose a date up to today and enter at least one pressure you measured.';
      return;
    }
    const saved = store.dispatch(state => {
      if (state.activeId !== form.dataset.vehicleId) return;
      const vehicle = state.vehicles.find(item => item.id === state.activeId);
      if (!vehicle) return;
      vehicle.tireCheck = check;
      return state;
    }, { durable: true });
    if (!saved) {
      error.textContent = 'We couldn’t save your check. Make sure the right car is selected and try again.';
      return;
    }
    render();
    dialog.close();
    document.querySelector('[data-action="tire-pressure"]')?.focus();
    return;
  }
  if (event.target.id !== 'vehicle-form') return;
  event.preventDefault();
  const data = Object.fromEntries(new FormData(event.target));
  const previous = store.getState().vehicles.find(vehicle => vehicle.id === event.target.dataset.id);
  const odometerKm = data.odometerKm === '' ? null : Number(data.odometerKm);
  const vehicle = {
    ...previous, id: previous?.id || newId(), demoScenario: previous?.demoScenario || 'unknown',
    make: data.make.trim(), model: data.model.trim(), year: Number(data.year), odometerKm,
    odometerReported: odometerKm !== null && (previous?.odometerReported === true || odometerKm !== previous?.odometerKm),
    city: data.city.trim(), drivingProfile: data.drivingProfile,
  };
  if (!validVehicle(vehicle)) {
    event.target.querySelector('.form-error').textContent = 'Check the make, model, year and any mileage you entered.';
    return;
  }
  if (!previous) {
    endScan(false);
    scanNotice = undefined;
  }
  store.dispatch(state => ({
    ...state, activeId: vehicle.id,
    vehicles: previous ? state.vehicles.map(item => item.id === vehicle.id ? vehicle : item) : [...state.vehicles, vehicle],
  }));
  render();
  dialog.close();
});

document.addEventListener('change', event => {
  if (passport.change(event)) return;
  if (event.target.id !== 'vehicle') return;
  endScan(false);
  scanNotice = undefined;
  store.dispatch(state => ({ ...state, activeId: event.target.value }));
  render();
});

function endScan(showNotice) {
  if (!scan) return;
  const { vehicleId, controller } = scan;
  scan = undefined;
  controller.abort();
  if (showNotice) {
    scanNotice = { vehicleId, text: 'Scan canceled.' };
    render();
    document.querySelector('#scan-button')?.focus();
  }
}

function tirePressureForm(vehicle, button) {
  const old = vehicle.tireCheck;
  const field = (label, key, value) => '<label>' + label + '<input name="' + key +
    '" type="number" inputmode="decimal" step="0.1" min="0" max="150" value="' + escape(value) + '"></label>';
  const today = localDay(new Date());
  modal('🛞 Log tire pressure', '<p>Use a gauge when the tires are cold. Leave any tire you didn’t measure blank.</p>' +
    '<form id="tire-pressure-form" data-vehicle-id="' + escape(vehicle.id) +
    '"><div class="form-grid"><label>Date checked<input type="date" name="date" value="' +
    today + '" max="' + today + '" required></label>' +
    tirePositions.map(({ key, en }) => field(en + ' (psi)', key, null)).join('') + '</div>' +
    '<p>Add the cold pressure from your driver’s door label if you want a comparison.</p><div class="form-grid">' +
    field('Front door-label target (psi)', 'front', old?.target.front) +
    field('Rear door-label target (psi)', 'rear', old?.target.rear) + '</div>' +
    '<p class="form-error" role="alert"></p><div class="dialog-actions"><button class="button primary">Save pressure check</button>' +
    action('Cancel', 'close') + '</div></form>', button);
}

function carePlanForm(vehicle, type, button) {
  const plan = vehicle.carePlans?.[type];
  const reading = vehicle.odometerReported || vehicle.demoScenario === 'unknown' ? vehicle.odometerKm : null;
  const field = (label, key, value, min, max) => '<label>' + label +
    '<input type="number" inputmode="numeric" name="' + key + '" min="' + min + '" max="' + max +
    '" value="' + escape(value) + '"></label>';
  modal(type === 'brake-replacement' ? 'Track brake maintenance' : 'Track tire maintenance',
    '<p>Enter the odometer on your dashboard to calculate how far you’ve driven since the replacement.</p>' +
    '<form id="care-plan-form" data-type="' + type + '" data-vehicle-id="' + escape(vehicle.id) + '">' +
    '<div class="form-grid">' + field('Current odometer (km)', 'odometerKm', reading, 0, 2000000) + '</div>' +
    '<p>Set an optional reminder using the interval from your manual or mechanic. Enter distance, time, or both.</p>' +
    '<div class="form-grid">' + field('Review after (km)', 'distanceKm', plan?.distanceKm, 1, 2000000) +
    field('Review after (months)', 'months', plan?.months, 1, 1200) + '</div>' +
    '<p class="form-error" role="alert"></p><div class="dialog-actions"><button class="button primary">Save maintenance settings</button>' +
    action('Cancel', 'close') + '</div></form>', button);
}

async function checkVehicle(vehicle) {
  if (!vehicle || scan) return;
  const job = { vehicleId: vehicle.id, controller: new AbortController(), step: 0, label: '' };
  scan = job;
  scanNotice = undefined;
  try {
    await simulateScan({
      signal: job.controller.signal,
      onStage(index, label) {
        job.step = index + 1;
        job.label = label;
        render();
        if (index === 0) document.querySelector('#cancel-scan')?.focus();
      },
    });
    if (scan !== job || selected()?.id !== vehicle.id) return;
    const reading = vehicleHealth(store.getState(), vehicle).current;
    const now = new Date();
    const timestamp = now.toISOString();
    const snapshot = evaluateSnapshot({
      id: newId(), vehicleId: vehicle.id, timestamp, metrics: reading?.metrics || {}, dtcs: reading?.dtcs ?? null,
    });
    const saved = store.dispatch(state => {
      state.snapshots.push(snapshot);
      state.events.push({
        id: newId(), vehicleId: vehicle.id, type: 'scan', date: localDay(now), datePrecision: 'day',
        mileageKm: vehicle.odometerKm, notes: 'Reviewed the available readings. Check Reports for the details.',
        source: 'Simulated', attachments: [],
      });
      return state;
    }, { durable: true });
    scanNotice = { vehicleId: vehicle.id, text: saved ? 'Scan complete · ' + vehicleHealth(store.getState(), vehicle).status :
      'Scan finished. The result could not be saved locally.' };
  } catch (error) {
    if (!job.controller.signal.aborted) {
      scanNotice = { vehicleId: vehicle.id, text: 'Scan could not finish. Try again.' };
    }
  } finally {
    if (scan === job) {
      scan = undefined;
      const restore = document.activeElement?.id === 'cancel-scan';
      render();
      if (restore) document.querySelector('#scan-button')?.focus();
    }
  }
}

document.addEventListener('click', event => {
  const button = event.target.closest('[data-action]');
  if (!button) return;
  if (passport.click(button)) return;
  const vehicle = selected();
  switch (button.dataset.action) {
    case 'close': dialog.close(); break;
    case 'garage': manageGarage(button); break;
    case 'add': vehicleForm(); break;
    case 'edit': if (vehicle) vehicleForm(vehicle); break;
    case 'remove':
      if (vehicle) modal('Remove vehicle', '<p>Remove ' + escape(title(vehicle)) +
        ' and its local vehicle data?</p><div class="dialog-actions">' +
        action('Remove', 'remove-confirm', { className: 'danger' }) + action('Cancel', 'garage') + '</div>');
      break;
    case 'remove-confirm': {
      endScan(false);
      if (!vehicle) break;
      let removedFiles;
      const removed = store.dispatch(state => {
        removedFiles = state.attachments.filter(item => item.vehicleId === vehicle.id);
        state.vehicles = state.vehicles.filter(item => item.id !== vehicle.id);
        for (const key of ['snapshots', 'events', 'messages', 'attachments']) {
          state[key] = state[key].filter(item => item.vehicleId !== vehicle.id);
        }
        delete state.drafts[vehicle.id];
        state.activeId = state.vehicles[0]?.id ?? null;
        return state;
      }, { durable: true });
      if (removed) void passport.cleanup(removedFiles, vehicle.id);
      render();
      dialog.close();
      break;
    }
    case 'health': {
      const health = vehicleHealth(store.getState(), vehicle);
      const first = health.alerts[0];
      modal('Understand my car’s health', '<p><strong>' + escape(health.status) + '.</strong> ' + escape(health.body) +
        '</p><p><strong>What changed</strong> · ' +
        escape(first?.explanation || (health.previous ? 'You can compare two stored readings in Reports.' : 'There’s no earlier reading to compare yet.')) +
        '</p><p><strong>Next step</strong> · ' + escape(first?.recommendedAction || 'Review the available readings and your maintenance records.') +
        '</p><p><strong>Readings for ' + health.coverage + ' of 5 systems.</strong> The score summarizes the stored readings. It can’t tell you whether a car is safe to drive.</p><p><a href="#reports">Open reports</a></p>', button);
      break;
    }
    case 'scan': void checkVehicle(vehicle); break;
    case 'cancel-scan': endScan(true); break;
    case 'tire-pressure':
      if (vehicle) tirePressureForm(vehicle, button);
      break;
    case 'care-plan':
      if (vehicle && carePlanTypes.includes(button.dataset.type)) carePlanForm(vehicle, button.dataset.type, button);
      break;
    case 'system-detail': {
      const system = systems.find(item => item.id === button.dataset.system);
      if (!vehicle || !system) break;
      const state = store.getState();
      modal(system.label, systemDetail(system, vehicleHealth(state, vehicle), vehicle,
        state.events.filter(item => item.vehicleId === vehicle.id)), button);
      break;
    }
    case 'mechanic-report': {
      if (!vehicle) break;
      const state = store.getState();
      modal('Mechanic report', '<pre class="mechanic-copy">' +
        escape(mechanicReport(state, vehicle, vehicleHealth(state, vehicle))) + '</pre><div class="dialog-actions">' +
        action('Print or save PDF', 'print-report', { className: 'primary', icon: 'reports' }) +
        action('Download report', 'download-report', { icon: 'download' }) + '</div>', button);
      dialog.classList.add('printable');
      break;
    }
    case 'print-report': window.print(); break;
    case 'download-report': {
      if (!vehicle) break;
      const state = store.getState();
      downloadFile(mechanicReport(state, vehicle, vehicleHealth(state, vehicle)), 'text/plain;charset=utf-8', 'Car-ing-mechanic-report.txt');
      break;
    }
    case 'report-chat':
      nextChatSystem = button.dataset.system;
      location.hash = 'home';
      break;
    case 'chat':
    case 'explain':
      showAssistant(vehicle, button.dataset.system, button);
      break;
  }
});
addEventListener('hashchange', () => {
  if (dialog.open) dialog.close();
  render();
  if (nextChatSystem && route(location.hash) === 'home') {
    showAssistant(selected(), nextChatSystem, app.querySelector('[data-action="chat"]'));
    nextChatSystem = undefined;
  }
});
addEventListener('storage', event => {
  if (event.key !== storageKey && event.key !== null) return;
  if (store.refresh() === 'updated') {
    endScan(false);
    if (dialog.open) dialog.close();
  }
  render();
});
render();
