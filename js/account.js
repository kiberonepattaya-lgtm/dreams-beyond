// ===== Accounts: log in / create account (stored in this browser only) =====
(function () {
  const get = (k) => { try { return localStorage.getItem(k); } catch { return null; } };
  const set = (k, v) => { try { localStorage.setItem(k, v); } catch {} };
  const del = (k) => { try { localStorage.removeItem(k); } catch {} };
  const norm = (n) => n.trim().toLowerCase();
  const accounts = () => { try { return JSON.parse(get("accounts") || "{}"); } catch { return {}; } };
  const saveAccounts = (a) => set("accounts", JSON.stringify(a));
  const DATA_KEYS = ["raceGarage", "hwBest", "careerSave"]; // per-account game data

  let current = get("session");
  if (current && !accounts()[norm(current)]) { current = null; del("session"); }

  // Other scripts ask which user is logged in and use per-user storage keys
  window.Account = {
    user: () => (current ? accounts()[norm(current)].name : null),
    key: (base) => (current ? `${base}:${norm(current)}` : base),
    // Admin tools (the account named "admin" is the admin; local-only, not real security)
    isAdmin: () => !!current && norm(current) === "admin",
    list: () => Object.values(accounts()).map((a) => ({ name: a.name, key: norm(a.name), created: a.created })),
    remove: (name) => {
      const all = accounts();
      delete all[norm(name)];
      saveAccounts(all);
      DATA_KEYS.forEach((k) => del(`${k}:${norm(name)}`));
    },
    dataKeys: DATA_KEYS,
  };

  // ---------- Password hashing ----------
  const enc = new TextEncoder();
  const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
  function randomSalt() {
    const a = new Uint8Array(16);
    if (window.crypto && crypto.getRandomValues) crypto.getRandomValues(a); else for (let i = 0; i < 16; i++) a[i] = Math.random() * 256;
    return hex(a);
  }
  async function hashPw(pw, salt) {
    if (window.crypto && crypto.subtle) {
      const key = await crypto.subtle.importKey("raw", enc.encode(pw), "PBKDF2", false, ["deriveBits"]);
      const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", salt: enc.encode(salt), iterations: 150000, hash: "SHA-256" }, key, 256);
      return "p1:" + hex(bits);
    }
    // Fallback for browsers without WebCrypto (not cryptographically strong)
    let h1 = 0xdeadbeef, h2 = 0x41c6ce57;
    const str = salt + pw;
    for (let i = 0; i < str.length; i++) { const c = str.charCodeAt(i); h1 = Math.imul(h1 ^ c, 2654435761); h2 = Math.imul(h2 ^ c, 1597334677); }
    h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
    h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
    return "w1:" + (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(16);
  }

  // ---------- UI ----------
  const acctBtn = document.getElementById("acct-btn");
  const acctMenu = document.getElementById("acct-menu");
  const acctName = document.getElementById("acct-name");
  const modal = document.getElementById("auth-modal");
  if (!acctBtn || !modal) return;
  const form = document.getElementById("auth-form");
  const title = document.getElementById("auth-title");
  const userIn = document.getElementById("auth-user");
  const passIn = document.getElementById("auth-pass");
  const pass2 = document.getElementById("auth-pass2");
  const confirmRow = document.getElementById("auth-confirm-row");
  const submit = document.getElementById("auth-submit");
  const msgEl = document.getElementById("auth-msg");
  const tabs = modal.querySelectorAll("[data-tab]");
  let tab = "login", fails = 0, lockUntil = 0, busy = false;

  const msg = (t) => { msgEl.textContent = t || ""; };

  // Typing "admin" turns the box into a neon admin terminal
  function adminLook() {
    const on = norm(userIn.value) === "admin";
    modal.classList.toggle("admin-mode", on);
    if (on) title.textContent = tab === "signup" ? "Claim admin" : "Admin access";
    else title.textContent = tab === "signup" ? "Create account" : "Log in";
  }
  userIn.addEventListener("input", adminLook);

  function setTab(t) {
    tab = t;
    tabs.forEach((b) => b.classList.toggle("on", b.dataset.tab === t));
    const signup = t === "signup";
    title.textContent = signup ? "Create account" : "Log in";
    submit.textContent = signup ? "Create account" : "Log in";
    confirmRow.hidden = !signup;
    passIn.autocomplete = signup ? "new-password" : "current-password";
    msg("");
    adminLook();
  }
  function openModal(t) {
    setTab(t || "login");
    form.reset();
    adminLook();
    modal.hidden = false;
    userIn.focus();
  }
  function closeModal() { modal.hidden = true; }

  function refreshButton() {
    const u = window.Account.user();
    const adm = window.Account.isAdmin();
    acctBtn.textContent = u ? (adm ? "\u{1F6E1} " : "\u{1F464} ") + u : "Log in";
    acctBtn.classList.toggle("is-admin", adm);
    if (acctName) acctName.textContent = u ? `Signed in as ${u}${adm ? " (admin)" : ""}` : "";
    const ab = document.getElementById("acct-admin");
    if (ab) ab.hidden = !adm;
    const al = document.getElementById("admin-login-btn");
    if (al) al.hidden = adm;
  }
  refreshButton();

  // Visible "Admin" entry points: open the login box already set up for the admin account
  function openAdminLogin() {
    openModal("login");
    userIn.value = "admin";
    adminLook();
    passIn.focus();
  }
  const adminBtn = document.getElementById("admin-login-btn");
  if (adminBtn) adminBtn.addEventListener("click", openAdminLogin);
  const adminTab = document.getElementById("auth-admin-tab");
  if (adminTab) adminTab.addEventListener("click", () => { setTab("login"); userIn.value = "admin"; adminLook(); passIn.focus(); });

  acctBtn.addEventListener("click", () => {
    if (!window.Account.user()) { openModal("login"); return; }
    acctMenu.hidden = !acctMenu.hidden;
  });
  document.addEventListener("click", (e) => {
    if (acctMenu && !acctMenu.hidden && !acctMenu.contains(e.target) && !acctBtn.contains(e.target)) acctMenu.hidden = true;
  });
  tabs.forEach((b) => b.addEventListener("click", () => setTab(b.dataset.tab)));
  document.getElementById("auth-close").addEventListener("click", closeModal);
  modal.addEventListener("mousedown", (e) => { if (e.target === modal) closeModal(); });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape" && !modal.hidden) closeModal(); });
  document.getElementById("auth-show").addEventListener("change", (e) => {
    passIn.type = pass2.type = e.target.checked ? "text" : "password";
  });

  function signIn(name) {
    set("session", name);
    try { if (norm(name) === "admin") sessionStorage.setItem("openAdmin", "1"); } catch {}
    location.reload(); // game progress is per account, so reload with the right data
  }

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (busy) return;
    msg("");
    const name = userIn.value.trim(), pw = passIn.value;
    busy = true; submit.disabled = true;
    try {
      const all = accounts();
      if (tab === "signup") {
        if (!/^[A-Za-z0-9_]{3,20}$/.test(name)) return msg("Username: 3 to 20 letters, numbers or underscores.");
        if (pw.length < 6) return msg("Password must be at least 6 characters.");
        if (pw !== pass2.value) return msg("The two passwords don't match.");
        if (all[norm(name)]) return msg("That username is already taken.");
        const salt = randomSalt();
        all[norm(name)] = { name, salt, hash: await hashPw(pw, salt), created: Date.now() };
        saveAccounts(all);
        // Bring over any progress made as a guest
        DATA_KEYS.forEach((k) => { const v = get(k); if (v && get(`${k}:${norm(name)}`) === null) set(`${k}:${norm(name)}`, v); });
        signIn(name);
      } else {
        if (Date.now() < lockUntil) return msg(`Too many tries. Wait ${Math.ceil((lockUntil - Date.now()) / 1000)} s.`);
        const acct = all[norm(name)];
        if (!acct && norm(name) === "admin") {
          // First visit: nobody has claimed the admin account yet, so let this person create it
          setTab("signup");
          passIn.value = pass2.value = "";
          passIn.focus();
          return msg("No admin account yet — choose a password (6+ characters) to claim it.");
        }
        const ok = acct && acct.hash.startsWith("p1:") === !!(window.crypto && crypto.subtle) && (await hashPw(pw, acct.salt)) === acct.hash;
        if (!ok) {
          if (++fails >= 5) { fails = 0; lockUntil = Date.now() + 30000; }
          return msg("Wrong username or password.");
        }
        signIn(acct.name);
      }
    } finally { busy = false; submit.disabled = false; }
  });

  document.getElementById("acct-logout").addEventListener("click", () => { del("session"); location.reload(); });
  document.getElementById("acct-delete").addEventListener("click", () => {
    const u = window.Account.user();
    if (!u || !confirm(`Delete the account "${u}" and all its saved game progress? This can't be undone.`)) return;
    const all = accounts();
    delete all[norm(u)];
    saveAccounts(all);
    DATA_KEYS.forEach((k) => del(`${k}:${norm(u)}`));
    del("session");
    location.reload();
  });
})();
