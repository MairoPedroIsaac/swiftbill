'use client';

import React from 'react';
import { v4 as uuidv4 } from 'uuid';
import { Plus, Trash2 } from 'lucide-react';
import { InvoiceState, LineItem } from '@/types/invoice';
import styles from './LineItems.module.css';
import NumericInput from './NumericInput';
import { formatMoney, currencySymbol as symbolFor } from '@/utils/money';
import { invoiceTotals, lineAmount } from '@/utils/totals';

interface Props {
  state: InvoiceState;
  updateState: (field: keyof InvoiceState, value: any) => void;
  catalogItems?: any[];
}

export default function LineItems({ state, updateState, catalogItems = [] }: Props) {
  const currencySymbol = symbolFor(state.currency);
  const money = (n: number) => formatMoney(n, state.currency);

  const updateItem = (id: string, field: keyof LineItem, value: any) => {
    const newItems = state.items.map(item => 
      item.id === id ? { ...item, [field]: value } : item
    );
    updateState('items', newItems);
  };

  const addItem = () => {
    updateState('items', [...state.items, { id: uuidv4(), description: '', quantity: 1, rate: 0 }]);
  };

  const removeItem = (id: string) => {
    if (state.items.length === 1) return; // keep at least one
    updateState('items', state.items.filter(item => item.id !== id));
  };

  const { subtotal, tax, total } = invoiceTotals(state.items, state.taxRate, state.currency);

  return (
    <div className={styles.container}>
      <div className={styles.header}>
        <div className={styles.colDesc}>Description</div>
        <div className={styles.colQty}>Qty</div>
        <div className={styles.colRate}>Rate</div>
        <div className={styles.colAmount}>Amount</div>
        <div className={styles.colAction}></div>
      </div>

      <div className={styles.itemsList}>
        {state.items.map((item, index) => (
          <div key={item.id} className={styles.row}>
            <div className={styles.colDesc}>
              <input 
                type="text" 
                placeholder="Item description" 
                value={item.description}
                list="items-list"
                onChange={(e) => {
                  const val = e.target.value;
                  const newItems = state.items.map(it => {
                    if (it.id === item.id) {
                      const updated = { ...it, description: val };
                      const match = catalogItems.find(c => c.name.toLowerCase() === val.toLowerCase());
                      if (match && match.defaultRate) {
                        updated.rate = match.defaultRate;
                      }
                      return updated;
                    }
                    return it;
                  });
                  updateState('items', newItems);
                }}
              />
            </div>
            <div className={styles.colQty}>
              <NumericInput 
                value={item.quantity}
                onChange={(val) => updateItem(item.id, 'quantity', val)}
                maxDecimals={3}
                placeholder="1"
              />
            </div>
            <div className={styles.colRate}>
              <div
                className={styles.inputWithSymbol}
                style={{ '--sym-chars': currencySymbol.length } as React.CSSProperties}
              >
                <span className={styles.symbol}>{currencySymbol}</span>
                <NumericInput 
                  value={item.rate}
                  onChange={(val) => updateItem(item.id, 'rate', val)}
                  placeholder="0"
                />
              </div>
            </div>
            <div className={styles.colAmount}>
              {money(lineAmount(item, state.currency))}
            </div>
            <div className={styles.colAction}>
              <button 
                className={styles.deleteBtn} 
                onClick={() => removeItem(item.id)}
                disabled={state.items.length === 1}
              >
                <Trash2 size={16} />
              </button>
            </div>
          </div>
        ))}
      </div>

      <datalist id="items-list">
        {catalogItems.map((itm: any) => (
          <option key={itm.id} value={itm.name} />
        ))}
      </datalist>

      <button className={styles.addBtn} onClick={addItem}>
        <Plus size={16} /> Add Item
      </button>

      <div className={styles.totalsContainer}>
        <div className={styles.totalsWrapper}>
          <div className={styles.totalsRow}>
            <span>Subtotal:</span>
            <span className={styles.money}>{money(subtotal)}</span>
          </div>
          {state.taxRate > 0 && (
            <div className={styles.totalsRow}>
              <span>Tax ({state.taxRate}%):</span>
              <span className={styles.money}>{money(tax)}</span>
            </div>
          )}
          <div className={`${styles.totalsRow} ${styles.grandTotal}`}>
            <span>Total:</span>
            <span className={styles.money}>{money(total)}</span>
          </div>
        </div>
      </div>
      
      <div className={styles.footerInputs}>
        <div className={styles.fieldGroup}>
          <label>Notes</label>
          <textarea 
            rows={2}
            placeholder="Thank you for your business..." 
            value={state.notes}
            onChange={(e) => updateState('notes', e.target.value)}
          />
        </div>
        <div className={styles.fieldGroup}>
          <label>Terms & Conditions</label>
          <textarea 
            rows={2}
            placeholder="Payment terms..." 
            value={state.terms}
            onChange={(e) => updateState('terms', e.target.value)}
          />
        </div>
      </div>
    </div>
  );
}
