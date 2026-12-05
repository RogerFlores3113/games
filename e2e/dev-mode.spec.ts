import { mkdirSync } from "node:fs";
import { expect, test } from "@playwright/test";
import { createExpeditionRoom, getScene, waitForBridge } from "./expedition-helpers";
import { createRoom, expectSeatCount } from "./helpers";

// Needs the dev servers in dev mode: `next dev` (NODE_ENV development) and a
// worker started with `--var DEV_MODE:1`, which playwright.config.ts's worker
// command passes. A reused worker started without it fails the first step.

const SCREENSHOT_DIR = process.env.DEV_MODE_SCREENSHOT_DIR;

test("one player fills an Expedition table with bots, jumps to the final camp and autoplays to the run's end", async ({ page }) => {
  test.setTimeout(120_000);
  await createExpeditionRoom(page, "Solo");

  await page.getByTestId("dev-toggle").click();
  const panel = page.getByTestId("dev-panel");
  await expect(panel).toBeVisible();

  await panel.getByTestId("dev-add-bot").click();
  await expect(panel.getByTestId("dev-result")).toHaveText(/^Bot 1 joined\./);
  await panel.getByTestId("dev-add-bot").click();
  await expect(panel.getByTestId("dev-result")).toHaveText(/^Bot 2 joined\./);
  await expect(page.getByTestId("seat-row")).toHaveCount(3);

  await page.getByTestId("start-game").click();
  await waitForBridge(page);

  await panel.getByTestId("dev-shortcut-jump-to-final-camp").click();
  await expect(panel.getByTestId("dev-result")).toHaveText(/^Jump to the final camp: done\. \(0:in_progress\)$/);

  await panel.getByTestId("dev-reveal").check();
  await expect(panel.getByTestId("dev-inspect")).toContainText("stage camp, status in_progress, standard run of 6 camps");
  await expect(panel.getByTestId("dev-inspect")).toContainText("attempt 1");
  await expect(panel.getByTestId("dev-inspect")).toContainText("Bot 1:");

  await panel.getByTestId("dev-autoplay-scope").selectOption("everyone");
  await panel.getByTestId("dev-autoplay-steps").fill("5000");
  await panel.getByTestId("dev-autoplay-run").click();
  await expect(panel.getByTestId("dev-result")).toHaveText(/^Autoplay: \d+ steps, stopped because the game is over\./, { timeout: 60_000 });

  await expect.poll(() => getScene(page), { timeout: 20_000 }).toBe("run-end");

  if (SCREENSHOT_DIR) {
    mkdirSync(SCREENSHOT_DIR, { recursive: true });
    await page.screenshot({ path: `${SCREENSHOT_DIR}/run-end-with-panel.png` });
    await page.getByTestId("dev-toggle").click();
    await page.screenshot({ path: `${SCREENSHOT_DIR}/run-end.png` });
  }
});

