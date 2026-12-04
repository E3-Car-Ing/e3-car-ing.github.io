import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { engine, reply } from '../../js/assistant.js';
import { latestReplacement, replacementUsage } from '../../js/care.js';

const cases = JSON.parse(readFileSync(new URL('../../material/assistant-cases.json', import.meta.url), 'utf8'));

const baseContext = overrides => ({
  vehicle: { id: 'demo-mazda', make: 'Mazda', model: '3', year: 2021, odometerKm: 62480 },
  settings: { language: 'en' },
  health: {
    status: 'Needs attention', tone: 'attention', coverage: 3, score: 82,
    body: 'Review flagged example readings.',
    current: { vehicleId: 'demo-mazda', status: 'attention', metrics: { voltage: 12.1, coolantTemp: 92 }, dtcs: [] },
    previous: { vehicleId: 'demo-mazda', metrics: { voltage: 12.6, coolantTemp: 91 }, dtcs: [] },
    alerts: [{ vehicleId: 'demo-mazda', system: 'battery', severity: 'attention', label: 'Battery voltage trend', explanation: 'The current sample is 12.1 V.' }],
    service: { remaining: 2520, interval: 8000 },
  },
  now: '2026-12-03T12:00:00.000Z',
  ...overrides,
});
const validDraft = overrides => ({ type: 'oil', date: null, datePrecision: 'unknown', mileageKm: null, notes: '', source: 'Reported', ...overrides });
const ask = (message, context = baseContext(), history = []) => reply({ vehicleId: 'demo-mazda', message, context, history });

test('Brake life and tire checks answer relative dates without inventing readings', () => {
  const brakes = ask('Si cambié los frenos hace 3 meses, ¿cuánto les queda?');
  assert.equal(brakes.intent, 'brakes');
  assert.match(brakes.text, /🔧.*3 meses.*duración cambia según el uso.*medición del grosor/i);
  assert.equal(brakes.action, null);
  const prompt = 'Si cambien hace 1 año mis llantas cuando deberia revisarlas';
  const tires = ask(prompt);
  assert.equal(tires.intent, 'tires');
  assert.match(tires.text, /🛞.*1 año.*cada mes.*frías/i);
  assert.doesNotMatch(tires.text, /\d+ psi/i);
  const context = baseContext();
  context.vehicle.tireCheck = { date: '2026-12-01', psi: { frontLeft: 32.5 } };
  assert.match(ask(prompt, context).text, /2026-12-01.*Delantera izquierda: 32.5 psi/i);
  const entry = ask('Cambié las pastillas hace 3 meses.');
  assert.equal(entry.action?.type, 'draft');
  assert.equal(entry.action.draft.type, 'brake-replacement');
  assert.equal(entry.action.draft.date, '2026-09-03');
  const passive = ask('Se cambiaron las llantas hace 6 meses.', baseContext({ now: '2026-12-03T12:00:00.000Z' }));
  assert.equal(passive.action?.draft.type, 'tire-replacement');
  assert.equal(passive.action?.draft.datePrecision, 'approximate');
  assert.equal(passive.action?.draft.date, '2026-06-03');
});

