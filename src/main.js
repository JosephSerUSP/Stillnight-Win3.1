import { ContentLoader } from "./data/content_loader.js";
import { AudioAdapter } from "./adapters/audio_adapter.js";
import { SettingsAdapter } from "./adapters/settings_adapter.js";
import { SceneManager } from "./presentation/scene_manager.js";
import { Scene_Boot } from "./presentation/scenes/scenes.js";
import { WindowManager } from "./presentation/windows/index.js";
import { ThemeManager } from "./presentation/managers/theme.js";
import { exposeGlobals } from "./debug_tools.js";

/**
 * Application composition root.
 * Infrastructure dependencies and persistence lifecycle are explicit here.
 */
function wireTitleBarButtons(sceneManager) {
  const frame = document.querySelector(".win-window");
  const titleBar = document.querySelector(".title-bar");
  const tray = document.getElementById("desktop-tray");
  const btnRestore = document.getElementById("btn-restore-app");
  const btnMute = document.getElementById("btn-mute");
  const btnTheme = document.getElementById("btn-theme");
  const btnMinimize = document.getElementById("btn-minimize");
  const btnMaximize = document.getElementById("btn-maximize");
  const btnClose = document.getElementById("btn-close");

  const syncMuteButton = (muted) => {
    if (!btnMute) return;
    btnMute.textContent = muted ? "🔇" : "🔊";
    btnMute.title = muted ? "Unmute Audio" : "Mute Audio";
    btnMute.setAttribute("aria-label", muted ? "Unmute Audio" : "Mute Audio");
    btnMute.setAttribute("aria-pressed", muted ? "true" : "false");
  };

  syncMuteButton(SettingsAdapter.muted);
  btnMute?.addEventListener("click", () => {
    const muted = SettingsAdapter.toggleMute();
    syncMuteButton(muted);
    AudioAdapter.updateVolumes();
    if (!muted) AudioAdapter.play('UI_SELECT');
  });

  const setMinimized = (minimized) => {
    frame?.classList.remove("win-window--maximized");
    frame?.classList.toggle("win-window--minimized", minimized);
    if (tray) tray.hidden = !minimized;
    if (minimized) btnRestore?.focus();
    else btnMinimize?.focus();
  };

  btnTheme?.addEventListener("click", () => {
    ThemeManager.cycleTheme();
    AudioAdapter.play('UI_SELECT');
  });

  btnMinimize?.addEventListener("click", () => {
    setMinimized(!frame?.classList.contains("win-window--minimized"));
    AudioAdapter.play('UI_SELECT');
  });

  btnRestore?.addEventListener("click", () => {
    setMinimized(false);
    AudioAdapter.play('UI_SELECT');
  });

  btnMaximize?.addEventListener("click", () => {
    if (frame?.classList.contains("win-window--minimized")) setMinimized(false);
    frame?.classList.toggle("win-window--maximized");
    AudioAdapter.play('UI_SELECT');
  });

  titleBar?.addEventListener("dblclick", (e) => {
    if (e.target.closest(".sys-buttons")) return;
    if (frame?.classList.contains("win-window--minimized")) {
      setMinimized(false);
    } else {
      frame?.classList.toggle("win-window--maximized");
    }
    AudioAdapter.play('UI_SELECT');
  });

  btnClose?.addEventListener("click", () => {
    const current = sceneManager.currentScene();
    if (current && typeof current.openInfo === 'function') {
      current.openInfo("about");
      AudioAdapter.play('UI_SELECT');
    } else if (frame) {
      frame.classList.remove("shake");
      void frame.offsetWidth;
      frame.classList.add("shake");
      AudioAdapter.play('UI_ERROR');
    }
  });
}

async function main() {
  SettingsAdapter.load();
  AudioAdapter.configureSettings(SettingsAdapter);

  const gameContainer = document.getElementById("game-container");
  const sceneManager = new SceneManager(gameContainer);
  const contentLoader = new ContentLoader();
  const windowManager = new WindowManager();

  wireTitleBarButtons(sceneManager);

  const initialScene = new Scene_Boot(contentLoader, sceneManager, windowManager);
  sceneManager.push(initialScene);

  document.addEventListener("keydown", (e) => {
      if (windowManager.handleInput(e)) {
          e.preventDefault();
          e.stopPropagation();
          return;
      }

      const currentScene = sceneManager.currentScene();
      if (currentScene && typeof currentScene.onKeyDown === 'function') {
          currentScene.onKeyDown(e);
      }
  });

  // Preserve the existing test-facing alias while source ownership uses ContentLoader.
  exposeGlobals({ sceneManager, windowManager, dataManager: contentLoader });
}

window.addEventListener("DOMContentLoaded", main);
