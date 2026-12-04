import { engine } from './assistant.js?v=20261204d';
import { vehicleHealth } from './health.js?v=20261204b';
import { commitDraft, editableTypes, makeDraft, recordFields, sameRecord, validRecord } from './records.js?v=20261204e';
import { eventLabels } from './reports.js?v=20261204b';
import { newId } from './store.js?v=20261204e';
import { action, eventDate, escape, icon, number, title } from './ui.js?v=20261204b';

const prompts = {
  engine: 'What does the check engine light mean?',
  cooling: 'Explain my coolant temperature',
  battery: 'Explain my battery alert',
  brakes: 'How are my brakes?',
  tires: 'What about my tires?',
  service: 'When is my next service?',
};
const starter = [
  'How is my car doing?', 'I changed the oil', 'Explain my battery alert',
  'When is my next service?', 'I added coolant', 'Before a road trip',
];
const startersEs = [
  '¿Cómo está mi carro?', 'Cambié el aceite', '¿Por qué aparece alerta de batería?',
  '¿Cuándo toca el próximo servicio?', 'Agregué anticongelante', '¿Qué reviso antes de viajar?',
];
const contextualLinks = {
  receipt: ['Go to History', 'history'], history: ['Go to History', 'history'], service_due: ['Go to History', 'history'],
  mechanic: ['Open Reports', 'reports'], battery: ['See Reports', 'reports'], cooling: ['See Reports', 'reports'],
  privacy: ['Open Settings', 'settings'], brakes: ['See brakes in Reports', 'reports'], tires: ['See tire pressure in Reports', 'reports'],
};
const reassurance = {
  saved: ['Saved to this vehicle’s History.', 'Guardé el registro en el historial de este vehículo.'],
  duplicate: ['This record is already in History.', 'Este registro ya aparece en el historial.'],
  failed: ['Local storage could not save the record. Your draft is still available.', 'El navegador no pudo guardar el registro. El borrador sigue disponible.'],
  missing: ['There is no valid draft to confirm.', 'No hay un borrador válido para confirmar.'],
  changed: ['The draft changed. Review it before confirming.', 'El borrador cambió. Revísalo antes de confirmar.'],
};

function message(store, vehicleId, role, text) {
  return store.dispatch(state => {
    if (!state.vehicles.some(vehicle => vehicle.id === vehicleId)) return;
    state.messages.push({ id: newId(), vehicleId, role, text, timestamp: new Date().toISOString() });
    return state;
  });
}

function logEntries(messages) {
  return messages.map(item => {
    const oldSensorReply = item.role === 'assistant' && /\b(?:demo|simulation|simulated|examples?|samples?|demostraci[oó]n|simulad[ao]s?|ejemplos?|de muestra)\b/i.test(item.text);
    const text = oldSensorReply ? (/[¿¡áéíóúñ]|\b(?:coche|llantas|lectura|tu auto)\b/i.test(item.text) ?
      '🚗 Esa respuesta anterior se basaba en datos que no venían de tu coche. Pregúntame de nuevo y te ayudo con lo que tengas guardado.' :
      '🚗 That earlier reply used readings that didn’t come from your car. Ask me again and I’ll help with what you’ve saved.') :
      item.role === 'assistant' ? item.text.replace(/\bunknown date and odometer\b/gi, 'the date and odometer left blank')
        .replace(/\bunknown mileage\b/gi, 'mileage left blank').replace(/\bis unknown\b/gi, 'still needs checking')
        .replace(/\bunknown\b/gi, 'Check soon') : item.text;
    return '<div class="bubble ' + item.role + '"><span>' +
      (item.role === 'user' ? 'You' : 'Car-ing') + '</span><p>' + escape(text) + '</p></div>';
  }).join('');
}