test('replacement usage calculates only valid time and trusted distance, with optional plan references', () => {
  const vehicle = { id: 'demo-mazda', odometerKm: 80000, odometerReported: true };
  const replacement = { vehicleId: 'demo-mazda', date: '2026-06-03', datePrecision: 'day', mileageKm: 62000 };
  assert.deepEqual(replacementUsage(vehicle, replacement, new Date('2026-12-03T12:00:00')), { months: 6, distanceKm: 18000 });
  assert.deepEqual(replacementUsage({ ...vehicle, odometerReported: false }, replacement, new Date('2026-12-03T12:00:00')),
    { months: 6, distanceKm: null });
  assert.deepEqual(replacementUsage({ ...vehicle, odometerKm: 61000 }, replacement, new Date('2026-12-03T12:00:00')),
    { months: 6, distanceKm: null });
  assert.deepEqual(replacementUsage(vehicle, { ...replacement, date: '2026-02-30' }, new Date('2026-12-03T12:00:00')),
    { months: null, distanceKm: null });
  assert.deepEqual(replacementUsage(vehicle, { ...replacement, date: '2027-01-01' }, new Date('2026-12-03T12:00:00')),
    { months: null, distanceKm: null });
  assert.deepEqual(replacementUsage(vehicle, { ...replacement, vehicleId: 'demo-march' }, new Date('2026-12-03T12:00:00')),
    { months: null, distanceKm: null });
  const sameDayOlder = { ...replacement, id: 'older', type: 'tire-replacement', source: 'Reported', date: '2026-09-03', mileageKm: 60000 };
  const sameDayNewer = { ...replacement, id: 'newer', type: 'tire-replacement', source: 'Reported', date: '2026-09-03', mileageKm: 65000 };
  const laterOdometerUndated = { ...replacement, id: 'undated', type: 'tire-replacement', source: 'Reported', date: null, mileageKm: 70000 };
  assert.equal(latestReplacement([sameDayOlder, sameDayNewer], 'demo-mazda', 'tire-replacement')?.id, 'newer');
  assert.equal(latestReplacement([sameDayNewer, laterOdometerUndated], 'demo-mazda', 'tire-replacement')?.id, 'undated');

  const event = { ...replacement, id: 'tire-set-1', type: 'tire-replacement', source: 'Reported' };
  const context = baseContext({
    now: '2026-12-03T12:00:00',
    vehicle: { ...baseContext().vehicle, ...vehicle, carePlans: { 'tire-replacement': { distanceKm: 12000, months: 24 } } },
  });
  const result = ask('How many km have I driven on this tire set?', context, [event]);
  assert.equal(result.intent, 'tires');
  assert.match(result.text, /6 months ago/i);
  assert.match(result.text, /18,000 km have been driven/i);
  assert.match(result.text, /12,000 km or 2 years/i);
  assert.match(result.text, /review reminder.*whichever comes first/i);
  assert.match(result.text, /review is due based on your records/i);
  assert.match(result.text, /NHTSA recommends/i);
  assert.equal(result.action, null);

  const mentionedWithOtherRecord = ask('Me cambiaron las llantas hace 6 meses. ¿Cuántos km llevo?', context,
    [{ ...event, date: '2025-06-03', mileageKm: 60000 }]);
  assert.match(mentionedWithOtherRecord.text, /Mencionas un cambio hace 6 meses/i);
  assert.match(mentionedWithOtherRecord.text, /otro cambio con una fecha distinta/i);
  assert.doesNotMatch(mentionedWithOtherRecord.text, /recorrió 20,000 km/i);
  assert.match(ask('Me cambiaron las llantas hace 6 meses. ¿Cuántos km llevo?', context, [event]).text, /recorrió 18,000 km/i);

  const spanishContext = baseContext({ settings: { language: 'es' }, now: '2026-12-03T12:00:00',
    vehicle: { ...baseContext().vehicle, ...vehicle } });
  const spanish = ask('¿Cuántos km he recorrido con estas llantas?', spanishContext, [event]);
  assert.equal(spanish.language, 'es');
  assert.match(spanish.text, /6 meses/i);
  assert.match(spanish.text, /18,000 km/i);
  assert.match(spanish.text, /NHTSA recomienda/i);

  const brakes = ask('How long will these brake pads last?', baseContext(), [{
    vehicleId: 'demo-mazda', type: 'brake-replacement', date: '2026-06-03', datePrecision: 'day', mileageKm: null, source: 'Reported',
  }]);
  assert.equal(brakes.intent, 'brakes');
  assert.match(brakes.text, /Toyota’s general brake-pad guidance/i);
  assert.match(brakes.text, /can’t show remaining pad material or predict its life/i);
  assert.doesNotMatch(brakes.text, /\b\d+\s*(?:km|months?)\s*(?:left|remaining)/i);
});

const alternatePrompts = [
  ['How is my vehicle doing?', 'health'],
  ['Compare these readings with the prior sample.', 'changes'],
  ['Explain the low battery voltage alert.', 'battery'],
  ['What is the diagnostic code?', 'engine'],
  ['What is the coolant level?', 'cooling'],
  ['I topped up the antifreeze.', 'coolant_event'],
  ['I replaced the oil this morning.', 'oil_event'],
  ['How many kilometers until oil service?', 'service_due'],
  ['Are the brake pads worn?', 'brakes'],
  ['Do you have a tire pressure reading?', 'tires'],
  ['What does my odometer say?', 'mileage'],
  ['Road trip checklist?', 'trip'],
  ['Show me the oil service history.', 'history'],
  ['How do I attach an invoice?', 'receipt'],
  ['Can I make a report for the mechanic?', 'mechanic'],
  ['Is my city tracked?', 'privacy'],
  ['Will OBD know brake pad wear?', 'obd'],
  ['Can you help with the weather?', 'fallback'],
  ['I cannot stop the vehicle.', 'emergency'],
  ['I poured water into the reservoir.', 'ambiguous'],
  ['I never changed my oil.', 'negation'],
  ['Discard the pending entry.', 'cancel'],
  ['Do not confirm this record.', 'confirm'],
  ['Does my OBD read brake pad data?', 'obd'],
];

