# The Shelf of Fate — draft release notes

This branch integrates the approved Shelf of Fate design with the existing Spine Society Reader application. It is a draft candidate only; it has not been merged or published.

## Existing data and actions

- The shelf filter uses the existing Reader statuses: `Want to Read`, `In Progress`, and `Completed`.
- The genre filter uses a recorded `genre`, falling back to the existing `category` when needed.
- Selection uses unique personal-library records. The visual strip repeats a bounded subset and never determines selection probability.
- Begin This Chapter updates the selected existing library record to `In Progress` and points the existing Reader profile at that book.
- Save for Later updates the existing record to `Want to Read`; when that book is the current read, it clears the existing current-book pointer.
- Missing cover, author, page count, genre/category, and description remain absent. The feature adds no database schema or Firebase rules.

## Verification

- Model tests cover filters, identity de-duplication, equal selection intervals through 100,000 books, the bounded visual strip, single-book and empty inputs, selected-book centering, and metadata handling.
- Full-app browser checks use fictional local records and a local Firebase adapter. They cover 375–430 px layouts, the shuffle/illumination/extraction/open/return states, status updates, profile selection, browser-session persistence, empty results, and empty/single-book libraries.
- Firebase Auth and Realtime Database emulator checks (`tests/shelf-fate-rules-emulator.test.mjs`) verify verified-owner status updates and current-book pointer persistence while rejecting cross-account, unverified, and anonymous writes as well as selected-book deletion.
- These checks use Chromium device emulation; they do not replace physical iPhone Safari testing.

## Remaining release gate

Commercial-use rights for the inherited prototype wallpaper and generated textures remain unverified. Complete the artwork/licensing review before merging or publishing.
