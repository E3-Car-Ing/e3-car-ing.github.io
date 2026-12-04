const glyphs = {
  home: '<path d="m3 10 9-7 9 7v10a1 1 0 0 1-1 1h-5v-7H9v7H4a1 1 0 0 1-1-1z"/>',
  reports: '<path d="M6 3h9l4 4v14H6zM14 3v5h5M9 12h7M9 16h7"/>',
  history: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7v5l3 2"/>',
  settings: '<circle cx="12" cy="12" r="3"/><path d="M9 3h6l.7 2.7 2.6.8L21 9v6l-2.7.7-.8 2.6L15 21H9l-.7-2.7-2.6-.8L3 15V9l2.7-.7.8-2.6z"/>',
  car: '<path d="m4 11 2-5h12l2 5M4 18v2m16-2v2M3 11h18v7H3zM6 14h2m8 0h2"/>',
  activity: '<path d="M2 12h5l3-8 4 16 3-8h5"/>',
  battery: '<rect x="2" y="6" width="18" height="12" rx="2"/><path d="M22 10v4M6 12h4m-2-2v4m6-2h3"/>',
  wrench: '<path d="M21 7a5 5 0 0 1-6 5l-7 8a2 2 0 0 1-3-3l8-7a5 5 0 0 1 5-6l-3 3 2 2z"/>',
  chat: '<path d="M21 12a8 8 0 0 1-8 8H4l1.5-4A8 8 0 1 1 21 12zM8 11h8m-8 4h5"/>',
  chevron: '<path d="m9 6 6 6-6 6"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5m0-8v1"/>',
  close: '<path d="m6 6 12 12M18 6 6 18"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  flag: '<path d="M5 21V4m0 0c5-4 9 4 14 0v11c-5 4-9-4-14 0"/>',
  file: '<path d="M6 3h8l4 4v14H6zM14 3v5h4"/>',
  download: '<path d="M12 3v12m-4-4 4 4 4-4M4 17v4h16v-4"/>',
  shield: '<path d="M12 3 4 6v6c0 4 3 7 8 9 5-2 8-5 8-9V6zM8 12l3 3 5-6"/>',
  temp: '<path d="M10 14V5a2 2 0 0 1 4 0v9a4 4 0 1 1-4 0zM12 9v8"/>',
};
export const icon = (name, css = '') => '<svg aria-hidden="true" class="icon ' + css +
  '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">' +
  (glyphs[name] || glyphs.info) + '</svg>';

export const escape = value => String(value ?? '').replace(/[&<>"']/g, character => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
})[character]);

export const number = value => value === null || value === undefined ? 'Check soon' : new Intl.NumberFormat('en-US').format(value);
export const title = vehicle => vehicle ? vehicle.year + ' ' + vehicle.make + ' ' + vehicle.model : 'Your garage';
export const dateText = value => value ? new Intl.DateTimeFormat('en-US', {
  month: 'short', day: 'numeric', year: 'numeric', ...(value.length === 10 ? { timeZone: 'UTC' } : {}),
}).format(new Date(value)) : 'Check soon';
export const localDay = date => [date.getFullYear(), String(date.getMonth() + 1).padStart(2, '0'),
  String(date.getDate()).padStart(2, '0')].join('-');
export const eventDate = item => item.datePrecision === 'approximate' ?
  (item.date ? 'About ' + dateText(item.date) : item.dateLabel || 'Approximate date') : dateText(item.date);
export const action = (label, name, options = {}) => '<button type="button" class="button ' +
  (options.className || 'secondary') + '" data-action="' + name + '"' +
  (options.id ? ' id="' + options.id + '"' : '') + '>' +
  (options.icon ? icon(options.icon) : '') + escape(label) + '</button>';
export const empty = (headline, description) => '<div class="empty">' + icon('info') +
  '<strong>' + escape(headline) + '</strong><p>' + escape(description) + '</p></div>';

export function gauge(score, status, tone) {
  const bands = score === null ? '#dbe3dc' : '#e77a70 0deg 51deg, #e4ad43 51deg 105deg, #78b82a 105deg 180deg';
  const angle = score === null ? 0 : Math.PI * (1 - score / 100);
  const x = (150 + 119 * Math.cos(angle)).toFixed(2);
  const y = (139 - 119 * Math.sin(angle)).toFixed(2);
  const arc = (start, end, stroke) => {
    const point = degree => {
      const rad = degree * Math.PI / 180;
      return (150 - 119 * Math.cos(rad)).toFixed(2) + ' ' + (139 - 119 * Math.sin(rad)).toFixed(2);
    };
    return '<path d="M ' + point(start) + ' A119 119 0 0 1 ' + point(end) + '" stroke="' + stroke + '" stroke-width="17" fill="none" stroke-linecap="round"/>';
  };
  return '<div class="gauge"><svg aria-hidden="true" viewBox="0 0 300 152">' +
    (score === null ? arc(0, 180, bands) :
      arc(0, 46, '#e77a70') + arc(55, 99, '#e4ad43') + arc(108, 180, '#78b82a') +
      '<circle cx="' + x + '" cy="' + y + '" r="11" fill="#203627" stroke="white" stroke-width="4"/>') +
    '</svg><div class="gauge-value">' +
    (score === null ? '<strong class="unknown-value">—</strong>' : '<strong>' + score + '<span>/100</span></strong>') +
    '<b class="' + tone + '">' + escape(status) + '</b></div></div>';
}
export function sourceLabel(source) {
  if (source === 'Simulated') return 'Preloaded record';
  if (source === 'Reported') return 'Reported by owner';
  return 'Source unavailable';
}

export function recordNote(event) {
  if (event.source === 'Simulated' && /^Simulated result:/i.test(event.notes || '')) {
    return 'Review of the preloaded readings. See Reports for the details.';
  }
  if (event.source === 'Simulated' && /^Example (?:visual inspection|oil and filter service)\b/i.test(event.notes || '')) {
    const note = event.notes.slice('Example '.length);
    return note[0].toUpperCase() + note.slice(1);
  }
  return event.notes || '';
}
