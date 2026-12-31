/** PTB-XL's reports, in English. As they come: capital Ä, odd gaps and all. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { inEnglish } from '../from/report.ts';

const says = (r: string) => inEnglish(r)?.says;
test('German and Swedish reports are put in English, whichever way they spell it', () => {
  assert.deepEqual(inEnglish('supraventrikulÄre extrasystole(n) supraventrikulÄre arrhythmie lagetyp normal sonst normales ekg 4.46                          unbestÄtigter bericht'), { says: 'Supraventricular extrasystole(s), supraventricular arrhythmia, normal axis, otherwise normal ECG. Unconfirmed report.', lang: 'de' });
  assert.equal(says('sinusrhythmus a-v block i lagetyp normal st & t abnorm, wahrscheinlich    inferolaterale ischÄmie oder linksbelastung'), 'Sinus rhythm, first-degree AV block, normal axis, ST and T abnormal, probably inferolateral ischaemia or left ventricular strain.');
  assert.equal(says('sinusrhythmus lagetyp normal mÄssige amplitudenkriterien f#r linkshypertrophie'), 'Sinus rhythm, normal axis, moderate voltage criteria for left ventricular hypertrophy.');
  assert.equal(says('sinusbradykardie lagetyp normal schlechte r-progression v1-3 st-hebung in v3 t neg in ii,avf'), 'Sinus bradycardia, normal axis, poor R wave progression V1-3, ST elevation in V3, T waves inverted in II, aVF.');
  assert.equal(says('sinusrhythmus rechtsschenkelblock av- block 1. grades st- senkung v5 - v6 ekg pathologisch'), 'Sinus rhythm, right bundle branch block, first-degree AV block, ST depression V5-V6, abnormal ECG.');
  assert.deepEqual(inEnglish('sinusrytm vÄnster el-axel t-fÖrÄndring, sÅsom vid    anterolateral ischemi eller vÄnster belastning'), { says: 'Sinus rhythm, leftward axis, T wave change, as in anterolateral ischaemia or left ventricular strain.', lang: 'sv' });
});
test('what isn’t certain stays uncertain', () => {
  assert.equal(says('sinusrhythmus qrs(t) abnormal    anteroseptaler myokardschaden nicht auszuschliessen'), 'Sinus rhythm, QRS-T abnormal, anteroseptal myocardial damage not ruled out.');
  assert.equal(says('sinusrytm inferior myokardskada kan ej uteslutas'), 'Sinus rhythm, inferior myocardial damage not ruled out.');
  assert.equal(says('sinusrhythmus linkstyp qrs(t) abnorm    inferiorer infarkt     alter unbest. 4.46                          unbestÄtigter bericht'), 'Sinus rhythm, leftward axis, QRS-T abnormal, inferior infarct (age uncertain). Unconfirmed report.');
  // PTB-XL keeps the first 255 letters. What the cut takes a bite out of is dropped, unless that would turn round what came before.
  const cut = (end: string) => { const start = 'sinusrhythmus lagetyp normal', t = `${start}${' '.repeat(255 - start.length - end.length)}${end}`; assert.equal(t.length, 255); return says(t); };
  assert.equal(cut('inferiorer infarkt alter unb'), 'Sinus rhythm, normal axis, inferior infarct (age uncertain).'); assert.equal(cut('septaler infarkt nicht aus'), 'Sinus rhythm, normal axis, septal infarct not ruled out.');
  assert.equal(cut('laterale ischÄmie oder linksbel'), 'Sinus rhythm, normal axis, lateral ischaemia…'); assert.equal(cut('laterale i'), 'Sinus rhythm, normal axis…'); assert.equal(cut('4.46      unbestÄ'), 'Sinus rhythm, normal axis. Unconfirmed report.');
});
test('nothing is said of one with a word that isn’t known, or that’s in English already', () => {
  for (const r of ['', 'sinus rhythm. normal ecg.', 'trace only requested.', 'atrial fibrillation. borderline left axis deviation. no definite pathology.', 'sinusrhythmus keine anzeichen fuer infarkt', 'sinusrhythmus t', 'sinusrhythmus infarkt inferior', 'zum holter']) assert.equal(inEnglish(r), null, r);
});
