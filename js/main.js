// ===== Dreams Beyond =====

// --- Mobile menu ---
const menuBtn = document.querySelector(".menu-btn");
const nav = document.querySelector("nav");
if (menuBtn && nav) {
  menuBtn.addEventListener("click", () => {
    const open = nav.classList.toggle("open");
    menuBtn.setAttribute("aria-expanded", open);
  });
}

// Close the mobile menu after choosing a link
document.querySelectorAll("nav a").forEach((a) =>
  a.addEventListener("click", () => nav.classList.remove("open"))
);

// Highlight the nav link of the section being viewed
(function navHighlight() {
  const links = [...document.querySelectorAll("nav a[href^='#']")];
  const targets = links.map((l) => document.querySelector(l.getAttribute("href")));
  if (!links.length) return;
  function update() {
    const y = window.scrollY + 140;
    let current = 0;
    targets.forEach((t, i) => { if (t && t.offsetTop <= y) current = i; });
    links.forEach((l, i) => l.classList.toggle("active", i === current));
  }
  window.addEventListener("scroll", update, { passive: true });
  update();
})();

// --- Starfield background ---
(function stars() {
  const canvas = document.getElementById("stars");
  if (!canvas) return;
  const ctx = canvas.getContext("2d");
  let w, h, list;
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  function resize() {
    w = canvas.width = window.innerWidth;
    h = canvas.height = window.innerHeight;
    const count = Math.min(110, Math.floor((w * h) / 16000));
    list = Array.from({ length: count }, () => ({
      x: Math.random() * w,
      y: Math.random() * h,
      r: Math.random() * 1.5 + 0.3,
      speed: Math.random() * 0.06 + 0.01,
      phase: Math.random() * Math.PI * 2,
      hue: [190, 270, 320, 45][Math.floor(Math.random() * 4)],
    }));
  }

  function draw(t) {
    ctx.clearRect(0, 0, w, h);
    const root = document.documentElement.dataset;
    if (root.stars === "off") { if (!reduced) setTimeout(() => requestAnimationFrame(draw), 500); return; }
    const still = root.motion === "reduced";
    for (const s of list) {
      const twinkle = 0.45 + 0.35 * Math.sin(t / 2400 + s.phase);
      ctx.beginPath();
      ctx.fillStyle = `hsla(${s.hue}, 100%, 85%, ${twinkle})`;
      ctx.shadowColor = `hsl(${s.hue}, 100%, 70%)`;
      ctx.shadowBlur = 4;
      ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
      ctx.fill();
      if (!reduced && !still) {
        s.y -= s.speed;
        if (s.y < -5) { s.y = h + 5; s.x = Math.random() * w; }
      }
    }
    if (!reduced) requestAnimationFrame(draw);
  }

  resize();
  window.addEventListener("resize", resize);
  requestAnimationFrame(draw);
})();

// --- Reveal on scroll ---
const revealObserver = new IntersectionObserver((entries) => {
  entries.forEach((e) => {
    if (e.isIntersecting) {
      e.target.classList.add("visible");
      revealObserver.unobserve(e.target);
    }
  });
}, { threshold: 0.15 });
document.querySelectorAll(".reveal").forEach((el) => revealObserver.observe(el));

// --- Inspirational quotes ---
const quotes = [
  { text: "All our dreams can come true, if we have the courage to pursue them.", by: "Walt Disney" },
  { text: "The future belongs to those who believe in the beauty of their dreams.", by: "Eleanor Roosevelt" },
  { text: "It always seems impossible until it's done.", by: "Nelson Mandela" },
  { text: "Dream big and dare to fail.", by: "Norman Vaughan" },
  { text: "Go confidently in the direction of your dreams. Live the life you have imagined.", by: "Henry David Thoreau" },
  { text: "You are never too old to set another goal or to dream a new dream.", by: "C.S. Lewis" },
  { text: "Hold fast to dreams, for if dreams die, life is a broken-winged bird.", by: "Langston Hughes" },
  { text: "The only way to do great work is to love what you do.", by: "Steve Jobs" },
];

