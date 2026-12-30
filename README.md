# The Goals Ledger

An illustrated introduction to Jonathan L. Proffitt’s journal and a working example of a household goal review. The storefront links directly to [the journal on Amazon](https://www.amazon.com/dp/B0G4STFY5T).

## Try it

Open `index.html` in a modern browser. No build or third-party account is needed. Choose the sample ledger to try a review, add a fictional goal or record a question for a professional.

The sample uses fictional entries. Changes stay in this browser when storage is available. The reset action restores the sample. Do not enter real client, account or sensitive household information.

## Design

A goal can take years to finish and still need a decision this week. The ledger keeps those two dates separate. It records the agreed outcome, financial and time estimates, permissions and changes in direction.

- [Design brief](docs/design-brief.md)
- The four planning horizons are Near, Intermediate, Long-term and Generational.
- Need, Want and Wish describe a goal independently of its horizon or status.
- Changes add dated entries. An overdue review leaves the current status intact.

## Development

Run `node --test tests/*.test.cjs` with Node 22 or later. The browser needs no package installation. This first design has no remote database, user accounts, billing or analytics.

The journal, text and artwork remain the property of their respective rights holders. Font and icon licenses are included under `assets/`.
