import assert from "node:assert/strict";
import { describe, test } from "node:test";
import {
  countWords,
  numericTokens,
  shortSourceTitle,
  speakableQuoteSentence,
  speakUnits,
  splitSentences,
  toPlainSpeech,
  truncateWords,
} from "../../packages/clinical-rag/src/text-utils.js";

describe("shortSourceTitle", () => {
  test("abbreviates guideline publishers and drops years", () => {
    assert.equal(
      shortSourceTitle("American Burn Association Clinical Practice Guideline (2023): Fluid Resuscitation"),
      "ABA Guideline Fluid Resuscitation",
    );
  });

  test("caps at seven words and never ends on a connector", () => {
    assert.equal(
      shortSourceTitle("Burn Care Fact Sheet and Guidance For Families Of Patients"),
      "Burn Care Fact Sheet and Guidance",
    );
  });
});

describe("countWords / splitSentences / numericTokens", () => {
  test("counts words across irregular whitespace", () => {
    assert.equal(countWords("  one two\n  three "), 3);
    assert.equal(countWords("   "), 0);
  });

  test("splits on sentence punctuation", () => {
    assert.deepEqual(splitSentences("Cool the burn. Cover it! Call now?"), ["Cool the burn.", "Cover it!", "Call now?"]);
  });

  test("does not split on decimals", () => {
    assert.deepEqual(splitSentences("Give 4.5 mL now."), ["Give 4.5 mL now."]);
  });

  test("extracts integer and decimal tokens", () => {
    assert.deepEqual(numericTokens("TBSA 20% and 4.5 mL/kg over 24 hours"), [20, 4.5, 24]);
    assert.deepEqual(numericTokens("no numbers"), []);
  });
});

describe("toPlainSpeech", () => {
  test("strips markdown emphasis and citation markers", () => {
    assert.equal(toPlainSpeech("**Cool** the burn [1]."), "Cool the burn.");
  });

  test("removes code blocks and bullets", () => {
    assert.equal(toPlainSpeech("- Remove jewelry\n```js\nx()\n```\n- Cover the wound"), "Remove jewelry Cover the wound");
  });
});

describe("truncateWords", () => {
  test("leaves short text alone", () => {
    assert.equal(truncateWords("  Keep the patient warm  ", 10), "Keep the patient warm");
  });

  test("ends a cut on a full stop", () => {
    assert.equal(truncateWords("one two three four five", 3), "one two three.");
  });

  test("prefers a sentence boundary inside the budget", () => {
    assert.equal(truncateWords("Cool the burn now. Then cover it loosely with film", 7), "Cool the burn now.");
  });
});

describe("speakableQuoteSentence", () => {
  test("returns the first whole, short sentence", () => {
    assert.equal(
      speakableQuoteSentence("Cool the burn with running water for twenty minutes. Do not apply ice."),
      "Cool the burn with running water for twenty minutes.",
    );
  });

  test("refuses a fragment that starts mid-sentence", () => {
    assert.equal(speakableQuoteSentence("or to provide care in the field without delay."), null);
  });

  test("refuses sentences longer than the budget instead of cutting them", () => {
    assert.equal(speakableQuoteSentence("Do not apply ice to the burn because it can deepen the injury.", 5), null);
  });
});

describe("speakUnits", () => {
  test("reads thresholds, percentages and TBSA aloud", () => {
    assert.equal(speakUnits("TBSA >= 20%"), "T B S A at least 20 percent");
    assert.equal(speakUnits("TBSA > 10%"), "T B S A greater than 10 percent");
  });

  test("expands fluid rate units", () => {
    assert.equal(speakUnits("4 mL/kg/hr"), "4 milliliters per kilogram per hour");
    assert.equal(speakUnits("give 500 mL to a 70 kg adult"), "give 500 milliliters to a 70 kilograms adult");
  });
});