test('all 46 supplied English and Spanish assistant examples map to expected intents and language', () => {
  assert.equal(cases.length, 23);
  const prompts = cases.flatMap(item => [
    { id: `${item.id}-en`, prompt: item.en, intent: item.intent, language: 'en' },
    { id: `${item.id}-es`, prompt: item.es, intent: item.intent, language: 'es' },
  ]);
  assert.equal(prompts.length, 46);
  for (const sample of prompts) {
    const result = ask(sample.prompt);
    assert.equal(result.intent, sample.intent, `${sample.id} ${sample.prompt}`);
    assert.equal(result.language, sample.language, `${sample.id} language`);
    assert.equal(typeof result.text, 'string');
    assert.ok(result.text.length > 0);
    assert.doesNotMatch(result.text, /\b(?:examples?|samples?|demos?|simulat\w*|ejemplos?|de muestra|simulad\w*)\b/i);
    assert.ok(Array.isArray(result.suggestions));
  }
});

test('additional variants do not collapse into broad intents or create speculative records', () => {
  for (const [prompt, intent] of alternatePrompts) {
    assert.equal(ask(prompt).intent, intent, prompt);
  }
  for (const message of ['I might change the oil tomorrow.', 'I need an oil change.', 'Would 85000 km be too early?']) {
    const result = ask(message, baseContext({ draft: validDraft({ mileageKm: 62480 }) }));
    assert.notEqual(result.action?.type, 'draft', message);
    assert.notEqual(result.action?.type, 'confirm', message);
  }
});

test('Spanish and English reply languages follow the message or explicit setting', () => {
  const spanish = ask('¿Cómo está mi carro?');
  assert.equal(spanish.language, 'es');
  assert.match(spanish.text, /coche|datos|lecturas/i);
  const english = ask('How is my car doing?');
  assert.equal(english.language, 'en');
  assert.match(english.text, /readings|car/i);
  const configuredSpanish = ask('How is my car doing?', baseContext({ settings: { language: 'es' } }));
  assert.equal(configuredSpanish.language, 'es');
  assert.match(configuredSpanish.text, /coche|datos|lecturas/i);
});

test('health and measurement replies use only supplied context and avoid safety guarantees', () => {
  const health = ask('How is my car doing?');
  assert.match(health.text, /3 of 5 systems/i);
  assert.match(health.text, /can’t check its condition/i);
  const unknown = ask('How is my car doing?', baseContext({ health: { status: 'Unknown', coverage: 0, body: 'No readings.' } }));
  assert.doesNotMatch(unknown.text, /3 of 5 systems/i);
  assert.match(unknown.text, /can’t check its condition/i);
  const code = ask('What does the check engine light mean?', baseContext({ health: { current: { dtcs: null } } }));
  assert.match(code.text, /don’t have diagnostic codes/i);
  assert.doesNotMatch(code.text, /P0\d{3}/);
  assert.match(ask('Why is my battery flagged?').text, /12\.1 V/);
  assert.doesNotMatch(ask('Why is my battery flagged?').text, /battery has failed/i);
  assert.match(ask('Is my coolant temperature normal?').text, /92 °C/);
  assert.match(ask('Is my coolant temperature normal?').text, /No coolant level is recorded/i);
  assert.match(ask('Why are my brakes listed as unknown?').text, /measure pad thickness/i);
  assert.match(ask('What about my tires?', baseContext({ health: { current: { metrics: {} } } })).text, /haven’t saved a pressure reading/i);
  assert.match(ask('What should I check before a road trip?').text, /in-person check/i);
});

