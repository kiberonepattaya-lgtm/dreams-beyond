// ===== Game main menu =====
(function () {
  const menu = document.getElementById("game-menu");
  const solo = document.getElementById("mode-solo");
  const race = document.getElementById("mode-race");
  const world = document.getElementById("mode-world");
  if (!menu || !solo || !race) return;

  function showMenu() {
    menu.hidden = false;
    solo.hidden = true;
    race.hidden = true;
    if (world) world.hidden = true;
    if (window.Race) window.Race.close();
    if (window.World) window.World.close();
  }

  function open(mode) {
    menu.hidden = true;
    solo.hidden = mode !== "solo";
    race.hidden = !(mode === "race" || mode === "two" || mode === "highway");
    if (world) world.hidden = mode !== "world";
    if (mode === "race") window.Race.open(1);
    if (mode === "two") window.Race.open(2);
    if (mode === "highway") window.Race.open(1, "highway");
    if (mode === "world" && window.World) window.World.close(); // shows the start screen
    document.getElementById("game").scrollIntoView({ behavior: "smooth", block: "start" });
  }

  menu.querySelectorAll("[data-mode]").forEach((b) => b.addEventListener("click", () => open(b.dataset.mode)));
  document.getElementById("solo-back").addEventListener("click", showMenu);
  window.GameMenu = { show: showMenu };
})();
