import { expect } from "chai";
import { formatQuantity } from '../src/lib/utils';

describe('formatQuantity', () => {
  it('handles valid numbers', () => {
    expect(formatQuantity(5)).to.equal('5.00');
    expect(formatQuantity(5.12345)).to.equal('5.12345');
    expect(formatQuantity(0.00001)).to.equal('0.00001');
  });

  it('handles numeric strings', () => {
    expect(formatQuantity('5')).to.equal('5.00');
    expect(formatQuantity('5.12345')).to.equal('5.12345');
    expect(formatQuantity('0.00001')).to.equal('0.00001');
  });

  it('handles invalid values', () => {
    expect(formatQuantity('invalid')).to.equal('0.00');
    expect(formatQuantity(NaN)).to.equal('0.00');
    expect(formatQuantity(undefined)).to.equal('0.00');
    expect(formatQuantity(null)).to.equal('0.00');
    expect(formatQuantity({})).to.equal('0.00');
  });

  it('formats with correct decimal places', () => {
    expect(formatQuantity(10)).to.equal('10.00');
    expect(formatQuantity(0.1)).to.equal('0.10');
    expect(formatQuantity(0.0000001)).to.equal('0.00000');
  });
});