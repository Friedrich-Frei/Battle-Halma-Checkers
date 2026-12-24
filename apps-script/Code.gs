const HEADERS = ['timestamp', 'event', 'mode', 'result', 'theme', 'my_color', 'foe_color', 'duration_ms', 'moves', 'first_side', 'time_limit_min', 'per_side_min', 'winner_side', 'network_event'];
const EVENTS = ['game_start', 'game_end', 'settings_apply', 'network_event'];
const MODES = ['bot', 'local', 'webrtc'];
const RESULTS = ['win', 'loss', 'draw'];
const THEMES = ['sand', 'blue', 'dark'];
const COLORS = ['red', 'blue', 'green', 'purple', 'yellow', 'black', 'pink', 'aqua'];
const SIDES = ['red', 'blue'];
const WINNERS = ['red', 'blue', 'draw'];
const NETWORK_EVENTS = ['disconnect', 'error'];

function sheet_() {
  const spreadsheet = SpreadsheetApp.getActiveSpreadsheet();
  let sheet = spreadsheet.getSheetByName('Events');
  if (!sheet) sheet = spreadsheet.insertSheet('Events');
  if (sheet.getLastRow() === 0) sheet.appendRow(HEADERS);
  return sheet;
}

function clean_(value, allowed) {
  return allowed.includes(value) ? value : '';
}

function number_(value, max) {
  if (value === '' || value === null || typeof value === 'undefined') return '';
  const number = Number(value);
  return Number.isFinite(number) && number >= 0 && number <= max ? Math.round(number) : '';
}

function json_(value) {
  return ContentService.createTextOutput(JSON.stringify(value)).setMimeType(ContentService.MimeType.JSON);
}

function setup() {
  sheet_();
}

function doGet() {
  return json_({ ok: true });
}

function doPost(e) {
  try {
    const data = JSON.parse(e.postData.contents);
    if (!EVENTS.includes(data.event)) return json_({ ok: false });
    sheet_().appendRow([
      new Date(),
      data.event,
      clean_(data.mode, MODES),
      clean_(data.result, RESULTS),
      clean_(data.theme, THEMES),
      clean_(data.my_color, COLORS),
      clean_(data.foe_color, COLORS),
      number_(data.duration_ms, 86400000),
      number_(data.moves, 10000),
      clean_(data.first_side, SIDES),
      number_(data.time_limit_min, 60),
      number_(data.per_side_min, 60),
      clean_(data.winner_side, WINNERS),
      clean_(data.network_event, NETWORK_EVENTS)
    ]);
    return json_({ ok: true });
  } catch (err) {
    return json_({ ok: false });
  }
}
