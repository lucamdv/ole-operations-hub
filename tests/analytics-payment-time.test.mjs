import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildPaymentTimeSeries, derivePaymentTime } from '../src/lib/analytics/payment-time.ts';

const dates = (issuance, settlement, extra = {}) => ({
  policyId: 'a', cadence: 'monthly', originalIssuance: issuance,
  documentaryIssuance: issuance, settlement, settlementDay: null,
  verified: true, ...extra,
});

test('TMP uses exact instants and Fortaleza civil days and weights General by payments', () => {
  const series = buildPaymentTimeSeries([
    dates('2025-12-31T23:00:00-03:00', '2026-01-01T02:30:00.000001Z'),
    dates('2026-01-01T06:00:00Z', '2026-01-02T06:00:00Z'),
    dates('2026-01-01T06:00:00Z', '2026-01-05T06:00:00Z', { policyId: 'b', cadence: 'annual' }),
  ], '2026-01-31');
  const all = derivePaymentTime(series);
  assert.deepEqual(all.months.map(m => [m.month, m.analyzed]), [['2025-12', 1], ['2026-01', 2]]);
  assert.equal(all.summary.meanDays, ((1800 + .000001) / 86400 + 1 + 4) / 3);
  assert.equal(all.summary.medianDays, 1);
  assert.equal(all.summary.sameDayPercent, 100 / 3);
  assert.equal(derivePaymentTime(series, { perspective: 'recurring' }).summary.meanDays, 1);
  assert.equal(derivePaymentTime(series, { perspective: 'acquisition', cadence: 'annual', from: '2026-01-01' }).summary.meanDays, 4);
  assert.equal(derivePaymentTime(series, { perspective: 'recurring', cadence: 'annual' }).summary.meanDays, null);
});

test('TMP uses original issuance for acquisition and preserves each recurring obligation origin', () => {
  const series = buildPaymentTimeSeries([
    dates('2026-01-01T03:00:00Z', '2026-01-08T03:00:00Z', { documentaryIssuance: '2026-01-05T03:00:00Z' }),
    dates('2026-01-01T03:00:00Z', '2026-02-02T03:00:00Z', { documentaryIssuance: '2026-02-01T03:00:00Z' }),
    dates('2026-01-01T03:00:00Z', '2026-02-08T03:00:00Z', { documentaryIssuance: '2026-02-01T03:00:00Z' }),
  ], '2026-02-28');
  assert.equal(derivePaymentTime(series, { perspective: 'acquisition' }).summary.meanDays, 7);
  assert.equal(derivePaymentTime(series, { perspective: 'recurring' }).summary.meanDays, 4);
});

test('a payment after the civil New Year is assigned to January and is not same-day', () => {
  const series = buildPaymentTimeSeries([
    dates('2025-12-31T23:59:59-03:00', '2026-01-01T03:00:01Z'),
  ], '2026-01-01');
  const { summary, months } = derivePaymentTime(series);
  assert.equal(summary.meanDays, 2 / 86400);
  assert.equal(summary.sameDayPercent, 0);
  assert.equal(months[0].month, '2026-01');
});

test('TMP excludes missing, invalid and negative evidence and keeps an undated payment out of a bounded period', () => {
  const result = buildPaymentTimeSeries([
    dates('2026-02-31T03:00:00Z', '2026-02-05T03:00:00Z', { policyId: 'bad' }),
    dates('2026-02-06T03:00:00Z', '2026-02-05T03:00:00Z', { policyId: 'negative' }),
    dates('2026-02-01', '2026-02-05T03:00:00Z', { policyId: 'date-only' }),
    dates('2026-02-01T03:00:00Z', null, { policyId: 'no-payment-date' }),
    dates('2026-02-01T03:00:00Z', '2026-02-05T03:00:00Z', { policyId: 'confirmed' }),
  ], '2026-02-28');
  const all = derivePaymentTime(result);
  assert.deepEqual([all.summary.analyzed, all.summary.excluded, all.summary.coveragePercent, all.summary.negative], [1, 4, 20, 1]);
  assert.equal(all.summary.missingEvidence, 3);
  const bounded = derivePaymentTime(result, { from: '2026-02-01', to: '2026-02-28' });
  assert.equal(bounded.summary.excluded, 3);
  assert.equal(bounded.undatedExcluded, 1);
  assert.equal(bounded.deltaDays, null);
});

test('TMP refuses to assign an ambiguous first settlement and compares equivalent complete periods only', () => {
  const series = buildPaymentTimeSeries([
    dates('2026-06-01T03:00:00Z', '2026-06-02T03:00:00Z', { policyId: 'one' }),
    dates('2026-05-29T03:00:00Z', '2026-05-31T03:00:00Z', { policyId: 'two' }),
    dates('2026-07-01T03:00:00Z', '2026-07-02T03:00:00Z', { policyId: 'tied' }),
    dates('2026-07-01T03:00:00Z', '2026-07-02T03:00:00Z', { policyId: 'tied' }),
    dates('2026-07-02T03:00:00Z', '2026-07-03T03:00:00Z', { policyId: 'tied' }),
  ], '2026-07-10');
  assert.equal(derivePaymentTime(series, { from: '2026-06-01', to: '2026-06-02' }).deltaDays, -1);
  const july = derivePaymentTime(series, { from: '2026-07-01', to: '2026-07-05' });
  assert.deepEqual([july.summary.analyzed, july.summary.excluded, july.unclassifiedExcluded], [1, 2, 2]);
  assert.equal(july.deltaDays, null);
  assert.equal(derivePaymentTime(series, { perspective: 'recurring', from: '2026-07-01' }).summary.analyzed, 1);
});

test('a missing perspective in the previous window prevents a misleading variation', () => {
  const series = buildPaymentTimeSeries([
    dates('2026-06-01T03:00:00Z', '2026-06-02T03:00:00Z', { policyId: 'one' }),
    dates('2026-05-29T03:00:00Z', '2026-05-31T03:00:00Z', { policyId: 'two' }),
    dates('2026-05-29T03:00:00Z', '2026-05-30T03:00:00Z', { policyId: 'same-time' }),
    dates('2026-05-29T03:00:00Z', '2026-05-30T03:00:00Z', { policyId: 'same-time' }),
  ], '2026-06-25');
  const scope = { perspective: 'acquisition', from: '2026-06-01', to: '2026-06-02' };
  assert.equal(derivePaymentTime(series, scope).deltaDays, null);
});
