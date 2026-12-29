'use client';

import React, { useState, useEffect } from 'react';

interface NumericInputProps extends Omit<React.InputHTMLAttributes<HTMLInputElement>, 'onChange' | 'value'> {
  value: number;
  onChange: (val: number) => void;
  /** The most digits after the point. No limit when left out. */
  maxDecimals?: number;
}

export default function NumericInput({ value, onChange, maxDecimals, className, ...props }: NumericInputProps) {
  const [valStr, setValStr] = useState<string>(value === 0 ? '' : value.toString());

  useEffect(() => {
    const parsed = parseFloat(valStr);
    if (isNaN(parsed)) {
      if (value !== 0) {
        setValStr(value.toString());
      }
    } else if (parsed !== value) {
      setValStr(value === 0 ? '' : value.toString());
    }
  }, [value]);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    // Phones set to French, for example, only have a comma on the number keyboard
    const point = (1.5).toLocaleString().includes(',') ? ',' : '.';
    const raw = e.target.value.replace(point, '.');
    // Allow digits, up to one decimal point, or empty string
    const decimals = raw.split('.')[1]?.length ?? 0;
    if (raw === '' || (/^\d*\.?\d*$/.test(raw) && decimals <= (maxDecimals ?? Infinity))) {
      setValStr(raw);
      const parsed = parseFloat(raw);
      onChange(isNaN(parsed) ? 0 : parsed);
    }
  };

  return (
    <input
      {...props}
      type="text"
      inputMode="decimal"
      value={valStr}
      onChange={handleChange}
      className={className}
    />
  );
}
