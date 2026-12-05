export const calculateTotals = (qty, unitPrice, gstPercent, discountValue, discountType) => {
  const q = Math.abs(Number(qty)) || 0;
  const price = Math.abs(Number(unitPrice)) || 0;
  const gst = Math.abs(Number(gstPercent)) || 0;
  const discVal = Math.abs(Number(discountValue)) || 0;

  const subtotal = q * price;
  const gstAmount = subtotal * (gst / 100);
  const amountWithGst = subtotal + gstAmount;

  // Apply discount after adding GST (amount + gst, then discount)
  const discountAmount = discountType === 'percent'
    ? amountWithGst * (discVal / 100)
    : discVal;

  const totalValue = Math.max(0, amountWithGst - discountAmount);

  return {
    subtotal: subtotal.toFixed(2),
    gstAmount: gstAmount.toFixed(2),
    discountAmount: discountAmount.toFixed(2),
    totalValue: totalValue.toFixed(2)
  };
};