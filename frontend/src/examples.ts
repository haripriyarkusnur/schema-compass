// Made-up families for people who just want to see what the app does. They go through the
// same rule engine as everyone else, are labelled as examples, and are left out of the
// impact report and backups.
import type { StringKey } from "./i18n";

export interface Example {
  id: string;
  label: StringKey;
  answers: Record<string, unknown>;
}

const BASE = {
  is_indian_citizen: true,
  is_income_tax_payer: false,
  is_government_employee: false,
  holds_constitutional_post: false,
  is_registered_professional: false,
  is_epf_esic_nps_member: false,
  monthly_pension: 0,
  state: "Karnataka",
};

export const EXAMPLES: Example[] = [
  {
    id: "farmer",
    label: "exFarmer",
    answers: {
      ...BASE,
      age: 38,
      gender: "male",
      owns_cultivable_land: true,
      land_hectares: 1.2,
      has_savings_bank_account: true,
      works_unorganised_sector: true,
      monthly_income: 9000,
      is_bpl_household: true,
      household_has_lpg: true,
      has_daughter: true,
      daughter_age: 8,
      ssy_accounts_in_family: 0,
      is_street_vendor: false,
      is_pregnant_or_lactating: false,
    },
  },
  {
    id: "vendor",
    label: "exVendor",
    answers: {
      ...BASE,
      age: 27,
      gender: "female",
      owns_cultivable_land: false,
      has_savings_bank_account: false,
      works_unorganised_sector: true,
      monthly_income: 11000,
      is_bpl_household: true,
      household_has_lpg: false,
      has_daughter: false,
      is_street_vendor: true,
      is_pregnant_or_lactating: true,
      is_first_child_or_second_girl: true,
    },
  },
  {
    id: "elder",
    label: "exElder",
    answers: {
      ...BASE,
      age: 70,
      gender: "female",
      owns_cultivable_land: false,
      has_savings_bank_account: true,
      works_unorganised_sector: false,
      monthly_income: 0,
      is_bpl_household: true,
      household_has_lpg: true,
      has_daughter: false,
      is_street_vendor: false,
      is_pregnant_or_lactating: false,
    },
  },
];
