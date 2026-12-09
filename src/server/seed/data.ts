export const DEFAULT_CURRENCIES = [
  { code: "ARS", kind: "fiat", decimals: 2 },
  { code: "USD", kind: "fiat", decimals: 2 },
  { code: "EUR", kind: "fiat", decimals: 2 },
  { code: "USDT", kind: "stable", decimals: 6 },
  { code: "USDC", kind: "stable", decimals: 6 },
  { code: "BTC", kind: "crypto", decimals: 8 },
  { code: "ETH", kind: "crypto", decimals: 8 },
] as const;

export interface CategorySeed {
  en: string;
  es: string;
  kind: "expense" | "income";
  children?: { en: string; es: string }[];
}

export const DEFAULT_CATEGORIES: CategorySeed[] = [
  {
    en: "Housing",
    es: "Vivienda",
    kind: "expense",
    children: [
      { en: "Rent", es: "Alquiler" },
      { en: "Building fees", es: "Expensas" },
      { en: "Property tax", es: "ABL" },
    ],
  },
  {
    en: "Utilities",
    es: "Servicios",
    kind: "expense",
    children: [
      { en: "Electricity", es: "Luz" },
      { en: "Gas", es: "Gas" },
      { en: "Water", es: "Agua" },
      { en: "Internet", es: "Internet" },
      { en: "Mobile phone", es: "Celular" },
    ],
  },
  {
    en: "Food",
    es: "Comida",
    kind: "expense",
    children: [
      { en: "Groceries", es: "Supermercado" },
      { en: "Restaurants", es: "Restaurantes" },
      { en: "Delivery", es: "Delivery" },
    ],
  },
  {
    en: "Transport",
    es: "Transporte",
    kind: "expense",
    children: [
      { en: "Public transport", es: "Transporte público" },
      { en: "Fuel", es: "Combustible" },
      { en: "Vehicle tax", es: "Patente" },
    ],
  },
  { en: "Health", es: "Salud", kind: "expense" },
  { en: "Entertainment", es: "Entretenimiento", kind: "expense" },
  { en: "Subscriptions", es: "Suscripciones", kind: "expense" },
  {
    en: "Taxes",
    es: "Impuestos",
    kind: "expense",
    children: [{ en: "Monotributo", es: "Monotributo" }],
  },
  { en: "Other", es: "Otros", kind: "expense" },
  { en: "Salary", es: "Sueldo", kind: "income" },
  { en: "Freelance", es: "Honorarios", kind: "income" },
  { en: "Investment income", es: "Rendimientos", kind: "income" },
  { en: "Other income", es: "Otros ingresos", kind: "income" },
];
