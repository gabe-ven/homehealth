/**
 * A small dictionary of common drugs and the names they go by.
 *
 * `standardName` is the generic name used on the checked list. `names` holds every
 * other spelling a source might use: brand names and pharmacy-label abbreviations.
 * Matching ignores case, strength (25 mg) and dose form (tab, capsule).
 *
 * This is demo reference data, not a clinical drug database. It holds no codes.
 */
export interface Drug {
  standardName: string
  /** Plain-language use, for the concierge. */
  use: string
  brand: string[]
  labels: string[]
}

export const DRUGS: Drug[] = [
  { standardName: 'Metoprolol succinate ER', use: 'Heart / blood pressure', brand: ['Toprol XL'], labels: ['METOPROLOL SUCC ER', 'METOPROLOL SUCCINATE'] },
  { standardName: 'Metoprolol tartrate', use: 'Heart / blood pressure', brand: ['Lopressor'], labels: ['METOPROLOL TART', 'METOPROLOL TARTRATE'] },
  { standardName: 'Atorvastatin', use: 'Cholesterol', brand: ['Lipitor'], labels: ['ATORVASTATIN CALC', 'ATORVASTATIN CALCIUM'] },
  { standardName: 'Clopidogrel', use: 'Blood thinner (antiplatelet)', brand: ['Plavix'], labels: ['CLOPIDOGREL BISULF', 'CLOPIDOGREL'] },
  { standardName: 'Aspirin (low dose)', use: 'Blood thinner (antiplatelet)', brand: ['Bayer Low Dose', 'Ecotrin'], labels: ['ASPIRIN EC', 'ASPIRIN', 'ASA'] },
  { standardName: 'Apixaban', use: 'Blood thinner (anticoagulant)', brand: ['Eliquis'], labels: ['APIXABAN'] },
  { standardName: 'Warfarin', use: 'Blood thinner (anticoagulant)', brand: ['Coumadin', 'Jantoven'], labels: ['WARFARIN SOD', 'WARFARIN SODIUM'] },
  { standardName: 'Lisinopril', use: 'Blood pressure', brand: ['Zestril', 'Prinivil'], labels: ['LISINOPRIL'] },
  { standardName: 'Amlodipine', use: 'Blood pressure', brand: ['Norvasc'], labels: ['AMLODIPINE BESY', 'AMLODIPINE BESYLATE'] },
  { standardName: 'Furosemide', use: 'Water pill (diuretic)', brand: ['Lasix'], labels: ['FUROSEMIDE'] },
  { standardName: 'Metformin', use: 'Diabetes', brand: ['Glucophage'], labels: ['METFORMIN HCL', 'METFORMIN'] },
  { standardName: 'Omeprazole', use: 'Stomach acid', brand: ['Prilosec'], labels: ['OMEPRAZOLE DR', 'OMEPRAZOLE'] },
]
