import assert from "node:assert/strict";
import test from "node:test";
import {
  deriveBeneficiaryCapital,
  summarizeBeneficiaryCapital,
} from "../src/lib/analytics/beneficiary-capital.ts";

const base = "0013009100040001001";
const rider = "0013009100040001002";
const invalidity = "0013009100040001003";
const person = (id, share, relation) => ({
  id_pessoa_beneficiario: id,
  participacao_beneficiario: share,
  parentesco_beneficiario: relation,
});
const policy = (state, ...coberturas) => ({ state, proposta: { itens: [{ coberturas }] } });
const coverage = (code, amount, beneficiaries, type = "COBERTURA", currency = "USD") => ({
  codigo_cobertura: code,
  limites: [
    {
      tipo_limite_cobertura: type,
      moeda_limite_cobertura: currency,
      valor_limite_cobertura: amount,
    },
  ],
  beneficiarios: beneficiaries,
});

const spouse = person("synthetic-spouse", "50", "Cônjuge");
const child = person("synthetic-child", 50, "Filho");
const shares = [spouse, child];

test("rateia cobertura básica em centavos, conserva o total e mantém adicional em outra perspectiva", () => {
  const result = deriveBeneficiaryCapital([
    policy(
      "ATIVA",
      coverage(base, "100.01", shares),
      coverage(rider, "1000", [person("synthetic-child", 100, "Filho")]),
      coverage(invalidity, 900, shares),
    ),
    policy("SUSPENSA", coverage(base, 200, shares)),
  ]);
  const basic = summarizeBeneficiaryCapital(result, ["ATIVA"], "basicDeath");
  assert.equal(basic.usdCents, 10001);
  assert.equal(basic.observedPolicies, 1);
  assert.equal(
    basic.rows.reduce((sum, row) => sum + row.count, 0),
    10001,
  );
  assert.deepEqual(
    basic.rows.map(({ count }) => count).sort((a, b) => a - b),
    [5000, 5001],
  );
  assert.equal(summarizeBeneficiaryCapital(result, ["ATIVA"], "accidentalDeath").usdCents, 100000);
  assert.equal(
    summarizeBeneficiaryCapital(result, ["ATIVA", "SUSPENSA"], "basicDeath").usdCents,
    30001,
  );
  assert.equal(summarizeBeneficiaryCapital(result, [], "basicDeath").usdCents, 0);
  assert.doesNotMatch(JSON.stringify(result), /synthetic-child|synthetic-spouse|Filho|Cônjuge/);
});

test("deixa fora situações sem rateio explícito, limite compartilhado, limite BRL ou cobertura duplicada", () => {
  const result = deriveBeneficiaryCapital([
    policy(
      "ATIVA",
      coverage(base, 100, [person("one", null, "Filho"), person("two", null, "Cônjuge")]),
    ),
    policy("ATIVA", coverage(base, 150, shares, "APOLICE")),
    policy("ATIVA", coverage(base, 50, shares, "COBERTURA", "BRL")),
    policy("ATIVA", coverage(base, 500, shares), coverage(base, 500, shares)),
    policy("ATIVA", coverage(base, 500, [])),
  ]);
  const summary = summarizeBeneficiaryCapital(result, ["ATIVA"], "basicDeath");
  assert.equal(summary.usdCents, 0);
  assert.equal(summary.observedPolicies, 5);
  assert.equal(summary.allocatedPolicies, 0);
});

test("deduplica identidade idêntica por cobertura e recusa percentuais conflitantes ou incompletos", () => {
  const result = deriveBeneficiaryCapital([
    policy("ATIVA", coverage(base, 100, [spouse, spouse, child])),
    policy(
      "ATIVA",
      coverage(base, 100, [spouse, person("synthetic-spouse", 30, "Cônjuge"), child]),
    ),
    policy("ATIVA", coverage(base, 100, [spouse])),
  ]);
  const summary = summarizeBeneficiaryCapital(result, ["ATIVA"], "basicDeath");
  assert.equal(summary.observedPolicies, 3);
  assert.equal(summary.allocatedPolicies, 1);
  assert.equal(summary.usdCents, 10000);
});

test("segrega cobertura com alteração documental posterior e preserva o adicional independente", () => {
  const basePolicy = policy("ATIVA", coverage(base, 100, shares), coverage(rider, 200, shares));
  const changed = policy("ATIVA", coverage(base, 100, [person("different", 100, "Filho")]));
  const result = deriveBeneficiaryCapital([
    { ...basePolicy, laterProposals: [changed.proposta] },
    { ...basePolicy, laterProposals: [basePolicy.proposta] },
  ]);
  const basic = summarizeBeneficiaryCapital(result, ["ATIVA"], "basicDeath");
  assert.equal(basic.observedPolicies, 2);
  assert.equal(basic.reviewPolicies, 1);
  assert.equal(basic.usdCents, 10000);
  assert.equal(summarizeBeneficiaryCapital(result, ["ATIVA"], "accidentalDeath").usdCents, 40000);
  assert.doesNotMatch(JSON.stringify(result), /synthetic-|different/);
});