test('intent precedence handles emergency symptoms, overheating, steam and recurring coolant conservatively', () => {
  const phrases = [
    'My brakes stopped working.', 'The car is overheating now.', 'There is steam coming from the engine.',
    'My coolant temperature is high.', 'Tengo que agregar refrigerante otra vez.', "I can't stop the car.",
    'My brakes are not working.', 'Mi auto no frena.', 'No brakes.',
  ];
  for (const message of phrases) {
    const result = ask(message);
    assert.equal(result.intent, 'emergency', message);
    assert.equal(result.action, null, message);
    assert.match(result.text, /safe|assistance|professional|seguro|asistencia|profesional|temperatura alta/i);
  }
  const currentCritical = baseContext({ health: {
    current: { status: 'critical' }, alerts: [{ system: 'cooling', severity: 'critical' }],
  } });
  const history = [
    { id: 'coolant-1', vehicleId: 'demo-mazda', type: 'coolant' },
    { id: 'coolant-2', vehicleId: 'demo-mazda', type: 'coolant' },
  ];
  assert.equal(reply({ vehicleId: 'demo-mazda', message: 'I added coolant again.', context: currentCritical, history }).intent, 'emergency');
  assert.equal(ask('I added coolant again.', baseContext(), history).intent, 'coolant_event');
});

test('question or negation cannot confirm a pending event', () => {
  const context = baseContext({ draft: validDraft({ type: 'oil', date: '2026-12-02', datePrecision: 'day' }) });
  for (const message of ['Do not confirm this record.', "Don't confirm this record.", 'How do I confirm?', 'Confirm this record?']) {
    const result = ask(message, context);
    assert.equal(result.action, null, message);
    assert.match(result.text, /not confirm|no hay|pending|preguntando/i, message);
  }
  for (const message of ['I did not change the oil.', 'No cambié el aceite.']) {
    const result = ask(message);
    assert.equal(result.intent, 'negation');
    assert.equal(result.action, null);
  }
  assert.deepEqual(ask('Confirm the record.', context).action, { type: 'confirm' });
  assert.deepEqual(ask('Cancela este registro.', baseContext({ settings: { language: 'es' }, draft: context.draft })).action, { type: 'cancel' });
});

test('water clarification stays a question until coolant or washer fluid is specified', () => {
  const ambiguous = ask('I added water.');
  assert.equal(ambiguous.intent, 'ambiguous');
  assert.equal(ambiguous.action, null);
  const conversation = [
    { vehicleId: 'demo-mazda', role: 'user', text: 'I added water.' },
    { vehicleId: 'demo-mazda', role: 'assistant', text: 'Did you add water to the coolant or windshield-washer reservoir?' },
  ];
  const confirmedCoolant = ask('To the coolant.', baseContext({ conversation }), []);
  assert.equal(confirmedCoolant.intent, 'coolant_event');
  assert.equal(confirmedCoolant.action.draft.type, 'coolant');
  assert.equal(confirmedCoolant.action.draft.date, null);
  assert.equal(confirmedCoolant.action.draft.mileageKm, null);
  const washer = ask('The windshield washer.', baseContext({ conversation }), []);
  assert.equal(washer.intent, 'ambiguous');
  assert.equal(washer.action, null);
});

test('event drafts preserve only explicit details and reject invalid odometers', () => {
  const result = ask('I changed the oil yesterday at 62,480 km.');
  assert.equal(result.intent, 'oil_event');
  assert.deepEqual(result.action.draft, {
    type: 'oil', date: '2026-12-02', datePrecision: 'day', dateLabel: null, mileageKm: 62480, notes: '', source: 'Reported',
  });
  assert.match(result.text, /review and confirm/i);
  assert.equal(ask('Cambié el aceite ayer a 62,480 km.', baseContext({ settings: { language: 'es' } })).action.draft.mileageKm, 62480);
  const missing = ask('I added coolant.').action.draft;
  assert.equal(missing.date, null);
  assert.equal(missing.datePrecision, 'unknown');
  assert.equal(missing.mileageKm, null);
  assert.equal(missing.source, 'Reported');
  for (const message of ['I changed oil at 2,000,001 km.', 'I changed oil at 62.5 km.']) {
    const invalid = ask(message);
    assert.equal(invalid.action, null);
    assert.match(invalid.text, /0 and 2,000,000 km/i);
  }
  assert.equal(ask('When should I change the oil?').action, null);
  const approximate = ask('I changed the oil last week.').action.draft;
  assert.equal(approximate.date, null);
  assert.equal(approximate.datePrecision, 'approximate');
  assert.equal(approximate.dateLabel, 'last week');
});

