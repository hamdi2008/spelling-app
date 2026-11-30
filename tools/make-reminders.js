// Writes app/reminders/HHMM.ics: one daily calendar reminder per 15-minute slot.
// Times are "floating" (no time zone), so each calendar uses the phone's own local time.
// Run: node tools/make-reminders.js
const fs = require('fs');
const path = require('path');

const APP_URL = 'https://hamdi2008.github.io/spelling-app/';
const out = path.join(__dirname, '..', 'app', 'reminders');
fs.mkdirSync(out, { recursive: true });

const pad = (n) => String(n).padStart(2, '0');
for (let m = 0; m < 24 * 60; m += 15) {
  const hhmm = pad(Math.floor(m / 60)) + pad(m % 60);
  const end = m + 5;
  const endHHMM = pad(Math.floor(end / 60) % 24) + pad(end % 60);
  const ics = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Spelling//Daily reminder//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    'UID:spelling-daily-' + hhmm + '@hamdi2008.github.io',
    'DTSTAMP:20261201T000000Z',
    'DTSTART:20261201T' + hhmm + '00',
    'DTEND:20261201T' + endHHMM + '00',
    'RRULE:FREQ=DAILY',
    'SUMMARY:Spelling',
    'DESCRIPTION:Today\'s words are ready. Ten words\\, a few minutes.\\n' + APP_URL,
    'URL:' + APP_URL,
    'TRANSP:TRANSPARENT',
    'BEGIN:VALARM',
    'ACTION:DISPLAY',
    'DESCRIPTION:Today\'s words are ready',
    'TRIGGER:PT0M',
    'END:VALARM',
    'END:VEVENT',
    'END:VCALENDAR',
    ''
  ].join('\r\n');
  fs.writeFileSync(path.join(out, hhmm + '.ics'), ics);
}
console.log('Wrote 96 reminder files to', out);
