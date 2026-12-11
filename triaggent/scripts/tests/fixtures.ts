import { CaseInputSchema, type CaseInput } from "@triaggent/shared";

type CaseOverrides = Partial<Omit<CaseInput, "patientLocation">>;

export function makeCase(overrides: CaseOverrides = {}): CaseInput {
  return CaseInputSchema.parse({
    patientLocation: { zip: "56001" },
    ageYears: 40,
    tbsaPercent: 5,
    mechanism: "scald",
    ...overrides,
  });
}
