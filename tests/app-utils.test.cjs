const test = require('node:test');
const assert = require('node:assert/strict');
const utils = require('../app-utils.js');

test('listing search matches title, category, city, and country', () => {
  const listings = [
    { title: 'Camera', category: 'Electronics', city: 'Oslo', country: 'Norway' },
    { title: 'Table', category: 'Furniture', city: 'Lima', country: 'Peru' }
  ];

  assert.deepEqual(utils.searchListings(listings, 'NORWAY'), [listings[0]]);
  assert.deepEqual(utils.searchListings(listings, ' furniture '), [listings[1]]);
  assert.deepEqual(utils.searchListings(listings, ''), listings);
});

test('listing and request drafts reject missing required data and invalid amounts', () => {
  assert.match(utils.validateListingDraft({ title: ' ', category: 'Tools', price: 2 }), /title/);
  assert.match(utils.validateListingDraft({ title: 'Drill', category: 'Tools', price: -1 }), /price/);
  assert.equal(utils.validateListingDraft({ title: 'Drill', category: 'Tools', price: 0 }), null);

  assert.match(utils.validateRequestDraft({ title: 'Bike', category: '', budget: null }), /title/);
  assert.match(utils.validateRequestDraft({ title: 'Bike', category: 'Vehicles', budget: -5 }), /budget/);
  assert.equal(utils.validateRequestDraft({ title: 'Bike', category: 'Vehicles', budget: null }), null);
});

test('image validation enforces image MIME type and the source file limit', () => {
  assert.equal(utils.validateImageFile({ type: 'image/jpeg', size: 1024 }), null);
  assert.match(utils.validateImageFile({ type: 'text/plain', size: 10 }), /image/);
  assert.match(utils.validateImageFile({ type: 'image/png', size: utils.MAX_IMAGE_FILE_BYTES + 1 }), /12 MB/);
});
