# Apogee — Orbital Slingshot

An animated HTML5 Canvas orbital slingshot puzzle game across six handcrafted levels. Drag back to aim and launch your probe around glowing planets, gravity wells, and drifting asteroids into the target beacon — complete with curved trajectory preview, ribbon and spark particle trails, Web Audio SFX, and 1–3 star ratings.

Visitors can play immediately and view the public top-25 leaderboard per level without signing in. Sign in with Google to save your own best score per level (display name and score only — zero email addresses stored).

## Stack (100% Static, Firebase Spark \$0)

- **Frontend:** Vanilla JS, HTML5 Canvas, CSS, Vite
- **Auth & Database:** Firebase Authentication (Google Sign-In) + Cloud Firestore (`(default)` database in `asia-southeast1`)
- **Hosting:** Static build in `dist/` ready for **Firebase Hosting** (`gen-lang-client-01461576-236c9`, no billing attached)

> **Note:** The prebuilt `dist/` bundle is included in this repository so you can deploy directly without rebuilding.

## Deploy to Firebase Hosting

```bash
npx -y firebase-tools@latest login
npx -y firebase-tools@latest deploy --only hosting --project gen-lang-client-01461576-236c9
```

Once deployed, the live game is served at:
`https://gen-lang-client-01461576-236c9.web.app`

*(Firestore and `firestore.rules` are already provisioned on `gen-lang-client-01461576-236c9`.)*

## Local Development

```bash
npm install
npm run dev
```

Verify all six handcrafted levels with the shared orbital physics engine:

```bash
npm run verify:levels
```

Rebuild `dist/` after editing source files:

```bash
npm run build
```

Lint Firestore security rules:

```bash
npm run lint:rules
```
