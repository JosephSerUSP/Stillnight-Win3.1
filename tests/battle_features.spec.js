import { test, expect } from '@playwright/test';

test('Battle UI Features', async ({ page }) => {
  await page.goto('/?test=true');
  await page.waitForFunction(() =>
    window.sceneManager &&
    window.sceneManager.currentScene() &&
    window.sceneManager.currentScene().constructor.name === 'Scene_Map'
  );

  await page.evaluate(() => {
    window.ConfigManager.windowAnimations = false;
    window.sceneManager.currentScene().startBattle(0, 0);
  });

  const battleWin = page.locator('.window-frame:has-text("Battle – Stillnight")');
  await expect(battleWin.locator('button:has-text("Formation")')).toBeVisible();
  await expect(battleWin.locator('button:has-text("Item")')).toBeVisible();

  // Exercise Formation while the battle is idle. Auto Battle is tested below
  // with round resolution deliberately suppressed so these two UI contracts do
  // not race one another.
  await battleWin.locator('button:has-text("Formation")').click();
  await expect(page.locator('#formation-window')).toBeVisible();
  await page.click('#formation-window button:has-text("Cancel")');

  const autoSwitchContainer = battleWin.locator('div:has(> span:text-is("Auto"))');
  await expect(autoSwitchContainer).toBeVisible();
  const autoSwitch = autoSwitchContainer.locator('.toggle-switch');
  const autoSwitchInput = autoSwitch.locator('input');

  // Enabling Auto normally starts a round immediately. Mark the scene busy for
  // this focused toggle test so we verify the setting/UI without starting an
  // unrelated asynchronous battle-resolution flow.
  await page.evaluate(() => { window.sceneManager.currentScene().battleBusy = true; });
  await autoSwitch.click();
  await expect(autoSwitchInput).toBeChecked();
  await autoSwitch.click();
  await expect(autoSwitchInput).not.toBeChecked();
  await page.evaluate(() => { window.sceneManager.currentScene().battleBusy = false; });

  // Leave the injected battle deterministically. Flee is intentionally random
  // gameplay and should not decide whether this UI regression test can proceed.
  await page.evaluate(() => window.sceneManager.pop());
  await page.waitForFunction(() =>
    window.sceneManager.currentScene() &&
    window.sceneManager.currentScene().constructor.name === 'Scene_Map'
  );

  await page.getByRole('button', { name: 'Settings' }).click();
  await page.click('#menu-item-settings-general');
  const settingsWindow = page.locator('.window-frame:has(.window-header span:text-is("Settings"))');
  await expect(settingsWindow).toBeVisible();
  await expect(settingsWindow).toContainText('Auto Battle');
});

test('Battle tactical HUD displays round, flee odds, rows, turn order, status, and weakness hints', async ({ page }) => {
  await page.goto('/?test=true');
  await page.waitForFunction(() =>
    window.sceneManager &&
    window.sceneManager.currentScene() &&
    window.sceneManager.currentScene().constructor.name === 'Scene_Map'
  );

  await page.evaluate(() => {
    window.ConfigManager.windowAnimations = false;
    const mapScene = window.sceneManager.currentScene();
    mapScene.startBattle(0, 0);
    const battleScene = window.sceneManager.currentScene();
    const ally = battleScene.party.slots.find((m, idx) => idx < 4 && m);
    const enemy = battleScene.battleManager.enemies[0];
    if (ally && enemy) {
      ally.addState('poison');
      ally._baseElements = ['Red'];
      enemy._baseElements = ['Green'];
      battleScene.battleManager.state.turnQueue = [{
        battler: ally,
        index: 0,
        isEnemy: false,
        totalSpeed: 10,
        action: {
          subject: ally,
          target: enemy,
          skillId: 'test_red',
          speed: 10,
          item: { id: 'test_red', name: 'Red Slash', element: 'Red', target: 'enemy', effects: [{ type: 'hp_damage', formula: '5' }] }
        }
      }];
      battleScene.renderBattleAscii();
    }
  });

  const battleWin = page.locator('.window-frame:has-text("Battle – Stillnight")');
  await expect(battleWin.locator('#battle-viewport')).toContainText('ROUND');
  await expect(battleWin.locator('button:has-text("Flee (")')).toBeVisible();
  await expect(battleWin.locator('.battle-row-badge').first()).toBeVisible();
  await expect(battleWin.locator('.battle-turn-badge').first()).toContainText('#1');
  await expect(battleWin.locator('.battle-state-poison').first()).toContainText('[PSN');
  await expect(battleWin.locator('.preview-weak').first()).toContainText('WEAK!');
});