const quoteText = document.getElementById("quote-text");
const quoteBy = document.getElementById("quote-by");
const quoteBtn = document.getElementById("new-quote");
let quoteIndex = -1;

function showQuote() {
  if (!quoteText) return;
  let next;
  do { next = Math.floor(Math.random() * quotes.length); } while (next === quoteIndex);
  quoteIndex = next;
  quoteText.classList.add("fade");
  setTimeout(() => {
    quoteText.textContent = "“" + quotes[next].text + "”";
    quoteBy.textContent = "— " + quotes[next].by;
    quoteText.classList.remove("fade");
  }, 350);
}
if (quoteBtn) {
  quoteBtn.addEventListener("click", showQuote);
  showQuote();
  setInterval(showQuote, 16000);
}

// --- Companions shop (demo: cart stored in this browser only) ---
const pets = [
  { id: "dog",     cat: "furry",    icon: "🐶", img: "images/dog.svg",      name: "Golden Pup",       trait: "Loyal & cuddly",   price: 250, desc: "Always happy to see you. A walking buddy who turns any gloomy day around." },
  { id: "cat",     cat: "furry",    icon: "🐱", img: "images/cat.svg",      name: "Cosmic Kitten",    trait: "Calm & purring",   price: 180, desc: "Soft purrs and a warm lap for quiet evenings and big thinking." },
  { id: "rabbit",  cat: "furry",    icon: "🐰", img: "images/rabbit.svg",   name: "Fluffy Bunny",     trait: "Gentle & quiet",   price: 90,  desc: "A soft, peaceful presence that loves to snuggle." },
  { id: "hamster", cat: "furry",    icon: "🐹", img: "images/hamster.svg",  name: "Tiny Hamster",     trait: "Small & playful",  price: 35,  desc: "Pocket-sized joy. Perfect for small spaces and big smiles." },
  { id: "guinea",  cat: "furry",    icon: "🐹", img: "images/guineapig.svg", name: "Guinea Pig",      trait: "Chatty & sweet",   price: 60,  desc: "Cheerful little squeaks that say “welcome home”." },
  { id: "hedgehog", cat: "furry",   icon: "🦔", img: "images/hedgehog.svg", name: "Cuddly Hedgehog",  trait: "Quirky & calm",    price: 70,  desc: "A prickly outside with a heart of gold. Loves quiet nights in." },
  { id: "pig",     cat: "furry",    icon: "🐷", img: "images/pig.svg",      name: "Mini Piglet",      trait: "Smart & affectionate", price: 320, desc: "Clever, clean and very cuddly. A big heart in a small package." },
  { id: "lamb",    cat: "furry",    icon: "🐑", img: "images/lamb.svg",     name: "Woolly Lamb",      trait: "Soft & peaceful",  price: 210, desc: "A cloud with legs. Hugging it feels like a deep, slow breath." },
  { id: "budgie",  cat: "feathered", icon: "🦜", img: "images/budgie.svg",  name: "Singing Budgie",   trait: "Bright & musical", price: 45,  desc: "Fills the room with song and colour." },
  { id: "duck",    cat: "feathered", icon: "🦆", img: "images/duck.svg",    name: "Duckling",         trait: "Sunny & sweet",    price: 55,  desc: "Waddles after you and makes every morning a little brighter." },
  { id: "turtle",  cat: "water",    icon: "🐢", img: "images/turtle.svg",   name: "Garden Turtle",    trait: "Slow & steady",    price: 120, desc: "A reminder that there is no rush. Great company for patient dreamers." },
  { id: "goldfish", cat: "water",   icon: "🐟", img: "images/goldfish.svg", name: "Golden Fish",      trait: "Soothing & serene", price: 20, desc: "Watching it glide by is better than any meditation app." },
];

const shop = document.getElementById("shop");
const cartItems = document.getElementById("cart-items");
const cartMsg = document.getElementById("cart-msg");
let shopFilter = "all", shopSort = "featured";

