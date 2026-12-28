export interface LineItem {
  id: string;
  description: string;
  quantity: number;
  rate: number;
}

export interface InvoiceState {
  id?: string;
  status?: string;
  senderName: string;
  senderAddress: string;
  /** Optional contact lines and logo for the "From" block. The logo is a small data URL. */
  senderEmail?: string;
  senderPhone?: string;
  logo?: string;
  clientName: string;
  clientAddress: string;
  invoiceNumber: string;
  date: string;
  dueDate: string;
  currency: string;
  taxRate: number;
  notes: string;
  terms: string;
  /** The PDF template saved with the invoice. */
  template?: string;
  items: LineItem[];
}

export const CURRENCIES = [
  { code: 'USD', symbol: '$', label: 'US Dollar' },
  { code: 'EUR', symbol: '€', label: 'Euro' },
  { code: 'GBP', symbol: '£', label: 'British Pound' },
  { code: 'CAD', symbol: 'C$', label: 'Canadian Dollar' },
  { code: 'AUD', symbol: 'A$', label: 'Australian Dollar' },
  { code: 'JPY', symbol: '¥', label: 'Japanese Yen' },
  { code: 'INR', symbol: '₹', label: 'Indian Rupee' },
  { code: 'CHF', symbol: 'CHF', label: 'Swiss Franc' },
  { code: 'CNY', symbol: '¥', label: 'Chinese Yuan' },
  { code: 'ZAR', symbol: 'R', label: 'South African Rand' },
  { code: 'RWF', symbol: 'FRw', label: 'Rwandan Franc' },
  { code: 'KES', symbol: 'KSh', label: 'Kenyan Shilling' }
];
