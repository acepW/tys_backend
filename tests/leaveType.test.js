const test = require("node:test");
const assert = require("node:assert/strict");
const { readBody } = require("../src/controllers/humanResource/leaveType.controller");

test("leave type body: name required, 0/null mean no fixed part", () => {
  assert.equal(readBody({}).error, "name is required");
  assert.deepEqual(readBody({ name: " Marriage Leave ", fixed_days: 3, fixed_months: 0 }).data,
    { name: "Marriage Leave", fixed_months: null, fixed_days: 3 });
  assert.match(readBody({ name: "X", fixed_days: -1 }).error, /fixed_days must be a whole number/);
  assert.match(readBody({ name: "X", is_paid: "no" }).error, /is_paid must be true or false/);
});

test("a duration with months must count holidays", () => {
  assert.match(readBody({ name: "X", fixed_months: 3 }).error, /count_holidays must be true/);
  assert.equal(readBody({ name: "X", fixed_months: 3, count_holidays: true }).error, undefined);
  // On update the stored row is combined with what was sent.
  const stored = { name: "Maternity", fixed_months: 3, count_holidays: true };
  assert.match(readBody({ count_holidays: false }, stored).error, /count_holidays must be true/);
  assert.deepEqual(readBody({ is_paid: false }, stored).data, { is_paid: false });
});
