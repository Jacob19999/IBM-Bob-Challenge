import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { verifyExpression } from "../../packages/clinical-rag/src/arithmetic.js";

describe("verifyExpression", () => {
  test("computes Parkland-style fluid math from quoted and intake numbers", () => {
    const r = verifyExpression("2 * 70 * 30", [2], [70, 30]);
    assert.equal(r.result, "4200");
    assert.deepEqual(r.operands, [2, 70, 30]);
  });

  test("respects operator precedence and parentheses", () => {
    assert.equal(verifyExpression("2 + 3 * 4", [2, 3, 4], []).result, "14");
    assert.equal(verifyExpression("(2 + 3) * 4", [2, 3, 4], []).result, "20");
  });

  test("rounds results to two decimals", () => {
    assert.equal(verifyExpression("10 / 3", [10, 3], []).result, "3.33");
  });

  test("allows 100 for percentage conversion without quoting it", () => {
    assert.equal(verifyExpression("30 / 100", [30], []).result, "0.3");
  });

  test("evaluates threshold comparisons that hold", () => {
    assert.equal(verifyExpression("30 >= 20", [20], [30]).result, "true");
    assert.equal(verifyExpression("15 < 20", [20], [15]).result, "true");
  });

  test("rejects comparisons that do not hold", () => {
    assert.throws(() => verifyExpression("5 >= 10", [10], [5]), /Comparison did not hold/);
  });

  test("rejects operands that are not traced to evidence or intake", () => {
    assert.throws(() => verifyExpression("2 * 99", [2], [70]), /Untraced calculation input/);
  });

  test("rejects math that uses only intake numbers and no quoted evidence", () => {
    assert.throws(() => verifyExpression("70 * 30", [], [70, 30]), /Untraced calculation input/);
  });

  test("rejects unsupported syntax", () => {
    assert.throws(() => verifyExpression("2 * x", [2], []), /Invalid evidence calculation syntax/);
    assert.throws(() => verifyExpression("", [2], []), /Invalid evidence calculation syntax/);
    assert.throws(() => verifyExpression("Math.max(2)", [2], []), /Invalid evidence calculation syntax/);
  });

  test("rejects division by zero", () => {
    assert.throws(() => verifyExpression("2 / 0", [2, 0], []), /Division by zero/);
  });

  test("rejects malformed expressions", () => {
    assert.throws(() => verifyExpression("2 3", [2, 3], []), /Trailing tokens/);
    assert.throws(() => verifyExpression("(2 + 3", [2, 3], []));
    assert.throws(() => verifyExpression("2 *", [2], []), /Unexpected end/);
  });

  test("supports unary minus", () => {
    assert.equal(verifyExpression("-2 + 5", [2, 5], []).result, "3");
  });
});
