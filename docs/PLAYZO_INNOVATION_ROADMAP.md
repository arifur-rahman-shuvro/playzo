# PLAYZO Innovation Roadmap

Ideas proposed during Stage 0. None is built yet. Costs assume the free tiers in the [Stage 0 plan](STAGE0_PLAN.md).

## Implement now (built in Stages 1 to 4)

### Honest Launch

- **What it does:** Shows download size and estimated time before a game starts, with a data-saver warning
- **Player benefit:** No surprise use of mobile data
- **Business benefit:** Fewer abandoned loads; trust
- **Technical approach:** Size measured at publish time; connection hints where the browser offers them
- **Complexity:** Low
- **Operating cost:** None
- **Security:** No device data leaves the browser
- **Depends on:** Manifest
- **Phase:** 3-4

### Will It Run

- **What it does:** Checks the device (WebGL, memory hint, input type, orientation) against the game's needs
- **Player benefit:** Fewer broken games
- **Business benefit:** Fewer complaints and bounces
- **Technical approach:** Capability probe compared with the manifest; advises, never hard-blocks on guesses
- **Complexity:** Low
- **Operating cost:** None
- **Security:** Probe stays local to limit fingerprinting
- **Depends on:** Manifest
- **Phase:** 4

### Test Bench

- **What it does:** A local page where developers run a build inside the real sandbox and watch every SDK message
- **Player benefit:** Better-integrated games
- **Business benefit:** Cheaper review; easier onboarding
- **Technical approach:** The production runtime with a message inspector
- **Complexity:** Medium
- **Operating cost:** None
- **Security:** Same sandbox as production
- **Depends on:** Runtime, SDK
- **Phase:** 4

## Prepare architecture now, implement later

### Build Inspector

- **What it does:** Automatically opens each new build and reports load time, errors, size and outside network requests
- **Player benefit:** Higher quality games
- **Business benefit:** Review scales without more moderators
- **Technical approach:** Headless Chromium in an isolated CI job with no secrets
- **Complexity:** Medium to high
- **Operating cost:** Free CI minutes at small scale
- **Security:** Runs hostile code, so it must be fully isolated
- **Depends on:** Upload pipeline
- **Phase:** 5

### Health Score

- **What it does:** Ranks and flags games by real load success and error rate per device class
- **Player benefit:** Working games surface first
- **Business benefit:** Early warning to roll back a bad version
- **Technical approach:** Daily totals from runtime events; no score until enough real sessions
- **Complexity:** Medium
- **Operating cost:** Database writes
- **Security:** Rate limits against gaming the score
- **Depends on:** Analytics
- **Phase:** 7

### Guest Pass

- **What it does:** Moves favourites and history to another device with a short one-time code or QR, no account
- **Player benefit:** No phone number or email needed
- **Business benefit:** Retention with little personal data
- **Technical approach:** Short-lived hashed code and a temporary record
- **Complexity:** Medium
- **Operating cost:** Small
- **Security:** Rate-limited, single use, expires in minutes
- **Depends on:** Favourites, API
- **Phase:** After 3

### Play Together

- **What it does:** Filter for games two people can play on one phone or one keyboard
- **Player benefit:** Easy to find games for friends
- **Business benefit:** A distinct discovery angle
- **Technical approach:** Player-count and shared-input fields in the manifest from day one
- **Complexity:** Low
- **Operating cost:** None
- **Security:** None
- **Depends on:** Real games
- **Phase:** Field in 4, filter when games exist

## Future opportunity

### Challenge Links

- **What it does:** Share a link inviting a friend to beat your score
- **Player benefit:** Social reason to return
- **Business benefit:** Free sharing-driven growth
- **Technical approach:** Signed link with game version and score, labelled unverified
- **Complexity:** Medium
- **Operating cost:** Small
- **Security:** Scores can be forged, so no prizes
- **Depends on:** SDK scores
- **Phase:** After games

### Because You Played

- **What it does:** Recommendations that state their reason
- **Player benefit:** Understandable suggestions
- **Business benefit:** Longer visits
- **Technical approach:** Tag and co-play rules, not described as AI
- **Complexity:** Low to medium
- **Operating cost:** Small
- **Security:** Uses history only with consent controls
- **Depends on:** Enough games and plays
- **Phase:** After 7

### Offline Shelf

- **What it does:** Save chosen games to play without a connection
- **Player benefit:** Useful on poor networks
- **Business benefit:** Differentiator in Bangladesh
- **Technical approach:** Installable app with service worker; needs proof that it works with the sandboxed frame
- **Complexity:** High
- **Operating cost:** Bandwidth is free for static files
- **Security:** Revoked versions must be removed from caches
- **Depends on:** Stable runtime
- **Phase:** After launch

## Rejected as unnecessary

| Idea | Reason |
|---|---|
| Open chat between players | Moderation and child-safety burden far beyond current capacity |
| Reward points redeemable for money | Fraud and possible gambling-law exposure |
| Crypto or NFT features | Risk and complexity with no player benefit |
| Training our own recommendation model | No data yet; simple rules are enough |
| Microservices | Operating cost with no benefit at this size |
