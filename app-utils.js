(function (root, factory) {
  const utils = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = utils;
  if (root) root.ZENVORA_UTILS = utils;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  const MAX_IMAGE_FILE_BYTES = 12 * 1024 * 1024;

  function validateImageFile(file) {
    if (!file) return 'Choose an image file.';
    if (!file.type || !file.type.startsWith('image/')) return 'Choose a supported image file.';
    if (file.size > MAX_IMAGE_FILE_BYTES) return 'Image must be 12 MB or smaller.';
    return null;
  }

  function validateListingDraft({ title, category, price }) {
    if (!title || !title.trim() || !category || !category.trim()) {
      return 'Enter a title and category.';
    }
    if (!Number.isFinite(price) || price < 0) return 'Enter a valid price.';
    return null;
  }

  function validateRequestDraft({ title, category, budget }) {
    if (!title || !title.trim() || !category || !category.trim()) {
      return 'Enter a title and category.';
    }
    if (budget !== null && (!Number.isFinite(budget) || budget < 0)) {
      return 'Enter a valid budget or leave it blank.';
    }
    return null;
  }

  function searchListings(items, query) {
    const normalizedQuery = String(query || '').trim().toLowerCase();
    if (!normalizedQuery) return items;
    return items.filter(item =>
      [item.title, item.description, item.category, item.city, item.country]
        .filter(Boolean)
        .join(' ')
        .toLowerCase()
        .includes(normalizedQuery)
    );
  }

  return {
    MAX_IMAGE_FILE_BYTES,
    searchListings,
    validateImageFile,
    validateListingDraft,
    validateRequestDraft
  };
});