function loadCart() {
  try { return JSON.parse(localStorage.getItem("cart") || "{}"); } catch { return {}; }
}
function saveCart(cart) {
  try { localStorage.setItem("cart", JSON.stringify(cart)); } catch {}
}

function renderShop() {
  shop.replaceChildren();
  let list = pets.filter((p) => shopFilter === "all" || p.cat === shopFilter);
  if (shopSort === "low") list = list.slice().sort((a, b) => a.price - b.price);
  else if (shopSort === "high") list = list.slice().sort((a, b) => b.price - a.price);
  list.forEach((p) => {
    const card = document.createElement("article");
    card.className = "card pet reveal visible";
    const img = document.createElement("img");
    img.className = "pet-img"; img.src = p.img; img.alt = p.name; img.width = 140; img.height = 140; img.loading = "lazy";
    const h3 = document.createElement("h3"); h3.textContent = p.name;
    const trait = document.createElement("div"); trait.className = "trait"; trait.textContent = p.trait;
    const desc = document.createElement("p"); desc.textContent = p.desc;
    const price = document.createElement("div"); price.className = "price"; price.textContent = "$" + p.price;
    const btn = document.createElement("button");
    btn.className = "btn btn-primary"; btn.type = "button"; btn.textContent = "Add to cart";
    btn.addEventListener("click", () => {
      const cart = loadCart();
      cart[p.id] = (cart[p.id] || 0) + 1;
      saveCart(cart); cartMsg.textContent = ""; renderCart();
    });
    card.append(img, h3, trait, desc, price, btn);
    shop.appendChild(card);
  });
  if (!list.length) {
    const e = document.createElement("p"); e.className = "empty"; e.textContent = "No companions in this group yet.";
    shop.appendChild(e);
  }
}

function renderCart() {
  const cart = loadCart();
  cartItems.replaceChildren();
  let total = 0, count = 0;
  pets.forEach((p) => {
    const qty = cart[p.id];
    if (!qty) return;
    total += qty * p.price; count += qty;
    const li = document.createElement("li");
    const name = document.createElement("span"); name.className = "name"; name.textContent = `${p.icon} ${p.name} × ${qty}`;
    const sum = document.createElement("span"); sum.textContent = "$" + qty * p.price;
    const minus = document.createElement("button"); minus.type = "button"; minus.textContent = "−"; minus.setAttribute("aria-label", "Remove one " + p.name);
    minus.addEventListener("click", () => {
      const c = loadCart();
      if (--c[p.id] <= 0) delete c[p.id];
      saveCart(c); renderCart();
    });
    li.append(name, sum, minus);
    cartItems.appendChild(li);
  });
  if (!count) {
    const li = document.createElement("li");
    li.className = "empty"; li.textContent = "Your cart is empty — meet a new friend above 🐾";
    cartItems.appendChild(li);
  }
  document.getElementById("cart-total").textContent = "$" + total;
  document.getElementById("cart-count").textContent = count;
}

if (shop) {
  document.querySelectorAll("#shop-filters button").forEach((b) =>
    b.addEventListener("click", () => {
      shopFilter = b.dataset.filter;
      document.querySelectorAll("#shop-filters button").forEach((x) => x.classList.toggle("on", x === b));
      renderShop();
    })
  );
  document.getElementById("shop-sort").addEventListener("change", (e) => { shopSort = e.target.value; renderShop(); });
  renderShop();
  renderCart();
  document.getElementById("checkout").addEventListener("click", () => {
    if (!Object.keys(loadCart()).length) { cartMsg.textContent = "Add a companion first 🐾"; return; }
    // Record the sale so admins can see it in the Admin console
    try {
      const cart = loadCart(), items = [];
      let total = 0;
      pets.forEach((p) => { if (cart[p.id]) { items.push({ id: p.id, name: p.name, icon: p.icon, qty: cart[p.id], price: p.price }); total += cart[p.id] * p.price; } });
      const orders = JSON.parse(localStorage.getItem("orders") || "[]");
      orders.push({ id: Date.now().toString(36), time: Date.now(), user: (window.Account && window.Account.user()) || "guest", items, total });
      localStorage.setItem("orders", JSON.stringify(orders));
    } catch {}
    saveCart({}); renderCart();
    cartMsg.textContent = "Reserved! (Demo only — no payment taken.) Your new friends are waiting 💜";
  });
  document.getElementById("clear-cart").addEventListener("click", () => {
    saveCart({}); renderCart(); cartMsg.textContent = "";
  });
}

