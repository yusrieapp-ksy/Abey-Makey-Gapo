# Abey Makey Gapo? 🍽️

A cozy, light-themed Progressive Web App (PWA) for everyday, budget-friendly Malaysian menu suggestions with clear cooking steps and an **Apa Kat Dalam Peti Ais?** ingredient matcher.

## Quick Setup on GitHub Pages
1. Upload all files inside this folder to a new GitHub repository (e.g., `abey-makey-gapo`).
2. Go to **Settings → Pages → Branch: `main` (root) → Save**.
3. Open your GitHub Pages URL on iOS (Safari → Share → Add to Home Screen) or Android (Chrome → Add to Home Screen).

## Updating Recipes Later
- Edit `data/recipes.json` to add or tweak dishes.
- Edit `data/ingredients.json` to add fridge checklist items.
- Edit `data/swaps.json` to add `"Ganti:"` smart replacements.
- Bump `CACHE_NAME` in `sw.js` (e.g. `v1` → `v2`) so phones pull the latest menu.
