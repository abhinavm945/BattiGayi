export interface SeedLocality {
  id: string;
  name: string;
  subdivision: string;
  lat: number;
  lng: number;
  official_email: string;
}

const DEFAULT_DEMO_EMAIL =
  process.env.DEMO_OFFICIAL_EMAIL || "jpdcl-demo@battigayi.local";

export const JAMMU_LOCALITIES: SeedLocality[] = [
  {
    id: "gandhi-nagar",
    name: "Gandhi Nagar",
    subdivision: "JPDCL Sub-Division II, Gandhi Nagar",
    lat: 32.6974,
    lng: 74.8569,
    official_email: DEFAULT_DEMO_EMAIL,
  },
  {
    id: "channi-himmat",
    name: "Channi Himmat",
    subdivision: "JPDCL Sub-Division Channi Himmat",
    lat: 32.6922,
    lng: 74.8926,
    official_email: DEFAULT_DEMO_EMAIL,
  },
  {
    id: "talab-tillo",
    name: "Talab Tillo",
    subdivision: "JPDCL Sub-Division Talab Tillo",
    lat: 32.7285,
    lng: 74.8286,
    official_email: DEFAULT_DEMO_EMAIL,
  },
  {
    id: "janipur",
    name: "Janipur",
    subdivision: "JPDCL Sub-Division Janipur",
    lat: 32.7538,
    lng: 74.8352,
    official_email: DEFAULT_DEMO_EMAIL,
  },
  {
    id: "sainik-colony",
    name: "Sainik Colony",
    subdivision: "JPDCL Sub-Division Sainik Colony",
    lat: 32.6778,
    lng: 74.9062,
    official_email: DEFAULT_DEMO_EMAIL,
  },
  {
    id: "trikuta-nagar",
    name: "Trikuta Nagar",
    subdivision: "JPDCL Sub-Division Trikuta Nagar",
    lat: 32.6889,
    lng: 74.8758,
    official_email: DEFAULT_DEMO_EMAIL,
  },
  {
    id: "nanak-nagar",
    name: "Nanak Nagar",
    subdivision: "JPDCL Sub-Division Nanak Nagar",
    lat: 32.7042,
    lng: 74.8524,
    official_email: DEFAULT_DEMO_EMAIL,
  },
  {
    id: "satwari",
    name: "Satwari",
    subdivision: "JPDCL Sub-Division Satwari",
    lat: 32.6861,
    lng: 74.8364,
    official_email: DEFAULT_DEMO_EMAIL,
  },
  {
    id: "shastri-nagar",
    name: "Shastri Nagar",
    subdivision: "JPDCL Sub-Division Shastri Nagar",
    lat: 32.7061,
    lng: 74.8648,
    official_email: DEFAULT_DEMO_EMAIL,
  },
  {
    id: "roop-nagar",
    name: "Roop Nagar",
    subdivision: "JPDCL Sub-Division Roop Nagar",
    lat: 32.7621,
    lng: 74.8195,
    official_email: DEFAULT_DEMO_EMAIL,
  },
  {
    id: "muthi",
    name: "Muthi",
    subdivision: "JPDCL Sub-Division Muthi",
    lat: 32.7689,
    lng: 74.8054,
    official_email: DEFAULT_DEMO_EMAIL,
  },
  {
    id: "bakshi-nagar",
    name: "Bakshi Nagar",
    subdivision: "JPDCL Sub-Division Bakshi Nagar",
    lat: 32.7392,
    lng: 74.8498,
    official_email: DEFAULT_DEMO_EMAIL,
  },
  {
    id: "gujjar-nagar",
    name: "Bahu Fort / Gujjar Nagar",
    subdivision: "JPDCL Sub-Division City East",
    lat: 32.7267,
    lng: 74.8805,
    official_email: DEFAULT_DEMO_EMAIL,
  },
  {
    id: "subhash-nagar",
    name: "Subhash Nagar",
    subdivision: "JPDCL Sub-Division Subhash Nagar",
    lat: 32.7429,
    lng: 74.8384,
    official_email: DEFAULT_DEMO_EMAIL,
  },
  {
    id: "jagti",
    name: "Jagti / Nagrota",
    subdivision: "JPDCL Sub-Division Nagrota (Jagti)",
    lat: 32.8025,
    lng: 74.9078,
    official_email: DEFAULT_DEMO_EMAIL,
  },
];
