// Default home-page view state, shared by the vault and the iOS viewer (STATE init and
// logout/unlock resets), so the two apps can't drift apart. No DOM here.
export function defaultViewState() {
  return {
    searchQuery: '',
    activeTagFilters: [],
    activeFolderFilter: null,
    advancedSearch: { inFields: [], dateFrom: '', dateTo: '', dateMode: 'modified' },
    pagination: { page: 1, pageSize: 10 },
    viewSettings: { previewFields: [], dateMode: 'created' }, // max 2 preview columns; dateMode = the date shown under the name
    sort: { field: 'updatedAt', dir: 'desc' },
    visibleIds: [],
  };
}
