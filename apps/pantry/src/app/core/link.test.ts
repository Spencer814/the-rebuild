import { describe, expect, it } from 'vitest';
import { linkFor, listIdFrom } from './link';

const ID = 'AbCdEfGhIjKlMnOpQr_-12';

describe('listIdFrom', () => {
  it('reads an id after #', () => {
    expect(listIdFrom(`#${ID}`)).toBe(ID);
    expect(listIdFrom(ID)).toBe(ID);
  });

  it('gives null for nothing, a short id, or anything that is not an id', () => {
    expect(listIdFrom('')).toBeNull();
    expect(listIdFrom('#')).toBeNull();
    expect(listIdFrom('#short')).toBeNull();
    expect(listIdFrom(`#${ID}x`)).toBeNull();
    expect(listIdFrom('#<script>alert(1)</script>')).toBeNull();
  });
});

describe('linkFor', () => {
  it('puts the id after #, where it is not sent to servers', () => {
    expect(linkFor('https://pantry.andrenewman.com', ID)).toBe(`https://pantry.andrenewman.com/l#${ID}`);
  });
});