test("a saved snapshot loads into a fresh room, and a broken state edit is refused readably", async ({ page }) => {
  test.setTimeout(90_000);

  async function soloTableWithBots(): Promise<void> {
    await createExpeditionRoom(page, "Solo");
    await page.getByTestId("dev-toggle").click();
    const panel = page.getByTestId("dev-panel");
    await panel.getByTestId("dev-add-bot").click();
    await expect(panel.getByTestId("dev-result")).toHaveText(/^Bot 1 joined\./);
    await panel.getByTestId("dev-add-bot").click();
    await expect(panel.getByTestId("dev-result")).toHaveText(/^Bot 2 joined\./);
    await page.getByTestId("start-game").click();
    await waitForBridge(page);
  }

  await soloTableWithBots();
  const panel = page.getByTestId("dev-panel");
  await panel.getByTestId("dev-field-jump-to-camp-camp").fill("4");
  await panel.getByTestId("dev-shortcut-jump-to-camp").click();
  await expect(panel.getByTestId("dev-result")).toHaveText(/^Jump to camp: done\. \(0:in_progress\)$/);
  await panel.getByTestId("dev-reveal").check();
  await expect(panel.getByTestId("dev-inspect")).toContainText("camp 4: ");
  await panel.getByTestId("dev-snapshot-name").fill("camp four");
  await panel.getByTestId("dev-snapshot-save").click();
  await expect(panel.getByTestId("dev-snapshot-list")).toContainText("camp four");

  await soloTableWithBots();
  await expect(panel.getByTestId("dev-result")).toHaveText(/\(0:in_progress\)$/);
  await panel.getByTestId("dev-snapshot-list").getByRole("button", { name: "Load" }).click();
  await expect(panel.getByTestId("dev-result")).toHaveText(/^State loaded \(seats renamed to this room's\)\. \(0:in_progress\)$/);
  await panel.getByTestId("dev-reveal").check();
  await expect(panel.getByTestId("dev-inspect")).toContainText("camp 4: ");

  const json = await panel.getByTestId("dev-state-json").inputValue();
  await panel.getByTestId("dev-state-json").fill(json.replace(/"supplies": \d+/, '"supplies": -2'));
  await panel.getByTestId("dev-apply-state").click();
  await expect(panel.getByTestId("dev-result")).toHaveText(/^State does not match the Expedition schema:\s+supplies: /);
});

test("Hanabi: Play solo starts a Rainbow table of three, and the toolbar jumps to the final round and the end", async ({ page }) => {
  test.setTimeout(90_000);
  await page.goto("/hanabi/start");
  await page.getByLabel("Your name").fill("Solo");
  await page.getByRole("radio", { name: "Rainbow" }).check();
  await page.getByTestId("play-solo-seats").selectOption("3");
  await page.getByTestId("play-solo-dev").click();
  await page.waitForURL(/\/room\/[A-Z0-9]{6}$/);
  await expect(page.getByTestId("own-hand")).toBeVisible({ timeout: 20_000 });

  await page.getByTestId("dev-toggle").click();
  const panel = page.getByTestId("dev-panel");
  await panel.getByTestId("dev-reveal").check();
  await expect(panel.getByTestId("dev-inspect")).toContainText("rainbow variant, 3 seats");

  await page.getByTestId("dev-toolbar-final-round").click();
  await expect(page.getByTestId("dev-toolbar-result")).toContainText("Run the deck out (start the final round): done.");
  await expect(page.getByTestId("deck-count")).toHaveAttribute("data-final-round", "true");

  await page.getByTestId("dev-toolbar-win").click();
  await expect(page.getByTestId("final-score")).toContainText("30");
});

test("Hanabi: a seeded redeal deals the same hands every time, in the chosen variant", async ({ page }) => {
  test.setTimeout(60_000);
  await page.goto("/hanabi/start");
  await page.getByLabel("Your name").fill("Solo");
  await page.getByTestId("play-solo-dev").click();
  await expect(page.getByTestId("own-hand")).toBeVisible({ timeout: 20_000 });
  await page.getByTestId("dev-toggle").click();
  const panel = page.getByTestId("dev-panel");
  await panel.getByTestId("dev-reveal").check();
  const hands = async (): Promise<string> => (await panel.getByTestId("dev-inspect").innerText()).split("Deck")[0]!;

  await panel.getByTestId("dev-field-redeal-seed").fill("42");
  await panel.getByTestId("dev-field-redeal-variant").selectOption("black");
  await panel.getByTestId("dev-shortcut-redeal").click();
  await expect(panel.getByTestId("dev-inspect")).toContainText("black variant, 3 seats, 0 moves made");
  const first = await hands();

  await panel.getByTestId("dev-shortcut-play-turns").click();
  await expect(panel.getByTestId("dev-inspect")).not.toContainText("0 moves made");
  await panel.getByTestId("dev-shortcut-redeal").click();
  await expect(panel.getByTestId("dev-inspect")).toContainText("black variant, 3 seats, 0 moves made");
  expect(await hands()).toBe(first);
});

test("Hanabi: a new seat tab joins the lobby as its own player, and a tab can switch seats", async ({ page, context }) => {
  test.setTimeout(60_000);
  const code = await createRoom(page, { name: "Ann" });
  await page.getByTestId("dev-toggle").click();
  const [tab] = await Promise.all([context.waitForEvent("page"), page.getByTestId("dev-new-seat-tab").click()]);
  await tab.waitForURL(new RegExp(`/room/${code}\\?seat=2$`));
  await expect(tab.getByTestId("seat-row").and(tab.locator('[data-self="true"]'))).toContainText("Player 2");
  await expectSeatCount(page, 2);

  await page.getByTestId("start-game").click();
  await expect(page.getByTestId("own-hand")).toBeVisible();
  await expect(tab.getByTestId("own-hand")).toBeVisible();
  await tab.close();

  await page.getByTestId("dev-toolbar-seat-tab").selectOption("2");
  await page.waitForURL(new RegExp(`/room/${code}\\?seat=2$`));
  await expect(page.getByTestId("own-hand")).toBeVisible();
});
