export const calculateTotals = (qty, unitPrice, gstPercent, discountValue, discountType) => {
  const q = Math.abs(Number(qty)) || 0;
  const price = Math.abs(Number(unitPrice)) || 0;
  const gst = Math.abs(Number(gstPercent)) || 0;
  const discVal = Math.abs(Number(discountValue)) || 0;

  const subtotal = q * price;

  // If discountType is 'percent', calculate the flat amount. Otherwise, use the flat input.
  const discountAmount = discountType === 'percent'
    ? subtotal * (discVal / 100)
    : discVal;

  const taxableAmount = Math.max(0, subtotal - discountAmount);
  const gstAmount = taxableAmount * (gst / 100);
  const totalValue = taxableAmount + gstAmount;

  return {
    subtotal: subtotal.toFixed(2),
    gstAmount: gstAmount.toFixed(2),
    discountAmount: discountAmount.toFixed(2),
    totalValue: totalValue.toFixed(2)
  };
};