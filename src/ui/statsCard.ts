// The main menu's "Your stats" card (P5b), in the slot P5a left for it (mainMenu.slots.stats, under the mode cards).
// Wins, matches played, best placing, most rounds survived, best win streak, from the personal bests
// (src/game/personalBests.ts). Hidden until your first finished match (an empty slot hides itself).
import { getBests, onBestsChange } from "../game/personalBests";
import { ordinalUpper, t } from "./strings";
import { h } from "./theme";

const STYLE = `
.st-card { padding: max(6px, 1.2cqh) max(10px, 1.8cqh); }
.st-card > small { display: block; font-size: max(10px, 1.7cqh); letter-spacing: .2em; margin-bottom: max(3px, .6cqh); }
.st-grid { display: flex; justify-content: space-between; gap: max(6px, 1.2cqh); }
.st-grid div { text-align: center; min-width: 0; }
.st-grid b { display: block; font-family: var(--ui-font-display); font-weight: var(--ui-display-w); font-size: max(15px, 3.2cqh); line-height: 1.05; }
.st-grid span { display: block; font-size: max(9px, 1.5cqh); letter-spacing: .1em; white-space: nowrap; }
html[data-ui-style="neon"] .st-card > small, html[data-ui-style="neon"] .st-grid span { color: var(--ui-accent); }
html[data-ui-style="neon"] .st-grid b { color: #fff; text-shadow: 0 0 1cqh var(--ui-accent-2); }
html[data-ui-style="juicy"] .st-card > small, html[data-ui-style="juicy"] .st-grid span { color: #7a6fb0; }
html[data-ui-style="juicy"] .st-grid b { color: var(--ui-ink); }
`;

/** Fill the menu slot with the card and keep it up to date */
export function mountStatsCard(slot: HTMLElement) {
  const style = document.createElement("style");
  style.textContent = STYLE;
  document.head.appendChild(style);
  const card = h("div", "st-card ui-panel");
  const refresh = () => {
    const b = getBests();
    if (b.matches === 0) {
      slot.textContent = ""; // nothing to show yet: the empty slot hides itself
      return;
    }
    const cell = (value: string | number, label: string) => `<div><b>${value}</b><span>${label}</span></div>`;
    card.innerHTML =
      `<small>${t("yourStats")}</small><div class="st-grid">` +
      cell(b.wins, t("statWins")) +
      cell(b.matches, t("statPlayed")) +
      cell(b.bestPlace > 0 ? ordinalUpper(b.bestPlace) : "–", t("statBestPlace")) +
      cell(b.mostRounds, t("statMostRounds")) +
      cell(b.bestStreak, t("statStreak")) +
      `</div>`;
    if (card.parentElement !== slot) slot.appendChild(card);
  };
  refresh();
  onBestsChange(refresh);
}
