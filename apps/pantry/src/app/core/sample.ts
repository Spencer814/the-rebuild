/** A made-up list for "Try a sample list". Nothing here is anyone's real shopping. */
export const SAMPLE = {
  name: 'Sample list',
  categories: [
    { name: 'Produce', items: [{ name: 'Apples', note: '6, any kind' }, { name: 'Spinach', note: '' }] },
    { name: 'Dairy', items: [{ name: 'Milk', note: '2%' }, { name: 'Butter', note: '' }] },
    { name: 'Pantry', items: [{ name: 'Rice', note: 'Long grain' }] },
  ],
  loose: [{ name: 'Batteries', note: 'AA' }],
} as const;
