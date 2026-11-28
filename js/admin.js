// ===== Admin console (log in as "admin") =====
(function () {
  const modal = document.getElementById("admin-modal");
  if (!modal || !window.Account) return;
  const $ = (id) => document.getElementById(id);
  const statsEl = $("admin-stats"), rowsEl = $("admin-rows"), logEl = $("admin-log");
  const NO_UP = { engine: 0, accel: 0, handling: 0 };
  const GKEY = (u) => `raceGarage:${u}`;

  const get = (k) => { try { return localStorage.getItem(k); } catch { return null; } };
  const set = (k, v) => { try { localStorage.setItem(k, v); } catch {} };

  function readGarage(u) {
    let s = null;
    try { s = JSON.parse(get(GKEY(u)) || "null"); } catch {}
    s = s || {};
    return { money: +s.money || 0, up: { ...NO_UP, ...(s.up || {}) }, skin: s.skin || "stock", unlocked: { hyper: !!(s.unlocked && s.unlocked.hyper), plane: !!(s.unlocked && s.unlocked.plane) } };
  }
  const writeGarage = (u, g) => set(GKEY(u), JSON.stringify(g));
  const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

  function log(t) {
    const d = new Date(), p = (n) => String(n).padStart(2, "0");
    logEl.textContent += `[${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}] ${t}\n`;
    logEl.scrollTop = logEl.scrollHeight;
  }

  function render() {
    const users = window.Account.list();
    let money = 0, hyper = 0, jet = 0;
    const rows = users.map((u) => {
      const g = readGarage(u.key);
      money += g.money; if (g.unlocked.hyper) hyper++; if (g.unlocked.plane) jet++;
      const isAdm = u.key === "admin";
      const unlocks = (g.unlocked.hyper ? "Hyperion " : "") + (g.unlocked.plane ? "Jet" : "") || "&mdash;";
      return `<tr data-user="${esc(u.key)}">
        <td>${isAdm ? "&#128737; " : ""}${esc(u.name)}</td>
        <td>${u.created ? new Date(u.created).toLocaleDateString() : "&mdash;"}</td>
        <td>$${g.money.toLocaleString()}</td>
        <td>${unlocks}</td>
        <td class="admin-actions">
          <button type="button" data-do="money">+$10k</button>
          <button type="button" data-do="unlock">Unlock all</button>
          <button type="button" data-do="reset">Reset</button>
          ${isAdm ? "" : '<button type="button" data-do="delete" class="danger">Delete</button>'}
        </td></tr>`;
    });
    rowsEl.innerHTML = rows.join("") || '<tr><td colspan="5">No accounts yet.</td></tr>';
    statsEl.innerHTML = [
      ["Accounts", users.length], ["Total cash", "$" + money.toLocaleString()],
      ["Hyperions", hyper], ["Jets", jet],
    ].map((s) => `<div class="admin-stat"><b>${s[1]}</b><span>${s[0]}</span></div>`).join("");
  }

  // Changes to the logged-in admin's own garage need a reload (the race game keeps its own copy in memory)
  function refreshAfter(user) {
    if (user === "admin") { try { sessionStorage.setItem("openAdmin", "accounts"); } catch {} setTimeout(() => location.reload(), 500); }
    else render();
  }

  function act(kind, user) {
    if (kind === "money") { const g = readGarage(user); g.money += 10000; writeGarage(user, g); log(`+$10,000 -> ${user}`); }
    else if (kind === "unlock") { const g = readGarage(user); g.unlocked = { hyper: true, plane: true }; writeGarage(user, g); log(`unlocked Hyperion + Jet -> ${user}`); }
    else if (kind === "reset") {
      if (!confirm(`Reset all game progress for "${user}"?`)) return;
      window.Account.dataKeys.forEach((k) => { try { localStorage.removeItem(`${k}:${user}`); } catch {} });
      log(`progress reset -> ${user}`);
    } else if (kind === "delete") {
      if (user === "admin" || !confirm(`Delete the account "${user}" and everything it saved?`)) return;
      window.Account.remove(user); log(`account deleted -> ${user}`); render(); return;
    }
    refreshAfter(user);
  }

  rowsEl.addEventListener("click", (e) => {
    const b = e.target.closest("button[data-do]");
    if (b) act(b.dataset.do, b.closest("tr").dataset.user);
  });
  // ----- Sales tab -----
  const paneAcc = $("admin-pane-accounts"), paneSales = $("admin-pane-sales");
  const readOrders = () => { try { const o = JSON.parse(get("orders") || "[]"); return Array.isArray(o) ? o : []; } catch { return []; } };

  function renderSales() {
    const orders = readOrders();
    let revenue = 0, units = 0;
    const byPet = {};
    orders.forEach((o) => {
      revenue += o.total || 0;
      (o.items || []).forEach((it) => {
        units += it.qty;
        const b = byPet[it.id] || (byPet[it.id] = { name: it.name, icon: it.icon, qty: 0, money: 0 });
        b.qty += it.qty; b.money += it.qty * it.price;
      });
    });
    const avg = orders.length ? Math.round(revenue / orders.length) : 0;
    $("sales-stats").innerHTML = [["Orders", orders.length], ["Revenue", "$" + revenue.toLocaleString()], ["Pets sold", units], ["Avg order", "$" + avg]]
      .map((s) => `<div class="admin-stat"><b>${s[1]}</b><span>${s[0]}</span></div>`).join("");
    const top = Object.values(byPet).sort((a, b) => b.money - a.money).slice(0, 8);
    const max = top.length ? top[0].money : 1;
    $("sales-bars").innerHTML = top.map((p) =>
      `<div class="admin-bar"><span class="lbl">${esc(p.icon)} ${esc(p.name)}</span><span class="track"><i style="width:${Math.max(4, (p.money / max) * 100)}%"></i></span><span class="val">$${p.money.toLocaleString()} &middot; ${p.qty}</span></div>`
    ).join("") || '<p class="admin-note">No sales yet. Reserve a companion in the shop to see it here.</p>';
    $("sales-rows").innerHTML = orders.slice().reverse().slice(0, 50).map((o) =>
      `<tr><td>${new Date(o.time).toLocaleString()}</td><td>${esc(o.user)}</td><td>${(o.items || []).map((i) => `${esc(i.icon)} ${esc(i.name)} &times;${i.qty}`).join(", ")}</td><td>$${(o.total || 0).toLocaleString()}</td></tr>`
    ).join("") || '<tr><td colspan="4">No orders yet.</td></tr>';
  }

  function showPane(p) {
    $("admin-tabs").querySelectorAll("button").forEach((b) => b.classList.toggle("on", b.dataset.pane === p));
    paneAcc.hidden = p !== "accounts"; paneSales.hidden = p !== "sales";
    if (p === "sales") renderSales();
  }
  $("admin-tabs").addEventListener("click", (e) => { const b = e.target.closest("button[data-pane]"); if (b) showPane(b.dataset.pane); });

  paneSales.addEventListener("click", (e) => {
    const b = e.target.closest("button[data-sales]");
    if (!b) return;
    if (b.dataset.sales === "clear") {
      if (!confirm("Delete the whole sales history? This can't be undone.")) return;
      try { localStorage.removeItem("orders"); } catch {}
      renderSales();
    } else {
      const q = (t) => '"' + String(t).replace(/"/g, '""') + '"';
      const lines = ["time,customer,items,total"].concat(readOrders().map((o) =>
        [q(new Date(o.time).toISOString()), q(o.user), q((o.items || []).map((i) => `${i.name} x${i.qty}`).join("; ")), o.total].join(",")));
      const a = document.createElement("a");
      a.href = URL.createObjectURL(new Blob([lines.join("\n")], { type: "text/csv" }));
      a.download = "sales.csv"; document.body.appendChild(a); a.click(); a.remove();
    }
  });

  paneAcc.querySelector(".admin-tools").addEventListener("click", (e) => {
    const b = e.target.closest("button[data-act]");
    if (!b) return;
    if (b.dataset.act === "self-money") { const g = readGarage("admin"); g.money += 1000000; writeGarage("admin", g); log("+$1,000,000 -> admin"); refreshAfter("admin"); }
    else if (b.dataset.act === "self-unlock") act("unlock", "admin");
    else if (b.dataset.act === "wipe") {
      if (!confirm("Wipe ALL saved data for this site (accounts, garages, cart, options)? This can't be undone.")) return;
      try { localStorage.clear(); sessionStorage.clear(); } catch {}
      location.reload();
    }
  });

  function open(pane) {
    if (!window.Account.isAdmin()) return;
    render();
    showPane(pane === "sales" ? "sales" : "accounts");
    if (!logEl.textContent) {
      log("admin console online");
      log(`${window.Account.list().length} account(s) loaded`);
    }
    modal.hidden = false;
  }
  const close = () => { modal.hidden = true; };
  $("admin-close").addEventListener("click", close);
  modal.addEventListener("mousedown", (e) => { if (e.target === modal) close(); });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape" && !modal.hidden) close(); });
  const ab = $("acct-admin");
  if (ab) ab.addEventListener("click", () => { const m = $("acct-menu"); if (m) m.hidden = true; open(); });

  try {
    const flag = sessionStorage.getItem("openAdmin");
    if (flag) { sessionStorage.removeItem("openAdmin"); setTimeout(() => open(flag === "accounts" ? "accounts" : "sales"), 250); }
  } catch {}
  window.AdminPanel = { open, close };
})();