test('corrections merge into the pending draft while preserving existing values', () => {
  const pending = validDraft({ date: '2026-12-02', datePrecision: 'day', notes: 'Filter replaced too.' });
  const context = baseContext({ draft: pending });
  const correction = ask('Actually, it was at 62,400 km.', context);
  assert.equal(correction.intent, 'draft_correction');
  assert.deepEqual(correction.action.draft, { ...pending, mileageKm: 62400, dateLabel: null });
  assert.equal(pending.mileageKm, null, 'Reply must not mutate pending draft input');
  assert.equal(ask('It was yesterday.', context).action.draft.date, '2026-12-02');
  const approximate = ask('Actually, it was last week.', context);
  assert.equal(approximate.action.draft.date, null);
  assert.equal(approximate.action.draft.datePrecision, 'approximate');
  assert.equal(approximate.action.draft.dateLabel, 'last week');
  const question = ask('Would 85000 km be too early?', context);
  assert.notEqual(question.action?.type, 'draft');
});

test('changes compares actual available metrics without claiming broader history', () => {
  const comparison = ask('What changed this week?');
  assert.equal(comparison.intent, 'changes');
  assert.match(comparison.text, /battery voltage from 12\.6 to 12\.1 V/i);
  assert.match(comparison.text, /don’t come from your car’s sensors/i);
  const missing = ask('What changed this week?', baseContext({ health: { current: { metrics: { voltage: 12.1 } }, previous: null } }));
  assert.match(missing.text, /don’t have an earlier reading/i);
});

test('confirm and cancel are proposals only; engine has no persistence side effects', () => {
  const draft = validDraft({ type: 'oil', mileageKm: 62480 });
  const context = baseContext({ draft });
  const before = structuredClone(context);
  assert.deepEqual(engine.reply({ vehicleId: 'demo-mazda', message: 'Confirm the record.', context }).action, { type: 'confirm' });
  assert.deepEqual(engine.reply({ vehicleId: 'demo-mazda', message: 'Cancel this record.', context }).action, { type: 'cancel' });
  assert.deepEqual(context, before);
  assert.equal(ask('Confirm the record.').action, null);
  assert.equal(ask('Cancel this record.').action, null);
});

test('history and clarification context are scoped to the active vehicle', () => {
  const history = [
    { id: 'foreign-oil', vehicleId: 'demo-march', type: 'oil', date: '2026-01-01', mileageKm: 100, source: 'Reported' },
    { id: 'own-brakes', vehicleId: 'demo-mazda', type: 'brakes', date: '2026-02-01', mileageKm: 500, source: 'Simulated' },
    { id: 'unscoped-oil', type: 'oil', date: '2026-01-02', mileageKm: 200, source: 'Reported' },
  ];
  const historyReply = ask('When did I last change my oil?', baseContext(), history);
  assert.equal(historyReply.intent, 'history');
  assert.match(historyReply.text, /no oil-change event/i);
  assert.doesNotMatch(historyReply.text, /2026-01-01|2026-01-02|100 km|200 km/);
  const wrongVehicleClarification = ask('To the coolant.', baseContext({ conversation: [
    { vehicleId: 'demo-march', role: 'assistant', text: 'Did you add water to coolant or windshield washer?' },
  ] }));
  assert.notEqual(wrongVehicleClarification.intent, 'coolant_event');
  const reportLast = { id: 'newest-oil', vehicleId: 'demo-mazda', type: 'oil', date: null, datePrecision: 'approximate', dateLabel: 'last week', mileageKm: 62480, source: 'Reported' };
  const reportContext = baseContext({ health: { service: { last: reportLast } } });
  assert.match(ask('When did I last change my oil?', reportContext, history).text, /last week.*62,480 km/i);
});

test('fallbacks are useful, varied and safe for HTML-like user text', () => {
  const first = ask('Tell me about football.');
  const second = ask('Can you help with the weather?');
  assert.equal(first.intent, 'fallback');
  assert.equal(second.intent, 'fallback');
  assert.match(first.text, /here for car questions/i);
  assert.notEqual(first.text, second.text);
  const hostile = ask('<img src=x onerror=alert(1)>');
  assert.equal(hostile.action, null);
  assert.doesNotMatch(hostile.text, /<img|<script|onerror/i);
});