export function eventFields(draft) {
  const options = editableTypes.map(type => '<option value="' + type + '"' +
    (draft.type === type ? ' selected' : '') + '>' + eventLabels[type] + '</option>').join('');
  return '<div class="form-grid"><label>Type<select name="type">' + options + '</select></label>' +
    '<label>Date<input name="date" type="date" value="' + escape(draft.date) + '"></label>' +
    '<label>Date precision<select name="datePrecision"><option value="day">Exact date when supplied</option>' +
    '<option value="approximate"' + (draft.datePrecision === 'approximate' ? ' selected' : '') + '>Approximate</option>' +
    '</select></label><label>Mileage (km)<input name="mileageKm" type="number" min="0" max="2000000" value="' +
    escape(draft.mileageKm) + '"></label><label>Approximate period<input name="dateLabel" maxlength="80" value="' +
    escape(draft.dateLabel) + '" placeholder="Optional"></label></div><div class="notes-label"><label for="event-notes">Notes</label>' +
    '<textarea id="event-notes" name="notes" maxlength="1000" rows="2">' +
    escape(draft.notes) + '</textarea></div><p class="form-error" role="alert"></p>';
}

function preview(draft, editing, busy) {
  if (!draft) return '';
  const actions = busy ? '' : '<div class="dialog-actions">' +
    action('Confirm', 'draft-confirm', { className: 'primary' }) + action('Edit', 'draft-edit') +
    action('Cancel', 'draft-cancel') + '</div>';
  return '<section class="draft-card"><div class="eyebrow">Review maintenance record</div><h3>' +
    escape(eventLabels[draft.type] || draft.type) +
    '</h3>' + (editing ? '<form class="draft-form">' + eventFields(draft) +
      '<div class="dialog-actions"><button class="button primary">Update draft</button>' +
      action('Back', 'draft-back') + '</div></form>' :
      '<p>Reported · ' + escape(eventDate(draft)) +
      ' · ' + (draft.mileageKm === null ? 'Mileage · Check soon' : number(draft.mileageKm) + ' km') + '</p>' +
      (draft.notes ? '<p>' + escape(draft.notes) + '</p>' : '') +
      (draft.datePrecision === 'unknown' || draft.mileageKm === null ? '<p>You can add the missing details now or save and come back later.</p>' : '') +
      actions) + '</section>';
}

function wait(ms, signal) {
  return new Promise((resolve, reject) => {
    const stop = () => {
      clearTimeout(timer);
      reject(signal.reason);
    };
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', stop);
      resolve();
    }, ms);
    if (signal.aborted) stop();
    else signal.addEventListener('abort', stop, { once: true });
  });
}

