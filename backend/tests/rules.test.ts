import { describe, expect, it } from 'vitest';
import { canDispatch, canReportFault, canSell, findDuplicates, receivingState, stateAfterReceipt } from '../src/rules';

describe('unit rules', () => {
  it('blocks selling a demo unit as new', () => {
    expect(canSell('IN_STOCK', 'DEMO', 'NEW')).toMatch(/cannot be sold as new/);
    expect(canSell('IN_STOCK', 'DEMO', 'DEMO')).toBeNull();
    expect(canSell('IN_STOCK', 'NEW', 'NEW')).toBeNull();
  });

  it('only sells units that are in stock', () => {
    for (const state of ['FAULTY', 'AT_SERVICE_CENTRE', 'IN_TRANSIT', 'SOLD'] as const) {
      expect(canSell(state, 'NEW', 'NEW')).not.toBeNull();
    }
  });

  it('sends faulty units only to a service centre, and returns them to a warehouse or store', () => {
    expect(canDispatch('FAULTY', 'STORE')).not.toBeNull();
    expect(canDispatch('FAULTY', 'SERVICE_CENTRE')).toBeNull();
    expect(canDispatch('IN_STOCK', 'SERVICE_CENTRE')).not.toBeNull();
    expect(canDispatch('AT_SERVICE_CENTRE', 'WAREHOUSE')).toBeNull();
    expect(canDispatch('AT_SERVICE_CENTRE', 'SERVICE_CENTRE')).not.toBeNull();
  });

  it('does not move units that are in transit or sold', () => {
    expect(canDispatch('IN_TRANSIT', 'STORE')).not.toBeNull();
    expect(canDispatch('SOLD', 'STORE')).not.toBeNull();
  });

  it('sets the state on receipt and on delivery', () => {
    expect(stateAfterReceipt('SERVICE_CENTRE')).toBe('AT_SERVICE_CENTRE');
    expect(stateAfterReceipt('STORE')).toBe('IN_STOCK');
    expect(receivingState(true)).toBe('FAULTY');
    expect(receivingState(false)).toBe('IN_STOCK');
  });

  it('only allows faults to be reported on units in stock', () => {
    expect(canReportFault('IN_STOCK')).toBeNull();
    expect(canReportFault('SOLD')).not.toBeNull();
  });

  it('finds duplicate identifiers', () => {
    expect(findDuplicates(['A', 'B', 'A', 'C', 'B'])).toEqual(['A', 'B']);
  });
});
