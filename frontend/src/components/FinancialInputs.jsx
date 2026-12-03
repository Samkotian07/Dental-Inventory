import React from 'react';
import { calculateTotals } from '../utils/calculateTotals';

const FinancialInputs = ({ formData, setFormData }) => {
  const discountType = formData.discountType || 'flat';
  const totals = calculateTotals(
    formData.quantity,
    formData.unitPrice,
    formData.gstPercent,
    formData.discountValue,
    discountType
  );

  const handleChange = (e) => {
    setFormData({ ...formData, [e.target.name]: e.target.value });
  };

  const setDiscountType = (type) => {
    setFormData({ ...formData, discountType: type });
  };

  return (
    <div className="financial-inputs" style={{ marginTop: '12px' }}>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: '12px' }}>
        <div className="input-row" style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
          <label style={{ fontSize: '13px', fontWeight: 600 }}>Unit Price (₹)</label>
          <input
            type="number"
            name="unitPrice"
            value={formData.unitPrice ?? 0}
            onChange={handleChange}
            min="0"
            step="0.01"
            style={{ width: '100%', padding: '8px 10px', borderRadius: '8px', border: '1px solid var(--line, #D1D5DB)' }}
          />
        </div>

        <div className="input-row" style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
          <label style={{ fontSize: '13px', fontWeight: 600 }}>GST (%)</label>
          <input
            type="number"
            name="gstPercent"
            value={formData.gstPercent ?? 5}
            onChange={handleChange}
            min="0"
            step="0.01"
            style={{ width: '100%', padding: '8px 10px', borderRadius: '8px', border: '1px solid var(--line, #D1D5DB)' }}
          />
        </div>

        <div className="input-row" style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
          <label style={{ fontSize: '13px', fontWeight: 600 }}>Discount</label>
          <div style={{ display: 'flex', gap: '6px', alignItems: 'center' }}>
            <input
              type="number"
              name="discountValue"
              value={formData.discountValue ?? 0}
              onChange={handleChange}
              min="0"
              step="0.01"
              style={{ flex: 1, minWidth: 0, padding: '8px 10px', borderRadius: '8px', border: '1px solid var(--line, #D1D5DB)' }}
            />
            <div
              role="group"
              aria-label="Discount type toggle"
              style={{
                display: 'inline-flex',
                borderRadius: '8px',
                border: '1px solid var(--line, #D1D5DB)',
                overflow: 'hidden',
                flexShrink: 0,
              }}
            >
              <button
                type="button"
                onClick={() => setDiscountType('flat')}
                style={{
                  padding: '8px 10px',
                  border: 'none',
                  cursor: 'pointer',
                  fontWeight: 600,
                  fontSize: '13px',
                  background: discountType === 'flat' ? '#2563EB' : 'var(--surface, #fff)',
                  color: discountType === 'flat' ? '#fff' : 'var(--ink, #374151)',
                }}
                title="Flat discount in Rupees"
              >
                ₹
              </button>
              <button
                type="button"
                onClick={() => setDiscountType('percent')}
                style={{
                  padding: '8px 10px',
                  border: 'none',
                  borderLeft: '1px solid var(--line, #D1D5DB)',
                  cursor: 'pointer',
                  fontWeight: 600,
                  fontSize: '13px',
                  background: discountType === 'percent' ? '#2563EB' : 'var(--surface, #fff)',
                  color: discountType === 'percent' ? '#fff' : 'var(--ink, #374151)',
                }}
                title="Percentage discount"
              >
                %
              </button>
            </div>
          </div>
        </div>
      </div>

      <div className="totals-display" style={{ marginTop: '12px', padding: '10px 12px', background: 'var(--bg, #f8fafc)', border: '1px solid var(--line, #e2e8f0)', borderRadius: '8px', display: 'flex', flexWrap: 'wrap', gap: '16px', alignItems: 'center', justifyContent: 'space-between', fontSize: '13px' }}>
        <span>Subtotal: <strong>₹{totals.subtotal}</strong></span>
        <span>GST Amount: <strong>₹{totals.gstAmount}</strong></span>
        <span>Discount Applied: <strong>-₹{totals.discountAmount}</strong></span>
        <span style={{ fontSize: '14px' }}>Line Total: <strong>₹{totals.totalValue}</strong></span>
      </div>
    </div>
  );
};

export default FinancialInputs;