export function createChat(store, onChange) {
  const retries = new Map();
  let session;

  const shell = (vehicle, system) => '<div class="chat"><div class="chat-label"><span>' +
    'Your car guide</span><strong>' + escape(title(vehicle)) + '</strong>' +
    (prompts[system] ? '<p class="chat-topic">Suggested topic <button type="button" class="chip" data-prompt="' +
      escape(prompts[system]) + '">' + escape(prompts[system]) + '</button></p>' : '') +
    '</div><div class="chat-scroll"><div class="chat-log" role="log" aria-label="Conversation"></div>' +
    '<div class="bubble assistant stream" aria-hidden="true" hidden><span>Car-ing</span><p></p></div>' +
    '<div class="chat-draft"></div><div class="chat-link"></div><div class="chat-status" role="status"></div></div>' +
    '<form class="chat-composer"><div class="chat-suggestions"></div>' +
    '<label for="chat-message">Message</label><div class="composer-row">' +
    '<textarea rows="2" id="chat-message" name="message" maxlength="1000" placeholder="Ask a question or log a service…" autofocus></textarea>' +
    '<button class="button primary chat-send" type="submit">' + icon('chat') + 'Send message</button></div>' +
    '<div class="chat-controls"></div></form></div>';

  function update(view, focus = '') {
    if (session !== view) return;
    const state = store.getState();
    const messages = state.messages.filter(item => item.vehicleId === view.vehicle.id);
    const log = view.root.querySelector('.chat-log');
    const messageKey = messages.at(-1)?.id || state.settings.language;
    if (view.messageKey !== messageKey) {
      if (messages.length && view.messageKey && messages.at(-2)?.id === view.messageKey) {
        log.insertAdjacentHTML('beforeend', logEntries(messages.slice(-1)));
      } else {
        log.innerHTML = messages.length ? logEntries(messages) :
          '<div class="bubble assistant"><span>Car-ing</span><p>' +
          (state.settings.language === 'es' ? '¡Hola! Pregúntame por una alerta, revisa cuándo toca un servicio o cuéntame qué le hiciste a tu coche.' :
            'Hey! Ask me about a reading, find out when service is due, or tell me what you did for your car.') + '</p></div>';
      }
      view.messageKey = messageKey;
    }
    const stream = view.root.querySelector('.stream');
    stream.hidden = !view.partial;
    stream.querySelector('p').textContent = view.partial || '';
    const draft = state.drafts[view.vehicle.id];
    if (!view.editing) view.reviewedDraft = draft;
    const draftArea = view.root.querySelector('.chat-draft');
    if (!view.editing || !draftArea.querySelector('form')) draftArea.innerHTML = preview(draft, view.editing, Boolean(view.job));
    const status = view.root.querySelector('.chat-status');
    status.textContent = [view.status, store.getWarning()].filter(Boolean).join(' ');
    status.classList.toggle('working', Boolean(view.job && state.settings.animations && view.status));
    view.root.querySelector('.chat-link').innerHTML = view.link ?
      '<a class="button secondary" href="#' + view.link[1] + '">' + view.link[0] + '</a>' : '';
    const suggestions = view.suggestions?.length ? view.suggestions :
      state.settings.language === 'es' ? startersEs : starter;
    const contextualPrompt = view.root.querySelector('.chat-topic .chip')?.dataset.prompt;
    const available = suggestions.filter(prompt => prompt !== contextualPrompt);
    view.root.querySelector('.chat-suggestions').innerHTML = view.job || draft ? '' : available.slice(0, messages.length ? 3 : 6).map(prompt =>
      '<button type="button" class="chip" data-prompt="' + escape(prompt) + '">' + escape(prompt) + '</button>').join('');
    view.root.querySelector('.chat-send').disabled = Boolean(view.job) || view.editing;
    const controls = view.root.querySelector('.chat-controls');
    const command = view.job ? 'reply-cancel' : retries.has(view.vehicle.id) ? 'reply-retry' : '';
    if (controls.dataset.command !== command) {
      controls.dataset.command = command;
      controls.innerHTML = command ? action(command === 'reply-cancel' ? 'Cancel reply' : 'Retry reply', command) : '';
    }
    view.root.querySelector('.chat-scroll').scrollTop = view.root.querySelector('.chat-scroll').scrollHeight;
    if (focus === 'composer') view.input.focus();
    else if (focus === 'edit') draftArea.querySelector('select')?.focus();
  }

  function applyProposal(view, result, reviewed) {
    const { action: proposed } = result;
    const draftError = result.language === 'es' ? 'El navegador no pudo actualizar el borrador.' :
      'Local storage could not update the draft.';
    const id = view.vehicle.id;
    if (proposed?.type === 'confirm') {
      const outcome = commitDraft(store, id, reviewed?.id, reviewed);
      return reassurance[outcome][result.language === 'es' ? 1 : 0];
    }
    if (proposed?.type === 'cancel') {
      const changed = store.dispatch(state => {
        if (!sameRecord(state.drafts[id], reviewed)) return;
        delete state.drafts[id];
        return state;
      });
      if (!changed) return draftError;
    }
    if (proposed?.type === 'draft') {
      const draft = makeDraft(id, proposed.draft, reviewed, result.language);
      if (!validRecord(draft)) return 'Check the record date and mileage before saving.';
      const changed = store.dispatch(state => {
        if (!state.vehicles.some(vehicle => vehicle.id === id)) return;
        if (!sameRecord(state.drafts[id], reviewed)) return;
        state.drafts[id] = draft;
        return state;
      });
      if (!changed) return draftError;
    }
    return result.text;
  }

  async function send(view, value, retry = false) {
    const text = value?.trim();
    if (!text || text.length > 1000 || view.job || view.editing) return;
    const id = view.vehicle.id;
    const job = new AbortController();
    view.job = job;
    view.link = null;
    retries.delete(id);
    if (!retry) {
      if (!message(store, id, 'user', text)) {
        view.job = null;
        view.status = 'The message could not be added.';
        update(view, 'composer');
        return;
      }
      view.input.value = '';
    }
    const state = store.getState();
    const vehicle = state.vehicles.find(item => item.id === id);
    const history = state.events.filter(item => item.vehicleId === id);
    const health = vehicleHealth(state, vehicle);
    const { signal } = job;
    try {
      const conversation = state.messages.filter(item => item.vehicleId === id).slice(-8);
      const profile = state.settings.context && vehicle ? vehicle : vehicle ?
        { ...vehicle, city: '', drivingProfile: '' } : undefined;
      const result = await engine.reply({ vehicleId: id, message: text, history,
        context: { vehicle: profile, health, settings: state.settings, draft: state.drafts[id], conversation } });
      const animations = state.settings.animations && !matchMedia('(prefers-reduced-motion: reduce)').matches;
      const useHistory = ['history', 'service_due', 'cooling', 'brakes', 'coolant_event'].includes(result.intent);
      const stage = () => {
        view.status = useHistory ? 'Looking through your car’s history…' : 'Checking what’s saved about your car…';
        update(view);
      };
      if (vehicle) stage();
      await wait(420, signal);
      view.status = 'Putting an answer together…';
      update(view);
      await wait(360, signal);
      if (animations && !result.action) {
        view.status = '';
        for (let end = 24; end < result.text.length; end += Math.max(24, Math.ceil(result.text.length / 12))) {
          view.partial = result.text.slice(0, end);
          update(view);
          await wait(22, signal);
        }
      }
      const reply = applyProposal(view, result, state.drafts[id]);
      message(store, id, 'assistant', reply);
      view.suggestions = result.suggestions;
      view.link = contextualLinks[result.intent];
      view.status = '';
      onChange();
    } catch {
      retries.set(id, text);
      view.status = signal.aborted ? 'Reply canceled.' : 'A reply could not be prepared. Try again.';
    } finally {
      view.job = null;
      view.partial = '';
      update(view);
    }
  }

  function mount(root, vehicle) {
    if (!root || !vehicle) return;
    const view = { root, vehicle, input: root.querySelector('textarea'), editing: false, status: '', job: null };
    session = view;
    root.addEventListener('submit', event => {
      event.preventDefault();
      if (event.target.classList.contains('draft-form')) {
        const patch = recordFields(event.target);
        if (!validRecord(patch)) {
          event.target.querySelector('.form-error').textContent = 'Check the date and mileage.';
          return;
        }
        store.dispatch(state => {
          const draft = state.drafts[vehicle.id];
          if (!draft || !sameRecord(draft, view.reviewedDraft)) return;
          state.drafts[vehicle.id] = { ...draft, ...patch };
          return state;
        });
        view.editing = false;
        update(view);
        return;
      }
      void send(view, view.input.value);
    });
    view.input.addEventListener('keydown', event => {
      if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) {
        event.preventDefault();
        void send(view, view.input.value);
      }
    });
    root.addEventListener('click', event => {
      const button = event.target.closest('button');
      if (!button) return;
      if (button.dataset.prompt) {
        view.input.value = button.dataset.prompt;
        view.input.focus();
      }
      const id = view.vehicle.id;
      switch (button.dataset.action) {
        case 'reply-cancel': view.job?.abort(); break;
        case 'reply-retry': void send(view, retries.get(id), true); break;
        case 'draft-edit': view.editing = true; update(view, 'edit'); break;
        case 'draft-back': view.editing = false; update(view); break;
        case 'draft-cancel':
          view.status = store.dispatch(state => {
            if (!sameRecord(state.drafts[id], view.reviewedDraft)) return;
            delete state.drafts[id];
            return state;
          }) ? 'Draft canceled.' : 'The draft changed. Review the current draft.';
          update(view, 'composer');
          break;
        case 'draft-confirm': {
          const state = store.getState();
          const reviewed = view.reviewedDraft;
          const outcome = commitDraft(store, id, reviewed?.id, reviewed);
          const language = reviewed?.language || state.settings.language;
          message(store, id, 'assistant', reassurance[outcome][language === 'es' ? 1 : 0]);
          view.status = '';
          onChange();
          update(view, 'composer');
          break;
        }
      }
    });
    update(view, 'composer');
  }

  function close() {
    session?.job?.abort();
    session = undefined;
  }

  return { shell, mount, close, clear: () => { close(); retries.clear(); } };
}
