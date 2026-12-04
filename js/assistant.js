const suggestions = {
  health: ['How is my car doing?', 'Explain my battery alert', 'When is my next service?'],
  event: ['I changed the oil yesterday', 'I added coolant', 'When is my next service?'],
  fallback: ['How is my car doing?', 'What does Unknown mean?', 'How do I prepare a mechanic report?'],
};

const normalize = value => String(value ?? '').toLowerCase().normalize('NFD')
  .replace(/[\u0300-\u036f]/g, '').replace(/[’‘]/g, "'").replace(/[^\p{L}\p{N}.,?\s'-]/gu, ' ')
  .replace(/\s+/g, ' ').trim();

function languageFor(message, settings) {
  if (settings?.language === 'es') return 'es';
  const text = normalize(message);
  return /\b(?:como|carro|coche|auto|que|cambio|cambi[eé]|bateria|frenos|llantas|neumaticos|aceite|anticongelante|refrigerante|cuanto|cuantos|cuando|donde|rastreas|ubicacion|viaje|recibo|reporte|mecanico|ayer|hoy|agregue|puse|toca|debo|mi|esta|fallo|ayuda|cancela|confirma|si|hablame|futbol|tal|permite|leer|desgaste|presion|adjunto|tengo|frena)\b/.test(text) ? 'es' : 'en';
}

function words(text, pattern) { return pattern.test(text); }
function replyShape(intent, text, action = null, nextSuggestions = suggestions.health) {
  return { intent, text, action, suggestions: nextSuggestions };
}

function vehicleName(vehicle) {
  return [vehicle?.year, vehicle?.make, vehicle?.model].filter(value => value != null && value !== '').join(' ');
}

function validDraft(draft, vehicleId) {
  return Boolean(draft && ['oil', 'coolant', 'brakes', 'tire', 'service', 'symptom'].includes(draft.type) && draft.source === 'Reported' &&
    (draft.date === null || (typeof draft.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(draft.date))) &&
    ['day', 'approximate', 'unknown'].includes(draft.datePrecision) &&
    (draft.mileageKm === null || (Number.isInteger(draft.mileageKm) && draft.mileageKm >= 0 && draft.mileageKm <= 2000000)) &&
    typeof draft.notes === 'string' && (!draft.vehicleId || draft.vehicleId === vehicleId));
}

function parseMileage(text) {
  if (/(?:^|\s)-\s*\d[\d\s,._]*\s*(?:km\b|kilomet(?:er|re)s?\b|kilometros?\b)/i.test(text)) {
    return { present: true, value: null, valid: false };
  }
  const match = text.match(/(?:\bat\s+|\ba\s+)?(?<![\d-])(\d[\d\s,._]*?)\s*(?:km\b|kilomet(?:er|re)s?\b|kilometros?\b)/i);
  if (!match) return { present: false, value: null, valid: true };
  const compact = match[1].replace(/\s/g, '');
  if (!/^\d+(?:[.,]\d{3})*$/.test(compact)) return { present: true, value: null, valid: false };
  const digits = compact.replace(/[.,]/g, '');
  const value = Number(digits);
  return { present: true, value: Number.isSafeInteger(value) ? value : null, valid: Number.isSafeInteger(value) && value <= 2000000 };
}

function parseDate(text, now, language) {
  if (/\b(?:yesterday|ayer)\b/.test(text)) {
    const date = new Date(now);
    if (!Number.isFinite(date.getTime())) return { date: null, datePrecision: 'unknown' };
    date.setDate(date.getDate() - 1);
    const localDate = [date.getFullYear(), String(date.getMonth() + 1).padStart(2, '0'), String(date.getDate()).padStart(2, '0')].join('-');
    return { date: localDate, datePrecision: 'day', dateLabel: null };
  }
  if (/\b(?:today|hoy)\b/.test(text)) {
    const date = new Date(now);
    const localDate = Number.isFinite(date.getTime()) ? [date.getFullYear(), String(date.getMonth() + 1).padStart(2, '0'), String(date.getDate()).padStart(2, '0')].join('-') : null;
    return localDate ? { date: localDate, datePrecision: 'day', dateLabel: null } :
      { date: null, datePrecision: 'unknown' };
  }
  if (/\b(?:last week|la semana pasada)\b/.test(text)) {
    return { date: null, datePrecision: 'approximate', dateLabel: language === 'es' ? 'la semana pasada' : 'last week' };
  }
  if (/\b(?:last month|el mes pasado)\b/.test(text)) {
    return { date: null, datePrecision: 'approximate', dateLabel: language === 'es' ? 'el mes pasado' : 'last month' };
  }
  if (/\b(?:a few days ago|a couple of weeks ago|hace unos dias|hace unas semanas|hace como un mes)\b/.test(text)) {
    return { date: null, datePrecision: 'approximate', dateLabel: language === 'es' ? 'hace un tiempo aproximado' : 'an approximate time ago' };
  }
  const iso = text.match(/\b(20\d{2})-(0[1-9]|1[0-2])-([0-2]\d|3[01])\b/);
  if (iso) {
    const date = `${iso[1]}-${iso[2]}-${iso[3]}`;
    const parsed = new Date(`${date}T00:00:00.000Z`);
    if (parsed.toJSON()?.slice(0, 10) === date) return { date, datePrecision: 'day', dateLabel: null };
  }
  return { date: null, datePrecision: 'unknown', dateLabel: null };
}

function describeService(type, language) {
  if (language === 'es') return type === 'oil' ? 'cambio de aceite' : 'recarga de refrigerante';
  return type === 'oil' ? 'oil change' : 'coolant top-up';
}

function makeDraft(type, text, context, language, oldDraft = null) {
  const mileage = parseMileage(text);
  if (!mileage.valid) {
    return { error: language === 'es' ? 'Ese kilometraje debe estar entre 0 y 2,000,000 km. Corrígelo antes de crear el borrador.' :
      'That odometer value must be between 0 and 2,000,000 km. Please correct it before creating the draft.' };
  }
  const parsedDate = parseDate(text, context.now ?? new Date(), language);
  const draft = {
    type,
    date: parsedDate.date,
    datePrecision: parsedDate.datePrecision,
    dateLabel: parsedDate.dateLabel ?? null,
    mileageKm: mileage.present ? mileage.value : null,
    notes: oldDraft?.notes ?? '',
    source: 'Reported',
  };
  if (oldDraft) {
    if (!mileage.present) draft.mileageKm = oldDraft.mileageKm ?? null;
    if (parsedDate.datePrecision === 'unknown' && oldDraft.datePrecision !== 'unknown') {
      draft.date = oldDraft.date ?? null;
      draft.datePrecision = oldDraft.datePrecision;
      draft.dateLabel = oldDraft.dateLabel ?? null;
    }
    if (type !== oldDraft.type) return { error: language === 'es' ? 'Este borrador describe otro servicio. Cancélalo antes de iniciar uno distinto.' :
      'This draft describes a different service. Cancel it before starting another one.' };
  }
  const vehicle = vehicleName(context.vehicle);
  const dateText = draft.date ? (language === 'es' ? ' para el ' : ' on ') + draft.date : '';
  const kmText = draft.mileageKm == null ? '' : (language === 'es' ? ' a ' : ' at ') +
    new Intl.NumberFormat(language === 'es' ? 'es-MX' : 'en-US').format(draft.mileageKm) + ' km';
  const missing = [];
  if (draft.datePrecision === 'unknown') missing.push(language === 'es' ? 'la fecha queda como desconocida' : 'the date is unknown');
  if (draft.mileageKm == null) missing.push(language === 'es' ? 'el kilometraje queda como desconocido' : 'the odometer reading is unknown');
  const missingText = missing.length ? (language === 'es' ? `; ${missing.join(' y ')}` : `; ${missing.join(' and ')}`) : '';
  const reply = language === 'es' ? `Preparé un borrador de ${describeService(type, language)}${vehicle ? ` para ${vehicle}` : ''}${dateText}${kmText}${missingText}. Revísalo y confírmalo antes de guardarlo.` :
    `I prepared a ${describeService(type, language)} draft${vehicle ? ` for ${vehicle}` : ''}${dateText}${kmText}${missingText}. Review and confirm it before saving.`;
  return { draft, reply };
}

function localEvent(history, type) {
  return history.filter(event => event?.type === type);
}

function latestOilEvent(history) {
  return localEvent(history, 'oil').toSorted((a, b) => {
    if (Number.isInteger(a.mileageKm) && Number.isInteger(b.mileageKm) && a.mileageKm !== b.mileageKm) return b.mileageKm - a.mileageKm;
    return String(b.date || '').localeCompare(String(a.date || ''));
  })[0] || null;
}

function questionReply(intent, message, context, history, language) {
  const health = context.health || {};
  const vehicle = context.vehicle || {};
  const current = health.current || null;
  const alerts = Array.isArray(health.alerts) ? health.alerts : [];
  const alert = key => alerts.find(item => item.system === key);
  const currentMetric = key => Number.isFinite(current?.metrics?.[key]) ? current.metrics[key] : null;
  const suggestionsForHealth = suggestions.health;
  const es = language === 'es';

  switch (intent) {
    case 'health':
      return replyShape(intent, es ? `El estado de ${vehicleName(vehicle) || 'este vehículo'} es ${health.status || 'desconocido'} con cobertura de ${health.coverage ?? 0}/5. ${health.body || 'No hay suficientes lecturas disponibles.'} Los datos son de demostración y no confirman que el vehículo sea seguro.` :
        `${vehicleName(vehicle) || 'This vehicle'} is marked ${health.status || 'unknown'} with ${health.coverage ?? 0}/5 coverage. ${health.body || 'There are not enough readings available.'} These demo data cannot establish that the vehicle is safe.`, null, suggestionsForHealth);
    case 'changes': {
      if (!health.previous || !current) return replyShape(intent, es ? 'No hay una muestra anterior disponible para comparar. El demo no puede decir qué cambió esta semana.' :
        'There is no earlier snapshot to compare. The demo cannot say what changed this week.', null, ['Explain my battery alert', 'View Reports']);
      const metricNames = { voltage: ['battery voltage', 'voltaje de batería', 'V'], coolantTemp: ['coolant temperature', 'temperatura del refrigerante', '°C'], rpm: ['engine speed', 'velocidad del motor', 'rpm'], load: ['engine load', 'carga del motor', '%'], pressure: ['tire pressure', 'presión de llantas', 'psi'] };
      const deltas = Object.entries(current.metrics || {}).filter(([key, value]) => Number.isFinite(value) && Number.isFinite(health.previous?.metrics?.[key]) && value !== health.previous.metrics[key])
        .map(([key, value]) => {
          const [enName, esName, unit] = metricNames[key] || [key, key, ''];
          return es ? `${esName} de ${health.previous.metrics[key]} a ${value} ${unit}` : `${enName} from ${health.previous.metrics[key]} to ${value} ${unit}`;
        });
      return replyShape(intent, deltas.length ? (es ? `Entre las muestras de demostración, cambió ${deltas.join('; ')}. Esto compara solo señales disponibles y no confirma una falla.` :
        `Between the demo samples, these readings changed: ${deltas.join('; ')}. This compares available signals only and does not confirm a fault.`) :
        (es ? 'No se observaron diferencias en las señales disponibles entre estas dos muestras. Esto no demuestra que nada haya cambiado fuera del demo.' :
          'No differences were observed in available signals between these two samples. That does not prove nothing changed outside the demo.'), null, ['Explain my battery alert', 'View Reports']);
    }
    case 'battery': {
      const battery = alert('battery');
      const voltage = currentMetric('voltage');
      const previous = Number.isFinite(health.previous?.metrics?.voltage) ? health.previous.metrics.voltage : null;
      return replyShape(intent, battery ? (es ? `${battery.explanation} La lectura es simulada${previous === null ? '' : `; la muestra anterior fue ${previous.toFixed(1)} V`}. No confirma que la batería esté fallando. Si se repiten problemas de arranque, pide una revisión profesional.` :
        `${battery.explanation} This is a simulated reading${previous === null ? '' : `; the earlier sample was ${previous.toFixed(1)} V`}. It does not confirm a battery failure. If starting problems recur, ask a professional to inspect it.`) :
        (es ? (voltage === null ? 'No hay una lectura de voltaje compatible disponible en este demo; no puedo confirmar una falla de batería.' : `La muestra de voltaje disponible es ${voltage.toFixed(1)} V y es simulada. No confirma el estado real de la batería.`) :
          (voltage === null ? 'No compatible voltage sample is available in this demo, so I cannot confirm a battery fault.' : `The available voltage sample is ${voltage.toFixed(1)} V and is simulated. It cannot confirm the real battery condition.`)), null, ['How is my car doing?', 'View Reports']);
    }
    case 'engine': {
      const codes = current?.dtcs;
      const codeText = Array.isArray(codes) ? codes.length ? (es ? `El demo muestra el código ${codes.join(', ')}. Es una pista para inspección, no un diagnóstico.` : `The demo shows code ${codes.join(', ')}. It is a clue for inspection, not a diagnosis.`) :
        (es ? 'No aparece un código en esta muestra. La ausencia de códigos no descarta un problema.' : 'No code appears in this sample. An empty code list does not rule out a problem.') :
        (es ? 'No hay códigos de diagnóstico disponibles en la muestra actual.' : 'No diagnostic codes are available in the current sample.');
      return replyShape(intent, es ? `${codeText} Si la luz sigue encendida o el vehículo presenta síntomas, comparte los detalles con un mecánico.` :
        `${codeText} If the light stays on or the vehicle has symptoms, share those details with a mechanic.`, null, ['View Reports', 'Prepare a mechanic report']);
    }
    case 'cooling': {
      const temperature = currentMetric('coolantTemp');
      const coolantAlert = alert('cooling');
      const level = es ? 'El nivel de refrigerante es desconocido.' : 'Coolant level is unknown.';
      if (coolantAlert?.severity === 'critical') return replyShape(intent, es ? `${coolantAlert.explanation} ${level} Si esto ocurre mientras conduces, detente en un lugar seguro y busca asistencia profesional.` :
        `${coolantAlert.explanation} ${level} If this happens while driving, pull over safely and seek professional assistance.`, null, ['View Reports', 'Prepare a mechanic report']);
      return replyShape(intent, temperature === null ? (es ? `No hay temperatura compatible disponible. ${level} Temperatura y nivel son datos distintos.` :
        `No compatible temperature reading is available. ${level} Temperature and level are different readings.`) :
        (es ? `La muestra de temperatura es ${temperature} °C y es simulada; el demo no puede determinar si es normal para las condiciones actuales. ${level}` :
          `The temperature sample is ${temperature} °C and simulated; this demo cannot determine whether it is normal for current conditions. ${level}`), null, ['View Reports', 'How is my car doing?']);
    }
    case 'service_due': {
      const service = health.service || {};
      const remaining = service.remaining;
      return replyShape(intent, remaining == null ? (es ? 'No hay kilometraje del último cambio de aceite para calcular el siguiente intervalo. El intervalo del demo es configurable y no sustituye el manual del vehículo.' :
        'There is no last oil-change odometer reading to calculate the next interval. The demo interval is configurable and does not replace the vehicle manual.') :
        (es ? (remaining > 0 ? `Quedan unos ${remaining} km según el intervalo configurable del demo. Confírmalo con el manual y tus registros.` : 'El intervalo configurable del demo se alcanzó. Confírmalo con el manual y tus registros.') :
          (remaining > 0 ? `About ${remaining} km remain under the configurable demo interval. Check the owner’s manual and your records.` : 'The configurable demo interval has been reached. Check the owner’s manual and your records.')), null, ['I changed the oil', 'View History']);
    }
    case 'brakes': {
      const records = localEvent(history, 'brakes');
      const recordText = records.length ? (es ? `Hay ${records.length} registro(s) de inspección en el historial de este vehículo.` : `${records.length} brake inspection record(s) appear in this vehicle’s history.`) :
        (es ? 'No hay registros de inspección de frenos en el historial de este vehículo.' : 'There are no brake inspection records in this vehicle’s history.');
      return replyShape(intent, es ? `${recordText} No conocemos el espesor de las pastillas ni la eficacia de frenado. Si notas ruido, vibración o cambios al frenar, pide una inspección profesional; ante pérdida de frenado, detente de forma segura y busca asistencia.` :
        `${recordText} Pad thickness and braking effectiveness are unknown. If you notice noise, vibration, or a change in braking, ask for a professional inspection; if braking is lost, pull over safely and seek assistance.`, null, ['View History', 'View Reports']);
    }
    case 'tires': {
      const pressure = currentMetric('pressure');
      return replyShape(intent, pressure === null ? (es ? 'La presión de las llantas es desconocida en los datos compatibles de este demo. No se puede inferir la banda de rodamiento ni el estado físico.' :
        'Tire pressure is unknown in this demo’s compatible readings. Tread depth and physical condition cannot be inferred.') :
        (es ? `La muestra compatible indica ${pressure} psi y es simulada. No informa la banda de rodamiento ni el estado físico de la llanta.` :
          `The compatible sample shows ${pressure} psi and is simulated. It says nothing about tread depth or physical tire condition.`), null, ['View Reports']);
    }
    case 'mileage': {
      const trips = context.settings?.trips && Array.isArray(context.trips) ? context.trips : [];
      const distance = trips.reduce((sum, trip) => sum + (Number.isFinite(trip.distanceKm) ? trip.distanceKm : 0), 0);
      const mileage = Number.isFinite(vehicle.odometerKm) ? (es ? `El odómetro registrado es ${new Intl.NumberFormat('es-MX').format(vehicle.odometerKm)} km. Es una lectura reportada o de demo, no la distancia recorrida en viajes.` :
        `The recorded odometer is ${new Intl.NumberFormat('en-US').format(vehicle.odometerKm)} km. It is an entered or demo reading, not trip distance.`) :
        (es ? 'No hay una lectura de odómetro disponible para este vehículo.' : 'No odometer reading is available for this vehicle.');
      const summary = trips.length ? (es ? ` Los viajes de ejemplo suman ${distance} km.` :
        ` Simulated trip distance totals ${distance} km.`) : '';
      return replyShape(intent, mileage + summary, null, ['View Reports']);
    }
    case 'trip': {
      const driving = context.settings?.context ? [vehicle.city, vehicle.drivingProfile].filter(Boolean).join(' · ') : '';
      const profile = driving ? (es ? ` Perfil compartido para la consulta: ${driving}.` :
        ` Shared driving profile: ${driving}.`) : '';
      const checklist = es ? 'Antes de un viaje, revisa presión de llantas, luces, limpiaparabrisas, fluidos visibles, combustible y documentos; considera una inspección profesional si notas síntomas. El demo no puede autorizar que conduzcas ni verificar el estado real.' :
        'Before a trip, check tire pressure, lights, wipers, visible fluid levels, fuel, and documents; consider a professional inspection if you notice symptoms. This demo cannot authorize driving or verify real vehicle condition.';
      return replyShape(intent, checklist + profile, null, ['View Reports', 'Prepare a mechanic report']);
    }
    case 'history': {
      const reportLast = health.service?.last;
      const last = reportLast?.type === 'oil' && reportLast.vehicleId === vehicle.id ? reportLast : null;
      const oil = last || latestOilEvent(history);
      const displayDate = oil?.date || oil?.dateLabel || (es ? 'fecha desconocida' : 'undated');
      const mileageText = oil?.mileageKm == null ? (es ? 'kilometraje desconocido' : 'unknown mileage') :
        `${new Intl.NumberFormat(es ? 'es-MX' : 'en-US').format(oil.mileageKm)} km`;
      return replyShape(intent, oil ? (es ? `El último cambio de aceite del historial es ${displayDate}${oil.datePrecision === 'approximate' ? ' (aproximado)' : ''}, con ${mileageText}. Origen: ${oil.source || 'desconocido'}.` :
        `The latest oil-change record is ${displayDate}${oil.datePrecision === 'approximate' ? ' (approximate)' : ''}, with ${mileageText}. Source: ${oil.source || 'unknown'}.`) :
        (es ? 'No hay un cambio de aceite registrado en el historial de este vehículo.' : 'There is no oil-change event in this vehicle’s history.'), null, ['View History', 'I changed the oil']);
    }
    case 'receipt':
      return replyShape(intent, es ? 'Puedes añadir una foto JPEG, PNG o WebP, o un PDF, desde History. Los archivos se guardan en este dispositivo; el demo no lee su contenido ni los envía.' :
        'You can add a JPEG, PNG, or WebP photo, or a PDF, from History. Files stay on this device; the demo does not read their contents or send them.', null, ['Open History']);
    case 'mechanic':
      return replyShape(intent, es ? 'Abre Reports y elige “Mechanic report” para revisar, imprimir o descargar una vista previa local. No se envía a nadie.' :
        'Open Reports and choose “Mechanic report” to review, print, or download a local preview. It is not sent to anyone.', null, ['Open Reports']);
    case 'privacy':
      return replyShape(intent, es ? 'Este demo no usa GPS ni una cuenta remota. La ciudad y el uso son opcionales y los datos se guardan localmente en este navegador.' :
        'This demo does not use GPS or a remote account. City and driving profile are optional, and data stays in this browser.', null, ['Open Settings']);
    case 'obd':
      return replyShape(intent, es ? 'La compatibilidad depende del vehículo y de los sensores disponibles. Este perfil no ofrece una lectura de desgaste de pastillas; se necesita inspección. No se puede asumir compatibilidad OBD.' :
        'Compatibility depends on the vehicle and supported sensors. This profile has no brake-pad-wear reading; an inspection is needed. OBD support cannot be assumed.', null, ['View Reports']);
    default:
      if (words(normalize(message), /\b(?:football|futbol|soccer|weather|clima|politics|politica|celebrity|famoso)\b/)) {
        if (words(normalize(message), /\b(?:weather|clima)\b/)) return replyShape(intent, es ? 'No tengo datos del clima ni acceso a Internet. Sí puedo revisar información simulada y el historial de tu vehículo.' :
          'I do not have weather data or Internet access. I can help review simulated readings and your vehicle history.', null, suggestions.fallback);
        return replyShape(intent, es ? 'Ese tema no está en el alcance de Car-ing. Puedo ayudarte con lecturas simuladas, mantenimiento, historial o un reporte local del vehículo.' :
          'That topic is outside Car-ing’s scope. I can help with simulated readings, maintenance, vehicle history, or a local vehicle report.', null, suggestions.fallback);
      }
      return replyShape(intent, es ? 'Puedo resumir lecturas de demostración, explicar alertas, revisar historial y preparar un borrador de mantenimiento para confirmar. ¿Qué te gustaría revisar?' :
        'I can summarize demo readings, explain alerts, review history, and prepare a maintenance draft for confirmation. What would you like to check?', null, suggestions.fallback);
  }
}

function computeReply({ vehicleId, message, context = {}, history = [] } = {}) {
  const raw = String(message ?? '').trim();
  const text = normalize(raw);
  const language = languageFor(raw, context.settings);
  const es = language === 'es';
  const scopedHistory = Array.isArray(history) ? history.filter(item => item?.vehicleId === vehicleId) : [];
  const pending = validDraft(context.draft, vehicleId) ? context.draft : null;
  const question = /[?¿]/.test(raw) || /^(?:how|what|why|when|where|does|do|is|are|can|should|could|cu[aá]ndo|qu[eé]|por qu[eé]|c[oó]mo|d[oó]nde|puedo|debo)\b/i.test(raw.trim());
  const negatesConfirmation = /\b(?:do not|don't|did not|didn't|never|no|nunca|no quiero|no confirmes|no guardes)\b.{0,35}\b(?:confirm|save|record|confirmar|confirma|guardar|registra)\b/.test(text);
  const responseSuggestions = pending ? (es ? ['Confirma el registro', 'Corrige el kilometraje', 'Cancela este registro'] :
    ['Confirm the record', 'Correct the odometer', 'Cancel this record']) : suggestions.event;

  // Safety symptom language outranks every other intent.
  const activeCriticalCooling = context.health?.current?.status === 'critical' ||
    context.health?.alerts?.some(item => item?.system === 'cooling' && item.severity === 'critical');
  const overheatingSymptom = words(text, /\b(?:car is overheating|engine is overheating|overheating now|steam (?:from|coming from) (?:the )?(?:engine|hood|bonnet)|steam from under the hood|temperature gauge is red|temp gauge is red|coolant temp(?:erature)? (?:is )?high|engine temperature is high|overheat(?:ing)? warning|frenos? (?:dejaron|dejo) de funcionar|me quede sin frenos|no puedo frenar|perdi los frenos|se esta sobrecalentando|sale vapor (?:del|de) (?:motor|cofre)|temperatura (?:esta )?alta|temperatura esta en rojo|no puedo detenerme|fallaron los frenos)\b/);
  const brakeEmergency = words(text, /\b(?:brakes? (?:stopped working|failed|do not work|are not working)|cant stop|can't stop|cannot stop|no brakes|no tengo frenos|(?:auto|carro|coche) no frena|no funcionan los frenos)\b/);
  const repeatedCoolant = (words(text, /\b(?:coolant|antifreeze|refrigerant|anticongelante|refrigerante)\b/) &&
    words(text, /\b(?:keep adding|keep topping up|repeatedly (?:add|top up)|again and again|keeps disappearing|lo sigo agregando|tengo que agregar .* otra vez|se sigue perdiendo el refrigerante|lo relleno una y otra vez)\b/)) ||
    (activeCriticalCooling && scopedHistory.filter(item => item.type === 'coolant').length >= 2 && words(text, /\b(?:again|repeated|otra vez|de nuevo|continua|sigue)\b/));
  if (brakeEmergency || overheatingSymptom || repeatedCoolant) {
    return replyShape('emergency', es ? 'Si estás conduciendo, detente en un lugar seguro sin ponerte en riesgo y pide asistencia de emergencia o profesional. No puedo diagnosticar ni determinar si es seguro continuar.' :
      (repeatedCoolant ? 'Repeated coolant loss needs prompt professional inspection. If the temperature is high or steam appears, pull over safely and seek assistance. I cannot diagnose the cause or say whether it is safe to continue.' :
        'If you are driving, stop in a safe place without putting yourself at risk and request emergency or professional assistance. I cannot diagnose the cause or determine whether it is safe to continue.'), null, []);
  }

  const cancelCommand = /^(?:(?:please|por favor)\s+)?(?:cancel|discard|forget|stop this record|cancelar|cancela|cancelo|descartar|descarta|olvida este registro)(?:\s+(?:this|the|pending|este|el|la|record|entry|draft|registro|borrador|entrada))*[.!\s]*$/;
  if (!question && !negatesConfirmation && cancelCommand.test(text)) {
    return replyShape('cancel', pending ? (es ? 'Borrador cancelado. No se guardó ningún evento.' : 'Draft canceled. No event was saved.') :
      (es ? 'No hay un borrador pendiente que cancelar.' : 'There is no pending draft to cancel.'), pending ? { type: 'cancel' } : null, suggestions.health);
  }
  const confirmCommand = /^(?:(?:please|por favor)\s+)?(?:yes[, ]+|si[, ]+)?(?:confirm(?: this| the| it|o)?|save this record|record it|confirmar(?: este| el|lo)?|confirma(?: este| el|lo)?|guardar este registro|registra(?:lo|r))(?:\s+(?:record|entry|draft|registro|borrador|evento))?[.!\s]*$/;
  if (confirmCommand.test(text) || (/\b(?:confirm|confirmar)\b/.test(text) && (question || negatesConfirmation))) {
    if (!pending) return replyShape('confirm', es ? 'No hay un borrador válido pendiente. No se guardó ningún evento.' :
      'There is no valid pending draft. No event was saved.', null, suggestions.event);
    if (question || negatesConfirmation) return replyShape('confirm', es ? 'No confirmaré el registro porque estás preguntando o indicando que no lo guarde. Usa una confirmación clara para continuar.' :
      'I will not confirm the record because this is a question or you asked me not to save it. Use a clear confirmation to continue.', null, responseSuggestions);
    return replyShape('confirm', es ? 'El borrador está listo para confirmarse. Aún no se ha guardado.' :
      'The draft is ready for confirmation. It has not been saved yet.', { type: 'confirm' }, responseSuggestions);
  }

  const oilTerm = words(text, /\b(?:oil|aceite|lubricante)\b/);
  const coolantTerm = words(text, /\b(?:coolant|antifreeze|refrigerant|anticongelante|refrigerante)\b/);
  const eventVerb = words(text, /\b(?:changed|replaced|serviced|cambie|reemplace|hice|realice|agregue|añadi|anadi|added|topped up|refilled|recharge|rellene|complete)\b/);
  const negation = words(text, /\b(?:did not|didn't|never|not|no|nunca|no he|no habia|no hice|no cambie|no agregue|no anadi)\b/);
  if (negation && !question && (oilTerm || coolantTerm) && words(text, /\b(?:change|changed|add|added|cambie|hice|agregue|anadi|rellene)\b/)) {
    return replyShape('negation', es ? 'Entendido. No crearé ni guardaré un registro de ese servicio.' :
      'Understood. I will not create or save a service record.', null, suggestions.event);
  }

  if (pending && !question && !oilTerm && !coolantTerm && !words(text, /\b(?:changed|change|added|add|cambie|agregue|añadi|anadi)\b/) &&
      (parseMileage(text).present || words(text, /\b(?:actually|correction|it was|the date was|en realidad|corrijo|era|fue el|fue a)\b/))) {
    const changed = makeDraft(pending.type, text, context, language, pending);
    if (changed.error) return replyShape('draft_correction', changed.error, null, responseSuggestions);
    return replyShape('draft_correction', es ? 'Actualicé el borrador. Revisa el dato y confirma antes de guardarlo.' :
      'I updated the draft. Review the detail and confirm before saving.', { type: 'draft', draft: changed.draft }, responseSuggestions);
  }

  if (words(text, /\b(?:added water|put water|poured water|agregue agua|anadi agua|puse agua|le puse agua)\b/)) {
    return replyShape('ambiguous', es ? '¿Agregaste agua al refrigerante o al depósito del limpiaparabrisas? No crearé un registro hasta aclararlo.' :
      'Did you add water to the coolant or the windshield-washer reservoir? I will not create a record until that is clear.', null, ['I added coolant', 'I added washer fluid']);
  }

  const lastAssistant = Array.isArray(context.conversation) ? context.conversation.toReversed()
    .find(item => item?.vehicleId === vehicleId && item.role === 'assistant') : null;
  const awaitingWaterClarification = lastAssistant && /water|agua/i.test(lastAssistant.text || '') &&
    /coolant|windshield|washer|refrigerante|limpiaparabrisas/i.test(lastAssistant.text || '');
  if (awaitingWaterClarification && words(text, /\b(?:coolant|refrigerant|anticongelante|refrigerante)\b/)) {
    const created = makeDraft('coolant', raw, context, language, pending?.type === 'coolant' ? pending : null);
    if (created.error) return replyShape('coolant_event', created.error, null, suggestions.event);
    return replyShape('coolant_event', es ? 'Gracias por aclararlo. Preparé un borrador de recarga de refrigerante con fecha y kilometraje desconocidos. Revisa y confirma antes de guardarlo.' :
      'Thanks for clarifying. I prepared a coolant top-up draft with unknown date and odometer. Review and confirm before saving.',
      { type: 'draft', draft: created.draft }, responseSuggestions);
  }
  if (awaitingWaterClarification && words(text, /\b(?:windshield|washer|limpiaparabrisas)\b/)) {
    return replyShape('ambiguous', es ? 'Entendido: fue líquido del limpiaparabrisas. No crearé un registro de refrigerante.' :
      'Understood: that was washer fluid. I will not create a coolant record.', null, suggestions.event);
  }

  const isQuestion = question;
  const futureOrIntent = words(text, /\b(?:might|may|will|going to|plan to|want to|need(?: an?)?\b|should|could|tomorrow|next week|quisiera|necesito|quiero|debo|voy a|planeo|manana)\b/);
  if (!isQuestion && !futureOrIntent && eventVerb && oilTerm) {
    const created = makeDraft('oil', raw, context, language, pending?.type === 'oil' ? pending : null);
    if (created.error) return replyShape('oil_event', created.error, null, suggestions.event);
    return replyShape('oil_event', created.reply, { type: 'draft', draft: created.draft }, responseSuggestions);
  }
  if (!isQuestion && !futureOrIntent && eventVerb && coolantTerm) {
    const created = makeDraft('coolant', raw, context, language, pending?.type === 'coolant' ? pending : null);
    if (created.error) return replyShape('coolant_event', created.error, null, suggestions.event);
    const repeats = localEvent(scopedHistory, 'coolant').length;
    const replyText = repeats ? (es ? `${created.reply} Hay ${repeats} registro(s) previo(s) de refrigerante en este vehículo; considera una revisión profesional si vuelve a ocurrir.` :
      `${created.reply} This vehicle has ${repeats} earlier coolant event(s); consider a professional inspection if it happens again.`) : created.reply;
    return replyShape('coolant_event', replyText, { type: 'draft', draft: created.draft }, responseSuggestions);
  }

  const intent = words(text, /\b(?:what changed|changes this week|changed this week|compare .*?(?:readings?|snapshots?)|que cambio|que ha cambiado|esta semana|comparar .*?(?:muestras?|lecturas?))\b/) ? 'changes' :
    words(text, /\b(?:battery|bateria|voltaje|voltage)\b/) ? 'battery' :
    words(text, /\b(?:check engine|engine light|diagnostic code|dtc|luz del motor|check motor|codigo de motor)\b/) ? 'engine' :
    words(text, /\b(?:coolant|antifreeze|refrigerant|cooling|temperature|temperatura|anticongelante|refrigerante)\b/) ? 'cooling' :
    words(text, /\b(?:odometer|mileage|kilometers have i driven|kilometres have i driven|kilometraje|cuantos kilometros|odometro)\b/) ? 'mileage' :
    words(text, /\b(?:last oil change|oil history|service history|historial|cuando fue.*aceite|ultimo cambio|when did i last (?:change|replace) (?:my|the) oil)\b/) ? 'history' :
    words(text, /\b(?:next service|service due|when.*oil|how often.*oil|until.*oil service|need an? oil change|need to change.*oil|might change.*oil|proximo servicio|cuando.*aceite|toca.*servicio|proximo cambio|necesito.*aceite|quiero cambiar.*aceite)\b/) ? 'service_due' :
    words(text, /\b(?:obd|compatib|support.*brake|brake pad data|desgaste de.*freno|pastillas.*leer|permite leer.*desgaste)\b/) ? 'obd' :
    words(text, /\b(?:brake|brakes|freno|frenos|braking|pads|pastillas)\b/) ? 'brakes' :
    words(text, /\b(?:tire|tires|tyre|tyres|llanta|llantas|neumatico|neumaticos|presion)\b/) ? 'tires' :
    words(text, /\b(?:road trip|trip|before traveling|viaje|antes de viajar|carretera|lista para un viaje)\b/) ? 'trip' :
    words(text, /\b(?:receipt|upload|attach|photo|foto|recibo|subir|adjunt)\b/) ? 'receipt' :
    words(text, /\b(?:mechanic report|report for mechanic|report.*mechanic|make.*report.*mechanic|prepare.*report.*mechanic|reporte.*mecanico|reporte para el mecanico)\b/) ? 'mechanic' :
    words(text, /\b(?:track.*location|gps|privacy|location|ubicacion|rastreas|privacidad|city .*tracked|track.*city)\b/) ? 'privacy' :
    words(text, /\b(?:how is|condition|health|estado|como esta|como va|como anda|que tal esta|salud)\b/) ? 'health' :
    words(text, /\b(?:added|add|topped up|refilled|agregue|anadi|puse|rellene)\b/) && coolantTerm ? 'coolant_event' : 'fallback';
  return questionReply(intent, raw, context, scopedHistory, language);
}

export function reply(request = {}) {
  return { ...computeReply(request), language: languageFor(request.message, request.context?.settings) };
}

export const engine = { reply };