// --- Dream wall (stored in this browser only) ---
const dreamForm = document.getElementById("dream-form");
const wall = document.getElementById("wall");

function loadDreams() {
  try { return JSON.parse(localStorage.getItem("dreams") || "[]"); }
  catch { return []; }
}

function renderWall() {
  if (!wall) return;
  const dreams = loadDreams();
  wall.replaceChildren();
  if (!dreams.length) {
    const p = document.createElement("p");
    p.className = "empty";
    p.textContent = "No dreams here yet — be the first star in the sky ✨";
    wall.appendChild(p);
    return;
  }
  dreams.slice().reverse().forEach((d) => {
    const card = document.createElement("div");
    card.className = "card";
    const p = document.createElement("p");
    p.textContent = "“" + d.dream + "”";
    const small = document.createElement("small");
    small.textContent = "— " + d.name;
    card.append(p, small);
    wall.appendChild(card);
  });
}

if (dreamForm) {
  dreamForm.addEventListener("submit", (e) => {
    e.preventDefault();
    const name = dreamForm.elements.name.value.trim() || "A dreamer";
    const dream = dreamForm.elements.dream.value.trim();
    if (!dream) return;
    const dreams = loadDreams();
    dreams.push({ name, dream });
    try { localStorage.setItem("dreams", JSON.stringify(dreams)); } catch {}
    dreamForm.reset();
    document.getElementById("form-msg").textContent = "Your dream is now shining among the stars ✨";
    renderWall();
  });
  renderWall();
}

// --- Site options (theme, stars, motion, text size) saved in this browser ---
(function options() {
  const root = document.documentElement;
  let o = { theme: "twilight", stars: true, calm: false, size: 0 };
  try { Object.assign(o, JSON.parse(localStorage.getItem("opts") || "{}")); } catch {}
  const btn = document.getElementById("opt-btn");
  const panel = document.getElementById("opt-panel");
  if (!btn || !panel) return;
  const stars = document.getElementById("opt-stars");
  const calm = document.getElementById("opt-calm");

  function apply() {
    root.dataset.theme = o.theme;
    root.dataset.stars = o.stars ? "on" : "off";
    root.dataset.motion = o.calm ? "reduced" : "normal";
    root.dataset.size = o.size;
    stars.checked = o.stars;
    calm.checked = o.calm;
    panel.querySelectorAll("[data-theme]").forEach((b) => b.classList.toggle("on", b.dataset.theme === o.theme));
    panel.querySelectorAll("[data-size]").forEach((b) => b.classList.toggle("on", +b.dataset.size === +o.size));
    try { localStorage.setItem("opts", JSON.stringify(o)); } catch {}
  }

  btn.addEventListener("click", () => {
    panel.hidden = !panel.hidden;
    btn.setAttribute("aria-expanded", String(!panel.hidden));
  });
  document.addEventListener("click", (e) => {
    if (!panel.hidden && !panel.contains(e.target) && !btn.contains(e.target)) { panel.hidden = true; btn.setAttribute("aria-expanded", "false"); }
  });
  panel.querySelectorAll("[data-theme]").forEach((b) => b.addEventListener("click", () => { o.theme = b.dataset.theme; apply(); }));
  panel.querySelectorAll("[data-size]").forEach((b) => b.addEventListener("click", () => { o.size = +b.dataset.size; apply(); }));
  stars.addEventListener("change", () => { o.stars = stars.checked; apply(); });
  calm.addEventListener("change", () => { o.calm = calm.checked; apply(); });
  apply();
})();