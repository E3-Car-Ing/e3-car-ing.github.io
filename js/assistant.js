import { latestReplacement, replacementUsage, tirePositions } from './care.js?v=20261204b';
import { dateText, localDay } from './ui.js?v=20261204b';

const suggestions = {
  health: ['How is my car doing?', 'Explain my battery alert', 'When is my next service?'],
  event: ['I changed the oil yesterday', 'I added coolant', 'When is my next service?'],
  fallback: ['How is my car doing?', 'What information is missing?', 'How do I prepare a mechanic report?'],
};

const normalize = value => String(value ?? '').toLowerCase().normalize('NFD')
  .replace(/[\u0300-\u036f]/g, '').replace(/[’‘]/g, "'").replace(/[^\p{L}\p{N}.,?\s'-]/gu, ' ')
  .replace(/\s+/g, ' ').trim();

function languageFor(message, settings) {
  if (settings?.language === 'es') return 'es';
  const text = normalize(message);
  return /\b(?:como|carro|coche|auto|que|cambio|cambie|cambien|bateria|frenos|balatas|llantas|neumaticos|aceite|anticongelante|refrigerante|cuanto|cuantos|cuando|donde|rastreas|ubicacion|viaje|recibo|reporte|mecanico|ayer|hoy|agregue|puse|toca|debo|mi|esta|fallo|ayuda|cancela|confirma|si|hablame|futbol|tal|permite|leer|desgaste|presion|adjunto|tengo|frena)\b/.test(text) ? 'es' : 'en';
}

function words(text, pattern) { return pattern.test(text); }
function mentionsCompletedReplacement(text) {
  return /\b(?:(?:i|we) (?:just )?(?:changed|replaced|installed)|cambie|reemplace|instale|(?:se|me) (?:cambiaron|cambio|reemplazaron|reemplazo|instalaron|instalo))\b/.test(normalize(text));
}
function mentionsConditionalReplacement(text) {
  return /\b(?:si (?:(?:me|se) )?(?:cambie|cambien|cambiaron|cambio|reemplace|reemplazaron|reemplazo|instale|instalaron|instalo)|if (?:i )?(?:changed|replaced|installed))\b/.test(normalize(text));
}
function replyShape(intent, text, action = null, nextSuggestions = suggestions.health) {
  return { intent, text, action, suggestions: nextSuggestions };
}

function vehicleName(vehicle) {
  return [vehicle?.year, vehicle?.make, vehicle?.model].filter(value => value != null && value !== '').join(' ');
}

function validDraft(draft, vehicleId) {
  return Boolean(draft && ['oil', 'coolant', 'brakes', 'brake-replacement', 'tire', 'tire-replacement', 'service', 'symptom'].includes(draft.type) && draft.source === 'Reported' &&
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

function relativeMonths(text) {
  const spanish = text.match(/\bhace (\d{1,3}|un|una) (mes(?:es)?|anos?)\b/);
  const english = text.match(/\b(\d{1,3}|a|an|one) (months?|years?) ago\b/);
  const match = spanish || english;
  if (!match) return null;
  const count = /^\d+$/.test(match[1]) ? Number(match[1]) : 1;
  return { count, years: /^(?:ano|year)/.test(match[2]) };
}

function agoText(relative, spanish) {
  const { count, years } = relative;
  const unit = spanish ? (years ? (count === 1 ? 'año' : 'años') : (count === 1 ? 'mes' : 'meses')) :
    (years ? (count === 1 ? 'year' : 'years') : (count === 1 ? 'month' : 'months'));
  return spanish ? 'hace ' + count + ' ' + unit : count + ' ' + unit + ' ago';
}

function parseDate(text, now, language) {
  const relative = relativeMonths(text);
  if (relative) {
    const date = new Date(now);
    if (!Number.isFinite(date.getTime())) return { date: null, datePrecision: 'unknown' };
    const day = date.getDate();
    date.setDate(1);
    date.setMonth(date.getMonth() - relative.count * (relative.years ? 12 : 1));
    const last = new Date(date.getFullYear(), date.getMonth() + 1, 0).getDate();
    date.setDate(Math.min(day, last));
    return { date: localDay(date), datePrecision: 'approximate', dateLabel: null };
  }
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
  const names = {
    oil: ['cambio de aceite', 'oil change'], coolant: ['recarga de refrigerante', 'coolant top-up'],
    'brake-replacement': ['cambio de pastillas', 'brake pad replacement'],
    'tire-replacement': ['cambio de llantas', 'tire replacement'],
    brakes: ['revisión de frenos', 'brake check'], tire: ['servicio de llantas', 'tire service'],
  };
  return (names[type] || ['servicio', 'service'])[language === 'es' ? 0 : 1];
}

function makeDraft(type, text, context, language, oldDraft = null) {
  const mileage = parseMileage(text);
  if (!mileage.valid) {
    return { error: language === 'es' ? 'Ese kilometraje debe estar entre 0 y 2,000,000 km. Corrígelo antes de crear el borrador.' :
      'That odometer value must be between 0 and 2,000,000 km. Please correct it before creating the draft.' };
  }
  const parsedDate = parseDate(normalize(text), context.now ?? new Date(), language);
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
  if (draft.datePrecision === 'unknown') missing.push(language === 'es' ? 'la fecha no está anotada' : 'the date is not recorded');
  if (draft.mileageKm == null) missing.push(language === 'es' ? 'el kilometraje no está anotado' : 'the odometer reading is not recorded');
  const missingText = missing.length ? (language === 'es' ? `; ${missing.join(' y ')}` : `; ${missing.join(' and ')}`) : '';
  const reply = language === 'es' ? `Preparé un borrador de ${describeService(type, language)}${vehicle ? ` para ${vehicle}` : ''}${dateText}${kmText}${missingText}. Revísalo y confírmalo antes de guardarlo.` :
    `I prepared a ${describeService(type, language)} draft${vehicle ? ` for ${vehicle}` : ''}${dateText}${kmText}${missingText}. Review and confirm it before saving.`;
  return { draft, reply };
}

function localEvent(history, type) {
  return history.filter(event => event?.type === type);
}

function latestOilEvent(history) {
  return localEvent(history, 'oil').filter(event => event.source === 'Reported').toSorted((a, b) => {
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
  const name = [vehicle.make, vehicle.model].filter(Boolean).join(' ');
  const timeMentioned = relativeMonths(normalize(message));
  const conditionalReplacement = timeMentioned && mentionsConditionalReplacement(message);
  const replacementMentionedNow = timeMentioned && (mentionsCompletedReplacement(message) || conditionalReplacement);
  const replacementWhen = type => {
    const lastLogged = latestReplacement(history, vehicle.id, type);
    const now = context.now ?? new Date();
    const dateInMessage = replacementMentionedNow ? parseDate(normalize(message), now, language).date : null;
    const last = !replacementMentionedNow || (dateInMessage && dateInMessage === lastLogged?.date) ? lastLogged : null;
    const usage = replacementUsage(vehicle, last, now);
    const parts = [];
    if (last) {
      if (usage.months !== null) {
        const approximate = last.datePrecision === 'approximate';
        const elapsed = usage.months === 0 ? (es ? 'menos de un mes' : 'less than one month') :
          es ? `${usage.months} ${usage.months === 1 ? 'mes' : 'meses'}` : `${usage.months} ${usage.months === 1 ? 'month' : 'months'}`;
        parts.push(es ? `El último cambio anotado fue hace ${approximate ? 'aproximadamente ' : ''}${elapsed}.` :
          `Your last logged replacement was ${approximate ? 'about ' : ''}${elapsed} ago.`);
      } else if (last.dateLabel) {
        parts.push(es ? `La fecha anotada para el último cambio es “${last.dateLabel}”.` :
          `The date saved for the last replacement is “${last.dateLabel}”.`);
      } else {
        parts.push(es ? 'El historial tiene un cambio, pero no una fecha válida para calcular cuánto tiempo ha pasado.' :
          'History has a replacement entry, but no valid date to calculate elapsed time.');
      }
      if (usage.distanceKm !== null) {
        const start = new Intl.NumberFormat(es ? 'es-MX' : 'en-US').format(last.mileageKm);
        const currentOdometer = new Intl.NumberFormat(es ? 'es-MX' : 'en-US').format(vehicle.odometerKm);
        const distance = new Intl.NumberFormat(es ? 'es-MX' : 'en-US').format(usage.distanceKm);
        parts.push(es ? `Según los odómetros guardados (${start} y ${currentOdometer} km), recorrió ${distance} km desde el cambio.` :
          `Based on the saved odometer readings (${start} and ${currentOdometer} km), ${distance} km have been driven since replacement.`);
      } else {
        parts.push(es ? 'No puedo calcular los kilómetros desde ese cambio: falta un odómetro inicial o actual guardado.' :
          'I can’t calculate distance since that replacement: a saved starting or current odometer is missing.');
      }
    } else if (replacementMentionedNow) {
      parts.push(conditionalReplacement ? (es ? `Si el cambio fue ${agoText(timeMentioned, true)}, me falta el registro para calcular el recorrido.` :
        `If the replacement was ${agoText(timeMentioned, false)}, I don’t see a record to confirm that date.`) :
        es ? `Mencionas un cambio ${agoText(timeMentioned, true)}. Falta guardarlo en el historial.` :
          `You mentioned replacing them ${agoText(timeMentioned, false)}. You can save that change in History.`);
      if (lastLogged && !conditionalReplacement) parts.push(es ? 'El historial tiene otro cambio con una fecha distinta.' :
        'History has a replacement on a different date.');
      parts.push(es ? 'Para calcular el recorrido, agrega el odómetro del día del cambio y la lectura actual.' :
        'To calculate the distance, add the odometer from the replacement and your current reading.');
    } else {
      parts.push(es ? 'No encuentro un cambio registrado para este coche.' : 'I don’t see a replacement recorded for this car.');
    }

    const plan = vehicle.carePlans?.[type];
    const distanceKm = Number.isFinite(plan?.distanceKm) && plan.distanceKm > 0 ? plan.distanceKm : null;
    const months = Number.isFinite(plan?.months) && plan.months > 0 ? plan.months : null;
    if (distanceKm !== null || months !== null) {
      const planMonths = months === null ? '' : Number.isInteger(months) && months >= 12 && months % 12 === 0 ?
        es ? `${months / 12} ${months === 12 ? 'año' : 'años'}` : `${months / 12} ${months === 12 ? 'year' : 'years'}` :
        es ? `${months} ${months === 1 ? 'mes' : 'meses'}` : `${months} ${months === 1 ? 'month' : 'months'}`;
      const values = [distanceKm === null ? '' : `${new Intl.NumberFormat(es ? 'es-MX' : 'en-US').format(distanceKm)} km`, planMonths]
        .filter(Boolean).join(es ? ' o ' : ' or ');
      const either = distanceKm !== null && months !== null ? (es ? ', lo que ocurra primero' : ', whichever comes first') : '';
      parts.push(es ? `Tu recordatorio de revisión está configurado a ${values}${either}.` :
        `Your review reminder is set for ${values}${either}.`);
      if ((distanceKm !== null && usage.distanceKm !== null && usage.distanceKm >= distanceKm) ||
          (months !== null && usage.months !== null && usage.months >= months)) {
        parts.push(es ? 'Ya toca esa revisión según lo que guardaste.' : 'That review is due based on your records.');
      }
    }
    return parts.length ? parts.join(' ') + ' ' : '';
  };

  switch (intent) {
    case 'health': {
      const detail = current?.availableSignals?.length || health.coverage ?
        (es ? ` En Reports puedes ver ${health.coverage ?? 0} de 5 sistemas. Esos datos no vienen de los sensores de tu coche.` :
          ` Reports shows information for ${health.coverage ?? 0} of 5 systems. It doesn’t come from your car’s sensors.`) : '';
      return replyShape(intent, es ? `Cuéntame qué notas en ${name || 'tu coche'}. No puedo saber cómo está desde aquí, pero puedo orientarte sobre qué revisar.${detail}` :
        `Tell me what you’ve noticed about ${name || 'your car'}. I can’t check its condition from here, but I can help you decide what to look at.${detail}`, null, suggestionsForHealth);
    }
    case 'changes': {
      if (!health.previous || !current) return replyShape(intent, es ? 'Todavía no tengo una lectura anterior para comparar. En Reports puedes ver lo que hay guardado.' :
        'I don’t have an earlier reading to compare yet. You can see what’s available in Reports.', null, ['Explain my battery alert', 'View Reports']);
      const metricNames = { voltage: ['battery voltage', 'voltaje de batería', 'V'], coolantTemp: ['coolant temperature', 'temperatura del refrigerante', '°C'], rpm: ['engine speed', 'velocidad del motor', 'rpm'], load: ['engine load', 'carga del motor', '%'], pressure: ['tire pressure', 'presión de llantas', 'psi'] };
      const deltas = Object.entries(current.metrics || {}).filter(([key, value]) => Number.isFinite(value) && Number.isFinite(health.previous?.metrics?.[key]) && value !== health.previous.metrics[key])
        .map(([key, value]) => {
          const [enName, esName, unit] = metricNames[key] || [key, key, ''];
          return es ? `${esName} de ${health.previous.metrics[key]} a ${value} ${unit}` : `${enName} from ${health.previous.metrics[key]} to ${value} ${unit}`;
        });
      return replyShape(intent, deltas.length ? (es ? `En Reports aparecen estos cambios: ${deltas.join(', ')}. Esos valores no vienen de los sensores de tu coche.` :
        `Reports shows these changes: ${deltas.join(', ')}. Those values don’t come from your car’s sensors.`) :
        (es ? 'Las dos lecturas que aparecen en Reports coinciden. No tengo una medición de tu coche para saber qué cambió.' :
          'The two readings shown in Reports match. I don’t have a measurement from your car to tell what changed.'), null, ['Explain my battery alert', 'View Reports']);
    }
    case 'battery': {
      const voltage = currentMetric('voltage');
      const previous = Number.isFinite(health.previous?.metrics?.voltage) ? health.previous.metrics.voltage : null;
      const trend = voltage !== null && previous !== null && previous !== voltage ?
        (es ? ` El valor anterior en Reports es de ${previous.toFixed(1)} V.` : ` The earlier value shown there is ${previous.toFixed(1)} V.`) : '';
      return replyShape(intent, voltage === null ? (es ? 'No tengo una lectura de la batería para este coche. Si le cuesta arrancar varias veces, vale la pena pedir una revisión.' :
        'I don’t have a battery reading for this car. If it often struggles to start, it’s worth asking a mechanic to check it.') :
        (es ? `Reports muestra ${voltage.toFixed(1)} V.${trend} No puedo medir la batería de tu coche desde aquí. Si le cuesta arrancar seguido, pide que revisen la batería.` :
          `Reports shows ${voltage.toFixed(1)} V.${trend} I can’t measure your car’s battery from here. If it often struggles to start, ask a mechanic to check it.`), null, ['How is my car doing?', 'View Reports']);
    }
    case 'engine': {
      const codes = current?.dtcs;
      const codeText = codes?.length ? (es ? `Reports muestra ${codes.join(', ')}. No tengo acceso a los códigos de los sensores de tu coche.` :
        `Reports lists ${codes.join(', ')}. I don’t have access to fault codes from your car’s sensors.`) :
        (es ? 'No tengo códigos de diagnóstico de los sensores de tu coche.' : 'I don’t have diagnostic codes from your car’s sensors.');
      return replyShape(intent, es ? `${codeText} Si la luz sigue encendida o el vehículo presenta síntomas, comparte los detalles con un mecánico.` :
        `${codeText} If the light stays on or the vehicle has symptoms, share those details with a mechanic.`, null, ['View Reports', 'Prepare a mechanic report']);
    }
    case 'cooling': {
      const temperature = currentMetric('coolantTemp');
      const coolantAlert = alert('cooling');
      const level = es ? 'No tengo un nivel de refrigerante anotado.' : 'No coolant level is recorded.';
      if (coolantAlert?.severity === 'critical') return replyShape(intent, es ? `No puedo medir la temperatura de tu coche desde aquí. ${level} Si se está calentando mientras conduces, detente en un lugar seguro y pide ayuda.` :
        `I can’t measure your car’s temperature from here. ${level} If it’s overheating while you’re driving, pull over somewhere safe and get help.`, null, ['View Reports', 'Prepare a mechanic report']);
      return replyShape(intent, temperature === null ? (es ? `No hay temperatura compatible disponible. ${level} Temperatura y nivel son datos distintos.` :
        `No compatible temperature reading is available. ${level} Temperature and level are different readings.`) :
        (es ? `Reports muestra ${temperature} °C, pero el valor no viene de los sensores de tu coche. ${level}` :
          `Reports shows ${temperature} °C, but that value doesn’t come from your car’s sensors. ${level}`), null, ['View Reports', 'How is my car doing?']);
    }
    case 'service_due': {
      const service = health.service || {};
      const remaining = service.last?.source === 'Reported' ? service.remaining : null;
      return replyShape(intent, remaining == null ? (es ? 'Me falta el kilometraje de tu último cambio de aceite para calcular cuándo toca el siguiente. Puedes agregarlo en History.' :
        'I don’t have the mileage from your last oil change, so I can’t estimate when the next one is due. You can add it in History.') :
        (es ? (remaining > 0 ? `Quedan unos ${remaining} km según el recordatorio que tienes configurado. Confirma el intervalo con el manual de tu coche.` : 'Tu recordatorio indica que ya toca el cambio. Confírmalo con el manual y tus registros.') :
          (remaining > 0 ? `About ${remaining} km remain based on your reminder settings. Check your owner’s manual for the right interval.` : 'Your reminder says it’s time for an oil change. Check your owner’s manual and service records.')), null, ['I changed the oil', 'View History']);
    }
    case 'brakes': {
      const when = replacementWhen('brake-replacement');
      const source = es ? 'Según Toyota, la duración cambia según el uso. Consulta tu manual y pide una medición del grosor a un mecánico.' :
        'Toyota’s general brake-pad guidance says lifespan varies with use. Check your manual and ask a mechanic to measure pad thickness.';
      return replyShape(intent, es ? `${when}La fecha o el kilometraje recorrido no revelan cuánto material queda ni cuánto durará. ${source} Si notas ruido, vibración o un cambio al frenar, pide una revisión pronta.` :
        `${when}Elapsed time or distance alone can’t show remaining pad material or predict its life. ${source} If braking sounds, vibration, or response changes, arrange an inspection promptly.`,
        null, ['View History', 'View Reports']);
    }
    case 'tires': {
      const when = replacementWhen('tire-replacement');
      const check = vehicle.tireCheck;
      const pressure = check ? tirePositions.filter(({ key }) => Number.isFinite(check.psi?.[key]))
        .map(({ key, en, es: label }) => (es ? label : en) + ': ' + check.psi[key] + ' psi').join(', ') : '';
      const logged = pressure ? (es ? ` Tu registro del ${check.date} dice ${pressure}.` :
        ` Your check on ${dateText(check.date)} shows ${pressure}.`) :
        (es ? ' No tienes ninguna presión anotada para este coche. Puedes guardarla en Reports.' :
          ' You haven’t saved a pressure reading for this car. You can add one in Reports.');
      const source = es ? 'La NHTSA recomienda revisar cada mes la presión, el dibujo y los daños. Mide con las llantas frías y usa la presión de la etiqueta de la puerta.' :
        'NHTSA recommends checking tire pressure, tread, and damage at least monthly. Measure cold tires and use the pressure on the door label.';
      return replyShape(intent, es ? `${when}${source} La fecha o los kilómetros recorridos no muestran por sí solos el desgaste ni cuánto durarán. Revisa cortes, bultos y desgaste irregular; si notas daño, pide una inspección.${logged}` :
        `${when}${source} Time or distance alone cannot show tread condition or predict how long they will last. Look for cuts, bulges, and uneven wear; ask for an inspection if you find damage.${logged}`, null, ['View Reports', 'View History']);
    }
    case 'mileage': {
      if (!Number.isFinite(vehicle.odometerKm)) return replyShape(intent, es ? 'Todavía no hay kilometraje guardado para este coche.' :
        'There’s no odometer reading saved for this car yet.', null, ['View Reports']);
      const km = new Intl.NumberFormat(es ? 'es-MX' : 'en-US').format(vehicle.odometerKm);
      const preloaded = vehicle.demoScenario && vehicle.demoScenario !== 'unknown' && !vehicle.odometerReported;
      const mileage = preloaded ? (es ? `El kilometraje precargado es de ${km} km. Puedes ingresar el de tu tablero en Manage garage.` :
        `The preloaded odometer is ${km} km. You can enter your dashboard reading in Manage garage.`) :
        (es ? `El odómetro guardado marca ${km} km. Es el kilometraje total del coche.` :
          `The saved odometer reads ${km} km. That’s the car’s total mileage.`);
      return replyShape(intent, mileage, null, ['View Reports']);
    }
    case 'trip': {
      const driving = context.settings?.context ? [vehicle.city, vehicle.drivingProfile].filter(Boolean).join(' · ') : '';
      const profile = driving ? (es ? ` Perfil compartido para la consulta: ${driving}.` :
        ` Shared driving profile: ${driving}.`) : '';
      const checklist = es ? 'Antes de un viaje, revisa presión de llantas, luces, limpiaparabrisas, fluidos visibles, combustible y documentos; considera una inspección profesional si notas síntomas. Si tienes dudas de cómo está tu coche, una revisión en persona te puede ayudar.' :
        'Before a trip, check tire pressure, lights, wipers, visible fluid levels, fuel, and documents; consider a professional inspection if you notice symptoms. If you’re unsure how your car is doing, an in-person check can help.';
      return replyShape(intent, checklist + profile, null, ['View Reports', 'Prepare a mechanic report']);
    }
    case 'history': {
      const reportLast = health.service?.last;
      const last = reportLast?.type === 'oil' && reportLast.vehicleId === vehicle.id && reportLast.source === 'Reported' ? reportLast : null;
      const oil = last || latestOilEvent(history);
      const displayDate = oil?.date || oil?.dateLabel || (es ? 'fecha desconocida' : 'undated');
      const mileageText = oil?.mileageKm == null ? (es ? 'kilometraje no anotado' : 'mileage not recorded') :
        `${new Intl.NumberFormat(es ? 'es-MX' : 'en-US').format(oil.mileageKm)} km`;
      return replyShape(intent, oil ? (es ? `Tu último cambio de aceite guardado fue ${displayDate}${oil.datePrecision === 'approximate' ? ' (aproximado)' : ''}, con ${mileageText}.` :
        `Your last logged oil change was ${displayDate}${oil.datePrecision === 'approximate' ? ' (approximate)' : ''}, with ${mileageText}.`) :
        (es ? 'No hay un cambio de aceite registrado en el historial de este vehículo.' : 'There is no oil-change event in this vehicle’s history.'), null, ['View History', 'I changed the oil']);
    }
    case 'receipt':
      return replyShape(intent, es ? 'Puedes añadir una foto JPEG, PNG o WebP, o un PDF, desde History. Toca Upload receipt or document. Tu archivo se queda en este dispositivo.' :
        'You can add a JPEG, PNG, or WebP photo, or a PDF, from History. Tap Upload receipt or document. Your file stays on this device.', null, ['Open History']);
    case 'mechanic':
      return replyShape(intent, es ? 'Abre Reports y elige “Mechanic report” para revisar, imprimir o descargar una vista previa local. No se envía a nadie.' :
        'Open Reports and choose “Mechanic report” to review, print, or download a local preview. It is not sent to anyone.', null, ['Open Reports']);
    case 'privacy':
      return replyShape(intent, es ? 'No uso tu GPS ni necesitas una cuenta. Si quieres, puedes agregar tu ciudad o cómo usas el coche. Eso se guarda en este navegador.' :
        'Car-ing doesn’t use GPS or require an account. You can share your city or how you use your car if you want. That stays in this browser.', null, ['Open Settings']);
    case 'obd':
      return replyShape(intent, es ? 'La compatibilidad depende del vehículo y de los sensores disponibles. Este perfil no ofrece una lectura de desgaste de pastillas; se necesita inspección. No se puede asumir compatibilidad OBD.' :
        'Compatibility depends on the vehicle and supported sensors. This profile has no brake-pad-wear reading; an inspection is needed. OBD support cannot be assumed.', null, ['View Reports']);
    default:
      if (words(normalize(message), /\b(?:football|futbol|soccer|weather|clima|politics|politica|celebrity|famoso)\b/)) {
        if (words(normalize(message), /\b(?:weather|clima)\b/)) return replyShape(intent, es ? 'No tengo datos del clima ni acceso a Internet. Sí puedo ayudarte con una alerta, un servicio o el historial de tu coche.' :
          'I do not have weather data or Internet access. I can help with a reading or your car’s service history.', null, suggestions.fallback);
        return replyShape(intent, es ? 'Ese tema se sale de lo que conozco. Si tienes alguna duda de tu coche o quieres guardar un servicio, aquí te ayudo.' :
          'I’m here for car questions. Want help with a warning, when service is due, or adding something to your history?', null, suggestions.fallback);
      }
      return replyShape(intent, es ? 'Cuéntame qué notaste en tu coche. Puedo ayudarte a entender una alerta, buscar un servicio en el historial o agregar uno nuevo.' :
        'Tell me what you noticed about your car. I can help explain a warning, find a service in your history, or add a new one.', null, suggestions.fallback);
  }
}

function computeReply({ vehicleId, message, context = {}, history = [] } = {}) {
  if (context.vehicle?.id && context.vehicle.id !== vehicleId) {
    context = { ...context, vehicle: null, health: null };
  }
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
  if (/^(?:what does check soon mean|que significa check soon|explica check soon)\??$/.test(text)) {
    return replyShape('health', es ? '“Check soon” te muestra dónde falta un dato o se acerca una revisión. En Reports puedes ver qué revisar y qué datos agregar.' :
      '“Check soon” points to a missing detail or a review that needs your attention. Open Reports to see what to check or log.', null, ['View Reports']);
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
  const brakeTerm = words(text, /\b(?:brake|brakes|freno|frenos|braking|pads|pastillas|balatas)\b/);
  const tireTerm = words(text, /\b(?:tire|tires|tyre|tyres|llanta|llantas|neumatico|neumaticos|presion|psi)\b/);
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
      'Thanks for clarifying. I prepared a coolant top-up draft with no date or odometer recorded. Review and confirm before saving.',
      { type: 'draft', draft: created.draft }, responseSuggestions);
  }
  if (awaitingWaterClarification && words(text, /\b(?:windshield|washer|limpiaparabrisas)\b/)) {
    return replyShape('ambiguous', es ? 'Entendido: fue líquido del limpiaparabrisas. No crearé un registro de refrigerante.' :
      'Understood: that was washer fluid. I will not create a coolant record.', null, suggestions.event);
  }

  const isQuestion = question;
  const futureOrIntent = words(text, /\b(?:might|may|will|going to|plan to|want to|need(?: an?)?\b|should|could|tomorrow|next week|quisiera|necesito|quiero|debo|voy a|planeo|manana)\b/);
  const careQuestion = (brakeTerm || tireTerm) && /\b(?:cuanto|cuanta|cuando|deberia|vida util|vida les queda|cuantos km|kilometros.*(?:desde|despues)|desde.*cambio|recorridos|cuanto llevo|how long|when|how much|life left|how many (?:km|kilometers|miles)|distance.*since|since (?:the )?(?:replacement|change)|mileage since|wear|last(?:ed|ing))\b/.test(text);
  const alreadyChanged = mentionsCompletedReplacement(raw);
  if (!question && !careQuestion && !futureOrIntent && !negation && !mentionsConditionalReplacement(raw) && alreadyChanged && brakeTerm !== tireTerm) {
    const type = brakeTerm ? 'brake-replacement' : 'tire-replacement';
    const intent = brakeTerm ? 'brakes' : 'tires';
    const created = makeDraft(type, raw, context, language, pending?.type === type ? pending : null);
    if (created.error) return replyShape(intent, created.error, null, suggestions.event);
    const care = questionReply(intent, raw, context, scopedHistory, language);
    return replyShape(intent, care.text + ' ' + created.reply, { type: 'draft', draft: created.draft }, care.suggestions);
  }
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
    (brakeTerm && !/\b(?:obd|compatib|support.*brake|brake pad data|permite leer.*desgaste)\b/.test(text)) ? 'brakes' :
    tireTerm ? 'tires' :
    words(text, /\b(?:odometer|mileage|kilometers have i driven|kilometres have i driven|kilometraje|cuantos kilometros|odometro)\b/) ? 'mileage' :
    words(text, /\b(?:last oil change|oil history|service history|historial|cuando fue.*aceite|ultimo cambio|when did i last (?:change|replace) (?:my|the) oil)\b/) ? 'history' :
    words(text, /\b(?:next service|service due|when.*oil|how often.*oil|until.*oil service|need an? oil change|need to change.*oil|might change.*oil|proximo servicio|cuando.*aceite|toca.*servicio|proximo cambio|necesito.*aceite|quiero cambiar.*aceite)\b/) ? 'service_due' :
    words(text, /\b(?:obd|compatib|support.*brake|brake pad data|pastillas.*leer|permite leer.*desgaste)\b/) ? 'obd' :
    words(text, /\b(?:road trip|trip|before traveling|viaje|antes de viajar|carretera|lista para un viaje)\b/) ? 'trip' :
    words(text, /\b(?:receipt|upload|attach|photo|foto|recibo|subir|adjunt)\b/) ? 'receipt' :
    words(text, /\b(?:mechanic report|report for mechanic|report.*mechanic|make.*report.*mechanic|prepare.*report.*mechanic|reporte.*mecanico|reporte para el mecanico)\b/) ? 'mechanic' :
    words(text, /\b(?:track.*location|gps|privacy|location|ubicacion|rastreas|privacidad|city .*tracked|track.*city)\b/) ? 'privacy' :
    words(text, /\b(?:how is|condition|health|estado|como esta|como va|como anda|que tal esta|salud)\b/) ? 'health' :
    words(text, /\b(?:added|add|topped up|refilled|agregue|anadi|puse|rellene)\b/) && coolantTerm ? 'coolant_event' : 'fallback';
  return questionReply(intent, raw, context, scopedHistory, language);
}

export function reply(request = {}) {
  const result = computeReply(request);
  const emoji = { health: '🚗', battery: '🔋', brakes: '🔧', tires: '🛞', emergency: '⚠️',
    receipt: '🧾', history: '📔', service_due: '🔧' }[result.intent];
  return { ...result, text: emoji ? emoji + ' ' + result.text : result.text,
    language: languageFor(request.message, request.context?.settings) };
}

export const engine = { reply };
