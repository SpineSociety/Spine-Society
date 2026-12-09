# Isolated profile-photo rules tests

This is a narrow rules fixture for local Firebase Auth and Realtime Database
emulators only. It uses the `demo-spine-society-r112-photo` project ID and binds
both emulator ports to `127.0.0.1`. It contains no production alias or
credentials. Do not deploy `database.rules.json`; it is not the complete
production ruleset.

From the application root, run:

```sh
pnpm dlx firebase-tools@latest emulators:exec \
  --config tests/firebase/firebase.json \
  --project demo-spine-society-r112-photo \
  --only auth,database \
  'node tests/profile-photo-emulator.test.mjs'
```

The CLI stops both emulators after the test. It creates fictional accounts
with random passwords, writes fictional photo strings only to the local
emulator, and prints neither credentials nor photo contents.

## Shelf of Fate owner-permission checks

Run the feature's permission and persistence checks against the checked-in
Reader candidate rules (not a production database):

```sh
pnpm dlx firebase-tools@latest emulators:exec \
  --config tests/firebase/firebase.json \
  --project demo-spine-society-shelf-fate \
  --only auth,database \
  'node tests/shelf-fate-rules-emulator.test.mjs'
```

This test seeds fictional accounts while the local emulator is open, installs
the candidate rules, then checks existing-book updates, current-read selection,
fresh-auth persistence, cross-account/unverified/anonymous denials, and
protection against deleting the selected Nook book. It does not modify or
deploy any rules file or access production services.
